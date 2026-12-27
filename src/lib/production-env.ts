/**
 * Production configuration contract.
 *
 * This module only reports stable issue codes. It never returns, logs or embeds
 * secret values, so it is safe to call from startup checks and deployment logs.
 */

const DEMO_FLAGS = [
  "DEMO_SEED_ALLOWED",
  "DEMO_MODE",
  "DEMO_SHOW_CREDENTIALS",
  "DEMO_SHOW_PASSWORD_HINT",
] as const;

function isPlaceholder(value: string): boolean {
  const compact = value.toLowerCase().replace(/[^a-z0-9]/g, "");
  return [
    "changeme",
    "change_this",
    "replaceme",
    "yourdomaincom",
    "examplecom",
    "exampleorg",
    "examplelocal",
    "generatewithopenssl",
    "yourpassword",
  ].some((marker) => compact.includes(marker));
}

function parseHttpsOrigin(
  value: string | undefined,
  env: NodeJS.ProcessEnv
): { valid: boolean; origin?: string } {
  if (!value) return { valid: false };
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    const forbiddenHost =
      host === "localhost" ||
      host === "127.0.0.1" ||
      host === "0.0.0.0" ||
      host === "[::1]" ||
      host === "::1" ||
      host.endsWith(".local");
    if (
      url.protocol !== "https:" ||
      forbiddenHost ||
      isPlaceholder(url.hostname) ||
      isPlaceholder(env.APP_URL ?? "")
    ) {
      return { valid: false };
    }
    return { valid: true, origin: url.origin };
  } catch {
    return { valid: false };
  }
}

/**
 * Returns every failed production invariant. An empty array means this
 * configuration passed the contract; it does not certify infrastructure,
 * restore drills or business rules.
 */
export function validateProductionEnvironment(env: NodeJS.ProcessEnv): string[] {
  const issues = new Set<string>();

  if (env.NODE_ENV !== "production") issues.add("NODE_ENV_NOT_PRODUCTION");

  const authSecret = (env.AUTH_SECRET ?? "").trim();
  if (authSecret.length < 32 || isPlaceholder(authSecret)) {
    issues.add("AUTH_SECRET_INVALID");
  }

  const auditSecret = (env.DLP_HMAC_SECRET ?? "").trim();
  if (auditSecret.length < 32 || isPlaceholder(auditSecret)) {
    issues.add("DLP_HMAC_SECRET_INVALID");
  }
  if (authSecret && auditSecret && authSecret === auditSecret) {
    issues.add("AUDIT_HMAC_REUSES_AUTH_SECRET");
  }

  const encryptionKey = (env.ENCRYPTION_KEY ?? "").trim();
  if (
    !/^[0-9a-fA-F]{64}$/.test(encryptionKey) ||
    /^0{64}$/.test(encryptionKey) ||
    isPlaceholder(encryptionKey)
  ) {
    issues.add("ENCRYPTION_KEY_INVALID");
  }

  const databaseUrl = (env.DATABASE_URL ?? "").trim();
  try {
    const url = new URL(databaseUrl);
    let password = "";
    try {
      password = decodeURIComponent(url.password);
    } catch {
      password = "";
    }
    const database = decodeURIComponent(url.pathname.replace(/^\/+/, ""));
    if (
      url.protocol !== "mysql:" ||
      !url.username ||
      password.length < 16 ||
      isPlaceholder(password) ||
      isPlaceholder(databaseUrl.replace(url.password, "")) ||
      !/^[A-Za-z0-9_$-]+$/.test(database) ||
      /(^|_)demo($|_)/i.test(database)
    ) {
      issues.add("DATABASE_URL_INVALID");
    }
  } catch {
    issues.add("DATABASE_URL_INVALID");
  }

  const appUrl = (env.APP_URL ?? "").trim();
  const appOrigin = parseHttpsOrigin(appUrl, env);
  if (!appOrigin.valid) issues.add("APP_URL_INVALID");

  const nextAuthUrl = (env.NEXTAUTH_URL ?? "").trim();
  if (nextAuthUrl) {
    const nextAuthOrigin = parseHttpsOrigin(nextAuthUrl, env);
    if (!nextAuthOrigin.valid) issues.add("NEXTAUTH_URL_INVALID");
    else if (appOrigin.valid && nextAuthOrigin.origin !== appOrigin.origin) {
      issues.add("NEXTAUTH_URL_ORIGIN_MISMATCH");
    }
  }

  const turnstileSecret = (env.TURNSTILE_SECRET_KEY ?? "").trim();
  const turnstileSiteKey = (env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? "").trim();
  if (turnstileSecret && !turnstileSiteKey) {
    issues.add("TURNSTILE_SITE_KEY_REQUIRED");
  }
  if (turnstileSiteKey && !turnstileSecret) {
    issues.add("TURNSTILE_SECRET_KEY_REQUIRED");
  }

  for (const flag of DEMO_FLAGS) {
    if ((env[flag] ?? "").trim().toLowerCase() === "true") {
      issues.add(`${flag}_FORBIDDEN_IN_PRODUCTION`);
    }
  }
  const appEnv = (env.APP_ENV ?? "").trim().toUpperCase();
  if (appEnv === "DEMO" || appEnv === "UAT") {
    issues.add("APP_ENV_DEMO_OR_UAT_FORBIDDEN");
  }

  return [...issues];
}

export class ProductionEnvironmentError extends Error {
  readonly issues: string[];

  constructor(issues: string[]) {
    super(`PRODUCTION_ENV_INVALID:${issues.join(",")}`);
    this.name = "ProductionEnvironmentError";
    this.issues = issues;
  }
}

/** Fail closed at server startup. Callers must skip this for development/test. */
export function assertProductionEnvironment(env: NodeJS.ProcessEnv): void {
  const issues = validateProductionEnvironment(env);
  if (issues.length) throw new ProductionEnvironmentError(issues);
}

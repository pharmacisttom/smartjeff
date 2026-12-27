import { describe, expect, it } from "vitest";
import { validateProductionEnvironment } from "./production-env";

const validEnv = (): NodeJS.ProcessEnv => ({
  NODE_ENV: "production",
  AUTH_SECRET: "A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8",
  DLP_HMAC_SECRET: "Z9y8X7w6V5u4T3s2R1q0P9o8N7m6L5k4J3i2",
  ENCRYPTION_KEY: "0123456789abcdef".repeat(4),
  DATABASE_URL:
    "mysql://smartop:Str0ng-Db-Pass-For-Test@127.0.0.1:3306/smartop",
  APP_URL: "https://smartop.tomvisolution.tech",
  NEXTAUTH_URL: "https://smartop.tomvisolution.tech",
  DEMO_SEED_ALLOWED: "false",
  DEMO_MODE: "false",
  DEMO_SHOW_CREDENTIALS: "false",
  DEMO_SHOW_PASSWORD_HINT: "false",
  APP_ENV: "PRODUCTION",
});

describe("production environment contract", () => {
  it("accepts a complete, demo-free production configuration", () => {
    expect(validateProductionEnvironment(validEnv())).toEqual([]);
  });

  it("requires NODE_ENV=production", () => {
    expect(
      validateProductionEnvironment({ ...validEnv(), NODE_ENV: "development" })
    ).toContain("NODE_ENV_NOT_PRODUCTION");
  });

  it.each([
    ["AUTH_SECRET", "", "AUTH_SECRET_INVALID"],
    ["AUTH_SECRET", "too-short", "AUTH_SECRET_INVALID"],
    ["DLP_HMAC_SECRET", "", "DLP_HMAC_SECRET_INVALID"],
    ["ENCRYPTION_KEY", "not-hex", "ENCRYPTION_KEY_INVALID"],
    ["ENCRYPTION_KEY", "0".repeat(64), "ENCRYPTION_KEY_INVALID"],
  ])("rejects invalid %s", (key, value, issue) => {
    expect(
      validateProductionEnvironment({ ...validEnv(), [key]: value })
    ).toContain(issue);
  });

  it("requires a dedicated audit key rather than reusing the session key", () => {
    const env = validEnv();
    env.DLP_HMAC_SECRET = env.AUTH_SECRET;
    expect(validateProductionEnvironment(env)).toContain(
      "AUDIT_HMAC_REUSES_AUTH_SECRET"
    );
  });

  it.each([
    "postgres://smartop:Str0ng-Db-Pass-For-Test@127.0.0.1:3306/smartop",
    "mysql://smartop:short@127.0.0.1:3306/smartop",
    "mysql://smartop:Str0ng-Db-Pass-For-Test@127.0.0.1:3306/smartop_demo",
    "mysql://smartop:CHANGE_ME_PASSWORD@127.0.0.1:3306/smartop",
    "mysql://127.0.0.1:3306/smartop",
    "not-a-url",
  ])("rejects an unsafe or incomplete database URL", (url) => {
    expect(
      validateProductionEnvironment({ ...validEnv(), DATABASE_URL: url })
    ).toContain("DATABASE_URL_INVALID");
  });

  it.each([
    "http://smartop.tomvisolution.tech",
    "https://localhost",
    "https://127.0.0.1",
    "https://your-domain.com",
    "https://smartop.example.com",
    "not-a-url",
  ])("rejects a non-public or non-HTTPS application URL %s", (url) => {
    const env = { ...validEnv(), APP_URL: url, NEXTAUTH_URL: "" };
    expect(validateProductionEnvironment(env)).toContain("APP_URL_INVALID");
  });

  it("rejects a mismatched NextAuth origin", () => {
    expect(
      validateProductionEnvironment({
        ...validEnv(),
        NEXTAUTH_URL: "https://other.tomvisolution.tech",
      })
    ).toContain("NEXTAUTH_URL_ORIGIN_MISMATCH");
  });

  it("accepts Turnstile only when both halves are configured", () => {
    expect(validateProductionEnvironment(validEnv())).not.toContain(
      "TURNSTILE_SITE_KEY_REQUIRED"
    );
    expect(
      validateProductionEnvironment({
        ...validEnv(),
        TURNSTILE_SECRET_KEY: "turnstile-secret",
      })
    ).toContain("TURNSTILE_SITE_KEY_REQUIRED");
    expect(
      validateProductionEnvironment({
        ...validEnv(),
        NEXT_PUBLIC_TURNSTILE_SITE_KEY: "turnstile-site-key",
      })
    ).toContain("TURNSTILE_SECRET_KEY_REQUIRED");
    expect(
      validateProductionEnvironment({
        ...validEnv(),
        TURNSTILE_SECRET_KEY: "turnstile-secret",
        NEXT_PUBLIC_TURNSTILE_SITE_KEY: "turnstile-site-key",
      })
    ).toEqual([]);
  });

  it.each([
    ["DEMO_SEED_ALLOWED", "DEMO_SEED_ALLOWED_FORBIDDEN_IN_PRODUCTION"],
    ["DEMO_MODE", "DEMO_MODE_FORBIDDEN_IN_PRODUCTION"],
    [
      "DEMO_SHOW_CREDENTIALS",
      "DEMO_SHOW_CREDENTIALS_FORBIDDEN_IN_PRODUCTION",
    ],
    [
      "DEMO_SHOW_PASSWORD_HINT",
      "DEMO_SHOW_PASSWORD_HINT_FORBIDDEN_IN_PRODUCTION",
    ],
  ])("forbids %s=true in production", (flag, issue) => {
    expect(
      validateProductionEnvironment({ ...validEnv(), [flag]: "true" })
    ).toContain(issue);
  });

  it.each(["DEMO", "UAT"])("forbids the legacy demo-like APP_ENV=%s", (appEnv) => {
    expect(
      validateProductionEnvironment({ ...validEnv(), APP_ENV: appEnv })
    ).toContain("APP_ENV_DEMO_OR_UAT_FORBIDDEN");
  });
});

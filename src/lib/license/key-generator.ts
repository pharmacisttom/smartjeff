import crypto from "crypto";

const CHARSET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";

export interface GenerateLicenseOptions {
  planCode: string; // "TRIAL", "STR", "PRO", "ENT", "PERP"
  year: number;
  secret?: string; // falls back to process.env.LICENSE_SECRET; never a source literal
}

function licenseSecret(override?: string): string {
  const secret = override || process.env.LICENSE_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("LICENSE_SECRET must be configured with at least 32 characters");
  }
  return secret;
}

export function generateLicenseKey(opts: GenerateLicenseOptions): string {
  const secret = licenseSecret(opts.secret);
  const planPart = opts.planCode.toUpperCase().padEnd(4, "X").slice(0, 4);
  const yearPart = opts.year.toString();
  const randomPart = generateRandom(12);
  const payload = `${planPart}${yearPart}${randomPart}`;
  const checksum = computeChecksum(payload, secret);

  return `SMTO-${planPart}-${yearPart}-${randomPart}-${checksum}`;
}

function generateRandom(length: number): string {
  const bytes = crypto.randomBytes(length);
  let result = "";
  for (let i = 0; i < length; i++) {
    result += CHARSET[bytes[i] % CHARSET.length];
  }
  return result;
}

function computeChecksum(payload: string, secret: string): string {
  const hmac = crypto.createHmac("sha256", secret).update(payload).digest();
  let result = "";
  for (let i = 0; i < 4; i++) {
    result += CHARSET[hmac[i] % CHARSET.length];
  }
  return result;
}

export function validateLicenseKeyFormat(key: string): boolean {
  // Format only; authenticity is checked by verifyLicenseKeyChecksum.
  const regex = /^SMTO-[A-Z0-9]{4}-\d{4}-[A-Z0-9]{12}-[A-Z0-9]{4}$/;
  return regex.test(key);
}

export function verifyLicenseKeyChecksum(key: string, secret?: string): boolean {
  let activeSecret: string;
  try {
    activeSecret = licenseSecret(secret);
  } catch {
    return false;
  }
  const parts = key.split("-");
  if (parts.length !== 5) return false;
  const [, plan, year, random, checksum] = parts;
  const expected = computeChecksum(`${plan}${year}${random}`, activeSecret);
  const actual = Buffer.from(checksum);
  const wanted = Buffer.from(expected);
  return actual.length === wanted.length && crypto.timingSafeEqual(actual, wanted);
}

import { afterEach, describe, expect, it } from "vitest";
import {
  generateLicenseKey,
  validateLicenseKeyFormat,
  verifyLicenseKeyChecksum,
} from "./key-generator";

const secret = "unit-test-license-secret-that-is-long-enough";
const original = process.env.LICENSE_SECRET;

afterEach(() => {
  if (original === undefined) delete process.env.LICENSE_SECRET;
  else process.env.LICENSE_SECRET = original;
});

describe("license key integrity", () => {
  it("generates a key whose checksum verifies with the configured secret", () => {
    process.env.LICENSE_SECRET = secret;
    const key = generateLicenseKey({ planCode: "PRO", year: 2026 });
    expect(validateLicenseKeyFormat(key)).toBe(true);
    expect(verifyLicenseKeyChecksum(key)).toBe(true);
    expect(verifyLicenseKeyChecksum(key, "another-unit-test-license-secret-long-enough")).toBe(false);
    expect(verifyLicenseKeyChecksum(`${key.slice(0, -1)}X`)).toBe(false);
  });

  it("rejects arbitrary strings that merely contain a year or legacy prefix", () => {
    expect(validateLicenseKeyFormat("SMARTO-LIC-2026")).toBe(false);
    expect(validateLicenseKeyFormat("2027")).toBe(false);
  });

  it("fails closed without a configured signing secret", () => {
    delete process.env.LICENSE_SECRET;
    expect(() => generateLicenseKey({ planCode: "PRO", year: 2026 })).toThrow("LICENSE_SECRET");
    const key = generateLicenseKey({ planCode: "PRO", year: 2026, secret });
    expect(verifyLicenseKeyChecksum(key)).toBe(false);
  });

  it("rejects short secrets", () => {
    expect(() =>
      generateLicenseKey({ planCode: "PRO", year: 2026, secret: "too-short" })
    ).toThrow("at least 32");
  });
});

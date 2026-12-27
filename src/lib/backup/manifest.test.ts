import { describe, expect, it } from "vitest";
import { parseBackupManifest } from "./manifest";

const valid = {
  schemaVersion: 1,
  id: "smartop_20261227T100000Z_1234",
  createdAt: "2026-12-27T10:00:00Z",
  database: "smartop",
  encryption: "openssl",
  includesUploads: true,
  restoreVerified: false,
  files: [
    {
      kind: "database",
      file: "smartop_20261227T100000Z_1234-db.sql.gz.enc",
      bytes: 120,
      sha256: "a".repeat(64),
    },
    {
      kind: "uploads",
      file: "smartop_20261227T100000Z_1234-uploads.tar.gz.enc",
      bytes: 80,
      sha256: "b".repeat(64),
    },
  ],
};

describe("backup manifest parser", () => {
  it("accepts the metadata emitted by the backup script", () => {
    expect(parseBackupManifest(JSON.stringify(valid))).toMatchObject({
      id: valid.id,
      encryption: "openssl",
      includesUploads: true,
    });
  });

  it.each([
    ["invalid JSON", "{"],
    ["wrong schema", JSON.stringify({ ...valid, schemaVersion: 2 })],
    ["path traversal in id", JSON.stringify({ ...valid, id: "../etc/passwd" })],
    ["bad encryption", JSON.stringify({ ...valid, encryption: "rot13" })],
    ["database missing", JSON.stringify({ ...valid, files: [valid.files[1]] })],
    ["invalid checksum", JSON.stringify({ ...valid, files: [{ ...valid.files[0], sha256: "xyz" }] })],
    ["path in file name", JSON.stringify({ ...valid, files: [{ ...valid.files[0], file: "../dump.sql" }] })],
    ["negative size", JSON.stringify({ ...valid, files: [{ ...valid.files[0], bytes: -1 }] })],
  ])("rejects %s", (_label, raw) => {
    expect(parseBackupManifest(raw)).toBeNull();
  });
});

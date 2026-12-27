export type BackupFileEntry = {
  kind: "database" | "uploads";
  file: string;
  bytes: number;
  sha256: string;
};

export type BackupManifest = {
  schemaVersion: 1;
  id: string;
  createdAt: string;
  database: string;
  encryption: "gpg" | "openssl" | "none";
  includesUploads: boolean;
  restoreVerified: boolean;
  files: BackupFileEntry[];
};

/**
 * Parse the operator-owned manifest defensively. Only display metadata is
 * accepted; arbitrary paths and unexpected fields are ignored/rejected.
 */
export function parseBackupManifest(raw: string): BackupManifest | null {
  try {
    const value = JSON.parse(raw) as Record<string, unknown>;
    if (!value || value.schemaVersion !== 1) return null;
    if (typeof value.id !== "string" || !/^[A-Za-z0-9_.-]{1,160}$/.test(value.id)) return null;
    if (typeof value.createdAt !== "string" || Number.isNaN(Date.parse(value.createdAt))) return null;
    if (typeof value.database !== "string" || !/^[A-Za-z0-9_$-]{1,64}$/.test(value.database)) return null;
    if (!["gpg", "openssl", "none"].includes(String(value.encryption))) return null;
    if (typeof value.includesUploads !== "boolean") return null;
    if (!Array.isArray(value.files) || value.files.length === 0 || value.files.length > 2) return null;

    const files: BackupFileEntry[] = [];
    for (const entry of value.files) {
      if (!entry || typeof entry !== "object") return null;
      const file = entry as Record<string, unknown>;
      if (file.kind !== "database" && file.kind !== "uploads") return null;
      if (
        typeof file.file !== "string" ||
        !/^[A-Za-z0-9_.-]{1,200}$/.test(file.file) ||
        typeof file.bytes !== "number" ||
        !Number.isFinite(file.bytes) ||
        file.bytes < 0 ||
        typeof file.sha256 !== "string" ||
        !/^[a-f0-9]{64}$/.test(file.sha256)
      ) {
        return null;
      }
      files.push({
        kind: file.kind,
        file: file.file,
        bytes: file.bytes,
        sha256: file.sha256,
      });
    }
    if (!files.some((file) => file.kind === "database")) return null;

    return {
      schemaVersion: 1,
      id: value.id,
      createdAt: value.createdAt,
      database: value.database,
      encryption: value.encryption as BackupManifest["encryption"],
      includesUploads: value.includesUploads,
      restoreVerified: value.restoreVerified === true,
      files,
    };
  } catch {
    return null;
  }
}

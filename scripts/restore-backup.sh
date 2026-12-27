#!/usr/bin/env bash
# Restore a DB + uploads archive created by scripts/backup-db.sh.
#
# Usage: scripts/restore-backup.sh <manifest.json> <target_database>
# Safety: target names must normally end in _restore or _drill. Overwriting a
# non-empty database requires RESTORE_ALLOW_OVERWRITE=YES_I_ACCEPT_DATA_LOSS.
set -euo pipefail
umask 077

manifest_arg="${1:?Usage: restore-backup.sh <manifest.json> <target_database>}"
target="${2:?Usage: restore-backup.sh <manifest.json> <target_database>}"
: "${MYSQL_DEFAULTS_FILE:?Set a private MySQL option file outside the repository}"
test -f "$MYSQL_DEFAULTS_FILE"
test -f "$manifest_arg"
[[ "$target" =~ ^[A-Za-z0-9_]+$ ]] || { echo "Unsafe target database name" >&2; exit 1; }
for cmd in mysql gzip tar node; do command -v "$cmd" >/dev/null; done

if [[ ! "$target" =~ _(restore|drill)(_[a-z0-9]+)?$ && "${RESTORE_ALLOW_OVERWRITE:-}" != "YES_I_ACCEPT_DATA_LOSS" ]]; then
  echo "Refusing to restore into '$target'. Use a target ending in _restore or _drill." >&2
  echo "For an approved production recovery, set RESTORE_ALLOW_OVERWRITE=YES_I_ACCEPT_DATA_LOSS." >&2
  exit 2
fi

manifest_dir="$(cd "$(dirname "$manifest_arg")" && pwd -P)"
manifest_path="$manifest_dir/$(basename "$manifest_arg")"

readarray -t meta < <(node -e '
const fs = require("node:fs");
const m = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
if (m.schemaVersion !== 1 || !["gpg", "openssl", "none"].includes(m.encryption) || !Array.isArray(m.files)) process.exit(2);
const lines = [m.encryption];
for (const f of m.files) {
  if (!["database", "uploads"].includes(f.kind) || !/^[A-Za-z0-9_.-]+$/.test(f.file) ||
      !/^[a-f0-9]{64}$/.test(f.sha256) || !Number.isInteger(f.bytes) || f.bytes < 0) process.exit(2);
  lines.push([f.kind, f.file, f.sha256, String(f.bytes)].join("\t"));
}
process.stdout.write(lines.join("\n"));
' "$manifest_path")

encryption="${meta[0]}"
db_file=""
db_sha=""
db_bytes=""
uploads_file=""
uploads_sha=""
uploads_bytes=""
for row in "${meta[@]:1}"; do
  IFS=$'\t' read -r kind file sha bytes <<< "$row"
  case "$kind" in
    database) db_file="$file"; db_sha="$sha"; db_bytes="$bytes" ;;
    uploads) uploads_file="$file"; uploads_sha="$sha"; uploads_bytes="$bytes" ;;
    *) echo "Unknown manifest entry" >&2; exit 2 ;;
  esac
done
[[ -n "$db_file" ]] || { echo "Manifest has no database archive" >&2; exit 2; }

sha256_file() {
  if command -v sha256sum >/dev/null; then
    sha256sum "$1" | awk '{print $1}'
  elif command -v shasum >/dev/null; then
    shasum -a 256 "$1" | awk '{print $1}'
  else
    openssl dgst -sha256 "$1" | awk '{print $NF}'
  fi
}

verify_archive() {
  local file="$1" expected_sha="$2" expected_bytes="$3"
  local actual_sha actual_bytes
  test -f "$file"
  actual_sha="$(sha256_file "$file")"
  [[ "$actual_sha" == "$expected_sha" ]] || { echo "Checksum mismatch: $(basename "$file")" >&2; exit 3; }
  actual_bytes="$(wc -c < "$file" | tr -d '[:space:]')"
  [[ "$actual_bytes" == "$expected_bytes" ]] || { echo "Size mismatch: $(basename "$file")" >&2; exit 3; }
}

verify_archive "$manifest_dir/$db_file" "$db_sha" "$db_bytes"
if [[ -n "$uploads_file" ]]; then
  verify_archive "$manifest_dir/$uploads_file" "$uploads_sha" "$uploads_bytes"
fi

work="$(mktemp -d "${TMPDIR:-/tmp}/smartop-restore.XXXXXX")"
trap 'rm -rf "$work"' EXIT

decrypt_to() {
  local source="$1" destination="$2"
  case "$encryption" in
    gpg)
      command -v gpg >/dev/null
      gpg --batch --yes --quiet --output "$destination" --decrypt "$source"
      ;;
    openssl)
      : "${BACKUP_ENCRYPTION_KEY_FILE:?Set BACKUP_ENCRYPTION_KEY_FILE to decrypt this backup}"
      test -s "$BACKUP_ENCRYPTION_KEY_FILE"
      command -v openssl >/dev/null
      openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 \
        -pass "file:$BACKUP_ENCRYPTION_KEY_FILE" -in "$source" -out "$destination"
      ;;
    none) cp "$source" "$destination" ;;
    *) echo "Unsupported encryption mode" >&2; exit 3 ;;
  esac
}

decrypt_to "$manifest_dir/$db_file" "$work/db.sql.gz"
gzip -t "$work/db.sql.gz"

if [[ -n "$uploads_file" ]]; then
  if [[ -z "${RESTORE_UPLOAD_DIR:-}" && "${RESTORE_ONLY_DATABASE:-}" != "YES" ]]; then
    echo "Archive includes uploads. Set RESTORE_UPLOAD_DIR to a separate restore directory (or RESTORE_ONLY_DATABASE=YES)." >&2
    exit 4
  fi
  decrypt_to "$manifest_dir/$uploads_file" "$work/uploads.tar.gz"
  tar -tzf "$work/uploads.tar.gz" >/dev/null
  if tar -tzf "$work/uploads.tar.gz" | grep -Eq '(^/|(^|/)\.\.(/|$))'; then
    echo "Refusing uploads archive with unsafe paths" >&2
    exit 4
  fi
fi

table_count="$(mysql --defaults-extra-file="$MYSQL_DEFAULTS_FILE" -N -B \
  -e "SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA='$target'")"
if [[ "$table_count" != "0" ]]; then
  if [[ "${RESTORE_ALLOW_OVERWRITE:-}" != "YES_I_ACCEPT_DATA_LOSS" ]]; then
    echo "Target database '$target' already contains $table_count tables. Refusing to overwrite." >&2
    exit 5
  fi
  mysql --defaults-extra-file="$MYSQL_DEFAULTS_FILE" \
    -e "DROP DATABASE \`$target\`; CREATE DATABASE \`$target\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
else
  mysql --defaults-extra-file="$MYSQL_DEFAULTS_FILE" \
    -e "CREATE DATABASE IF NOT EXISTS \`$target\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
fi

gzip -dc "$work/db.sql.gz" | mysql --defaults-extra-file="$MYSQL_DEFAULTS_FILE" "$target"

uploads_restored="skipped"
if [[ -n "$uploads_file" && -n "${RESTORE_UPLOAD_DIR:-}" ]]; then
  if [[ -d "$RESTORE_UPLOAD_DIR" ]] && find "$RESTORE_UPLOAD_DIR" -mindepth 1 -maxdepth 1 -print -quit | grep -q .; then
    if [[ "${RESTORE_ALLOW_OVERWRITE:-}" != "YES_I_ACCEPT_DATA_LOSS" ]]; then
      echo "Upload restore directory is not empty. Refusing to overwrite." >&2
      exit 5
    fi
  fi
  mkdir -p "$RESTORE_UPLOAD_DIR"
  tar -xzf "$work/uploads.tar.gz" -C "$RESTORE_UPLOAD_DIR"
  uploads_restored="yes"
fi

echo "Restore completed into database '$target' (uploads restored: $uploads_restored)."
echo "Checksums and archive structure passed. Now validate login, counts, triggers and business workflows before cutover."

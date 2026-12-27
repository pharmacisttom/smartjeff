#!/usr/bin/env bash
# Consistent database dump plus upload archive, optional encryption, checksums
# and an operator-readable manifest. Never deletes old backups.
set -euo pipefail
umask 077

: "${MYSQL_DEFAULTS_FILE:?Set a private MySQL option file outside the repository}"
: "${MYSQL_DATABASE:?Set the database name}"
: "${BACKUP_DIR:?Set an encrypted backup directory outside the repository}"
: "${UPLOAD_DIR:?Set the uploads directory to include in the backup}"

test -f "$MYSQL_DEFAULTS_FILE"
test -d "$UPLOAD_DIR"
[[ "$MYSQL_DATABASE" =~ ^[A-Za-z0-9_$-]+$ ]] || { echo "Unsafe MYSQL_DATABASE name" >&2; exit 1; }
for cmd in mysqldump gzip tar node; do command -v "$cmd" >/dev/null; done

encryption=""
if [[ -n "${BACKUP_GPG_RECIPIENT:-}" ]]; then
  encryption="gpg"
  command -v gpg >/dev/null
elif [[ -n "${BACKUP_ENCRYPTION_KEY_FILE:-}" ]]; then
  encryption="openssl"
  test -s "$BACKUP_ENCRYPTION_KEY_FILE"
  command -v openssl >/dev/null
elif [[ "${BACKUP_ALLOW_UNENCRYPTED:-}" == "YES_I_UNDERSTAND_DATA_IS_NOT_ENCRYPTED_BY_SCRIPT" ]]; then
  encryption="none"
else
  echo "Configure BACKUP_GPG_RECIPIENT or BACKUP_ENCRYPTION_KEY_FILE (or explicitly allow unencrypted archives)." >&2
  exit 1
fi

repo_root="$(cd "$(dirname "$0")/.." && pwd -P)"
mkdir -p "$BACKUP_DIR"
backup_dir_abs="$(cd "$BACKUP_DIR" && pwd -P)"
case "$backup_dir_abs/" in
  "$repo_root/"*) echo "BACKUP_DIR must be outside the repository checkout" >&2; exit 2 ;;
esac

work="$(mktemp -d "${TMPDIR:-/tmp}/smartop-backup.XXXXXX")"
trap 'rm -rf "$work"' EXIT

stamp="$(date -u +%Y%m%dT%H%M%SZ)"
id="smartop_${stamp}_$$"

mysqldump --defaults-extra-file="$MYSQL_DEFAULTS_FILE" \
  --single-transaction --quick --routines --triggers "$MYSQL_DATABASE" \
  | gzip -c > "$work/db.sql.gz"
gzip -t "$work/db.sql.gz"

tar -C "$UPLOAD_DIR" -czf "$work/uploads.tar.gz" .
tar -tzf "$work/uploads.tar.gz" >/dev/null

case "$encryption" in
  gpg) suffix=".gpg" ;;
  openssl) suffix=".enc" ;;
  *) suffix="" ;;
esac

db_name="${id}-db.sql.gz${suffix}"
uploads_name="${id}-uploads.tar.gz${suffix}"

archive_file() {
  local source="$1" destination="$2"
  case "$encryption" in
    gpg)
      gpg --batch --yes --quiet --trust-model always --output "${destination}.partial" \
        --encrypt --recipient "$BACKUP_GPG_RECIPIENT" "$source"
      ;;
    openssl)
      openssl enc -aes-256-cbc -salt -pbkdf2 -iter 200000 \
        -pass "file:$BACKUP_ENCRYPTION_KEY_FILE" -in "$source" -out "${destination}.partial"
      ;;
    none)
      cp "$source" "${destination}.partial"
      ;;
  esac
  mv "${destination}.partial" "$destination"
}

sha256_file() {
  if command -v sha256sum >/dev/null; then
    sha256sum "$1" | awk '{print $1}'
  elif command -v shasum >/dev/null; then
    shasum -a 256 "$1" | awk '{print $1}'
  else
    openssl dgst -sha256 "$1" | awk '{print $NF}'
  fi
}

archive_file "$work/db.sql.gz" "$BACKUP_DIR/$db_name"
archive_file "$work/uploads.tar.gz" "$BACKUP_DIR/$uploads_name"

db_bytes="$(wc -c < "$BACKUP_DIR/$db_name" | tr -d '[:space:]')"
uploads_bytes="$(wc -c < "$BACKUP_DIR/$uploads_name" | tr -d '[:space:]')"
db_sha="$(sha256_file "$BACKUP_DIR/$db_name")"
uploads_sha="$(sha256_file "$BACKUP_DIR/$uploads_name")"
created_at="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
manifest="$BACKUP_DIR/${id}.manifest.json"

cat > "${manifest}.partial" <<EOF
{
  "schemaVersion": 1,
  "id": "$id",
  "createdAt": "$created_at",
  "database": "$MYSQL_DATABASE",
  "encryption": "$encryption",
  "includesUploads": true,
  "restoreVerified": false,
  "files": [
    { "kind": "database", "file": "$db_name", "bytes": $db_bytes, "sha256": "$db_sha" },
    { "kind": "uploads", "file": "$uploads_name", "bytes": $uploads_bytes, "sha256": "$uploads_sha" }
  ]
}
EOF
mv "${manifest}.partial" "$manifest"

echo "Backup written: $manifest"
echo "Encryption: $encryption. Old backups were retained. Restore drills are still required."

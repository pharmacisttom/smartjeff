import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Pinned release migration hashes. Compare LF-normalized content so Windows
 * and Linux checkouts produce the same value. Any edit to an already-applied
 * migration, or an unreviewed edit to a pending migration, must fail here.
 */
const EXPECTED = [
  ['20260917150000_mysql_enterprise_baseline', 'f966def34f708608800a40e0f2915940e293ce0fd2c8ab36afcb791d616be606'],
  ['20260917163000_persistent_api_keys', '11bf3cf2ed7de8576c4a897befdce4321f88262eb9e455e700d716959af78e11'],
  ['20260917170000_attendance_approval_status', '40fa7670ec95ce48d814d26ebbff6d71a42ccd095ffb137773e5b4a76a01eeec'],
  ['20260917173000_operations_records', '032afa872afddebd95b472652894645399339163dbe44da4ccc8374c7c93513b'],
  ['20260917180000_mfa_recovery_codes', 'd0ff86a96cabe10277b855b8ebff85a4eae634d394b037d21cce0fbd7e00d30c'],
  ['20260927120000_sync_schema', '23f867640b15df3b37b6a5fed7e3cac85faab9796e2e5aa8261011338769ab33'],
  ['20260928160000_customer_import_foundation', 'b956093e9b7de7f6c4059bc3538f5d4815418065fd07f04910d9c5df836b170e'],
  ['20261001000000_deprecate_plaintext_password', 'a5fd6d5283b5e2f4a93246880efafa86463588347815f03322ae47e5cc75d531'],
  ['20261002000000_activation_pin', 'b35928b27db5c66aab040357d9b0a49ebfeb2ad6aa5e033cacbdf1c04e90357a'],
  ['20261003000000_demo_account_management', 'fd56a49444e04d892f2f917913409a0d2e09602cc6cd73796d5631be0580911f'],
  ['20261121000000_p3_inventory_foundation', 'e899432c16f26ff4b43df7b9e9977eb21e02702c2eb4ae6cb7d4637d71444696'],
  ['20261122000000_inventory_posting_payloads', 'a3fc79c9d0f12cc877516fac83e8bb89dcd9d6584a7542fb8a50e2162521c3a0'],
  ['20261124000000_release_schema_alignment', 'a5f76f84fdfb112f17ffde1fdb1910207eda1d48cc268e81208c76c18e6ef389'],
] as const;

const root = path.resolve(process.cwd());
const migrationDir = path.join(root, 'prisma', 'migrations');

describe('release migration chain integrity', () => {
  it('keeps the exact 13 reviewed migration names and LF-normalized checksums', () => {
    const actualDirectories = readdirSync(migrationDir, { withFileTypes: true })
      .filter(entry => entry.isDirectory())
      .map(entry => entry.name)
      .sort();
    expect(actualDirectories).toEqual(EXPECTED.map(([name]) => name));
    const actualNames = EXPECTED.map(([name]) =>
      readFileSync(path.join(migrationDir, name, 'migration.sql'), 'utf8')
    );
    actualNames.forEach((sql, index) => {
      const hash = createHash('sha256').update(sql.replace(/\r\n/g, '\n')).digest('hex');
      expect(hash, EXPECTED[index][0]).toBe(EXPECTED[index][1]);
    });
  });

  it('does not restore a plaintext password expectation in schema or pending cleanup', () => {
    const schema = readFileSync(path.join(root, 'prisma', 'schema.prisma'), 'utf8');
    expect(schema).not.toContain('deprecatedPassword');
    expect(schema).not.toContain('@map("password") @ignore');

    const pendingCleanup = readFileSync(
      path.join(migrationDir, '20261124000000_release_schema_alignment', 'migration.sql'),
      'utf8'
    );
    expect(pendingCleanup).toContain('DROP COLUMN `password`');
    expect(pendingCleanup).toContain('@smartop_password_table');
    expect(pendingCleanup).toContain('__SMARTOP_ABORT_RC01_NONNULL_USER_PASSWORD__');
  });
});

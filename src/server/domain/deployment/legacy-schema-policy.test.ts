import { describe, expect, it } from 'vitest';
import {
  evaluateLegacyObjects,
  LEGACY_DIFFERENCE_TYPES,
  metadataSignature,
  RC01_TABLES,
  type LegacyObject,
  type LegacyPolicy,
} from './legacy-schema-policy';

// Synthetic metadata only. Not an approved legacy baseline or data fingerprint.
const signature = metadataSignature({
  columns: [{ name: 'scopes', type: 'longtext', collation: 'utf8mb4_bin' }],
  checks: [],
  indexes: [],
  foreignKeys: [],
});
const policy = (): LegacyPolicy => ({
  schemaVersion: 1,
  policyId: 'RC01-SYNTHETIC-TEST',
  version: 'synthetic-test-v1',
  approvedBaselineReference: 'synthetic-baseline-not-approved',
  evidenceReference: 'synthetic-fixture',
  approvalSource: 'synthetic-unit-test',
  objects: RC01_TABLES.map(name => ({
    name,
    metadataSha256: signature,
    allowedDifferences: [...LEGACY_DIFFERENCE_TYPES],
  })),
});
const objects = (): LegacyObject[] => RC01_TABLES.map(name => ({ name, metadataSha256: signature }));

describe('strict legacy metadata policy (not activated in preflight)', () => {
  it.each(['nullable', 'onDelete', 'onUpdate', 'referencedTable', 'referencedColumn', 'indexColumns'])(
    'rejects a targeted change to %s in otherwise identical metadata', field => {
      const approved = {
        nullable: false, onDelete: 'CASCADE', onUpdate: 'CASCADE',
        referencedTable: 'Permission', referencedColumn: 'id', indexColumns: ['permissionId'],
      };
      const expected = metadataSignature(approved);
      const localPolicy = policy();
      localPolicy.objects[1].metadataSha256 = expected;
      const input = objects(); input[1].metadataSha256 = expected;
      expect(evaluateLegacyObjects(localPolicy, input).status).toBe('PASS');
      input[1].metadataSha256 = metadataSignature({ ...approved, [field]: field === 'nullable' ? true : 'unexpected' });
      expect(evaluateLegacyObjects(localPolicy, input).status).toBe('BLOCKED');
    });

  it('requires a complete policy with approval identity and metadata', () => {
    expect(evaluateLegacyObjects(null, objects()).status).toBe('BLOCKED');
    for (const patch of [
      { evidenceReference: '' },
      { approvalSource: '   ' },
      { approvedBaselineReference: '' },
      { policyId: 'bad id with spaces' },
      { schemaVersion: 2 },
      { unexpected: true },
    ]) {
      expect(evaluateLegacyObjects({ ...policy(), ...patch }, objects()).status).toBe('BLOCKED');
    }
    const expired = policy();
    expired.objects[0].allowedDifferences = [];
    expect(evaluateLegacyObjects(expired, objects()).status).toBe('BLOCKED');
    const bogusDifference = policy();
    (bogusDifference.objects[0].allowedDifferences as string[]).push('ANY_DIFFERENCE');
    expect(evaluateLegacyObjects(bogusDifference, objects()).status).toBe('BLOCKED');
  });

  it('fails closed for malformed policy or object types without throwing', () => {
    for (const malformed of [undefined, 1, 'policy', [], {}, { ...policy(), objects: null }]) {
      expect(evaluateLegacyObjects(malformed, objects()).status).toBe('BLOCKED');
    }
    for (const malformed of [undefined, 1, 'objects', {}, [{ name: 'apikey', metadataSha256: 'not-a-hash' }]]) {
      expect(evaluateLegacyObjects(policy(), malformed).blockers).toContain('LEGACY_OBJECT_METADATA_INVALID');
    }
  });

  it('reports exact names, policy identity, evidence reference and used allowances', () => {
    const result = evaluateLegacyObjects(policy(), objects());
    expect(result.status).toBe('PASS');
    expect(result.allowed).toHaveLength(5);
    expect(result.allowed[1]).toMatchObject({
      name: 'apikey',
      metadataSha256: signature,
      policyVersion: 'synthetic-test-v1',
      evidenceReference: 'synthetic-fixture',
    });
    expect(result.usedAllowances[1]).toEqual({
      object: 'apikey',
      differences: [...LEGACY_DIFFERENCE_TYPES],
      policyVersion: 'synthetic-test-v1',
      evidenceReference: 'synthetic-fixture',
    });
    expect(result.policy).toMatchObject({
      policyId: 'RC01-SYNTHETIC-TEST',
      version: 'synthetic-test-v1',
      policySha256: metadataSignature(policy()),
    });
  });

  it('blocks unexpected tables and case aliases', () => {
    expect(evaluateLegacyObjects(policy(), [...objects(), { name: 'other', metadataSha256: signature }]).status).toBe('BLOCKED');
    const changed = objects(); changed[1] = { ...changed[1], name: 'ApiKey' };
    expect(evaluateLegacyObjects(policy(), changed).status).toBe('BLOCKED');
  });

  it('blocks missing, duplicate, reordered and partial protected objects', () => {
    expect(evaluateLegacyObjects(policy(), objects().slice(1)).allowed).toEqual([]);
    expect(evaluateLegacyObjects(policy(), [...objects(), objects()[0]]).status).toBe('BLOCKED');
    expect(evaluateLegacyObjects(policy(), [...objects()].reverse()).blockers).toContain('LEGACY_OBJECT_ORDER_MISMATCH');
    expect(evaluateLegacyObjects(policy(), objects().slice(1)).blockers).toContain('LEGACY_OBJECT_MISSING');
  });

  it.each([
    { columns: [{ name: 'scopes', type: 'json', collation: null }], checks: [], indexes: [], foreignKeys: [] },
    { columns: [{ name: 'scopes', type: 'longtext', collation: 'utf8mb4_general_ci' }], checks: [], indexes: [], foreignKeys: [] },
    { columns: [], checks: [], indexes: [], foreignKeys: [] },
    { columns: [], checks: ['JSON_VALID(scopes)'], indexes: [], foreignKeys: [] },
    { columns: [], checks: [], indexes: ['new_index'], foreignKeys: [] },
    { columns: [], checks: [], indexes: [], foreignKeys: [{ onDelete: 'RESTRICT' }] },
  ])('blocks changed metadata %j', metadata => {
    const changed = objects(); changed[1].metadataSha256 = metadataSignature(metadata);
    expect(evaluateLegacyObjects(policy(), changed).blockers).toContain('LEGACY_SIGNATURE_MISMATCH');
  });

  it('canonicalizes property order without discarding array order or unknown metadata', () => {
    expect(metadataSignature({ b: 2, a: 1 })).toBe(metadataSignature({ a: 1, b: 2 }));
    expect(metadataSignature([1, 2])).not.toBe(metadataSignature([2, 1]));
    expect(metadataSignature({ a: 1 })).not.toBe(metadataSignature({ a: 1, unknown: true }));
    expect(() => metadataSignature({ a: undefined })).toThrow('INVALID_SCHEMA_METADATA');
    expect(() => metadataSignature(Array(1))).toThrow('INVALID_SCHEMA_METADATA');
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;
    expect(() => metadataSignature(cyclic)).toThrow('INVALID_SCHEMA_METADATA');
  });
});

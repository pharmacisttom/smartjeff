/**
 * RC01 strict legacy-policy evaluator.
 *
 * This module is intentionally not wired into database preflight yet. It has
 * no bundled approved policy or baseline signatures. PASS means only that the
 * supplied exact object signatures match the supplied complete policy; it is
 * not a migration, data-integrity or production approval.
 */
import { createHash } from 'node:crypto';

export const RC01_TABLES = [
  'aiactionproposal',
  'apikey',
  'asset',
  'cashledgerentry',
  'rolepermission_backup_20260929',
] as const;
export type Rc01TableName = typeof RC01_TABLES[number];

/** Explicit, narrowly named differences an approval may reference. */
export const LEGACY_DIFFERENCE_TYPES = [
  'LEGACY_EXTRA_TABLE',
  'LEGACY_FK_NAME_VARIANT',
] as const;
export type LegacyDifferenceType = typeof LEGACY_DIFFERENCE_TYPES[number];

export type LegacyPolicyObject = {
  name: Rc01TableName;
  metadataSha256: string;
  allowedDifferences: LegacyDifferenceType[];
};

export type LegacyPolicy = {
  schemaVersion: 1;
  policyId: string;
  version: string;
  approvedBaselineReference: string;
  evidenceReference: string;
  approvalSource: string;
  objects: LegacyPolicyObject[];
};

export type LegacyObject = { name: string; metadataSha256: string };

const POLICY_KEYS = [
  'schemaVersion', 'policyId', 'version', 'approvedBaselineReference',
  'evidenceReference', 'approvalSource', 'objects',
] as const;
const OBJECT_KEYS = ['name', 'metadataSha256', 'allowedDifferences'] as const;
const SHA256_LOWER = /^[a-f0-9]{64}$/;

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value) &&
    Object.getPrototypeOf(value) === Object.prototype;
}

function hasExactKeys(value: Record<string, unknown>, expected: readonly string[]): boolean {
  const keys = Object.keys(value);
  return keys.length === expected.length && expected.every(key => keys.includes(key));
}

function boundedText(value: unknown, max: number): value is string {
  return typeof value === 'string' && value.trim().length > 0 &&
    value.length <= max && value === value.trim();
}

function readPolicy(value: unknown): LegacyPolicy | null {
  if (!isPlainRecord(value) || !hasExactKeys(value, POLICY_KEYS)) return null;
  if (value.schemaVersion !== 1) return null;
  if (!boundedText(value.policyId, 80) || !/^[A-Z0-9][A-Z0-9_-]{2,79}$/.test(value.policyId)) return null;
  if (!boundedText(value.version, 80) || !boundedText(value.approvedBaselineReference, 300) ||
      !boundedText(value.evidenceReference, 300) || !boundedText(value.approvalSource, 200)) return null;
  if (!Array.isArray(value.objects) || value.objects.length !== RC01_TABLES.length) return null;

  const seen = new Set<string>();
  const objects: LegacyPolicyObject[] = [];
  for (let index = 0; index < value.objects.length; index++) {
    const raw = value.objects[index];
    if (!isPlainRecord(raw) || !hasExactKeys(raw, OBJECT_KEYS)) return null;
    const expectedName = RC01_TABLES[index];
    if (typeof raw.name !== 'string' || raw.name !== expectedName || seen.has(raw.name)) return null;
    seen.add(raw.name);
    if (typeof raw.metadataSha256 !== 'string' || !SHA256_LOWER.test(raw.metadataSha256)) return null;
    if (!Array.isArray(raw.allowedDifferences) || raw.allowedDifferences.length === 0) return null;
    const differences = raw.allowedDifferences;
    if (differences.some(item => typeof item !== 'string' ||
        !(LEGACY_DIFFERENCE_TYPES as readonly string[]).includes(item))) return null;
    if (new Set(differences).size !== differences.length) return null;
    objects.push({
      name: expectedName,
      metadataSha256: raw.metadataSha256,
      allowedDifferences: [...differences] as LegacyDifferenceType[],
    });
  }
  return {
    schemaVersion: 1,
    policyId: value.policyId,
    version: value.version,
    approvedBaselineReference: value.approvedBaselineReference,
    evidenceReference: value.evidenceReference,
    approvalSource: value.approvalSource,
    objects,
  };
}

function readObjects(value: unknown): LegacyObject[] | null {
  if (!Array.isArray(value)) return null;
  const objects: LegacyObject[] = [];
  for (const raw of value) {
    if (!isPlainRecord(raw) || !hasExactKeys(raw, ['name', 'metadataSha256'])) return null;
    if (typeof raw.name !== 'string' || raw.name.length === 0 || raw.name.length > 191 ||
        typeof raw.metadataSha256 !== 'string' || !SHA256_LOWER.test(raw.metadataSha256)) return null;
    objects.push({ name: raw.name, metadataSha256: raw.metadataSha256 });
  }
  return objects;
}

/** Array order is significant; object property order is not. No metadata filtering. */
export function metadataSignature(metadata: unknown): string {
  const seen = new WeakSet<object>();
  function canonical(value: unknown): string {
    if (value === null || typeof value === 'string' || typeof value === 'boolean') return JSON.stringify(value);
    if (typeof value === 'number' && Number.isFinite(value)) return JSON.stringify(value);
    if (Array.isArray(value)) {
      if (seen.has(value)) throw new Error('INVALID_SCHEMA_METADATA');
      seen.add(value);
      const parts: string[] = [];
      for (let index = 0; index < value.length; index++) {
        if (!(index in value)) throw new Error('INVALID_SCHEMA_METADATA');
        parts.push(canonical(value[index]));
      }
      seen.delete(value);
      return '[' + parts.join(',') + ']';
    }
    if (typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
      if (seen.has(value)) throw new Error('INVALID_SCHEMA_METADATA');
      if (Object.getOwnPropertySymbols(value).length > 0) throw new Error('INVALID_SCHEMA_METADATA');
      seen.add(value);
      const record = value as Record<string, unknown>;
      const result = '{' + Object.keys(record).sort()
        .map(key => JSON.stringify(key) + ':' + canonical(record[key])).join(',') + '}';
      seen.delete(value);
      return result;
    }
    throw new Error('INVALID_SCHEMA_METADATA');
  }
  return createHash('sha256').update(canonical(metadata)).digest('hex');
}

/**
 * Exact signature comparison; never lowercases names, removes objects or
 * repairs SQL. Malformed policy/object input fails closed with BLOCKED.
 */
export function evaluateLegacyObjects(policyInput: unknown, objectsInput: unknown) {
  const policy = readPolicy(policyInput);
  if (!policy) {
    return {
      status: 'BLOCKED' as const,
      blockers: ['LEGACY_POLICY_UNAPPROVED'],
      allowed: [],
      usedAllowances: [],
      policy: null,
    };
  }
  const objects = readObjects(objectsInput);
  if (!objects) {
    return {
      status: 'BLOCKED' as const,
      blockers: ['LEGACY_OBJECT_METADATA_INVALID'],
      allowed: [],
      usedAllowances: [],
      policy: {
        policyId: policy.policyId,
        version: policy.version,
        approvedBaselineReference: policy.approvedBaselineReference,
        evidenceReference: policy.evidenceReference,
        policySha256: metadataSignature(policy),
      },
    };
  }

  const blocked: string[] = [];
  const seen = new Set<string>();
  const policyByName = new Map(policy.objects.map(object => [object.name, object]));
  for (const object of objects) {
    if (seen.has(object.name)) blocked.push('DUPLICATE_LEGACY_OBJECT');
    seen.add(object.name);
    const approved = policyByName.get(object.name as Rc01TableName);
    if (!approved) blocked.push('UNAPPROVED_LEGACY_OBJECT');
    else if (object.metadataSha256 !== approved.metadataSha256) blocked.push('LEGACY_SIGNATURE_MISMATCH');
  }
  if (RC01_TABLES.some(name => !seen.has(name))) blocked.push('LEGACY_OBJECT_MISSING');

  const orderedObjects = objects.every((object, index) => object.name === RC01_TABLES[index]);
  if (blocked.length === 0 && !orderedObjects) blocked.push('LEGACY_OBJECT_ORDER_MISMATCH');

  const allowed = blocked.length === 0
    ? objects.map(object => {
      const approved = policyByName.get(object.name as Rc01TableName)!;
      return {
        name: object.name,
        metadataSha256: object.metadataSha256,
        allowedDifferences: [...approved.allowedDifferences],
        policyVersion: policy.version,
        evidenceReference: policy.evidenceReference,
      };
    })
    : [];

  return {
    status: blocked.length ? 'BLOCKED' as const : 'PASS' as const,
    blockers: [...new Set(blocked)],
    // Never report partial approval as permission to ignore some of a failed diff.
    allowed,
    usedAllowances: allowed.map(item => ({
      object: item.name,
      differences: item.allowedDifferences,
      policyVersion: policy.version,
      evidenceReference: policy.evidenceReference,
    })),
    policy: {
      policyId: policy.policyId,
      version: policy.version,
      approvedBaselineReference: policy.approvedBaselineReference,
      evidenceReference: policy.evidenceReference,
      policySha256: metadataSignature(policy),
    },
  };
}

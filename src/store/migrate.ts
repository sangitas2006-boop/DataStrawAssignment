import type { AppData } from '../types';

export const SCHEMA_VERSION = 2;

/**
 * Older exports lack the layered fields; fill them in instead of refusing the
 * file. Kept out of store.tsx so React Fast Refresh sees only components there.
 */
export function migrateData(parsed: AppData): AppData {
  return {
    ...parsed,
    version: SCHEMA_VERSION,
    overrides: Array.isArray(parsed.overrides) ? parsed.overrides : [],
    published: Array.isArray(parsed.published) ? parsed.published : [],
    employees: (parsed.employees ?? []).map((employee) => ({
      ...employee,
      joined_on: employee.joined_on ?? null,
      left_on: employee.left_on ?? null,
    })),
    brands: (parsed.brands ?? []).map((brand) => ({
      ...brand,
      rule_changes: Array.isArray(brand.rule_changes) ? brand.rule_changes : [],
    })),
  };
}

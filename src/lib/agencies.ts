import {
  AGENCY_TAXONOMY,
  AGENCY_RANGE_GROUPS,
  DEFUNCT_CODES,
  rangeGroupCount,
} from "../data/taxonomy";
import { CATEGORY_BY_ID } from "./tokens";
import type { ServiceCategoryId } from "../types";

/**
 * Agencies-in-a-category derivation (for the CategoryDetail "Agencies in this
 * category" popover).
 *
 * SINGLE SOURCE OF TRUTH: everything here is derived from src/data/taxonomy.ts
 * (AGENCY_TAXONOMY, DEFUNCT_CODES, AGENCY_RANGE_GROUPS). No agency names or
 * counts are hand-copied, so the UI can never drift from what the pipeline sums.
 *
 * Rules (per build spec):
 *  - Exclude agencies in DEFUNCT_CODES ($0, not summed).
 *  - Sort alphabetically, EXCEPT pin an obvious flagship agency first where one
 *    clearly exists (see CATEGORY_LEAD_AGENCY_CODE). Categories without an
 *    obvious flagship are pure alphabetical.
 *  - Range groups (Community Boards, Public Administrators) are shown as single
 *    aggregate lines with their derived member count, appended after the
 *    individual agencies.
 */

export interface AgencyListEntry {
  /** "agency" = one agency. "group" = an aggregate line (e.g. Community Boards). */
  kind: "agency" | "group";
  /** Display label, verbatim from the taxonomy for agencies. */
  label: string;
  /** Member count for a group line (e.g. 59). Undefined for single agencies. */
  count?: number;
}

/**
 * Obvious flagship agency per category, by agency_code. Pinned first; the rest
 * follow alphabetically. Only categories with a genuinely unambiguous flagship
 * appear here. Codes (not names) are referenced so a taxonomy name edit can
 * never desync this map; a removed code simply falls back to alphabetical.
 *
 * Deliberately NOT pinned (no obvious single flagship, so pure alphabetical):
 *   - health-and-hospitals (Dept of Health and Mental Hygiene vs Health and
 *     Hospitals Corporation)
 *   - housing-and-buildings (Housing Preservation and Development vs Dept of
 *     Buildings)
 *   - other-services (governance/admin/oversight mix, no flagship)
 * Single-agency categories (environment-and-water, sanitation,
 * parks-and-recreation) need no rule.
 */
export const CATEGORY_LEAD_AGENCY_CODE: Partial<Record<ServiceCategoryId, number>> = {
  education: 40, // Department of Education
  "public-safety": 56, // Police Department
  transportation: 841, // Department of Transportation
  "social-services": 69, // Department of Social Services
};

/** Human-readable category name (for the popover's aria-label). */
export function categoryDisplayName(categoryId: ServiceCategoryId): string {
  return CATEGORY_BY_ID[categoryId]?.name ?? "this category";
}

/**
 * The ordered list of agencies (and aggregate group lines) that roll up into a
 * category, ready to render. Derived entirely from the taxonomy.
 */
export function agenciesForCategory(categoryId: ServiceCategoryId): AgencyListEntry[] {
  const leadCode = CATEGORY_LEAD_AGENCY_CODE[categoryId];

  const agencies = AGENCY_TAXONOMY.filter(
    (a) => a.category === categoryId && !DEFUNCT_CODES.has(a.code)
  );

  const lead = agencies.filter((a) => a.code === leadCode);
  const rest = agencies
    .filter((a) => a.code !== leadCode)
    .sort((a, b) => a.name.localeCompare(b.name));

  const agencyEntries: AgencyListEntry[] = [...lead, ...rest].map((a) => ({
    kind: "agency",
    label: a.name,
  }));

  // Aggregate range groups for this category (e.g. Community Boards), appended
  // after the individual agencies, in their declared order.
  const groupEntries: AgencyListEntry[] = AGENCY_RANGE_GROUPS.filter(
    (g) => g.category === categoryId
  ).map((g) => ({
    kind: "group",
    label: g.label,
    count: rangeGroupCount(g),
  }));

  return [...agencyEntries, ...groupEntries];
}

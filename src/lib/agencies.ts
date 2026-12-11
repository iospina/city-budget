import {
  AGENCY_TAXONOMY,
  AGENCY_RANGE_GROUPS,
  DEFUNCT_CODES,
  rangeGroupCount,
} from "../data/taxonomy";
import { CATEGORY_BY_ID } from "./tokens";
import type { AgencyBreakdownEntry, ServiceCategoryId } from "../types";

/**
 * Agencies-in-a-category derivation (for the CategoryDetail "Agencies in this
 * category" popover).
 *
 * The ordered list the popover shows comes from the aggregated payload
 * (ServiceCategory.agencyBreakdown), ranked by the selected year's adopted
 * budget straight from the data. This module provides only:
 *  - categoryDisplayName (for the popover's aria-label), and
 *  - a taxonomy fallback used when a payload predates agencyBreakdown.
 *
 * SINGLE SOURCE OF TRUTH for the fallback: src/data/taxonomy.ts
 * (AGENCY_TAXONOMY, DEFUNCT_CODES, AGENCY_RANGE_GROUPS). No agency names or
 * counts are hand-copied. Agencies in DEFUNCT_CODES ($0, not summed) are
 * excluded; range groups (Community Boards, Public Administrators) are shown as
 * single aggregate lines with their derived member count.
 */

export interface AgencyListEntry {
  /** "agency" = one agency. "group" = an aggregate line (e.g. Community Boards). */
  kind: "agency" | "group";
  /** Display label, verbatim from the taxonomy for agencies. */
  label: string;
  /** Member count for a group line (e.g. 59). Undefined for single agencies. */
  count?: number;
}

/** Human-readable category name (for the popover's aria-label). */
export function categoryDisplayName(categoryId: ServiceCategoryId): string {
  return CATEGORY_BY_ID[categoryId]?.name ?? "this category";
}

/**
 * Taxonomy fallback: the agencies (and aggregate group lines) that roll up into a
 * category, in alphabetical order (groups last). Used only when the payload
 * carries no agencyBreakdown. When it does, the payload's data-ordered list wins.
 */
export function agenciesForCategory(categoryId: ServiceCategoryId): AgencyListEntry[] {
  const agencyEntries: AgencyListEntry[] = AGENCY_TAXONOMY.filter(
    (a) => a.category === categoryId && !DEFUNCT_CODES.has(a.code)
  )
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((a) => ({ kind: "agency", label: a.name }));

  const groupEntries: AgencyListEntry[] = AGENCY_RANGE_GROUPS.filter(
    (g) => g.category === categoryId
  ).map((g) => ({ kind: "group", label: g.label, count: rangeGroupCount(g) }));

  return [...agencyEntries, ...groupEntries];
}

/** Map a payload's ordered agencyBreakdown to the popover's display entries. */
export function entriesFromBreakdown(
  breakdown: AgencyBreakdownEntry[]
): AgencyListEntry[] {
  return breakdown.map((b) => ({ kind: b.kind, label: b.label, count: b.count }));
}

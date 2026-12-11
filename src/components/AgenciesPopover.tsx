import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Icon } from "./Icon";
import {
  agenciesForCategory,
  categoryDisplayName,
  entriesFromBreakdown,
  type AgencyListEntry,
} from "../lib/agencies";
import type { AgencyBreakdownEntry, ServiceCategoryId } from "../types";
import { track } from "../analytics/events";

/**
 * AgenciesPopover — "Agencies in this category" info popover for CategoryDetail.
 *
 * A small info button sits next to the category name. On hover (desktop) and tap
 * (mobile) it opens a popover listing the agencies that roll up into the
 * category, ORDERED by the selected fiscal year's adopted budget (largest
 * first), straight from the aggregated payload. $0 agencies sort to the end. The
 * popover shows order only, never dollar figures. If a payload predates the
 * ordering data, it falls back to the alphabetical taxonomy list.
 *
 * Width: the viewport minus 16px on each side, capped at 361px (so an iPhone 14
 * Pro at 393px gets 361px), centred horizontally and anchored below the icon.
 * Full agency names are kept; any that still do not fit wrap naturally.
 *
 * Truncation is driven by fit, not a fixed row count: the full list shows unless
 * it would run past the bottom of the viewport (leaving 24px). When it would,
 * as many whole rows as fit are shown, then "Show all (N)"; expanding scrolls
 * the full list inside the popover, still ending 24px above the viewport bottom.
 * The same rule is measured against the real window height on desktop.
 */

const POPOVER_WIDTH = 361; // cap; shrinks to innerWidth - 2*VIEWPORT_MARGIN when narrower
const VIEWPORT_MARGIN = 16; // horizontal breathing room each side
const BOTTOM_MARGIN = 24; // required gap below the popover
const GAP = 8; // vertical gap between the trigger and the popover (mt-2)
const CENTER_BREAKPOINT = 520; // at/below this width, centre; above, anchor to trigger

interface AgenciesPopoverProps {
  categoryId: ServiceCategoryId;
  /** Ordered agency breakdown from the payload for the selected year, if present. */
  breakdown?: AgencyBreakdownEntry[];
}

interface Layout {
  top: number;
  left: number;
  width: number;
  /** Max height (px) for the WHOLE popover, so it always ends 24px above the
   *  viewport bottom (BOTTOM_MARGIN) regardless of state. */
  maxHeight: number;
  /** Whether the list must be truncated/scrolled to fit the viewport. */
  truncated: boolean;
  /** Rows to show while collapsed (only meaningful when truncated). */
  visibleCount: number;
}

export function AgenciesPopover({ categoryId, breakdown }: AgenciesPopoverProps) {
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  // "measuring" renders the full list unclamped so the layout pass can size it;
  // the pass then flips to "ready" with a computed Layout (synchronously, before
  // paint, so the intermediate full render is never shown).
  const [phase, setPhase] = useState<"measuring" | "ready">("measuring");
  const [layout, setLayout] = useState<Layout | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const hoverTimer = useRef<number | null>(null);

  const entries: AgencyListEntry[] =
    breakdown && breakdown.length ? entriesFromBreakdown(breakdown) : agenciesForCategory(categoryId);
  const categoryName = categoryDisplayName(categoryId);

  const measuring = phase === "measuring";
  const truncated = !measuring && !!layout?.truncated;
  // Which rows to render: everything while measuring or expanded or when it all
  // fits; the fitted slice only while collapsed and truncated.
  const visible =
    measuring || !truncated || expanded
      ? entries
      : entries.slice(0, Math.max(1, layout?.visibleCount ?? entries.length));

  function openPopover() {
    setOpen((wasOpen) => {
      if (!wasOpen) track.categoryAgenciesOpened(categoryId);
      return true;
    });
  }

  function closePopover(returnFocus = false) {
    setOpen(false);
    setExpanded(false);
    setPhase("measuring");
    setLayout(null);
    if (returnFocus) triggerRef.current?.focus();
  }

  function toggleOpen() {
    if (open) closePopover();
    else openPopover();
  }

  // Desktop hover-open (a small close delay keeps it from flickering when the
  // pointer crosses the gap between the icon and the card). Pointer-fine only,
  // so touch devices rely on tap.
  function onPointerEnter() {
    if (window.matchMedia("(hover: hover)").matches) {
      if (hoverTimer.current) window.clearTimeout(hoverTimer.current);
      openPopover();
    }
  }
  function onPointerLeave() {
    if (window.matchMedia("(hover: hover)").matches) {
      hoverTimer.current = window.setTimeout(() => closePopover(), 120);
    }
  }

  // Placement + fit measurement. Runs while open and in the measuring phase (set
  // on open and on resize). Renders the full list, measures the real geometry,
  // then stores the final Layout and flips to "ready" before paint.
  useLayoutEffect(() => {
    if (!open || !measuring) return;

    const trigger = triggerRef.current;
    const dialog = dialogRef.current;
    const list = listRef.current;
    if (!trigger || !dialog || !list) return;

    const tr = trigger.getBoundingClientRect();
    const width = Math.min(POPOVER_WIDTH, window.innerWidth - VIEWPORT_MARGIN * 2);
    // Narrow screens: centre horizontally (the icon can sit far right, and
    // centring guarantees the 16px margins). Wider screens: anchor the popover's
    // left edge to the trigger, clamped inside the viewport, so it reads as
    // attached to the icon rather than floating in the middle of the window.
    const maxLeft = window.innerWidth - VIEWPORT_MARGIN - width;
    const left =
      window.innerWidth <= CENTER_BREAKPOINT
        ? Math.round((window.innerWidth - width) / 2)
        : Math.round(Math.max(VIEWPORT_MARGIN, Math.min(tr.left, maxLeft)));
    const top = Math.round(tr.bottom + GAP);

    // Total vertical space the whole popover may occupy below its top edge. The
    // dialog is capped at this height, so its bottom always clears the viewport
    // bottom by BOTTOM_MARGIN (24px), in every state.
    const availableTotal = Math.max(0, window.innerHeight - top - BOTTOM_MARGIN);

    const dialogH = dialog.getBoundingClientRect().height; // full, all rows + toggle
    const listH = list.getBoundingClientRect().height; // all rows
    const chromeWithToggle = dialogH - listH; // header + note + toggle + paddings
    const toggleBlockH = toggleRef.current
      ? toggleRef.current.getBoundingClientRect().height + 4 /* mt-1 */
      : 0;

    // Does the full list fit (24px gap kept) without needing the toggle at all?
    const fitsWithoutToggle = dialogH - toggleBlockH <= availableTotal;

    let next: Layout;
    if (fitsWithoutToggle) {
      next = { top, left, width, maxHeight: availableTotal, truncated: false, visibleCount: entries.length };
    } else {
      const listBudget = Math.max(0, availableTotal - chromeWithToggle);
      // How many whole rows fit in listBudget (collapsed state). A 1px tolerance
      // guards sub-pixel row heights from pushing one row too many.
      let cumulative = 0;
      let count = 0;
      for (const child of Array.from(list.children) as HTMLElement[]) {
        const h = child.getBoundingClientRect().height;
        if (cumulative + h > listBudget + 1) break;
        cumulative += h;
        count++;
      }
      next = { top, left, width, maxHeight: availableTotal, truncated: true, visibleCount: Math.max(1, count) };
    }

    setLayout(next);
    setPhase("ready");
  }, [open, measuring, expanded, entries.length, categoryId]);

  // Re-measure once web fonts have loaded: rows grow a few px when the font
  // swaps in, which would otherwise make the fitted row count stale. The dialog
  // height cap keeps the 24px gap in the meantime, so this only refines how many
  // rows show collapsed.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const fonts = (document as Document & { fonts?: FontFaceSet }).fonts;
    (fonts?.ready ?? Promise.resolve()).then(() => {
      if (!cancelled) setPhase("measuring");
    });
    return () => {
      cancelled = true;
    };
  }, [open]);

  // Re-measure on resize (covers desktop window resize and mobile rotation).
  useEffect(() => {
    if (!open) return;
    function onResize() {
      setPhase("measuring");
    }
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [open]);

  // Move focus into the dialog once it is placed (phase "ready"), so keyboard
  // users land in it rather than on the hidden measuring pass.
  useEffect(() => {
    if (open && phase === "ready") dialogRef.current?.focus();
  }, [open, phase]);

  // Close on outside pointerdown or Escape. Escape returns focus to the trigger.
  useEffect(() => {
    if (!open) return;

    function onPointerDown(e: PointerEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        closePopover();
      }
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.stopPropagation();
        closePopover(true);
      }
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(
    () => () => {
      if (hoverTimer.current) window.clearTimeout(hoverTimer.current);
    },
    []
  );

  // While measuring we render offscreen-but-laid-out (full list, no height cap)
  // so the layout pass reads real geometry without a visible flash.
  const measureWidth =
    Math.min(POPOVER_WIDTH, (typeof window !== "undefined" ? window.innerWidth : POPOVER_WIDTH) - VIEWPORT_MARGIN * 2);
  const dialogStyle: React.CSSProperties = measuring
    ? {
        position: "fixed",
        top: GAP,
        left: VIEWPORT_MARGIN,
        width: measureWidth,
        visibility: "hidden",
        display: "flex",
        flexDirection: "column",
      }
    : {
        position: "fixed",
        top: layout?.top ?? 0,
        left: layout?.left ?? 0,
        width: layout?.width ?? POPOVER_WIDTH,
        // Cap the whole popover so it always ends 24px above the viewport bottom,
        // regardless of late reflow (font swap) or an off-by-one row estimate.
        maxHeight: layout?.maxHeight,
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
      };

  const showToggle = truncated;
  // The list sizes to its content but never past the capped dialog: collapsed it
  // shows the fitted rows with no scrollbar; expanded (or if a late reflow nudges
  // it over) it scrolls within the cap. min-h-0 lets it shrink inside the flex
  // column; no flex-grow, so it never stretches and leaves a gap above the note.
  const listClass = "min-h-0 overflow-y-auto";

  return (
    <div
      ref={containerRef}
      className="relative inline-flex"
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
    >
      <button
        ref={triggerRef}
        type="button"
        onClick={toggleOpen}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`Agencies in ${categoryName}`}
        className="flex h-6 w-6 items-center justify-center rounded-full text-inkMuted hover:bg-black/5 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-systemBlue/40"
      >
        <Icon name="info" size={18} />
      </button>

      {open && (
        <div
          ref={dialogRef}
          role="dialog"
          aria-label={`Agencies in ${categoryName}`}
          tabIndex={-1}
          style={dialogStyle}
          className="z-50 animate-pop-in rounded-card bg-white p-4 text-left shadow-xl ring-1 ring-black/5 focus:outline-none"
        >
          <div className="relative mb-2 flex shrink-0 items-center justify-between gap-2">
            <h3 className="text-card-title text-ink">Agencies in this category</h3>
            <button
              type="button"
              onClick={() => closePopover(true)}
              aria-label="Close"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-inkMuted hover:bg-black/5"
            >
              <Icon name="close" size={18} />
            </button>
          </div>

          <ul ref={listRef} className={listClass}>
            {visible.map((entry) => (
              <li
                key={`${entry.kind}-${entry.label}`}
                className="flex items-baseline justify-between gap-3 py-[3px] text-description text-ink"
              >
                <span className="min-w-0 break-words">{entry.label}</span>
                {entry.kind === "group" && (
                  <span className="shrink-0 tabular-nums text-inkMuted">{entry.count}</span>
                )}
              </li>
            ))}
          </ul>

          {(showToggle || measuring) && (
            <button
              ref={toggleRef}
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="mt-1 shrink-0 text-description font-medium text-systemBlue hover:underline"
              // Hidden during measuring (it is only rendered so its height counts).
              style={measuring && !showToggle ? { visibility: "hidden" } : undefined}
            >
              {expanded ? "Show fewer" : `Show all (${entries.length})`}
            </button>
          )}

          <p className="mt-3 shrink-0 border-t border-black/5 pt-3 text-[12px] leading-snug text-inkMuted">
            Citywide obligations like pensions and debt service are shown separately,
            not inside any category.
          </p>
        </div>
      )}
    </div>
  );
}

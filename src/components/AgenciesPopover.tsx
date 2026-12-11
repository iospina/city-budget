import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Icon } from "./Icon";
import { agenciesForCategory, categoryDisplayName } from "../lib/agencies";
import type { ServiceCategoryId } from "../types";
import { track } from "../analytics/events";

/**
 * AgenciesPopover — "Agencies in this category" info popover for CategoryDetail.
 *
 * A small info button sits next to the category name. On hover (desktop) and tap
 * (mobile) it opens a popover listing the agency names that roll up into the
 * category. The list is DERIVED from src/data/taxonomy.ts (via lib/agencies), so
 * it can never drift from what the pipeline sums.
 *
 * Interaction model matches CityExplorerSwitcher (the locked popover pattern):
 * role="dialog", close on outside pointerdown and Escape, animate-pop-in. Adds
 * hover-open on desktop and focus return to the trigger on close.
 *
 * Accessibility: the trigger is a real button with an "Agencies in <category>"
 * aria-label; the popover is keyboard reachable and closes with Escape, which
 * returns focus to the trigger.
 *
 * Long lists (Other Services, Public Safety) show the first 8 entries, then a
 * "Show all (N)" control that expands the rest inside the popover.
 */

const PREVIEW_COUNT = 8;
const POPOVER_WIDTH = 288; // w-72
const VIEWPORT_MARGIN = 8;

interface AgenciesPopoverProps {
  categoryId: ServiceCategoryId;
}

export function AgenciesPopover({ categoryId }: AgenciesPopoverProps) {
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  // Horizontal offset (px) and width applied to the popover so it always stays
  // inside the viewport, even though the trigger icon can sit far to the right
  // on a 390px screen. Computed from the trigger's position on open/resize.
  const [pos, setPos] = useState<{ left: number; width: number }>({ left: 0, width: POPOVER_WIDTH });
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const hoverTimer = useRef<number | null>(null);

  const entries = agenciesForCategory(categoryId);
  const categoryName = categoryDisplayName(categoryId);
  const canExpand = entries.length > PREVIEW_COUNT;
  const visible = open && (expanded || !canExpand) ? entries : entries.slice(0, PREVIEW_COUNT);

  function openPopover() {
    setOpen((wasOpen) => {
      if (!wasOpen) track.categoryAgenciesOpened(categoryId);
      return true;
    });
  }

  function closePopover(returnFocus = false) {
    setOpen(false);
    setExpanded(false);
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

  // Clamp the popover horizontally so it never spills past either viewport edge
  // (390px safety). `left` is an offset from the trigger container; width shrinks
  // on very narrow screens. Recomputed on open and on resize.
  useLayoutEffect(() => {
    if (!open) return;
    function place() {
      const container = containerRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      const width = Math.min(POPOVER_WIDTH, window.innerWidth - VIEWPORT_MARGIN * 2);
      const maxLeft = window.innerWidth - VIEWPORT_MARGIN - width;
      const desired = Math.max(VIEWPORT_MARGIN, Math.min(rect.left, maxLeft));
      setPos({ left: Math.round(desired - rect.left), width });
    }
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [open]);

  // Move focus into the dialog on open (so keyboard users land in it), and close
  // on outside pointerdown or Escape. Escape returns focus to the trigger.
  useEffect(() => {
    if (!open) return;
    dialogRef.current?.focus();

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
  }, [open]);

  useEffect(
    () => () => {
      if (hoverTimer.current) window.clearTimeout(hoverTimer.current);
    },
    []
  );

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
          style={{ left: pos.left, width: pos.width }}
          className="absolute top-full z-50 mt-2 animate-pop-in rounded-card bg-white p-4 text-left shadow-xl ring-1 ring-black/5 focus:outline-none"
        >
          <div className="relative mb-2 flex items-center justify-between gap-2">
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

          <ul className="max-h-[60vh] overflow-y-auto">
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

          {canExpand && (
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="mt-1 text-description font-medium text-systemBlue hover:underline"
            >
              {expanded ? "Show fewer" : `Show all (${entries.length})`}
            </button>
          )}

          <p className="mt-3 border-t border-black/5 pt-3 text-[12px] leading-snug text-inkMuted">
            Citywide obligations like pensions and debt service are shown separately,
            not inside any category.
          </p>
        </div>
      )}
    </div>
  );
}

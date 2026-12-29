"use client";

// Searchable test-catalog combobox used in the add/edit form and OCR draft
// review. Each row must resolve to a catalog entry (uniformity); free text
// that matches nothing in the catalog cannot be submitted — the parent
// enforces that the selected id is present before saving.
// All visible copy arrives via props so the parent renders through t().

import { useId, useMemo, useState, type KeyboardEvent } from "react";
import { search, byId, TEST_CATALOG, type CatalogTest } from "@/lib/data/tests-catalog";

type TestSelectProps = {
  /** Selected catalog id ("" when none chosen yet). */
  value: string;
  /** Text the OCR engine returned — used to seed the closest-match search. */
  seedQuery?: string;
  /** Precomputed suggestion list (the parent keeps it stable). */
  suggestions?: CatalogTest[];
  /** External label element id for the combobox input. */
  labelledBy?: string;
  placeholder?: string;
  noMatchText?: string;
  changeAria?: string;
  clearAria?: string;
  /** Called with the picked catalog entry, or null when the selection is cleared. */
  onChange: (test: CatalogTest | null) => void;
  /** Mirrors unpicked typed text so parents can detect non-standard tests. */
  onQueryChange?: (query: string) => void;
  /** Red-highlight the input (typed/OCR name not in the standard catalog). */
  invalid?: boolean;
};

const MAX_SUGGESTIONS = 8;

export function TestSelect({
  value,
  seedQuery = "",
  suggestions: outerSuggestions,
  labelledBy,
  placeholder,
  noMatchText,
  changeAria,
  clearAria,
  onChange,
  onQueryChange,
  invalid = false,
}: TestSelectProps) {
  const listboxId = useId();

  const selected = value ? byId(value) : undefined;

  const [query, setQuery] = useState(seedQuery.trim().slice(0, 120));
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);

  const suggestions = useMemo(() => {
    if (query.trim()) return search(query).slice(0, MAX_SUGGESTIONS);
    if (outerSuggestions) return outerSuggestions;
    return seedQuery.trim() ? search(seedQuery).slice(0, MAX_SUGGESTIONS) : TEST_CATALOG.slice(0, MAX_SUGGESTIONS);
  }, [query, seedQuery, outerSuggestions]);

  function pick(test: CatalogTest) {
    onChange(test);
    setOpen(false);
    setActiveIndex(-1);
  }

  function clear() {
    onChange(null);
    onQueryChange?.("");
    setQuery("");
    setOpen(false);
    setActiveIndex(-1);
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setActiveIndex((i) => Math.min(i + 1, suggestions.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((i) => Math.max(i - 1, -1));
    } else if (e.key === "Enter" && open && suggestions.length > 0) {
      e.preventDefault();
      pick(suggestions[activeIndex >= 0 ? activeIndex : 0]);
    } else if (e.key === "Escape") {
      setOpen(false);
      setActiveIndex(-1);
    }
  }

  if (selected) {
    return (
      <div className="test-chip test-chip--sm">
        <span className="test-chip__text">
          <span className="test-chip__name">{selected.name}</span>
        </span>
        <button
          type="button"
          className="test-chip__clear"
          onClick={clear}
          aria-label={clearAria ?? changeAria}
        >
          ×
        </button>
      </div>
    );
  }

  return (
    <div className="combo" onBlur={(e) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
        setOpen(false);
        setActiveIndex(-1);
      }
    }}>
      <div className={invalid ? "field field--invalid" : "field"}>
        <input
          aria-invalid={invalid || undefined}
          role="combobox"
          aria-expanded={open}
          aria-controls={listboxId}
          aria-autocomplete="list"
          aria-activedescendant={activeIndex >= 0 && suggestions[activeIndex] ? `${listboxId}-opt-${suggestions[activeIndex].id}` : undefined}
          aria-labelledby={labelledBy}
          placeholder={placeholder}
          value={query}
          maxLength={120}
          onChange={(e) => { setQuery(e.target.value); onQueryChange?.(e.target.value); setOpen(true); setActiveIndex(-1); }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
          autoComplete="off"
        />
      </div>
      {open && (
        <ul className="combo__list" role="listbox" id={listboxId} aria-labelledby={labelledBy}>
          {suggestions.length === 0 ? (
            <li className="combo__empty">{noMatchText}</li>
          ) : (
            suggestions.map((t2, i) => (
              <li key={t2.id} role="option" id={`${listboxId}-opt-${t2.id}`} aria-selected={i === activeIndex}>
                <button
                  type="button"
                  className="combo__option"
                  data-active={i === activeIndex}
                  tabIndex={-1}
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseEnter={() => setActiveIndex(i)}
                  onClick={() => pick(t2)}
                >
                  <span className="combo__name">{t2.name}</span>
                  {t2.aliases.length > 0 && <span className="combo__alias">{t2.aliases.join(", ")}</span>}
                </button>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}

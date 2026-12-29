"use client";

// Alert shown when saving a report that contains tests which could not be
// found in the standard test list. The standard results are never blocked by
// these rows: the user either adds them anyway exactly as written (reference
// range "-" when none was given — applied by the parent on save) or skips
// just those tests and saves the rest. Cancelling returns to the edit dialog
// so the highlighted rows can be removed or replaced there.

import { useEffect, useId, useRef } from "react";
import { t } from "@/lib/i18n/strings";

type Props = {
  /** Display names of the non-standard tests, in row order. */
  names: string[];
  /** False when every result is non-standard (skipping would save nothing). */
  canSkip?: boolean;
  /** Alias for `canSkip` (older approved-only prop name). */
  canSave?: boolean;
  busy?: boolean;
  onAddAnyway?: () => void;
  onSkip?: () => void;
  /** Alias for `onSkip` (older approved-only prop name). */
  onSaveApproved?: () => void;
  onCancel: () => void;
};

export function NonStandardTestsDialog({ names, canSkip: canSkipProp, canSave, busy = false, onAddAnyway, onSkip: onSkipProp, onSaveApproved, onCancel }: Props) {
  const canSkip = canSkipProp ?? canSave ?? true;
  const onSkip = onSkipProp ?? onSaveApproved ?? (() => undefined);
  const addAnyway = onAddAnyway ?? onSaveApproved ?? (() => undefined);
  const titleId = useId();
  const firstRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    firstRef.current?.focus();
  }, []);

  return (
    <div className="confirm-overlay" role="presentation" onClick={() => !busy && onCancel()}>
      <div
        className="confirm-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={`${titleId}-body`}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === "Escape" && !busy) { e.preventDefault(); onCancel(); }
          if (e.key === "Tab") {
            const buttons = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"));
            if (buttons.length < 1) return;
            const first = buttons[0], last = buttons[buttons.length - 1];
            if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
            else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
          }
        }}
      >
        <h2 id={titleId} className="confirm-dialog__title">{t("nonstandard.dialog.title")}</h2>
        <p id={`${titleId}-body`} className="confirm-dialog__body">
          {t("nonstandard.dialog.body", { names: names.join(", ") })}
        </p>
        {!canSkip && <p className="confirm-dialog__body">{t("nonstandard.only")}</p>}
        <div className="confirm-dialog__actions">
          <button ref={firstRef} className="button button--primary" type="button" onClick={addAnyway} disabled={busy}>
            {t("nonstandard.addAnyway")}
          </button>
          <button className="button" type="button" onClick={onSkip} disabled={busy || !canSkip}>
            {t("nonstandard.skip")}
          </button>
          <button className="button" type="button" onClick={onCancel} disabled={busy}>
            {t("form.cancel")}
          </button>
        </div>
      </div>
    </div>
  );
}

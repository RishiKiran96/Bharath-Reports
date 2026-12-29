"use client";

// Notice shown when saving a report that contains tests which could not be
// found in the standard test list. Only approved (standard) results are
// saved — unapproved free-text tests are never added automatically. The
// notice names the tests that will not be added and suggests adding them
// manually; going back returns to the edit dialog so the highlighted rows
// can be removed or replaced there instead.

import { useEffect, useId, useRef } from "react";
import { t } from "@/lib/i18n/strings";

type Props = {
  /** Display names of the tests that will not be added, in row order. */
  names: string[];
  /** False when no approved result remains (saving would save nothing). */
  canSave: boolean;
  busy?: boolean;
  onSaveApproved: () => void;
  onCancel: () => void;
};

export function NonStandardTestsDialog({ names, canSave, busy = false, onSaveApproved, onCancel }: Props) {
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
        {!canSave && <p className="confirm-dialog__body">{t("nonstandard.only")}</p>}
        <div className="confirm-dialog__actions">
          {canSave && (
            <button ref={firstRef} className="button button--primary" type="button" onClick={onSaveApproved} disabled={busy}>
              {t("nonstandard.saveApproved")}
            </button>
          )}
          <button ref={canSave ? undefined : firstRef} className="button" type="button" onClick={onCancel} disabled={busy}>
            {t("form.cancel")}
          </button>
        </div>
      </div>
    </div>
  );
}

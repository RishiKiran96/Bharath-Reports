// Component-level behavioral tests for the non-standard-test save flows:
// AddReportForm (dialog open / skip / add-anyway / cancel / unconfirmed),
// OcrCard draft save, and TestSelect interaction. Runs under vitest+jsdom
// with the dedicated root config (`npm run test:self-hosted-components`);
// the "@" alias resolves to self-hosted/ there.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent, { type UserEvent } from "@testing-library/user-event";
import { AddReportForm, type ReportPayload } from "@/components/self-hosted/AddReportForm";
import { resolveReportSave } from "@/components/self-hosted/report-save";
import { OcrCard, type OcrDraft } from "@/components/self-hosted/OcrCard";
import { TestSelect } from "@/components/self-hosted/TestSelect";
import { dateIso } from "@/components/self-hosted/format";

const PICK_TESTS_ERROR = "Pick a test from the list for every result before saving.";
const EMPTY_VALUE_ERROR = "Enter a value for every result.";
const DEVICE_UNIT_ERROR = "Enter the unit for each device reading before saving.";

/** Type a name into the row's combobox and pick the catalog suggestion whose
 *  displayed test name is exactly `exactName` (option buttons also carry
 *  aliases, so match on the leading name text, not a bare substring). */
async function pickCatalogTest(
  user: UserEvent,
  comboboxIndex: number,
  query: string,
  exactName: string,
) {
  const combobox = screen.getAllByRole("combobox")[comboboxIndex];
  await user.click(combobox);
  if (query) await user.type(combobox, query);
  const option = screen
    .getAllByRole("button")
    .find((b) => b.textContent.replace(/\s+/g, " ").trim().startsWith(exactName));
  expect(option, `suggestion starting with "${exactName}"`).toBeDefined();
  await user.click(option!);
}

async function renderFormWithStandardAndNonStandard(
  user: UserEvent,
  { nonStandardValue = "" }: { nonStandardValue?: string } = {},
) {
  const onSubmit = vi.fn<(payload: ReportPayload) => void>();
  render(<AddReportForm busy={false} onSubmit={onSubmit} onCancel={vi.fn()} />);
  await pickCatalogTest(user, 0, "Hemoglobin", "Hemoglobin");
  await user.type(screen.getByLabelText("Value for Hemoglobin"), "13.5");
  await user.click(screen.getByRole("button", { name: "Add result row" }));
  const second = screen.getAllByRole("combobox")[0];
  await user.click(second);
  await user.type(second, "Mystery Panel X");
  if (nonStandardValue) {
    await user.type(screen.getByLabelText("Value for Mystery Panel X"), nonStandardValue);
  }
  return onSubmit;
}

describe("AddReportForm non-standard flow", () => {
  it("opens the dialog for an incomplete non-standard row and Skip submits only the standard row", async () => {
    const user = userEvent.setup();
    const onSubmit = await renderFormWithStandardAndNonStandard(user);

    // The non-standard row is red-highlighted with an explanation.
    const input = screen.getAllByRole("combobox")[0];
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input.closest(".field--invalid")).not.toBeNull();
    expect(screen.getByText(/Not in the standard test list/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Save report" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("Mystery Panel X");
    expect(onSubmit).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole("button", { name: "Skip these tests" }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    const payload = onSubmit.mock.calls[0][0];
    expect(payload.results).toHaveLength(1);
    expect(payload.results[0]).toMatchObject({
      testId: "hemoglobin",
      testName: "Hemoglobin",
      value: "13.5",
    });
  });

  it("Add anyway with an empty non-standard value shows an empty-value error and does not submit", async () => {
    const user = userEvent.setup();
    const onSubmit = await renderFormWithStandardAndNonStandard(user);

    await user.click(screen.getByRole("button", { name: "Save report" }));
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: "Add anyway" }));

    expect(await screen.findByText(EMPTY_VALUE_ERROR)).toBeInTheDocument();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("Add anyway submits the non-standard test exactly as written (empty testId)", async () => {
    const user = userEvent.setup();
    const onSubmit = await renderFormWithStandardAndNonStandard(user, { nonStandardValue: "7" });

    await user.click(screen.getByRole("button", { name: "Save report" }));
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: "Add anyway" }));

    expect(onSubmit).toHaveBeenCalledTimes(1);
    const payload = onSubmit.mock.calls[0][0];
    expect(payload.results).toHaveLength(2);
    expect(payload.results[1]).toEqual({ testId: "", testName: "Mystery Panel X", value: "7" });
  });

  it("Cancel on the dialog returns to editing without submitting", async () => {
    const user = userEvent.setup();
    const onSubmit = await renderFormWithStandardAndNonStandard(user);

    await user.click(screen.getByRole("button", { name: "Save report" }));
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));

    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Value for Hemoglobin")).toHaveValue("13.5");
  });

  it("blocks a typed-but-unpicked catalog name (unconfirmed) with no dialog", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn<(payload: ReportPayload) => void>();
    render(<AddReportForm busy={false} onSubmit={onSubmit} onCancel={vi.fn()} />);

    const combobox = screen.getByRole("combobox");
    await user.click(combobox);
    await user.type(combobox, "Hemoglobin");
    await user.type(screen.getByLabelText("Value for Hemoglobin"), "13.5");

    await user.click(screen.getByRole("button", { name: "Save report" }));
    expect(await screen.findByText(PICK_TESTS_ERROR)).toBeInTheDocument();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(onSubmit).not.toHaveBeenCalled();
  });
});

describe("AddReportForm title preview and name length", () => {
  it("mixed standard + non-standard preview equals the saved title 'Hemoglobin + 1 more'", async () => {
    const user = userEvent.setup();
    const onSubmit = await renderFormWithStandardAndNonStandard(user, { nonStandardValue: "7" });

    const preview = screen.getByText(/Will be saved as:/);
    expect(preview).toHaveTextContent("Hemoglobin + 1 more");

    await user.click(screen.getByRole("button", { name: "Save report" }));
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: "Add anyway" }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0][0].results.map((r) => r.testName)).toEqual([
      "Hemoglobin",
      "Mystery Panel X",
    ]);
  });

  it("non-standard-only report renders a preview equal to the saved test name", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn<(payload: ReportPayload) => void>();
    render(<AddReportForm busy={false} onSubmit={onSubmit} onCancel={vi.fn()} />);

    const combobox = screen.getByRole("combobox");
    await user.click(combobox);
    await user.type(combobox, "Mystery Panel X");
    await user.type(screen.getByLabelText("Value for Mystery Panel X"), "7");

    expect(screen.getByText(/Will be saved as:/)).toHaveTextContent("Mystery Panel X");

    await user.click(screen.getByRole("button", { name: "Save report" }));
    const dialog = await screen.findByRole("alertdialog");
    // Only non-standard rows: Add anyway stays available, Skip is disabled
    // (skipping would save nothing).
    expect(within(dialog).getByRole("button", { name: "Skip these tests" })).toBeDisabled();
    await user.click(within(dialog).getByRole("button", { name: "Add anyway" }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0][0].results[0]).toEqual({
      testId: "",
      testName: "Mystery Panel X",
      value: "7",
    });
  });

  it("typing >120 chars into the test name truncates at 120 (add mode) and the payload stays within the cap", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn<(payload: ReportPayload) => void>();
    render(<AddReportForm busy={false} onSubmit={onSubmit} onCancel={vi.fn()} />);

    const combobox = screen.getByRole("combobox");
    await user.click(combobox);
    await user.type(combobox, "Y".repeat(130));
    expect(combobox).toHaveValue("Y".repeat(120));
    await user.type(screen.getByLabelText(`Value for ${"Y".repeat(120)}`), "7");

    await user.click(screen.getByRole("button", { name: "Save report" }));
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: "Add anyway" }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    const name = onSubmit.mock.calls[0][0].results[0].testName;
    expect(name).toHaveLength(120);
  });

  it("typing >120 chars into a new row truncates at 120 (edit mode)", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn<(payload: ReportPayload) => void>();
    render(
      <AddReportForm
        busy={false}
        onSubmit={onSubmit}
        onCancel={vi.fn()}
        initial={{ reportDate: dateIso(0), results: [{ testName: "Hemoglobin", value: "13.5" }] }}
      />,
    );
    await user.click(screen.getByRole("button", { name: "Add result row" }));
    const comboboxes = screen.getAllByRole("combobox");
    const input = comboboxes[comboboxes.length - 1];
    await user.click(input);
    await user.type(input, "Z".repeat(130));
    expect(input).toHaveValue("Z".repeat(120));

    await user.type(screen.getByLabelText(`Value for ${"Z".repeat(120)}`), "9");
    await user.click(screen.getByRole("button", { name: "Save report" }));
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: "Add anyway" }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    const name = onSubmit.mock.calls[0][0].results.at(-1)!.testName;
    expect(name).toHaveLength(120);
  });

  it("the invalid-field input rule wins over the plain .field input rule (specificity and order)", () => {
    const candidates = [
      join(process.cwd(), "self-hosted/app/globals.css"),
      join(process.cwd(), "app/globals.css"),
    ];
    const cssPath = candidates.find((p) => existsSync(p));
    expect(cssPath, `globals.css found under ${process.cwd()}`).toBeDefined();
    const css = readFileSync(cssPath!, "utf8");
    const plain = css.indexOf(".field input {");
    const invalid = css.indexOf(".field.field--invalid input {");
    expect(plain).toBeGreaterThan(-1);
    expect(invalid).toBeGreaterThan(plain);
    expect(css.slice(invalid, invalid + 120)).toContain("color: var(--color-accent)");
  });
});

describe("AddReportForm edit mode non-standard flow", () => {
  const EDIT_INITIAL = {
    reportDate: dateIso(0),
    results: [
      { testName: "Hemoglobin", value: "13.5", unit: "g/dL", referenceRange: "13.5–17.5 (M) / 12.0–15.5 (F)" },
      { testName: "Mystery Panel X", value: "7" },
    ],
  };

  function renderEditForm() {
    const onSubmit = vi.fn<(payload: ReportPayload) => void>();
    render(<AddReportForm busy={false} onSubmit={onSubmit} onCancel={vi.fn()} initial={EDIT_INITIAL} />);
    return onSubmit;
  }

  async function addNewNonStandardRow(user: UserEvent, value?: string) {
    await user.click(screen.getByRole("button", { name: "Add result row" }));
    const comboboxes = screen.getAllByRole("combobox");
    const nameInput = comboboxes[comboboxes.length - 1];
    // user.type sends keystrokes one by one: typing must never flip the row
    // to a catalog pick mid-typing (single-letter aliases like B/P/M match
    // the first character).
    await user.type(nameInput, "Brand New Panel");
    if (value) await user.type(screen.getByLabelText("Value for Brand New Panel"), value);
  }

  /** Type `text` one character at a time, asserting after every keystroke
   *  that the same combobox input is still mounted (not replaced by a
   *  catalog chip) and holds exactly the text typed so far. */
  async function typeCharByChar(user: UserEvent, input: HTMLElement, text: string) {
    let typedSoFar = "";
    for (const ch of text) {
      typedSoFar += ch;
      await user.type(input, ch);
      expect(document.contains(input), `input still mounted after "${typedSoFar}"`).toBe(true);
      expect(input).toHaveValue(typedSoFar);
    }
  }

  it("unchanged stored non-standard row saves without a dialog, with the stored note", async () => {
    const user = userEvent.setup();
    const onSubmit = renderEditForm();

    // The stored row stays red-highlighted, but its note says it is kept as
    // written (no add-anyway decision is promised for it).
    const storedInput = screen.getByRole("combobox");
    expect(storedInput).toHaveValue("Mystery Panel X");
    expect(storedInput).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByText(/Already saved on this report/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Save report" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0][0].results).toHaveLength(2);
    expect(onSubmit.mock.calls[0][0].results[1]).toEqual({
      testId: "",
      testName: "Mystery Panel X",
      value: "7",
    });
  });

  it("edit flow: unchanged stored non-standard row lacking a range stays range-less through the records-page resolution", async () => {
    const user = userEvent.setup();
    const onSubmit = renderEditForm();

    await user.click(screen.getByRole("button", { name: "Save report" }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    const payload = onSubmit.mock.calls[0][0];
    // Records-page resolution, exactly as records-view calls it in edit
    // mode (with the stored report as the unchanged-row source).
    const resolved = resolveReportSave(payload.results, {
      editing: true,
      title: payload.title,
      unchangedStored: (r) =>
        EDIT_INITIAL.results.some(
          (s) =>
            s.testName === r.testName &&
            s.value === r.value &&
            ("unit" in s ? s.unit : undefined) === r.unit &&
            ("referenceRange" in s ? s.referenceRange : undefined) === r.referenceRange,
        ),
    });
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    const stored = resolved.results.find((r) => r.testName === "Mystery Panel X")!;
    // The absent stored range must NOT be rewritten to "-" on save.
    expect("referenceRange" in stored).toBe(false);
    expect(stored).toEqual({ testName: "Mystery Panel X", value: "7" });
  });

  it("newly added non-standard row in edit mode opens the dialog; Cancel keeps editing, Add anyway submits", async () => {
    const user = userEvent.setup();
    const onSubmit = renderEditForm();
    await addNewNonStandardRow(user, "9");

    await user.click(screen.getByRole("button", { name: "Save report" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("Brand New Panel");
    expect(dialog).not.toHaveTextContent("Mystery Panel X");
    expect(onSubmit).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getAllByRole("combobox").at(-1)).toHaveValue("Brand New Panel");

    await user.click(screen.getByRole("button", { name: "Save report" }));
    const again = await screen.findByRole("alertdialog");
    await user.click(within(again).getByRole("button", { name: "Add anyway" }));

    expect(onSubmit).toHaveBeenCalledTimes(1);
    const results = onSubmit.mock.calls[0][0].results;
    expect(results.map((r) => r.testName)).toEqual(["Hemoglobin", "Mystery Panel X", "Brand New Panel"]);
    expect(results[2]).toEqual({ testId: "", testName: "Brand New Panel", value: "9" });
  });

  it("Skip in edit mode drops only the newly added row and keeps the stored non-standard row", async () => {
    const user = userEvent.setup();
    const onSubmit = renderEditForm();
    await addNewNonStandardRow(user);

    await user.click(screen.getByRole("button", { name: "Save report" }));
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: "Skip these tests" }));

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0][0].results.map((r) => r.testName)).toEqual([
      "Hemoglobin",
      "Mystery Panel X",
    ]);
  });

  it("changing a stored row to a different non-standard name opens the confirmation before submit", async () => {
    const user = userEvent.setup();
    const onSubmit = renderEditForm();

    const storedInput = screen.getByRole("combobox");
    await user.clear(storedInput);
    await user.type(storedInput, "Renamed Panel Y");
    // Once changed, the row is pending again: the note promises the decision.
    expect(screen.getByText(/Remove this row, pick a standard test, or save and choose/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Save report" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("Renamed Panel Y");
    expect(onSubmit).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole("button", { name: "Add anyway" }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0][0].results[1]).toEqual({
      testId: "",
      testName: "Renamed Panel Y",
      value: "7",
    });
  });

  // Regression: single-letter catalog aliases (M = Monocytes, P =
  // Phosphorus, ...) must not hijack the first keystroke of a name typed
  // into an edit-mode row into a catalog pick for that one letter.
  it(
    "typing My Panel char-by-char into a new edit-mode row keeps the full typed name and opens the dialog",
    async () => {
      const name = "My Panel";
      const user = userEvent.setup();
      const onSubmit = renderEditForm();
      await user.click(screen.getByRole("button", { name: "Add result row" }));
      const comboboxes = screen.getAllByRole("combobox");
      const input = comboboxes[comboboxes.length - 1];

      await typeCharByChar(user, input, name);

      // Still a free-text combobox holding the full name (no catalog chip
      // hydration mid-typing), red-highlighted as non-standard.
      expect(screen.getAllByRole("combobox")).toContain(input);
      expect(input).toHaveAttribute("aria-invalid", "true");
      expect(input.closest(".field--invalid")).not.toBeNull();
      expect(screen.getByText(/Not in the standard test list/)).toBeInTheDocument();

      await user.type(screen.getByLabelText(`Value for ${name}`), "9");
      await user.click(screen.getByRole("button", { name: "Save report" }));
      const dialog = await screen.findByRole("alertdialog");
      expect(dialog).toHaveTextContent(name);
      expect(onSubmit).not.toHaveBeenCalled();

      await user.click(within(dialog).getByRole("button", { name: "Add anyway" }));
      expect(onSubmit).toHaveBeenCalledTimes(1);
      expect(onSubmit.mock.calls[0][0].results.at(-1)).toEqual({
        testId: "",
        testName: name,
        value: "9",
      });
    },
  );

  it("typing Pulse rate char-by-char does not hijack to the P-alias catalog pick mid-typing", async () => {
    const user = userEvent.setup();
    const onSubmit = renderEditForm();
    await user.click(screen.getByRole("button", { name: "Add result row" }));
    const comboboxes = screen.getAllByRole("combobox");
    const input = comboboxes[comboboxes.length - 1];

    // "P" alone is the Phosphorus alias: the row must stay a free-text
    // combobox through every keystroke and end holding the full text.
    await typeCharByChar(user, input, "Pulse rate");
    expect(screen.getAllByRole("combobox")).toContain(input);
    expect(input).toHaveValue("Pulse rate");
    // "Pulse rate" IS a catalog name, so typed-but-unpicked it is not
    // non-standard (no red highlight) and nothing is backfilled yet.
    expect(input).not.toHaveAttribute("aria-invalid");
    expect(screen.getByLabelText("Unit for Pulse rate")).toHaveValue("");

    // Deliberately accepting the suggestion resolves to Pulse rate
    // (bpm), not to the single-letter Phosphorus alias seen mid-typing.
    const option = screen
      .getAllByRole("button")
      .find((b) => b.textContent.replace(/\s+/g, " ").trim().startsWith("Pulse rate"));
    expect(option, 'suggestion starting with "Pulse rate"').toBeDefined();
    await user.click(option!);
    expect(screen.getByLabelText("Unit for Pulse rate")).toHaveValue("bpm");

    await user.type(screen.getByLabelText("Value for Pulse rate"), "72");
    await user.click(screen.getByRole("button", { name: "Save report" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0][0].results.at(-1)).toMatchObject({
      testId: "pulse_rate",
      testName: "Pulse rate",
      value: "72",
      unit: "bpm",
    });
  });

  it("typing a renamed non-standard name char-by-char into a stored row keeps the full name and opens the dialog", async () => {
    const user = userEvent.setup();
    const onSubmit = renderEditForm();

    const storedInput = screen.getByRole("combobox");
    await user.clear(storedInput);
    await typeCharByChar(user, storedInput, "My Panel");
    expect(screen.getAllByRole("combobox")).toContain(storedInput);

    await user.click(screen.getByRole("button", { name: "Save report" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("My Panel");
    expect(onSubmit).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole("button", { name: "Add anyway" }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0][0].results[1]).toEqual({
      testId: "",
      testName: "My Panel",
      value: "7",
    });
  });

  it("deliberately picking an exact catalog name in edit mode canonicalizes the name and backfills unit/range", async () => {
    const user = userEvent.setup();
    const onSubmit = renderEditForm();
    await user.click(screen.getByRole("button", { name: "Add result row" }));
    const comboboxes = screen.getAllByRole("combobox");
    const input = comboboxes[comboboxes.length - 1];

    await user.click(input);
    await user.type(input, "Potassium");
    // Typing the exact name alone does not pick it or backfill anything.
    expect(screen.getAllByRole("combobox")).toContain(input);
    expect(screen.getByLabelText("Unit for Potassium")).toHaveValue("");
    expect(screen.getByLabelText("Reference range for Potassium")).toHaveValue("");

    const option = screen
      .getAllByRole("button")
      .find((b) => b.textContent.replace(/\s+/g, " ").trim().startsWith("Potassium"));
    expect(option, 'suggestion starting with "Potassium"').toBeDefined();
    await user.click(option!);

    // The deliberate pick backfills unit + reference range (pickTest).
    expect(screen.getByLabelText("Unit for Potassium")).toHaveValue("mmol/L");
    expect(screen.getByLabelText("Reference range for Potassium")).toHaveValue("3.5–5.0");

    await user.type(screen.getByLabelText("Value for Potassium"), "4.1");
    await user.click(screen.getByRole("button", { name: "Save report" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0][0].results.at(-1)).toEqual({
      testId: "potassium",
      testName: "Potassium",
      value: "4.1",
      unit: "mmol/L",
      referenceRange: "3.5–5.0",
    });
  });
});

describe("OcrCard draft save flow", () => {
  const pdfFile = () =>
    new File([`%PDF-1.4\n${"x".repeat(11000)}`], "report.pdf", { type: "application/pdf" });

  async function renderDraft(
    user: UserEvent,
    onSave: (d: OcrDraft) => Promise<void>,
    reportOverrides: { title?: string; results?: Array<{ testName: string; value: string; unit: string | null; referenceRange: string | null }> } = {},
  ) {
    const extract = vi.fn(async () => ({
      rejected: false,
      report: {
        title: reportOverrides.title ?? "Lab report",
        reportDate: dateIso(0),
        labName: null,
        results: reportOverrides.results ?? [
          { testName: "Hemoglobin", value: "13.5", unit: "g/dL", referenceRange: "13.5–17.5" },
          { testName: "Mystery Panel X", value: "7", unit: null, referenceRange: null },
        ],
      },
    }));
    const { container } = render(<OcrCard extract={extract} onSave={onSave} />);
    await user.click(screen.getByRole("button", { name: /Add your reports/ }));
    const input = container.querySelector<HTMLInputElement>('input[accept=".pdf,application/pdf"]');
    expect(input).not.toBeNull();
    await user.upload(input!, pdfFile());
    await user.click(screen.getByRole("button", { name: "Read photo or PDF" }));
    await screen.findByLabelText("Value for Mystery Panel X");
    return { extract };
  }

  it("Skip saves only the standard rows of the draft", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn<(d: OcrDraft) => Promise<void>>(async () => undefined);
    await renderDraft(user, onSave);

    await pickCatalogTest(user, 0, "", "Hemoglobin");
    await user.click(screen.getByRole("button", { name: "Save report" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("Mystery Panel X");
    expect(onSave).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole("button", { name: "Skip these tests" }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    const draft = onSave.mock.calls[0][0];
    expect(draft.results).toHaveLength(1);
    expect(draft.results[0]).toMatchObject({ testId: "hemoglobin", testName: "Hemoglobin" });
  });

  it("Add anyway validates the non-standard value before saving", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn<(d: OcrDraft) => Promise<void>>(async () => undefined);
    await renderDraft(user, onSave);

    await pickCatalogTest(user, 0, "", "Hemoglobin");
    await user.clear(screen.getByLabelText("Value for Mystery Panel X"));
    await user.click(screen.getByRole("button", { name: "Save report" }));
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: "Add anyway" }));

    expect(await screen.findByText(EMPTY_VALUE_ERROR)).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
  });

  it("Add anyway saves all valid rows including the non-standard one as written", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn<(d: OcrDraft) => Promise<void>>(async () => undefined);
    await renderDraft(user, onSave);

    await pickCatalogTest(user, 0, "", "Hemoglobin");
    await user.click(screen.getByRole("button", { name: "Save report" }));
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: "Add anyway" }));

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    const draft = onSave.mock.calls[0][0];
    expect(draft.results).toHaveLength(2);
    expect(draft.results[1]).toMatchObject({ testId: "", testName: "Mystery Panel X", value: "7" });
  });

  it("all-non-standard draft: Add anyway persists the row as written; Skip is disabled", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn<(d: OcrDraft) => Promise<void>>(async () => undefined);
    await renderDraft(user, onSave, {
      results: [{ testName: "Mystery Panel X", value: "7", unit: null, referenceRange: null }],
    });

    await user.click(screen.getByRole("button", { name: "Save report" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByRole("button", { name: "Skip these tests" })).toBeDisabled();
    await user.click(within(dialog).getByRole("button", { name: "Add anyway" }));

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0][0].results).toEqual([
      { testId: "", testName: "Mystery Panel X", value: "7" },
    ]);
    // And the records-page boundary accepts that explicitly confirmed row.
    const resolved = resolveReportSave(onSave.mock.calls[0][0].results, { allowNonStandard: true });
    expect(resolved.ok).toBe(true);
  });

  it("Add anyway on a device draft validates the non-standard row's unit", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn<(d: OcrDraft) => Promise<void>>(async () => undefined);
    await renderDraft(user, onSave, {
      title: "Blood glucose reading",
      results: [{ testName: "Mystery Panel X", value: "7", unit: null, referenceRange: null }],
    });

    await user.click(screen.getByRole("button", { name: "Save report" }));
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: "Add anyway" }));

    expect(await screen.findByText(DEVICE_UNIT_ERROR)).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
  });

  it("keeps exact-catalog OCR names blocked until deliberately picked", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn<(d: OcrDraft) => Promise<void>>(async () => undefined);
    await renderDraft(user, onSave);

    await user.click(screen.getByRole("button", { name: "Save report" }));
    expect(await screen.findByText(PICK_TESTS_ERROR)).toBeInTheDocument();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(onSave).not.toHaveBeenCalled();
  });
});

describe("TestSelect interaction", () => {
  it("fires onQueryChange on typing and on clear", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const onQueryChange = vi.fn();
    const { rerender } = render(
      <TestSelect value="" onChange={onChange} onQueryChange={onQueryChange} clearAria="Clear selection" />,
    );

    const input = screen.getByRole("combobox");
    await user.type(input, "Mystery");
    expect(onQueryChange).toHaveBeenLastCalledWith("Mystery");

    rerender(
      <TestSelect value="hemoglobin" onChange={onChange} onQueryChange={onQueryChange} clearAria="Clear selection" />,
    );
    await user.click(screen.getByRole("button", { name: "Clear selection" }));
    expect(onChange).toHaveBeenCalledWith(null);
    expect(onQueryChange).toHaveBeenLastCalledWith("");
  });

  it("invalid state sets aria-invalid and the red field class; valid state does not", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<TestSelect value="" onChange={vi.fn()} invalid />);
    const invalidInput = screen.getByRole("combobox");
    await user.click(invalidInput);
    expect(invalidInput).toHaveAttribute("aria-invalid", "true");
    expect(invalidInput.closest(".field")).toHaveClass("field--invalid");

    rerender(<TestSelect value="" onChange={vi.fn()} />);
    const validInput = screen.getByRole("combobox");
    expect(validInput).not.toHaveAttribute("aria-invalid");
    expect(validInput.closest(".field")).not.toHaveClass("field--invalid");
  });
});

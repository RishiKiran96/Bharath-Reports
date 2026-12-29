// Component-level behavioral tests for the non-standard-test save flows:
// AddReportForm (dialog open / skip / add-anyway / cancel / unconfirmed),
// OcrCard draft save, and TestSelect interaction. Runs under vitest+jsdom
// with the dedicated root config (`npm run test:self-hosted-components`);
// the "@" alias resolves to self-hosted/ there.
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent, { type UserEvent } from "@testing-library/user-event";
import { AddReportForm, type ReportPayload } from "@/components/self-hosted/AddReportForm";
import { OcrCard, type OcrDraft } from "@/components/self-hosted/OcrCard";
import { TestSelect } from "@/components/self-hosted/TestSelect";
import { dateIso } from "@/components/self-hosted/format";

const PICK_TESTS_ERROR = "Pick a test from the list for every result before saving.";
const EMPTY_VALUE_ERROR = "Enter a value for every result.";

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
    const names = screen.getAllByLabelText("Original test name");
    const nameInput = names[names.length - 1];
    // Set the full name in one change (like a paste): in edit mode the plain
    // name input flips the row to a catalog pick as soon as the typed text
    // exactly matches a name/alias, so char-by-char typing can derail.
    fireEvent.change(nameInput, { target: { value: "Brand New Panel" } });
    if (value) await user.type(screen.getByLabelText("Value for Brand New Panel"), value);
  }

  it("unchanged stored non-standard row saves without a dialog, with the stored note", async () => {
    const user = userEvent.setup();
    const onSubmit = renderEditForm();

    // The stored row stays red-highlighted, but its note says it is kept as
    // written (no add-anyway decision is promised for it).
    const storedInput = screen.getByLabelText("Original test name");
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
    expect(screen.getAllByLabelText("Original test name").at(-1)).toHaveValue("Brand New Panel");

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

    const storedInput = screen.getByLabelText("Original test name");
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
});

describe("OcrCard draft save flow", () => {
  const pdfFile = () =>
    new File([`%PDF-1.4\n${"x".repeat(11000)}`], "report.pdf", { type: "application/pdf" });

  async function renderDraft(user: UserEvent, onSave: (d: OcrDraft) => Promise<void>) {
    const extract = vi.fn(async () => ({
      rejected: false,
      report: {
        title: "Lab report",
        reportDate: dateIso(0),
        labName: null,
        results: [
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

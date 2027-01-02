// Component-level behavioral tests for the non-standard-test save flows:
// AddReportForm (dialog open / skip / add-anyway / cancel / unconfirmed),
// OcrCard draft save, and TestSelect interaction. Runs under vitest+jsdom
// with the dedicated root config (`npm run test:self-hosted-components`);
// the "@" alias resolves to self-hosted/ there.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent, { type UserEvent } from "@testing-library/user-event";
import { AddReportForm, type ReportPayload } from "@/components/self-hosted/AddReportForm";
import { OcrCard, type OcrDraft } from "@/components/self-hosted/OcrCard";
import { TestSelect } from "@/components/self-hosted/TestSelect";
import { dateIso } from "@/components/self-hosted/format";
import type { OcrExtractResponse } from "@/lib/api/client";

// jsdom has no URL.createObjectURL; OcrCard makes a preview URL per photo.
// Give images a stub and restore real (absent) behaviour after each test.
beforeEach(() => {
  Object.defineProperty(URL, "createObjectURL", {
    configurable: true,
    writable: true,
    value: () => "blob:fake-preview",
  });
  Object.defineProperty(URL, "revokeObjectURL", {
    configurable: true,
    writable: true,
    value: () => undefined,
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  delete (URL as unknown as Record<string, unknown>).createObjectURL;
  delete (URL as unknown as Record<string, unknown>).revokeObjectURL;
});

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
    // Selecting a file starts processing immediately — no extra tap.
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

  it("auto-starts processing on file selection and shows uploading/reading status with no manual Read button", async () => {
    const user = userEvent.setup();
    let resolveExtract!: (value: OcrExtractResponse) => void;
    const extract = vi.fn(
      () =>
        new Promise<OcrExtractResponse>((resolve) => {
          resolveExtract = resolve;
        }),
    );
    const onSave = vi.fn<(d: OcrDraft) => Promise<void>>(async () => undefined);
    const { container } = render(<OcrCard extract={extract} onSave={onSave} />);
    await user.click(screen.getByRole("button", { name: /Add your reports/ }));
    const input = container.querySelector<HTMLInputElement>('input[accept=".pdf,application/pdf"]');
    expect(input).not.toBeNull();
    await user.upload(input!, pdfFile());

    // No second tap needed and no manual Read action is offered.
    expect(screen.queryByRole("button", { name: "Read photo or PDF" })).toBeNull();
    // Processing has already started: the extraction request is in flight.
    await waitFor(() => expect(extract).toHaveBeenCalledTimes(1));
    expect(await screen.findByText("Reading…")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Stop" })).toBeInTheDocument();

    resolveExtract({
      rejected: false,
      report: {
        title: "Lab report",
        reportDate: dateIso(0),
        labName: null,
        results: [{ testName: "Hemoglobin", value: "13.5", unit: "g/dL", referenceRange: "13.5–17.5" }],
      },
    });
    expect(await screen.findByLabelText("Value for Hemoglobin")).toBeInTheDocument();
    expect(await screen.findByText("Ready to review")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText("Uploading…")).toBeNull());
  });

  it("auto-starts from the photo input too (images, not only PDFs)", async () => {
    // jsdom cannot decode images or rasterise canvas; stub only that browser
    // step (FileReader -> Image -> downscale) so the real auto-start,
    // status, and extract wiring run for the image path.
    const realImage = window.Image;
    const FakeImage = class {
      width = 640;
      height = 480;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      private _src = "";
      set src(_v: string) {
        queueMicrotask(() => this.onload?.());
      }
      get src() {
        return this._src;
      }
    };
    Object.defineProperty(window, "Image", { configurable: true, writable: true, value: FakeImage });
    const realCreate = document.createElement.bind(document);
    const createEl = vi.spyOn(document, "createElement").mockImplementation(((tag: string) => {
      if (tag === "canvas") {
        const el = realCreate(tag) as HTMLCanvasElement;
        el.getContext = () => ({ drawImage: () => undefined }) as unknown as CanvasRenderingContext2D;
        el.toDataURL = () => `data:image/jpeg;base64,${btoa("x".repeat(20000))}`;
        return el;
      }
      return realCreate(tag);
    }) as typeof document.createElement);
    try {
    const user = userEvent.setup();
    let resolveExtract!: (value: OcrExtractResponse) => void;
    const extract = vi.fn(
      () =>
        new Promise<OcrExtractResponse>((resolve) => {
          resolveExtract = resolve;
        }),
    );
    const onSave = vi.fn<(d: OcrDraft) => Promise<void>>(async () => undefined);
    const { container } = render(<OcrCard extract={extract} onSave={onSave} />);
    await user.click(screen.getByRole("button", { name: /Add your reports/ }));
    const input = container.querySelector<HTMLInputElement>('input[accept="image/*"]:not([capture])');
    expect(input).not.toBeNull();
    const photo = new File(["fake-png-bytes"], "lab-report.png", { type: "image/png" });
    await user.upload(input!, photo);

    // Preparation is near-instant with the stubs above, so Uploading… may
    // already have flipped to Reading… by the next assertion. What must
    // hold either way: no manual Read tap is offered, and the file moves
    // (via Uploading…) into Reading… and then to Ready to review below.
    await waitFor(() => expect(extract).toHaveBeenCalledTimes(1));
    expect(await screen.findByText("Reading…")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Read photo or PDF" })).toBeNull();

    resolveExtract({
      rejected: false,
      report: {
        title: "Lab report",
        reportDate: dateIso(0),
        labName: null,
        results: [{ testName: "Hemoglobin", value: "13.5", unit: "g/dL", referenceRange: "13.5–17.5" }],
      },
    });
    expect(await screen.findByLabelText("Value for Hemoglobin")).toBeInTheDocument();
    expect(await screen.findByText("Ready to review")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryAllByText("Uploading…")).toHaveLength(0));
    } finally {
      Object.defineProperty(window, "Image", { configurable: true, writable: true, value: realImage });
      createEl.mockRestore();
    }
  });

  it("shows Uploading… while a selected file is being prepared", async () => {
    const user = userEvent.setup();
    let resolveSlice!: (value: ArrayBuffer) => void;
    const pdf = pdfFile();
    // Hold the in-browser preparation step (magic-byte check reads a slice)
    // so the Uploading status is observable; release it to finish normally.
    vi.spyOn(pdf, "slice").mockImplementation(
      () =>
        ({
          arrayBuffer: () =>
            new Promise<ArrayBuffer>((resolve) => { resolveSlice = resolve; }),
        }) as unknown as Blob,
    );
    const extract = vi.fn(async () => ({
      rejected: false,
      report: {
        title: "Lab report",
        reportDate: dateIso(0),
        labName: null,
        results: [{ testName: "Hemoglobin", value: "13.5", unit: "g/dL", referenceRange: "13.5–17.5" }],
      },
    }));
    const onSave = vi.fn<(d: OcrDraft) => Promise<void>>(async () => undefined);
    const { container } = render(<OcrCard extract={extract} onSave={onSave} />);
    await user.click(screen.getByRole("button", { name: /Add your reports/ }));
    const input = container.querySelector<HTMLInputElement>('input[accept=".pdf,application/pdf"]');
    expect(input).not.toBeNull();
    await user.upload(input!, pdf);
    expect(await screen.findAllByText("Uploading…")).not.toHaveLength(0);
    resolveSlice(new TextEncoder().encode("%PDF-1.4").buffer);
    expect(await screen.findByLabelText("Value for Hemoglobin")).toBeInTheDocument();
  });

  it("returns a stopped file to Waiting with Retry instead of stranding it in Uploading", async () => {
    const user = userEvent.setup();
    const extract = vi.fn(
      (_imageBase64: string, _mimeType: string, signal?: AbortSignal) =>
        new Promise<OcrExtractResponse>((_resolve, reject) => {
          signal?.addEventListener("abort", () =>
            reject(new DOMException("Aborted", "AbortError")),
          );
        }),
    );
    const onSave = vi.fn<(d: OcrDraft) => Promise<void>>(async () => undefined);
    const { container } = render(<OcrCard extract={extract} onSave={onSave} />);
    await user.click(screen.getByRole("button", { name: /Add your reports/ }));
    const input = container.querySelector<HTMLInputElement>('input[accept=".pdf,application/pdf"]');
    expect(input).not.toBeNull();
    await user.upload(input!, pdfFile());
    await waitFor(() => expect(extract).toHaveBeenCalledTimes(1));
    await user.click(screen.getByRole("button", { name: "Stop" }));
    expect(await screen.findByText("Waiting")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Retry reading report\.pdf/i })).toBeInTheDocument();
    expect(screen.queryByText("Uploading…")).toBeNull();
    // A stopped run writes no draft.
    expect(screen.queryByText("Review report")).toBeNull();
    expect(screen.queryByLabelText("Value for Hemoglobin")).toBeNull();
  });

  it("stopped batch: queued-behind files also return to Waiting with Retry (regression)", async () => {
    const user = userEvent.setup();
    const extract = vi.fn(
      (_imageBase64: string, _mimeType: string, signal?: AbortSignal) =>
        new Promise<OcrExtractResponse>((_resolve, reject) => {
          signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
        }),
    );
    const onSave = vi.fn<(d: OcrDraft) => Promise<void>>(async () => undefined);
    const { container } = render(<OcrCard extract={extract} onSave={onSave} />);
    await user.click(screen.getByRole("button", { name: /Add your reports/ }));
    const input = container.querySelector<HTMLInputElement>('input[accept=".pdf,application/pdf"]');
    await user.upload(input!, [pdfFile(), pdfFile()]);
    await waitFor(() => expect(extract).toHaveBeenCalledTimes(1));
    // Only the active file is uploading/reading; the one behind it waits.
    expect(screen.queryAllByText("Uploading…")).toHaveLength(0);
    expect(await screen.findAllByText("Waiting")).toHaveLength(1);
    expect(screen.getByText("Reading…")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Stop" }));
    expect(await screen.findAllByText("Waiting")).toHaveLength(2);
    expect(screen.getAllByRole("button", { name: /Retry reading/i })).toHaveLength(2);
  });

  it("stop during preparation still returns to Waiting (abort-tolerant extract harness)", async () => {
    // Real extract: fetch with an aborted signal rejects AbortError even when
    // the abort lands while the file is being prepared. Model that by a
    // deferred slice that never settles in our favour: pressing Stop aborts
    // the signal; once slice settles we assert no draft and status Waiting.
    const user = userEvent.setup();
    let resolveSlice!: (v: ArrayBuffer) => void;
    const pdf = pdfFile();
    vi.spyOn(pdf, "slice").mockImplementation(() => ({ arrayBuffer: () => new Promise<ArrayBuffer>((r) => { resolveSlice = r; }) }) as unknown as Blob);
    const extract = vi.fn(async (_b: string, _m: string, signal?: AbortSignal) => {
      if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
      return { rejected: false, report: { title: "X", reportDate: dateIso(0), labName: null, results: [{ testName: "Hemoglobin", value: "1", unit: "g/dL", referenceRange: "1" }] } };
    });
    const onSave = vi.fn<(d: OcrDraft) => Promise<void>>(async () => undefined);
    const { container } = render(<OcrCard extract={extract} onSave={onSave} />);
    await user.click(screen.getByRole("button", { name: /Add your reports/ }));
    const input = container.querySelector<HTMLInputElement>('input[accept=".pdf,application/pdf"]');
    await user.upload(input!, pdf);
    expect(await screen.findAllByText("Uploading…")).not.toHaveLength(0);
    await user.click(screen.getByRole("button", { name: "Stop" }));
    resolveSlice(new TextEncoder().encode("%PDF-1.4").buffer);
    // Whether preparation honours abort or the finally-reset does, the file
    // must not stay on Uploading… (it would spin forever with no Retry).
    expect(await screen.findByText("Waiting")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Retry reading report\.pdf/i })).toBeInTheDocument();
    // Abort during in-browser preparation must never reach extraction.
    expect(extract).not.toHaveBeenCalled();
    expect(screen.queryByText("Review report")).toBeNull();
  });

  it("Stop during preparation takes effect promptly, without waiting for the read to settle", async () => {
    // Regression: preparation reads (slice/base64/image decode) ignore the
    // AbortSignal, so Stop used to have no effect until the parked read
    // settled — the file spun on Uploading… with inputs disabled and no
    // Retry. The slice here NEVER settles; Waiting must still appear.
    const user = userEvent.setup();
    const pdf = pdfFile();
    vi.spyOn(pdf, "slice").mockImplementation(
      () => ({ arrayBuffer: () => new Promise<ArrayBuffer>(() => undefined) }) as unknown as Blob,
    );
    const extract = vi.fn(async () => ({
      rejected: false,
      report: {
        title: "Lab report",
        reportDate: dateIso(0),
        labName: null,
        results: [{ testName: "Hemoglobin", value: "13.5", unit: "g/dL", referenceRange: "13.5–17.5" }],
      },
    }));
    const onSave = vi.fn<(d: OcrDraft) => Promise<void>>(async () => undefined);
    const { container } = render(<OcrCard extract={extract} onSave={onSave} />);
    await user.click(screen.getByRole("button", { name: /Add your reports/ }));
    const input = container.querySelector<HTMLInputElement>('input[accept=".pdf,application/pdf"]');
    expect(input).not.toBeNull();
    await user.upload(input!, pdf);
    expect(await screen.findAllByText("Uploading…")).not.toHaveLength(0);
    await user.click(screen.getByRole("button", { name: "Stop" }));
    expect(await screen.findByText("Waiting")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Retry reading report\.pdf/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Stop" })).toBeNull();
    expect(extract).not.toHaveBeenCalled();
    expect(screen.queryByLabelText("Value for Hemoglobin")).toBeNull();
  });

  it("Stop during the PDF body read takes effect promptly, and Retry then completes", async () => {
    // The body read (file.arrayBuffer) runs AFTER the magic-byte slice test
    // above, so parking the slice does not cover this arm of the race: a
    // Stop here must still return to Waiting without waiting for the read.
    const user = userEvent.setup();
    const pdf = pdfFile();
    let firstRead = true;
    vi.spyOn(pdf, "arrayBuffer").mockImplementation(() => {
      if (firstRead) {
        firstRead = false;
        return Promise.withResolvers<ArrayBuffer>().promise;
      }
      return Promise.resolve(new TextEncoder().encode(`%PDF-1.4\n${"x".repeat(11000)}`).buffer);
    });
    const extract = vi.fn(async () => ({
      rejected: false,
      report: {
        title: "Lab report",
        reportDate: dateIso(0),
        labName: null,
        results: [{ testName: "Hemoglobin", value: "13.5", unit: "g/dL", referenceRange: "13.5–17.5" }],
      },
    }));
    const onSave = vi.fn<(d: OcrDraft) => Promise<void>>(async () => undefined);
    const { container } = render(<OcrCard extract={extract} onSave={onSave} />);
    await user.click(screen.getByRole("button", { name: /Add your reports/ }));
    const input = container.querySelector<HTMLInputElement>('input[accept=".pdf,application/pdf"]');
    expect(input).not.toBeNull();
    await user.upload(input!, pdf);
    expect(await screen.findAllByText("Uploading…")).not.toHaveLength(0);
    await user.click(screen.getByRole("button", { name: "Stop" }));
    expect(await screen.findByText("Waiting")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Stop" })).toBeNull();
    expect(extract).not.toHaveBeenCalled();
    // The same in-memory file is still held, so Retry completes the read.
    await user.click(screen.getByRole("button", { name: /Retry reading report\.pdf/i }));
    expect(await screen.findByLabelText("Value for Hemoglobin")).toBeInTheDocument();
    expect(extract).toHaveBeenCalledTimes(1);
  });

  it("Stop during image decode takes effect promptly, without waiting for the image to load", async () => {
    // Image preparation (FileReader -> Image decode) ignores the signal
    // just like the PDF reads; an Image that never fires onload must not
    // strand the item on Uploading… after Stop.
    const realImage = window.Image;
    const FakeImage = class {
      width = 640;
      height = 480;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      private _src = "";
      set src(_v: string) {
        // Never fires onload/onerror: decode stays parked.
      }
      get src() {
        return this._src;
      }
    };
    Object.defineProperty(window, "Image", { configurable: true, writable: true, value: FakeImage });
    try {
      const user = userEvent.setup();
      const extract = vi.fn(async () => ({
        rejected: false,
        report: {
          title: "Lab report",
          reportDate: dateIso(0),
          labName: null,
          results: [{ testName: "Hemoglobin", value: "13.5", unit: "g/dL", referenceRange: "13.5–17.5" }],
        },
      }));
      const onSave = vi.fn<(d: OcrDraft) => Promise<void>>(async () => undefined);
      const { container } = render(<OcrCard extract={extract} onSave={onSave} />);
      await user.click(screen.getByRole("button", { name: /Add your reports/ }));
      const input = container.querySelector<HTMLInputElement>('input[accept="image/*"]:not([capture])');
      expect(input).not.toBeNull();
      await user.upload(input!, new File(["fake-png-bytes"], "lab-report.png", { type: "image/png" }));
      expect(await screen.findAllByText("Uploading…")).not.toHaveLength(0);
      await user.click(screen.getByRole("button", { name: "Stop" }));
      expect(await screen.findByText("Waiting")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Stop" })).toBeNull();
      expect(extract).not.toHaveBeenCalled();
      expect(screen.queryByLabelText("Value for Hemoglobin")).toBeNull();
    } finally {
      Object.defineProperty(window, "Image", { configurable: true, writable: true, value: realImage });
    }
  });

  it("extract that ignores the signal and rejects after Stop stays Waiting with Retry", async () => {
    const user = userEvent.setup();
    const parked = Promise.withResolvers<OcrExtractResponse>();
    const extract = vi.fn(() => parked.promise);
    const onSave = vi.fn<(d: OcrDraft) => Promise<void>>(async () => undefined);
    const { container } = render(<OcrCard extract={extract} onSave={onSave} />);
    await user.click(screen.getByRole("button", { name: /Add your reports/ }));
    const input = container.querySelector<HTMLInputElement>('input[accept=".pdf,application/pdf"]');
    expect(input).not.toBeNull();
    await user.upload(input!, pdfFile());
    await waitFor(() => expect(extract).toHaveBeenCalledTimes(1));
    await user.click(screen.getByRole("button", { name: "Stop" }));
    expect(await screen.findByText("Waiting")).toBeInTheDocument();
    parked.reject(new Error("late failure"));
    await waitFor(() => expect(screen.queryByText("Reading…")).toBeNull());
    // The late rejection must not surface as a failure or lose the Retry.
    expect(screen.queryByText("Failed")).toBeNull();
    expect(screen.queryByLabelText("Value for Hemoglobin")).toBeNull();
    expect(screen.getByText("Waiting")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Retry reading report\.pdf/i })).toBeInTheDocument();
  });

  it("extract that ignores the signal and resolves after Stop writes no draft and returns to Waiting", async () => {
    const user = userEvent.setup();
    let resolveExtract!: (value: OcrExtractResponse) => void;
    const extract = vi.fn(
      () =>
        new Promise<OcrExtractResponse>((resolve) => {
          resolveExtract = resolve;
        }),
    );
    const onSave = vi.fn<(d: OcrDraft) => Promise<void>>(async () => undefined);
    const { container } = render(<OcrCard extract={extract} onSave={onSave} />);
    await user.click(screen.getByRole("button", { name: /Add your reports/ }));
    const input = container.querySelector<HTMLInputElement>('input[accept=".pdf,application/pdf"]');
    expect(input).not.toBeNull();
    await user.upload(input!, pdfFile());
    await waitFor(() => expect(extract).toHaveBeenCalledTimes(1));
    await user.click(screen.getByRole("button", { name: "Stop" }));
    // Stop alone is enough: the file is Waiting with Retry even though the
    // in-flight extract has not settled (and would ignore the signal).
    expect(await screen.findByText("Waiting")).toBeInTheDocument();
    resolveExtract({
      rejected: false,
      report: {
        title: "Lab report",
        reportDate: dateIso(0),
        labName: null,
        results: [{ testName: "Hemoglobin", value: "13.5", unit: "g/dL", referenceRange: "13.5–17.5" }],
      },
    });
    // The late resolution must not create a draft or flip the item back.
    await waitFor(() => expect(screen.queryByText("Reading…")).toBeNull());
    expect(screen.queryByLabelText("Value for Hemoglobin")).toBeNull();
    expect(screen.getByText("Waiting")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Retry reading report\.pdf/i })).toBeInTheDocument();
  });

  it("starting a new run after Stop leaves the stopped item Waiting with Retry (not spinning)", async () => {
    const user = userEvent.setup();
    const parked: Array<{ resolve: (v: OcrExtractResponse) => void; signal?: AbortSignal }> = [];
    const extract = vi.fn(
      (_b: string, _m: string, signal?: AbortSignal) =>
        new Promise<OcrExtractResponse>((resolve, reject) => {
          parked.push({ resolve, signal });
          signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
        }),
    );
    const onSave = vi.fn<(d: OcrDraft) => Promise<void>>(async () => undefined);
    const { container } = render(<OcrCard extract={extract} onSave={onSave} />);
    await user.click(screen.getByRole("button", { name: /Add your reports/ }));
    const input = container.querySelector<HTMLInputElement>('input[accept=".pdf,application/pdf"]');
    expect(input).not.toBeNull();
    const first = new File([`%PDF-1.4\n${"x".repeat(11000)}`], "first.pdf", { type: "application/pdf" });
    const second = new File([`%PDF-1.4\n${"y".repeat(11000)}`], "second.pdf", { type: "application/pdf" });
    await user.upload(input!, first);
    await waitFor(() => expect(extract).toHaveBeenCalledTimes(1));
    expect(screen.getByText("Reading…")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Stop" }));
    expect(await screen.findByText("Waiting")).toBeInTheDocument();
    // A fresh selection auto-starts a new run; the stopped first item must
    // stay Waiting with Retry and never return to spinning. (Selecting a
    // file closes the menu, so re-open it and re-query the input.)
    await user.click(screen.getByRole("button", { name: /Add your reports/ }));
    const input2 = container.querySelector<HTMLInputElement>('input[accept=".pdf,application/pdf"]');
    expect(input2).not.toBeNull();
    await user.upload(input2!, second);
    await waitFor(() => expect(extract).toHaveBeenCalledTimes(2));
    expect(await screen.findAllByText("Waiting")).toHaveLength(1);
    // While the new run is in flight, Retry buttons are held back.
    expect(screen.queryByRole("button", { name: /Retry reading first\.pdf/i })).toBeNull();
    parked[1].resolve({
      rejected: false,
      report: {
        title: "Lab report",
        reportDate: dateIso(0),
        labName: null,
        results: [{ testName: "Hemoglobin", value: "13.5", unit: "g/dL", referenceRange: "13.5–17.5" }],
      },
    });
    expect(await screen.findByLabelText("Value for Hemoglobin")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Retry reading first\.pdf/i })).toBeInTheDocument();
  });

  it("retrying one stopped file does not strand another file left reading", async () => {
    const user = userEvent.setup();
    const parked: Array<{ resolve: (v: OcrExtractResponse) => void; signal?: AbortSignal }> = [];
    const extract = vi.fn(
      (_b: string, _m: string, signal?: AbortSignal) =>
        new Promise<OcrExtractResponse>((resolve, reject) => {
          parked.push({ resolve, signal });
          signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
        }),
    );
    const onSave = vi.fn<(d: OcrDraft) => Promise<void>>(async () => undefined);
    const { container } = render(<OcrCard extract={extract} onSave={onSave} />);
    await user.click(screen.getByRole("button", { name: /Add your reports/ }));
    const input = container.querySelector<HTMLInputElement>('input[accept=".pdf,application/pdf"]');
    await user.upload(input!, [pdfFile(), pdfFile()]);
    await waitFor(() => expect(extract).toHaveBeenCalledTimes(1));
    await user.click(screen.getByRole("button", { name: "Stop" }));
    expect(await screen.findAllByText("Waiting")).toHaveLength(2);
    // Retry only the first file; the second must remain Waiting with its
    // own Retry once the retry run finishes.
    const [retryFirst] = screen.getAllByRole("button", { name: /Retry reading report\.pdf/i });
    await user.click(retryFirst);
    await waitFor(() => expect(extract).toHaveBeenCalledTimes(2));
    parked[1].resolve({
      rejected: false,
      report: {
        title: "Lab report",
        reportDate: dateIso(0),
        labName: null,
        results: [{ testName: "Hemoglobin", value: "13.5", unit: "g/dL", referenceRange: "13.5–17.5" }],
      },
    });
    expect(await screen.findByLabelText("Value for Hemoglobin")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryAllByText("Reading…")).toHaveLength(0));
    expect(screen.getByRole("button", { name: /Retry reading report\.pdf/i })).toBeInTheDocument();
  });

  it("a superseded run finishing late does not reset the superseding run's file", async () => {
    // Real extract honours the signal, but preparation (slice/base64) does
    // not: a run superseded mid-preparation only unwinds when its await
    // settles — possibly after a superseding run has claimed the queue
    // item (same id, e.g. a Retry) and is already Reading…. The stale
    // run's finally must not flip the live item back to Waiting. The
    // supersede is driven by re-selecting the same file while the first
    // preparation is still parked, then tracking the SECOND (live) item.
    const user = userEvent.setup();
    let resolveFirstSlice!: (v: ArrayBuffer) => void;
    const pdf = pdfFile();
    let sliceCalls = 0;
    vi.spyOn(pdf, "slice").mockImplementation(() => {
      sliceCalls += 1;
      const call = sliceCalls;
      return {
        arrayBuffer: () =>
          new Promise<ArrayBuffer>((r) => {
            // Only the FIRST preparation parks; every later one (the
            // superseding run's) settles immediately.
            if (call === 1) resolveFirstSlice = r;
            else r(new TextEncoder().encode("%PDF-1.4\nxxxx").buffer);
          }),
      } as unknown as Blob;
    });
    const parked: Array<{ resolve: (v: OcrExtractResponse) => void; signal?: AbortSignal }> = [];
    const extract = vi.fn(
      (_b: string, _m: string, signal?: AbortSignal) =>
        new Promise<OcrExtractResponse>((resolve, reject) => {
          parked.push({ resolve, signal });
          signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
        }),
    );
    const onSave = vi.fn<(d: OcrDraft) => Promise<void>>(async () => undefined);
    const { container } = render(<OcrCard extract={extract} onSave={onSave} />);
    await user.click(screen.getByRole("button", { name: /Add your reports/ }));
    const input = container.querySelector<HTMLInputElement>('input[accept=".pdf,application/pdf"]');
    expect(input).not.toBeNull();
    await user.upload(input!, pdf);
    expect(await screen.findAllByText("Uploading…")).not.toHaveLength(0);
    // Stop aborts the run, but its preparation is still parked, so the
    // item stays Uploading… and its run has not unwound. Supersede it
    // while that preparation is still in flight: the new run claims the
    // (new) item first, and only afterwards does the superseded run
    // unwind. (The Retry button is hidden while processing, so drive
    // the supersede with a fresh change on the PDF input; the superseded
    // first item correctly returns to Waiting — assert on the live one.)
    await user.click(screen.getByRole("button", { name: "Stop" }));
    await user.click(screen.getByRole("button", { name: /Add your reports/ }));
    const input2 = container.querySelector<HTMLInputElement>('input[accept=".pdf,application/pdf"]');
    expect(input2).not.toBeNull();
    fireEvent.change(input2!, { target: { files: [pdf] } });
    // The superseding run prepared immediately: its slice settles on its
    // own, so it reaches extract and shows Reading….
    await waitFor(() => expect(extract).toHaveBeenCalledTimes(1));
    expect(await screen.findByText("Reading…")).toBeInTheDocument();
    const liveItem = screen.getByText("Reading…").closest("li")!;
    // Only now let the superseded first run unwind: its parked slice
    // settles, it sees the abort, and its finally runs. That stale
    // cleanup must not flip the live item back to Waiting.
    resolveFirstSlice(new TextEncoder().encode("%PDF-1.4").buffer);
    // Give the stale finally its chance to (incorrectly) flip the item.
    await waitFor(() => expect(screen.getByText("Reading…")).toBeInTheDocument());
    expect(within(liveItem).queryByText("Waiting")).toBeNull();
    expect(extract).toHaveBeenCalledTimes(1);
    parked[0].resolve({
      rejected: false,
      report: {
        title: "Lab report",
        reportDate: dateIso(0),
        labName: null,
        results: [{ testName: "Hemoglobin", value: "13.5", unit: "g/dL", referenceRange: "13.5–17.5" }],
      },
    });
    expect(await screen.findByLabelText("Value for Hemoglobin")).toBeInTheDocument();
    expect(within(liveItem).queryByText("Waiting")).toBeNull();
  });

  it("status note announces Uploading… then Reading… via role=status", async () => {
    const user = userEvent.setup();
    let resolveSlice!: (value: ArrayBuffer) => void;
    const pdf = pdfFile();
    vi.spyOn(pdf, "slice").mockImplementation(
      () =>
        ({
          arrayBuffer: () =>
            new Promise<ArrayBuffer>((resolve) => { resolveSlice = resolve; }),
        }) as unknown as Blob,
    );
    let resolveExtract!: (value: OcrExtractResponse) => void;
    const extract = vi.fn(
      (_b: string, _m: string, signal?: AbortSignal) =>
        new Promise<OcrExtractResponse>((resolve, reject) => {
          resolveExtract = resolve;
          signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
        }),
    );
    const onSave = vi.fn<(d: OcrDraft) => Promise<void>>(async () => undefined);
    const { container } = render(<OcrCard extract={extract} onSave={onSave} />);
    await user.click(screen.getByRole("button", { name: /Add your reports/ }));
    const input = container.querySelector<HTMLInputElement>('input[accept=".pdf,application/pdf"]');
    // The hidden live region (not per-thumbnail) announces the
    // batch-level uploading -> reading transitions. It must exist
    // (empty) BEFORE selection: a region created together with its
    // first text is not reliably announced, so the Uploading…
    // transition would be missed.
    const liveNote = container.querySelector('.visually-hidden[role="status"]');
    expect(liveNote).not.toBeNull();
    expect(liveNote!.textContent).toBe("");
    await user.upload(input!, pdf);
    expect(container.querySelector('.visually-hidden[role="status"]')).toBe(liveNote);
    await waitFor(() => expect(liveNote!.textContent).toBe("Uploading…"));
    resolveSlice(new TextEncoder().encode("%PDF-1.4").buffer);
    await waitFor(() => expect(extract).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(liveNote!.textContent).toBe("Reading photos…"));
    resolveExtract({
      rejected: false,
      report: {
        title: "Lab report",
        reportDate: dateIso(0),
        labName: null,
        results: [{ testName: "Hemoglobin", value: "13.5", unit: "g/dL", referenceRange: "13.5–17.5" }],
      },
    });
    expect(await screen.findByLabelText("Value for Hemoglobin")).toBeInTheDocument();
  });

  it("per-item Retry reuses the same in-memory file and completes", async () => {
    const user = userEvent.setup();
    let calls = 0;
    const extract = vi.fn(async () => {
      calls += 1;
      if (calls === 1) throw new Error("boom");
      return {
        rejected: false,
        report: {
          title: "Lab report",
          reportDate: dateIso(0),
          labName: null,
          results: [{ testName: "Hemoglobin", value: "13.5", unit: "g/dL", referenceRange: "13.5–17.5" }],
        },
      } as OcrExtractResponse;
    });
    const onSave = vi.fn<(d: OcrDraft) => Promise<void>>(async () => undefined);
    const { container } = render(<OcrCard extract={extract} onSave={onSave} />);
    await user.click(screen.getByRole("button", { name: /Add your reports/ }));
    const input = container.querySelector<HTMLInputElement>('input[accept=".pdf,application/pdf"]');
    await user.upload(input!, pdfFile());
    expect(await screen.findByText("Failed")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Retry reading report\.pdf/i }));
    expect(await screen.findByLabelText("Value for Hemoglobin")).toBeInTheDocument();
    expect(extract).toHaveBeenCalledTimes(2);
    // Same prepared payload both times: Retry sent the SAME file again,
    // without any re-pick (no new selection happened between calls).
    expect(extract.mock.calls[1][0]).toBe(extract.mock.calls[0][0]);
    expect(extract.mock.calls[1][1]).toBe(extract.mock.calls[0][1]);
  });

  it("unmount during a run aborts, revokes preview URLs, and a late response writes no draft", async () => {
    const realImage = window.Image;
    const FakeImage = class {
      width = 640;
      height = 480;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      private _src = "";
      set src(_v: string) { queueMicrotask(() => this.onload?.()); }
      get src() { return this._src; }
    };
    Object.defineProperty(window, "Image", { configurable: true, writable: true, value: FakeImage });
    const realCreate = document.createElement.bind(document);
    const createEl = vi.spyOn(document, "createElement").mockImplementation(((tag: string) => {
      if (tag === "canvas") {
        const el = realCreate(tag) as HTMLCanvasElement;
        el.getContext = () => ({ drawImage: () => undefined }) as unknown as CanvasRenderingContext2D;
        el.toDataURL = () => `data:image/jpeg;base64,${btoa("x".repeat(20000))}`;
        return el;
      }
      return realCreate(tag);
    }) as typeof document.createElement);
    const revoke = vi.fn();
    Object.defineProperty(URL, "revokeObjectURL", { configurable: true, writable: true, value: revoke });
    try {
      const user = userEvent.setup();
      let resolveExtract!: (value: OcrExtractResponse) => void;
      let seenSignal: AbortSignal | undefined;
      const extract = vi.fn(
        (_b: string, _m: string, signal?: AbortSignal) =>
          new Promise<OcrExtractResponse>((resolve) => { resolveExtract = resolve; seenSignal = signal; }),
      );
      const onSave = vi.fn<(d: OcrDraft) => Promise<void>>(async () => undefined);
      const { container, unmount } = render(<OcrCard extract={extract} onSave={onSave} />);
      await user.click(screen.getByRole("button", { name: /Add your reports/ }));
      const input = container.querySelector<HTMLInputElement>('input[accept="image/*"]:not([capture])');
      const photo = new File(["fake-png-bytes"], "lab-report.png", { type: "image/png" });
      await user.upload(input!, photo);
      await waitFor(() => expect(extract).toHaveBeenCalledTimes(1));
      expect(seenSignal?.aborted).toBe(false);
      unmount();
      expect(seenSignal?.aborted).toBe(true);
      expect(revoke).toHaveBeenCalledWith("blob:fake-preview");
      // Late response after unmount: no draft/state write into the gone card.
      resolveExtract({
        rejected: false,
        report: {
          title: "Lab report",
          reportDate: dateIso(0),
          labName: null,
          results: [{ testName: "Hemoglobin", value: "13.5", unit: "g/dL", referenceRange: "13.5–17.5" }],
        },
      });
      await Promise.resolve();
      expect(screen.queryByLabelText("Value for Hemoglobin")).toBeNull();
      expect(screen.queryByText("Review report")).toBeNull();
    } finally {
      Object.defineProperty(window, "Image", { configurable: true, writable: true, value: realImage });
      createEl.mockRestore();
    }
  });

  it("selecting a second batch while the first is mid-read leaves the first recoverable via batch retry", async () => {
    const user = userEvent.setup();
    const parked: Array<{ resolve: (v: OcrExtractResponse) => void }> = [];
    const extract = vi.fn(
      (_b: string, _m: string, signal?: AbortSignal) =>
        new Promise<OcrExtractResponse>((resolve, reject) => {
          parked.push({ resolve });
          signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
        }),
    );
    const onSave = vi.fn<(d: OcrDraft) => Promise<void>>(async () => undefined);
    const { container } = render(<OcrCard extract={extract} onSave={onSave} />);
    const ok = (): OcrExtractResponse =>
      ({
        rejected: false,
        report: {
          title: "Lab report",
          reportDate: dateIso(0),
          labName: null,
          results: [{ testName: "Hemoglobin", value: "13.5", unit: "g/dL", referenceRange: "13.5–17.5" }],
        },
      }) as OcrExtractResponse;
    await user.click(screen.getByRole("button", { name: /Add your reports/ }));
    const input = container.querySelector<HTMLInputElement>('input[accept=".pdf,application/pdf"]');
    const first = new File([`%PDF-1.4\n${"x".repeat(11000)}`], "first.pdf", { type: "application/pdf" });
    const second = new File([`%PDF-1.4\n${"y".repeat(11000)}`], "second.pdf", { type: "application/pdf" });
    await user.upload(input!, first);
    await waitFor(() => expect(extract).toHaveBeenCalledTimes(1));
    expect(screen.getByText("Reading…")).toBeInTheDocument();
    // Supersede mid-read with a second batch (input is disabled while
    // processing, so drive the change directly, as a re-selection would).
    await user.click(screen.getByRole("button", { name: /Add your reports/ }));
    const input2 = container.querySelector<HTMLInputElement>('input[accept=".pdf,application/pdf"]');
    fireEvent.change(input2!, { target: { files: [second] } });
    await waitFor(() => expect(extract).toHaveBeenCalledTimes(2));
    expect(await screen.findByText("Reading…")).toBeInTheDocument();
    const firstItem = screen.getByText("first.pdf").closest("li")!;
    await waitFor(() => expect(within(firstItem).getByText("Waiting")).toBeInTheDocument());
    expect(within(firstItem).queryByText("Uploading…")).toBeNull();
    // No batch control while a run is in flight; it appears afterwards.
    expect(screen.queryByRole("button", { name: /Read waiting items/i })).toBeNull();
    parked[1].resolve(ok());
    expect(await screen.findByLabelText("Value for Hemoglobin")).toBeInTheDocument();
    const batchRetry = await screen.findByRole("button", { name: /Read waiting items \(1\)/i });
    await user.click(batchRetry);
    await waitFor(() => expect(extract).toHaveBeenCalledTimes(3));
    parked[2].resolve(ok());
    await waitFor(() => expect(screen.queryAllByText("Waiting")).toHaveLength(0));
    expect(await screen.findAllByText("Ready to review")).toHaveLength(2);
  });

  it("retry immediately superseded by a new file does not strand the retried item in Uploading…", async () => {
    const user = userEvent.setup();
    const parked: Array<{ resolve: (v: OcrExtractResponse) => void }> = [];
    const extract = vi.fn(
      (_b: string, _m: string, signal?: AbortSignal) =>
        new Promise<OcrExtractResponse>((resolve, reject) => {
          parked.push({ resolve });
          signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
        }),
    );
    const onSave = vi.fn<(d: OcrDraft) => Promise<void>>(async () => undefined);
    const { container } = render(<OcrCard extract={extract} onSave={onSave} />);
    const ok = (): OcrExtractResponse =>
      ({
        rejected: false,
        report: {
          title: "Lab report",
          reportDate: dateIso(0),
          labName: null,
          results: [{ testName: "Hemoglobin", value: "13.5", unit: "g/dL", referenceRange: "13.5–17.5" }],
        },
      }) as OcrExtractResponse;
    await user.click(screen.getByRole("button", { name: /Add your reports/ }));
    const input = container.querySelector<HTMLInputElement>('input[accept=".pdf,application/pdf"]');
    const first = new File([`%PDF-1.4\n${"x".repeat(11000)}`], "first.pdf", { type: "application/pdf" });
    const second = new File([`%PDF-1.4\n${"y".repeat(11000)}`], "second.pdf", { type: "application/pdf" });
    await user.upload(input!, first);
    await waitFor(() => expect(extract).toHaveBeenCalledTimes(1));
    await user.click(screen.getByRole("button", { name: "Stop" }));
    expect(await screen.findByText("Waiting")).toBeInTheDocument();
    // Retry the stopped file, then immediately supersede that retry run
    // by selecting a new file.
    await user.click(screen.getByRole("button", { name: /Retry reading first\.pdf/i }));
    await waitFor(() => expect(extract).toHaveBeenCalledTimes(2));
    await user.click(screen.getByRole("button", { name: /Add your reports/ }));
    const input2 = container.querySelector<HTMLInputElement>('input[accept=".pdf,application/pdf"]');
    fireEvent.change(input2!, { target: { files: [second] } });
    await waitFor(() => expect(extract).toHaveBeenCalledTimes(3));
    const firstItem = screen.getByText("first.pdf").closest("li")!;
    await waitFor(() => expect(within(firstItem).getByText("Waiting")).toBeInTheDocument());
    expect(within(firstItem).queryByText("Uploading…")).toBeNull();
    expect(within(firstItem).queryByText("Reading…")).toBeNull();
    parked[2].resolve(ok());
    expect(await screen.findByLabelText("Value for Hemoglobin")).toBeInTheDocument();
    await waitFor(() => expect(within(firstItem).getByText("Waiting")).toBeInTheDocument());
    expect(within(firstItem).queryByText("Uploading…")).toBeNull();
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

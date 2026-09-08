// Accessibility-critical behavior tests for the I18N1 polish pass.
// Synthetic/mocked data only — never real health data.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../render";
import LoadingState from "@/components/ui/LoadingState";
import EmptyState from "@/components/ui/EmptyState";
import CrudSection, { type CrudSectionConfig } from "@/components/health/CrudSection";
import DocumentLanguage from "@/components/providers/DocumentLanguage";

describe("LoadingState", () => {
  it("announces loading via a polite live region", () => {
    renderWithProviders(<LoadingState message="Loading records" hint="One moment" />);
    const region = screen.getByRole("status");
    expect(region).toHaveAttribute("aria-live", "polite");
    expect(region).toHaveTextContent("Loading records");
    expect(region).toHaveTextContent("One moment");
  });
});

describe("EmptyState", () => {
  it("announces the empty/loading result via a polite live region", () => {
    renderWithProviders(
      <EmptyState emoji="🧪" title="No lab results" message="Try adding one." />
    );
    const region = screen.getByRole("status");
    expect(region).toHaveAttribute("aria-live", "polite");
    expect(region).toHaveTextContent("No lab results");
    expect(region).toHaveTextContent("Try adding one.");
  });
});

function makeConfig(overrides: Partial<CrudSectionConfig> = {}): CrudSectionConfig {
  return {
    listTitle: "Medicines",
    addTitle: "Add medicine",
    emptyLabel: "None listed yet",
    fields: [{ key: "name", label: "Name", type: "text", required: true }],
    toRecord: (row) => {
      const r = row as { id: string; name: string };
      return { id: r.id, title: r.name, raw: r as unknown as Record<string, unknown> };
    },
    toForm: () => ({ name: "" }),
    fromForm: (values) => (String(values.name ?? "").trim() ? { name: String(values.name) } : null),
    load: vi.fn().mockResolvedValue([{ id: "m1", name: "Amlodipine" }]),
    create: vi.fn(),
    update: vi.fn(),
    remove: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

describe("CrudSection", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("gives icon-only edit/delete controls translated accessible names", async () => {
    const config = makeConfig();
    renderWithProviders(<CrudSection config={config} />);
    await screen.findByText("Amlodipine");

    expect(screen.getByRole("button", { name: /edit/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /delete/i })).toBeInTheDocument();
  });

  it("confirms destructive deletes in an accessible dialog instead of window.confirm", async () => {
    const confirmSpy = vi.spyOn(window, "confirm").mockImplementation(() => true);
    const config = makeConfig();
    const user = userEvent.setup();
    renderWithProviders(<CrudSection config={config} />);
    await screen.findByText("Amlodipine");

    await user.click(screen.getByRole("button", { name: /delete/i }));

    expect(confirmSpy).not.toHaveBeenCalled();
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent(/delete this record/i);

    await user.click(within(dialog).getByRole("button", { name: /^delete$/i }));
    await waitFor(() => expect(config.remove).toHaveBeenCalledWith("m1"));
    await waitFor(() => expect(dialog).not.toBeVisible(), { timeout: 3000 });
    confirmSpy.mockRestore();
  });
});

describe("DocumentLanguage", () => {
  it("syncs the html lang attribute with the active UI language", async () => {
    document.documentElement.lang = "en";
    renderWithProviders(<DocumentLanguage />);
    const { initI18n } = await import("@/lib/i18n/config");
    const instance = initI18n();
    await instance.changeLanguage("te");
    await waitFor(() => expect(document.documentElement.lang).toBe("te"));
    await instance.changeLanguage("en");
  });
});
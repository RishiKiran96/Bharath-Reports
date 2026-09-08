import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const data = vi.hoisted(() => ({
  listPersons: vi.fn(),
  ageFromDob: vi.fn(),
  listReports: vi.fn(),
  getReportWithResults: vi.fn(),
  listMedications: vi.fn(),
  listConditions: vi.fn(),
  listAllergies: vi.fn(),
}));

vi.mock("@/lib/data/persons", () => ({
  listPersons: data.listPersons,
  ageFromDob: data.ageFromDob,
}));
vi.mock("@/lib/data/reports", () => ({
  listReports: data.listReports,
  getReportWithResults: data.getReportWithResults,
}));
vi.mock("@/lib/data/health", () => ({
  listMedications: data.listMedications,
  listConditions: data.listConditions,
  listAllergies: data.listAllergies,
}));

import { buildExportBundle, downloadText } from "@/lib/data/export";

const person = {
  id: "p1",
  family_id: "f1",
  display_name: "Aarav",
  relationship: "self",
  date_of_birth: "1990-05-14",
  sex: "male",
  blood_group: "O+",
  user_id: null,
  created_by: null,
  created_at: "",
  updated_at: "",
};

const report = {
  id: "r1",
  person_id: "p1",
  report_date: "2026-01-01",
  lab_name: null,
  title: "CBC",
  notes: null,
  created_by: null,
  created_at: "",
  updated_at: "",
};

beforeEach(() => {
  vi.clearAllMocks();
  data.listPersons.mockResolvedValue([person]);
  data.ageFromDob.mockReturnValue(36);
  data.listReports.mockResolvedValue([report]);
  data.getReportWithResults.mockResolvedValue({ ...report, results: [] });
  data.listMedications.mockResolvedValue([]);
  data.listConditions.mockResolvedValue([]);
  data.listAllergies.mockResolvedValue([]);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("buildExportBundle", () => {
  it("fails closed when a listed report is no longer retrievable", async () => {
    data.getReportWithResults.mockResolvedValue(null);

    await expect(
      buildExportBundle({ includeReports: true, includeSummary: false, includeFHIR: false })
    ).rejects.toThrow("Export data changed while preparing the report bundle");
  });

  it("keeps a fully retrievable report in the bundle", async () => {
    const bundle = await buildExportBundle({ includeReports: true, includeSummary: false, includeFHIR: false });

    expect(bundle.persons).toHaveLength(1);
    expect(bundle.persons[0].reports).toEqual([{ ...report, results: [] }]);
  });
});

describe("downloadText", () => {
  it("waits to revoke the Blob URL until after the browser can start downloading", () => {
    vi.useFakeTimers();
    const createObjectURL = vi.fn(() => "blob:export");
    const revokeObjectURL = vi.fn();
    Object.defineProperty(URL, "createObjectURL", { configurable: true, value: createObjectURL });
    Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: revokeObjectURL });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);

    downloadText("records.json", "{}", "application/json");

    expect(createObjectURL).toHaveBeenCalledOnce();
    expect(click).toHaveBeenCalledOnce();
    expect(revokeObjectURL).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1_000);
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:export");
  });
});

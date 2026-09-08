import { describe, expect, it } from "vitest";
import { buildPrintHtml, escapeCsv, toCsv, toJson, type ExportBundle } from "@/lib/domain/export";

function makeBundle(overrides: Partial<ExportBundle["persons"][number]> = {}): ExportBundle {
  return {
    exportedAt: "2026-08-21T10:00:00.000Z",
    schema: "bharath-reports-export.1",
    persons: [
      {
        id: "p1",
        display_name: "Aarav",
        relationship: "self",
        date_of_birth: "1990-05-14",
        sex: "male",
        blood_group: "O+",
        age: 36,
        reports: [],
        medications: [],
        conditions: [],
        allergies: [],
        ...overrides,
      },
    ],
  };
}

describe("escapeCsv", () => {
  it("leaves plain values untouched", () => {
    expect(escapeCsv("plain")).toBe("plain");
  });

  it("quotes and doubles inner quotes when a comma is present", () => {
    expect(escapeCsv('Rao, A')).toBe('"Rao, A"');
  });

  it("doubles embedded double quotes", () => {
    expect(escapeCsv('he said "hi"')).toBe('"he said ""hi"""');
  });

  it("wraps embedded CRLF and CR characters in quotes", () => {
    expect(escapeCsv("line1\nline2")).toBe('"line1\nline2"');
    expect(escapeCsv("line1\rline2")).toBe('"line1\rline2"');
  });

  it("neutralizes spreadsheet formulas, including values preceded by whitespace", () => {
    expect(escapeCsv("=SUM(1+1)")).toBe("'=SUM(1+1)");
    expect(escapeCsv("-2.5")).toBe("'-2.5");
    const escaped = escapeCsv("\u00a0@HYPERLINK(\"https://example.test\")");
    expect(escaped.startsWith("\"'\u00a0@HYPERLINK(")).toBe(true);
    expect(escaped).toContain('""https://example.test""');
  });
});

describe("toCsv", () => {
  it("escapes malicious CSV characters in display_name and detail", () => {
    const bundle = makeBundle({
      display_name: 'Mall<;>, "hacker"',
      reports: [
        {
          id: "r1",
          person_id: "p1",
          report_date: "2026-01-01",
          lab_name: null,
          title: "T",
          notes: 'note, with "quotes"\nnewline',
          created_by: null,
          created_at: "",
          updated_at: "",
          results: [],
        },
      ],
    });
    const { content } = toCsv(bundle);
    expect(content.startsWith("\uFEFFperson_id,")).toBe(true);
    expect(content).toContain("\r\n");
    // The display name must be CSV-escaped, not raw.
    expect(content).toContain('"Mall<;>, ""hacker"""');
    expect(content).not.toContain(",Mall<;>, \"hacker\",");
    // Notes with comma + quotes + newline are wrapped in a quoted cell.
    expect(content).toContain('"note, with ""quotes""\nnewline"');
  });

  it("preserves source text verbatim inside cells without inventing values", () => {
    const bundle = makeBundle({
      reports: [
        {
          id: "r1",
          person_id: "p1",
          report_date: "2026-01-01",
          lab_name: null,
          title: "CBC",
          notes: null,
          created_by: null,
          created_at: "",
          updated_at: "",
          results: [
            {
              id: "x1",
              report_id: "r1",
              test_name: "Hemoglobin",
              result_value: "13.2",
              unit: "g/dL",
              reference_range: "13-17",
              flag: "normal",
              sort_order: 1,
              created_by: null,
              created_at: "",
              updated_at: "",
            },
          ],
        },
      ],
    });
    const { content } = toCsv(bundle);
    expect(content).toContain("CBC");
    expect(content).toContain("Hemoglobin");
    expect(content).toContain("13.2 g/dL 13-17 normal");
  });

  it("retains medication, condition, and allergy dates, state, and notes", () => {
    const bundle = makeBundle({
      medications: [{ id: "m1", person_id: "p1", name: "Aspirin", dosage: "75 mg", frequency: "daily", started_on: "2024-01-01", ended_on: "2024-02-01", active: false, notes: "Take after food", created_by: null, created_at: "", updated_at: "" }],
      conditions: [{ id: "c1", person_id: "p1", name: "Asthma", diagnosed_on: "2020-01-01", status: "active", notes: "Carry inhaler", created_by: null, created_at: "", updated_at: "" }],
      allergies: [{ id: "a1", person_id: "p1", allergen: "Penicillin", reaction: "Rash", severity: "severe", noted_on: "2019-01-01", notes: "Avoid beta-lactams", created_by: null, created_at: "", updated_at: "" }],
    });
    const { content } = toCsv(bundle);
    expect(content).toContain("Status: inactive; Ended: 2024-02-01");
    expect(content).toContain("Take after food");
    expect(content).toContain("Carry inhaler");
    expect(content).toContain("2019-01-01");
    expect(content).toContain("Avoid beta-lactams");
  });
});

describe("toJson", () => {
  it("serializes the bundle without mutating source values", () => {
    const bundle = makeBundle();
    const { filename, content } = toJson(bundle);
    expect(filename).toBe("bharath-reports-export.json");
    const parsed = JSON.parse(content) as ExportBundle;
    expect(parsed.schema).toBe("bharath-reports-export.1");
    expect(parsed.persons[0].display_name).toBe("Aarav");
  });
});

describe("buildPrintHtml", () => {
  it("uses the caller's validated document language", () => {
    expect(buildPrintHtml(makeBundle(), "te")).toContain('<html lang="te">');
  });

  it("escapes HTML in every interpolated source field", () => {
    const bundle = makeBundle({
      display_name: '<img src=x onerror=alert(1)>',
      reports: [
        {
          id: "r1",
          person_id: "p1",
          report_date: "2026-01-01",
          lab_name: 'Lab & "Co"',
          title: '<script>alert("x")</script>',
          notes: "<b>bold</b>",
          created_by: null,
          created_at: "",
          updated_at: "",
          results: [
            {
              id: "x1",
              report_id: "r1",
              test_name: "<test>",
              result_value: "<10",
              unit: "&",
              reference_range: "<ref>",
              flag: "high",
              sort_order: 1,
              created_by: null,
              created_at: "",
              updated_at: "",
            },
          ],
        },
      ],
      medications: [
        {
          id: "m1",
          person_id: "p1",
          name: "<med>",
          dosage: '1"tab',
          frequency: "&daily",
          started_on: null,
          ended_on: null,
          active: true,
          notes: null,
          created_by: null,
          created_at: "",
          updated_at: "",
        },
      ],
      conditions: [
        {
          id: "c1",
          person_id: "p1",
          name: "<cond>",
          diagnosed_on: null,
          status: "active",
          notes: null,
          created_by: null,
          created_at: "",
          updated_at: "",
        },
      ],
      allergies: [
        {
          id: "a1",
          person_id: "p1",
          allergen: "<allergen>",
          reaction: "<rash>",
          severity: "severe",
          noted_on: null,
          notes: null,
          created_by: null,
          created_at: "",
          updated_at: "",
        },
      ],
    });

    const html = buildPrintHtml(bundle);
    // No raw angle-bracket tags survive; anything that looks like markup is escaped.
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<img src=x onerror=alert(1)>");
    // Escaped forms are present.
    expect(html).toContain("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;");
    expect(html).toContain("&lt;img src=x onerror=alert(1)&gt;");
    expect(html).toContain("&lt;test&gt;");
    expect(html).toContain("Lab &amp; &quot;Co&quot;");
    expect(html).toContain("1&quot;tab");
    expect(html).toContain("&amp;daily");
  });

  it("renders all source summary dates, state, and notes", () => {
    const html = buildPrintHtml(makeBundle({
      medications: [{ id: "m1", person_id: "p1", name: "Aspirin", dosage: null, frequency: null, started_on: "2024-01-01", ended_on: "2024-02-01", active: false, notes: "Take after food", created_by: null, created_at: "", updated_at: "" }],
      conditions: [{ id: "c1", person_id: "p1", name: "Asthma", diagnosed_on: "2020-01-01", status: "active", notes: "Carry inhaler", created_by: null, created_at: "", updated_at: "" }],
      allergies: [{ id: "a1", person_id: "p1", allergen: "Penicillin", reaction: null, severity: null, noted_on: "2019-01-01", notes: "Avoid beta-lactams", created_by: null, created_at: "", updated_at: "" }],
    }));
    expect(html).toContain("ended 2024-02-01");
    expect(html).toContain("inactive");
    expect(html).toContain("Take after food");
    expect(html).toContain("Carry inhaler");
    expect(html).toContain("noted 2019-01-01");
    expect(html).toContain("Avoid beta-lactams");
  });
});

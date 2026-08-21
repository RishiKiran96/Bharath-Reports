import { beforeEach, describe, expect, it, vi } from "vitest";
import { _setSupabaseBrowserForTests } from "@/lib/supabase/browser";
import { createMockSupabase, buildQueryBuilder, type MockSupabase } from "../mocks/supabase";
import { ageFromDob, createPerson, listPersons } from "@/lib/data/persons";
import { onboardSelf } from "@/lib/data/onboarding";
import type { PersonInput } from "@/lib/domain/types";

let mock: MockSupabase;
let query: ReturnType<typeof buildQueryBuilder>;

beforeEach(() => {
  query = buildQueryBuilder();
  mock = createMockSupabase({ from: vi.fn(() => query) });
  _setSupabaseBrowserForTests(mock as never);
});

describe("ageFromDob", () => {
  it("computes completed years", () => {
    const today = new Date("2026-08-21T12:00:00");
    expect(ageFromDob("2008-08-21", today)).toBe(18);
    expect(ageFromDob("2008-08-22", today)).toBe(17);
    expect(ageFromDob("1990-01-01", today)).toBe(36);
    expect(ageFromDob(null, today)).toBeNull();
    expect(ageFromDob("garbage", today)).toBeNull();
  });
});

describe("listPersons", () => {
  it("selects all columns ordered by created_at", async () => {
    const persons = await listPersons();
    expect(persons).toEqual([]);
    expect(query.select).toHaveBeenCalledWith("*");
    expect(query.order).toHaveBeenCalledWith("created_at", { ascending: true });
  });
});

describe("createPerson", () => {
  it("inserts only the client-granted columns (never user_id)", async () => {
    const input: PersonInput = {
      family_id: "f1",
      display_name: "Aarav",
      relationship: "child",
      date_of_birth: "2015-04-01",
      sex: "male",
      blood_group: "O+",
    };
    query.insert.mockReturnValue(query);
    query.select.mockReturnValue(query);
    query.single.mockResolvedValue({ data: { id: "p1", ...input }, error: null });

    const person = await createPerson(input);
    expect(person.id).toBe("p1");
    expect(query.insert).toHaveBeenCalledWith({
      family_id: "f1",
      display_name: "Aarav",
      relationship: "child",
      date_of_birth: "2015-04-01",
      sex: "male",
      blood_group: "O+",
    });
    const payload = query.insert.mock.calls[0][0];
    expect(payload).not.toHaveProperty("user_id");
    expect(payload).not.toHaveProperty("created_by");
  });
});

describe("onboardSelf (ON1)", () => {
  it("forwards the full privileged bootstrap payload to app_onboard_self", async () => {
    mock.rpc.mockResolvedValue({ data: "person-1", error: null });
    const personId = await onboardSelf({
      family_name: "Sharma",
      display_name: "Rohan Sharma",
      date_of_birth: "1996-06-15",
      sex: "male",
      blood_group: "B+",
      language: "en",
      account_consent_version: "account-2026.08-draft-1",
      account_consent_text: "I agree...",
      storage_consent_version: "storage-2026.08-draft-1",
      storage_consent_text: "I agree to storage...",
    });
    expect(personId).toBe("person-1");
    expect(mock.rpc).toHaveBeenCalledWith("app_onboard_self", {
      p_family_name: "Sharma",
      p_display_name: "Rohan Sharma",
      p_date_of_birth: "1996-06-15",
      p_sex: "male",
      p_blood_group: "B+",
      p_language: "en",
      p_account_consent_version: "account-2026.08-draft-1",
      p_account_consent_text: "I agree...",
      p_storage_consent_version: "storage-2026.08-draft-1",
      p_storage_consent_text: "I agree to storage...",
    });
  });
});

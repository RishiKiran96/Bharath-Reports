// Minimal mock of @supabase/supabase-js for browser data-layer tests.
// `_setSupabaseBrowserForTests` swaps the singleton; every test controls the
// mock's behaviour through vi.fn()s.
/* eslint-disable @typescript-eslint/no-explicit-any -- self-referential chain */
import { vi } from "vitest";

export interface MockSupabase {
  auth: {
    signInWithOtp: ReturnType<typeof vi.fn>;
    verifyOtp: ReturnType<typeof vi.fn>;
    getSession: ReturnType<typeof vi.fn>;
    signOut: ReturnType<typeof vi.fn>;
    onAuthStateChange: ReturnType<typeof vi.fn>;
  };
  from: ReturnType<typeof vi.fn>;
  rpc: ReturnType<typeof vi.fn>;
}

export function buildQueryBuilder(overrides: Record<string, unknown> = {}) {
  // The mock chain returns itself for every builder method; individual tests
  // override the terminal methods (single/maybeSingle) or the awaited object.
  const query: any = {
    select: vi.fn(() => query),
    insert: vi.fn(() => query),
    update: vi.fn(() => query),
    delete: vi.fn(() => query),
    upsert: vi.fn(() => query),
    eq: vi.fn(() => query),
    in: vi.fn(() => query),
    order: vi.fn(() => query),
    limit: vi.fn(() => query),
    single: vi.fn(() => Promise.resolve({ data: null, error: null })),
    maybeSingle: vi.fn(() => Promise.resolve({ data: null, error: null })),
    data: null,
    error: null,
    ...overrides,
  };
  return query;
}

export function createMockSupabase(overrides: Partial<MockSupabase> = {}): MockSupabase {
  const query = buildQueryBuilder();
  return {
    auth: {
      signInWithOtp: vi.fn(),
      verifyOtp: vi.fn(),
      getSession: vi.fn(),
      signOut: vi.fn(),
      onAuthStateChange: vi.fn(),
    },
    from: vi.fn(() => query),
    rpc: vi.fn(),
    ...overrides,
  } as MockSupabase;
}

// Pure filtering/sorting utilities.
//
// Adapted from afairgiant/MediKeep@0638d50, hooks/useFiltering.js and
// hooks/useSorting.js (Apache-2.0). Ported to plain typed functions on the
// donor-preserved structure: null-aware value comparison, date/number/status
// auto-detection, and nested-path access. Data access itself stays in the
// Blue Arrow typed repositories (lib/data) — no donor API is referenced.

export type SortDirection = "asc" | "desc";

export interface SortConfig<T> {
  key: keyof T & string;
  direction: SortDirection;
}

/** Stable, null-aware comparator driven by a key path and direction. */
export function compareBy<T>(
  a: T,
  b: T,
  key: string,
  direction: SortDirection = "asc",
  sortTypes: Record<string, string> = {},
  statusOrder: Record<string, number> = {}
): number {
  const getNested = (obj: unknown, path: string): unknown =>
    path.split(".").reduce<unknown>((current, segment) => {
      if (current === null || current === undefined) return undefined;
      return (current as Record<string, unknown>)[segment];
    }, obj);

  const aValue = getNested(a, key);
  const bValue = getNested(b, key);

  if (aValue === null || aValue === undefined) {
    if (bValue === null || bValue === undefined) return 0;
    return direction === "asc" ? 1 : -1;
  }
  if (bValue === null || bValue === undefined) return direction === "asc" ? -1 : 1;

  const type = sortTypes[key] ?? autoType(key);
  let cmp = 0;

  switch (type) {
    case "date": {
      const da = new Date(aValue as string | number | Date).getTime();
      const db = new Date(bValue as string | number | Date).getTime();
      cmp = da - db;
      break;
    }
    case "number": {
      cmp = parseFloat(String(aValue)) - parseFloat(String(bValue));
      break;
    }
    case "boolean": {
      cmp = (aValue ? 1 : 0) - (bValue ? 1 : 0);
      break;
    }
    case "status": {
      const ao = statusOrder[String(aValue)] ?? 999;
      const bo = statusOrder[String(bValue)] ?? 999;
      cmp = ao - bo;
      break;
    }
    case "string":
    default: {
      cmp = String(aValue).toLowerCase().localeCompare(String(bValue).toLowerCase());
    }
  }

  return direction === "asc" ? cmp : -cmp;
}

export function autoType(key: string): string {
  if (key.includes("date") || key.includes("at")) return "date";
  if (key.includes("amount") || key.includes("count") || key.includes("sort")) return "number";
  if (key.includes("active") || key.includes("enabled")) return "boolean";
  return "string";
}

/** Case-insensitive substring search across the given string fields. */
export function matchFields<T>(item: T, query: string, fields: (keyof T & string)[]): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return fields.some((field) => {
    const value = (item as unknown as Record<string, unknown>)[field];
    return value !== null && value !== undefined && String(value).toLowerCase().includes(q);
  });
}

export function sortByKey<T>(
  items: T[],
  config: SortConfig<T> | null,
  options: { sortTypes?: Record<string, string>; statusOrder?: Record<string, number> } = {}
): T[] {
  if (!config || !Array.isArray(items)) return [...items];
  return [...items].sort((a, b) => compareBy(a, b, config.key, config.direction, options.sortTypes, options.statusOrder));
}

export function filterByQuery<T>(items: T[], query: string, fields: (keyof T & string)[]): T[] {
  return items.filter((item) => matchFields(item, query, fields));
}

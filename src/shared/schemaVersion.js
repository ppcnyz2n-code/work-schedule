// The data file's schema version. No imports, so the Electron main process can
// load this same file (require(esm)) and both sides agree on what is "older"
// (back it up before overwriting) and "newer" (open read-only).

export const SCHEMA_VERSION = 2

/**
 * The schema version of loaded data: null when it isn't an object at all.
 * A file without a usable version is treated as version 1 (the first app
 * versions always wrote 1, so only a hand-edited file lacks it).
 */
export function schemaVersionOf(raw) {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return null
  const v = raw.schemaVersion
  return Number.isInteger(v) && v >= 1 ? v : 1
}

/** True for data written by a newer app version: it must not be saved over. */
export const isNewerSchema = (raw) => (schemaVersionOf(raw) ?? 0) > SCHEMA_VERSION

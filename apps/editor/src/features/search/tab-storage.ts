/**
 * What the editor keeps of a search with the tab, in `sessionStorage`. A browser may refuse
 * the storage itself, or any call to it, which is never an error: then nothing is kept.
 */

/** What is kept under `key`, which anything in the browser may have written, or `null`. */
export function readStored(key: string): unknown {
  try {
    return JSON.parse(sessionStorage.getItem(key) ?? "null")
  } catch {
    return null
  }
}

export function writeStored(key: string, value: unknown): void {
  try {
    sessionStorage.setItem(key, JSON.stringify(value))
  } catch {
    // What was kept already stays, if anything was.
  }
}

export function removeStored(key: string): void {
  try {
    sessionStorage.removeItem(key)
  } catch {
    // It kept none.
  }
}

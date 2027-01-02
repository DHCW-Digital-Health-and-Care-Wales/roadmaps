/** How long a control shows that it has copied something. */
export const COPIED_SHOWN_MS = 4000

/**
 * Copies `text`, and says whether the browser let it: call it from the press itself, which
 * is what a browser allows a copy for.
 */
export async function copyText(text: string): Promise<boolean> {
  // Missing where the page isn't served securely, whatever its type says.
  const clipboard = navigator.clipboard as
    Pick<Clipboard, "writeText"> | undefined
  if (typeof clipboard?.writeText !== "function") return false
  try {
    await clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}

import type { RandomBytes } from "@/domain/roadmap/item-id"

const cryptoRandomBytes: RandomBytes = (bytes) => crypto.getRandomValues(bytes)

/**
 * A new UUID version 7 (RFC 9562 §5.7): the Unix time in milliseconds `now` in its first
 * 48 bits, then version `7`, variant `10` and random bits. The API takes a new roadmap's
 * id from the editor in this form (STY-128), so the write names one roadmap however often
 * it is sent.
 */
export function createUuid7(
  now: number = Date.now(),
  randomBytes: RandomBytes = cryptoRandomBytes,
): string {
  const bytes = randomBytes(new Uint8Array(16))
  let time = now
  for (let index = 5; index >= 0; index -= 1) {
    bytes[index] = time % 256
    time = Math.floor(time / 256)
  }
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x70
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80
  const hex = Array.from(bytes, (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("")
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join("-")
}

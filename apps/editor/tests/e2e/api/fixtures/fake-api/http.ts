import { zErrorResponse, type ErrorCode } from "@roadmaps/api-types"
import type { Request, Route } from "@playwright/test"

export const MINUTE = 60_000

/** The fake provider's origin: loopback http, as the local mock provider's (STY-106). */
export const PROVIDER_ORIGIN = "http://127.0.0.1:9"

/** The header a signed-in write asserts its person by (STY-107 D8). */
const PERSON_HEADER = "x-roadmaps-person-id"

const READ_REFUSAL = Symbol("read-refusal")

export interface ReadRefusal {
  readonly [READ_REFUSAL]: true
  readonly status: number
  readonly code: ErrorCode
}

export function readRefusal(status: number, code: ErrorCode): ReadRefusal {
  return { [READ_REFUSAL]: true, status, code }
}

export function isReadRefusal(value: unknown): value is ReadRefusal {
  return typeof value === "object" && value !== null && READ_REFUSAL in value
}

export function refuse(
  route: Route,
  status: number,
  code: ErrorCode,
): Promise<void> {
  return route.fulfill({
    status,
    json: zErrorResponse.parse({ code, detail: code, params: {} }),
  })
}

export function redirect(route: Route, location: string): Promise<void> {
  return route.fulfill({ status: 302, headers: { location } })
}

/** Records a violation if a GET, sign-in or public lookup asserts a person (STY-107 D4). */
export async function assertNoPersonHeader(
  request: Request,
  violations: string[],
  message: string,
): Promise<void> {
  if ((await request.headerValue(PERSON_HEADER)) !== null) {
    violations.push(message)
  }
}

import type { ZodMiniType } from "zod/mini"

import { AppError } from "@/lib/errors"

import { toApiError } from "./api-error"

/** The API's routes, on the editor's own origin (ADR-020): there is no API address. */
const API_PATH = "/api/v1"

/** The header carrying the person the editor believes is signed in (ADR-018, STY-105 D5). */
const PERSON_HEADER = "X-Roadmaps-Person-Id"

/** The header naming one write however often it is sent (ADR-017, STY-128). */
const IDEMPOTENCY_HEADER = "Idempotency-Key"

/**
 * `public` for a call made before anyone is signed in (starting a sign-in), which asserts
 * no person and is no activity; `signed-in` for every other.
 */
type ApiAccess = "public" | "signed-in"

/**
 * Structured query parameters encoded through `URLSearchParams` (STY-225, STY-186 D2):
 * `undefined` entries are omitted, and `?` stays forbidden in `path`.
 */
type ApiQueryParams = Readonly<Record<string, string | undefined>>

interface ApiRequestOptions {
  /** Defaults to `signed-in`. */
  access?: ApiAccess | undefined
  /**
   * Whether a success counts as the session's activity (D10). Defaults to a `signed-in`
   * call's; the auth client's own session calls set the expiry themselves, or end it.
   */
  activity?: boolean | undefined
  /**
   * Structured query parameters, safely encoded onto the URL without putting `?` in
   * `path`. Values must be identifiers or enums an ADR or contract places in the URL —
   * never tokens, emails or free text.
   */
  query?: ApiQueryParams | undefined
  /** Cancels the request; the promise then rejects with the abort reason. */
  signal?: AbortSignal | undefined
}

export interface ApiWriteOptions extends ApiRequestOptions {
  /** Sent as JSON. A bodyless write sends no `Content-Type` (D14). */
  body?: unknown
  /** A write's key, a UUID new to each write the API is to apply once (STY-129). */
  idempotencyKey?: string | undefined
}

export interface ApiHttpClientOptions {
  /** The person the editor believes is signed in, or `null` while it knows none. */
  personId: () => string | null
  /** The API refused a call for asserting another person (`auth.person_mismatch`, D8). */
  onPersonMismatch: () => void
  /** A signed-in call succeeded, so the API counted it as the session's activity (D10). */
  onActivity: () => void
}

/** The editor's calls to its API, as `AppError`s on failure (ADR-017 _Errors_). */
export interface ApiHttpClient {
  get<T>(
    path: string,
    schema: ZodMiniType<T>,
    options?: ApiRequestOptions,
  ): Promise<T>
  post<T>(
    path: string,
    schema: ZodMiniType<T>,
    options?: ApiWriteOptions,
  ): Promise<T>
  patch<T>(
    path: string,
    schema: ZodMiniType<T>,
    options?: ApiWriteOptions,
  ): Promise<T>
  put<T>(
    path: string,
    schema: ZodMiniType<T>,
    options?: ApiWriteOptions,
  ): Promise<T>
  /** A bodyless write, so it sends no `Content-Type` (STY-113 D8). */
  delete<T>(
    path: string,
    schema: ZodMiniType<T>,
    options?: Omit<ApiWriteOptions, "body">,
  ): Promise<T>
}

type ApiMethod = "GET" | "POST" | "PATCH" | "PUT" | "DELETE"

interface RequestHeaderOptions {
  readonly access: ApiAccess
  readonly body: unknown
  readonly idempotencyKey: string | undefined
}

interface FetchRequestInit {
  readonly method: ApiMethod
  readonly headers: Headers
  readonly body: unknown
  readonly signal: AbortSignal | undefined
}

/**
 * Builds the request headers: `Accept: application/json`, the asserted person on signed-in
 * writes (D4), `Content-Type: application/json` only when a body is sent (D14, ADR-020),
 * and the optional write idempotency key (STY-129).
 */
function buildRequestHeaders(
  method: ApiMethod,
  personId: () => string | null,
  { access, body, idempotencyKey }: RequestHeaderOptions,
): Headers {
  const headers = new Headers({ Accept: "application/json" })
  if (method !== "GET" && access === "signed-in") {
    const person = personId()
    if (person !== null) headers.set(PERSON_HEADER, person)
  }
  if (body !== undefined) headers.set("Content-Type", "application/json")
  if (idempotencyKey !== undefined) {
    headers.set(IDEMPOTENCY_HEADER, idempotencyKey)
  }
  return headers
}

/**
 * Resolves a route path under `/api/v1` on the editor's own origin and appends any
 * structured query parameters. Refuses `..`, `.`, empty segments, backslashes, `?` or `#`
 * in `path`, and refuses empty query parameter names.
 */
function buildApiUrl(path: string, query: ApiQueryParams | undefined): URL {
  const url = new URL(API_PATH + path, window.location.origin)
  // A path names one route: no `..` or `.` segment, empty segment, backslash, query or
  // fragment, so a segment built from an ID can't steer the call elsewhere.
  if (/\/\/|\\|[?#]/.test(path) || url.pathname !== API_PATH + path) {
    throw new TypeError(`Not a Roadmaps API path: ${path}`)
  }
  if (query === undefined) return url
  for (const [key, value] of Object.entries(query)) {
    if (key === "") {
      throw new TypeError("Roadmaps API query parameter name is empty")
    }
    if (value !== undefined) url.searchParams.set(key, value)
  }
  return url
}

/** Sends the same-origin `fetch` request, mapping transport failures to `network`. */
async function fetchApiResponse(
  url: URL,
  { method, headers, body, signal }: FetchRequestInit,
): Promise<Response> {
  try {
    return await fetch(url, {
      method,
      headers,
      body: body === undefined ? null : JSON.stringify(body),
      signal: signal ?? null,
    })
  } catch (error) {
    throw new AppError("network", {
      message: "Roadmaps API request did not complete",
      cause: error,
    })
  }
}

/** Parses and validates a 2xx JSON body against its generated contract schema. */
async function parseResponseBody<T>(
  response: Response,
  schema: ZodMiniType<T>,
  method: ApiMethod,
  path: string,
): Promise<T> {
  const parsed = schema.safeParse(await response.json().catch(() => undefined))
  if (!parsed.success) {
    throw new AppError("invalid-response", {
      message: `Roadmaps API answer to ${method} ${path} doesn't match its contract`,
    })
  }
  return parsed.data
}

/**
 * Calls `/api/v1` on the editor's origin with `fetch`'s defaults (`cors` mode, same-origin
 * credentials), so the session cookie goes with each call and the person header is never
 * dropped. A write (a POST, a PATCH, a PUT or a DELETE) asserts the signed-in person (D4);
 * the API's own answers are parsed with the generated schemas, its refusals through
 * `toApiError`.
 */
export function createApiHttpClient({
  personId,
  onPersonMismatch,
  onActivity,
}: ApiHttpClientOptions): ApiHttpClient {
  async function send<T>(
    method: ApiMethod,
    path: string,
    schema: ZodMiniType<T>,
    {
      access = "signed-in",
      activity = access === "signed-in",
      query,
      signal,
      body,
      idempotencyKey,
    }: ApiWriteOptions,
  ): Promise<T> {
    const headers = buildRequestHeaders(method, personId, {
      access,
      body,
      idempotencyKey,
    })
    const url = buildApiUrl(path, query)
    const response = await fetchApiResponse(url, {
      method,
      headers,
      body,
      signal,
    })

    if (!response.ok) {
      const error = await toApiError(response)
      if (error.code === "auth.person_mismatch") onPersonMismatch()
      throw error
    }

    const data = await parseResponseBody(response, schema, method, path)
    // Only a success the caller will see: not one it cancelled, nor one it can't read.
    signal?.throwIfAborted()
    if (activity) onActivity()
    return data
  }

  async function sendCancellable<T>(
    method: ApiMethod,
    path: string,
    schema: ZodMiniType<T>,
    options: ApiWriteOptions,
  ): Promise<T> {
    try {
      return await send(method, path, schema, options)
    } finally {
      // Cancellation overrides any outcome: reject with the caller's abort reason.
      options.signal?.throwIfAborted()
    }
  }

  return {
    get: (path, schema, options = {}) =>
      sendCancellable("GET", path, schema, options),
    post: (path, schema, options = {}) =>
      sendCancellable("POST", path, schema, options),
    patch: (path, schema, options = {}) =>
      sendCancellable("PATCH", path, schema, options),
    put: (path, schema, options = {}) =>
      sendCancellable("PUT", path, schema, options),
    delete: (path, schema, options = {}) =>
      sendCancellable("DELETE", path, schema, options),
  }
}

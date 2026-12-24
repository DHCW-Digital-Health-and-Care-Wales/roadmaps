/**
 * Transport-agnostic failure categories (ADR-002). The UI picks localised copy from the
 * kind alone (ADR-008), so `message` is developer diagnostics only — never UI copy.
 */
export type AppErrorKind =
  | "unauthenticated"
  | "forbidden"
  /**
   * The data source refused a write to a part of it that is protected from this
   * account, which may change the rest: nothing was written (ADR-012).
   */
  | "protected"
  | "not-found"
  | "rate-limited"
  | "network"
  /** The data source's answer doesn't match its own API. */
  | "invalid-response"
  /** The data source answered, but its content isn't in the agreed format (ADR-009). */
  | "invalid-data"
  /** The data source doesn't offer this yet (the API's stub repository, STY-107 D1). */
  | "not-implemented"
  | "unknown"

/**
 * The kinds whose recourse lies with whoever keeps the data source (the spreadsheet's
 * owner, or an admin), so their copy is worded per data source (DEF-046).
 */
export const SOURCE_WORDED_ERROR_KINDS = [
  "forbidden",
  "protected",
  "not-found",
  "invalid-data",
] as const satisfies readonly AppErrorKind[]

export type SourceWordedErrorKind = (typeof SOURCE_WORDED_ERROR_KINDS)[number]

export interface AppErrorOptions {
  /** Developer diagnostics; defaults to the kind. Never shown to users. */
  message?: string | undefined
  /** Whether retrying the same operation may succeed; defaults per kind. */
  retryable?: boolean | undefined
  /** Transport status code (e.g. HTTP), when there is one. */
  status?: number | undefined
  cause?: unknown
}

const retryableByDefault: ReadonlySet<AppErrorKind> = new Set([
  "rate-limited",
  "network",
])

export class AppError extends Error {
  override readonly name = "AppError"
  readonly kind: AppErrorKind
  readonly retryable: boolean
  readonly status: number | undefined

  constructor(kind: AppErrorKind, options: AppErrorOptions = {}) {
    const { message = kind, retryable, status, cause } = options
    super(message, cause === undefined ? undefined : { cause })
    this.kind = kind
    this.retryable = retryable ?? retryableByDefault.has(kind)
    this.status = status
  }
}

export function isAppError(value: unknown): value is AppError {
  return value instanceof AppError
}

/** Whether `value` says the session has ended (a 401). */
export function isUnauthenticated(value: unknown): boolean {
  return isAppError(value) && value.kind === "unauthenticated"
}

/** A refusal after which the person's own role or membership is to be checked. */
export type AccessRefusal = Extract<AppErrorKind, "forbidden" | "not-found">

export function isAccessRefusal(kind: AppErrorKind): kind is AccessRefusal {
  return kind === "forbidden" || kind === "not-found"
}

/**
 * The access refusal `value` is, if it is one. Read by kind, as a refusal from in front
 * of the API carries no code.
 */
export function accessRefusal(value: unknown): AccessRefusal | undefined {
  return isAppError(value) && isAccessRefusal(value.kind)
    ? value.kind
    : undefined
}

/** Normalises any thrown value to an `AppError`, keeping the original as `cause`. */
export function toAppError(error: unknown): AppError {
  if (isAppError(error)) return error
  return new AppError("unknown", {
    message: error instanceof Error ? error.message : undefined,
    cause: error,
  })
}

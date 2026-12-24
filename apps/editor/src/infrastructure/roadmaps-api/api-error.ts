import { type ErrorCode, zErrorResponse } from "@roadmaps/api-types"

import { AppError, type AppErrorKind, type AppErrorOptions } from "@/lib/errors"

interface Mapping {
  kind: AppErrorKind
  retryable: boolean
}

/**
 * Each of the API's error codes as the editor's failure. Typed by the generated codes,
 * so a code the API adds fails the editor's typecheck until it is mapped here (ADR-017
 * _Errors_). Several codes may share a kind, which alone picks the copy (ADR-008).
 */
const BY_CODE: Record<ErrorCode, Mapping> = {
  "auth.unauthenticated": { kind: "unauthenticated", retryable: false },
  "auth.person_mismatch": { kind: "unauthenticated", retryable: false },
  "auth.provider_not_enabled": { kind: "unknown", retryable: false },
  "auth.provider_unavailable": { kind: "unknown", retryable: true },
  "authz.forbidden": { kind: "forbidden", retryable: false },
  "request.origin_not_allowed": { kind: "unknown", retryable: false },
  "request.unsupported_media_type": { kind: "unknown", retryable: false },
  "request.not_found": { kind: "not-found", retryable: false },
  "request.method_not_allowed": { kind: "unknown", retryable: false },
  "request.invalid": { kind: "unknown", retryable: false },
  // A write's own refusals, which the repository reads by code and params (STY-128,
  // STY-132, STY-144, STY-154, STY-185, STY-242, STY-243, CHO-082).
  "request.idempotency_conflict": { kind: "unknown", retryable: false },
  "roadmap.short_name_taken": { kind: "unknown", retryable: false },
  "roadmap.choice_not_listed": { kind: "unknown", retryable: false },
  "roadmap.conflict": { kind: "unknown", retryable: false },
  "roadmap.publication_conflict": { kind: "unknown", retryable: false },
  "roadmap.snapshot_unreadable": { kind: "unknown", retryable: false },
  "scratch.version_conflict": { kind: "unknown", retryable: false },
  "scratch.unreadable": { kind: "unknown", retryable: false },
  "family.name_taken": { kind: "unknown", retryable: false },
  "family.conflict": { kind: "unknown", retryable: false },
  "family.limit_reached": { kind: "unknown", retryable: false },
  "category.name_taken": { kind: "unknown", retryable: false },
  "category.conflict": { kind: "unknown", retryable: false },
  "category.limit_reached": { kind: "unknown", retryable: false },
  "organisation.name_taken": { kind: "unknown", retryable: false },
  "organisation.abbreviation_taken": { kind: "unknown", retryable: false },
  "organisation.conflict": { kind: "unknown", retryable: false },
  "organisation.limit_reached": { kind: "unknown", retryable: false },
  "tag.retired": { kind: "unknown", retryable: false },
  "tag.limit_reached": { kind: "unknown", retryable: false },
  // An invitation write's refusals, which `ApiMembersRepository` reads by code into
  // typed outcomes (STY-110 D14).
  "invitation.already_pending": { kind: "unknown", retryable: false },
  "invitation.not_pending": { kind: "unknown", retryable: false },
  "invitation.role_not_found": { kind: "unknown", retryable: false },
  "invitation.email_domain_not_allowed": { kind: "unknown", retryable: false },
  "invitation.pending_limit_reached": { kind: "unknown", retryable: false },
  // Any invitation token but a valid pending one's, refused alike (STY-110 D14).
  "invitation.unavailable": { kind: "not-found", retryable: false },
  "member.last_admin": { kind: "unknown", retryable: false },
  "member.role_not_found": { kind: "unknown", retryable: false },
  "assignment.not_eligible": { kind: "unknown", retryable: false },
  "service.not_ready": { kind: "unknown", retryable: true },
  "service.unavailable": { kind: "unknown", retryable: true },
  "server.internal_error": { kind: "unknown", retryable: true },
}

/**
 * The failure of an answer that is no envelope, or holds a code this build doesn't know:
 * the API's two plain-text refusals (400 and 413), an answer from in front of it, or a
 * newer API's.
 */
function byStatus(status: number): Mapping {
  switch (status) {
    case 401:
      return { kind: "unauthenticated", retryable: false }
    case 403:
      return { kind: "forbidden", retryable: false }
    case 404:
      return { kind: "not-found", retryable: false }
    case 429:
      return { kind: "rate-limited", retryable: true }
    case 400:
    case 413:
      return { kind: "unknown", retryable: false }
    default:
      return status >= 500 && status < 600
        ? { kind: "unknown", retryable: true }
        : { kind: "invalid-response", retryable: false }
  }
}

/**
 * An `AppError` from the API, with the envelope's code and params, which only
 * infrastructure reads (e.g. `auth.person_mismatch`, D8, or a refusal's `fields`,
 * STY-128): the UI picks copy by `kind` alone (ADR-008).
 */
export class ApiError extends AppError {
  /** The envelope's code; `undefined` for an answer that is no envelope, or a newer code. */
  readonly code: ErrorCode | undefined
  /**
   * The envelope's params, unchecked: a reader parses what it needs. Never put in the
   * message. `undefined` for an answer that is no envelope.
   */
  readonly params: Readonly<Record<string, unknown>> | undefined

  constructor(
    kind: AppErrorKind,
    options: AppErrorOptions & {
      code: ErrorCode | undefined
      params?: Readonly<Record<string, unknown>> | undefined
    },
  ) {
    super(kind, options)
    this.code = options.code
    this.params = options.params
  }
}

/**
 * The `ApiError` for an answer from the API that is not a success (any non-2xx), reading
 * its body. Its message holds the status and a known code, never the body's own text. It
 * resolves for a body it cannot read, an aborted request's included, so a caller holding
 * an abort signal checks it afterwards.
 */
export async function toApiError(response: Response): Promise<ApiError> {
  const { status } = response
  const body: unknown = await response.json().catch(() => undefined)
  const envelope = zErrorResponse.safeParse(body)
  const code = envelope.success ? envelope.data.code : undefined
  const { kind, retryable } =
    code === undefined ? byStatus(status) : BY_CODE[code]
  return new ApiError(kind, {
    message: `Roadmaps API request failed with HTTP ${String(status)}${code ? ` (${code})` : ""}`,
    status,
    retryable,
    code,
    params: envelope.success ? envelope.data.params : undefined,
  })
}

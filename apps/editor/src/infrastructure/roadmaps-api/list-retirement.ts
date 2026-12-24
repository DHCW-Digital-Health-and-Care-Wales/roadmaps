import type { ZodMiniType } from "zod/mini"

import type { Category } from "@/domain/roadmap/category"
import type { Organisation } from "@/domain/roadmap/organisation"
import type { RetirementOutcome } from "@/domain/roadmap/tenant-lists-admin-repository"

import { refusalByCode, settleWrite } from "./settle-write"
import type { TenantApiContext } from "./tenant-api-context"

/** An entry of one of a tenant's lists, and whether to retire or reinstate it. */
interface Retirement<Answer, Entry> {
  list: "categories" | "organisations"
  id: string
  action: "retire" | "reinstate"
  schema: ZodMiniType<Answer>
  toEntry: (answer: Answer) => Entry
}

/**
 * Retires or reinstates a list's entry, a `POST` with no body. The API answers with the
 * entry as it is now, moved or already so. A replay can find that someone has since moved
 * it back, which leaves the write `unconfirmed` (STY-244 D8). That is checked once the
 * write has settled: thrown inside `send`, it would count as unreadable and be sent again.
 */
export async function sendRetirement<
  Answer,
  Entry extends Category | Organisation,
>(
  { http, tenantPath }: TenantApiContext,
  { list, id, action, schema, toEntry }: Retirement<Answer, Entry>,
): Promise<RetirementOutcome<Entry>> {
  const settled = await settleWrite(
    async (idempotencyKey) =>
      toEntry(
        await http.post(
          `${tenantPath}/${list}/${encodeURIComponent(id)}/${action}`,
          schema,
          { idempotencyKey },
        ),
      ),
    refusalByCode({ "request.not_found": "not-found" as const }),
  )
  if (settled.status === "refused") return { status: settled.refusal }
  if (settled.status === "unconfirmed") return { status: "unconfirmed" }
  const { answer: entry } = settled
  return (entry.retiredAt !== null) === (action === "retire")
    ? { status: "saved", entry }
    : { status: "unconfirmed" }
}

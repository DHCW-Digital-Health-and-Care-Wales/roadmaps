import { useState } from "react"

import { useAuth } from "@/features/auth/use-auth"

/**
 * Whether the results of `asked`, a search as one text, may be shown: any while the session
 * lasts, and then only those of the last one shown in it. The tab may be a disabled
 * account's, or one signed out of elsewhere: the API answers those as it does an expired
 * session, so what is held is no longer there to search (STY-320 S11).
 */
export function useMayShow(asked: string): boolean {
  const connected = useAuth().state.status === "connected"
  const [run, setRun] = useState<string | null>(null)
  if (connected && run !== asked) setRun(asked)
  return connected || run === asked
}

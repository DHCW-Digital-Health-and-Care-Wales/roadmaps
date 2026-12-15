import { createContext } from "svelte"

/** What the shell shows about the app itself, decided by the composition root. */
export interface AppInfo {
  /** The footer's version: the package version and commit of a CI build, or `dev`. */
  readonly version: string
  /** Where the phase banner's feedback link goes (https); no link when unset. */
  readonly feedbackUrl?: string | undefined
  /** Where the footer's repository link goes (https); no link when unset. */
  readonly repositoryUrl?: string | undefined
}

const [getAppInfoContext, setAppInfoContext, hasAppInfoContext] =
  createContext<AppInfo>()

/** Provides the app's version and links to descendant components. */
export function provideAppInfo(info: AppInfo | (() => AppInfo)): AppInfo {
  const getInfo = typeof info === "function" ? info : () => info
  return setAppInfoContext({
    get version() {
      return getInfo().version
    },
    get feedbackUrl() {
      return getInfo().feedbackUrl
    },
    get repositoryUrl() {
      return getInfo().repositoryUrl
    },
  })
}

export function useAppInfo(): AppInfo {
  if (!hasAppInfoContext()) {
    throw new Error(
      "useAppInfo requires provideAppInfo() in an ancestor component",
    )
  }
  return getAppInfoContext()
}

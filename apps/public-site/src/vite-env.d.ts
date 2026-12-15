/// <reference types="vite/client" />

/** Deployed address of the site root (ending in `/`), injected by `vite.config.ts`. */
declare const __SITE_URL__: string

// Provided by the roadmaps-data plugin in vite.config.ts.
declare module "virtual:roadmaps" {
  const roadmaps: import("./lib/types").Roadmap[]
  export default roadmaps
}

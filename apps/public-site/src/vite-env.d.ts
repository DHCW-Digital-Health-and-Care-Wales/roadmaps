/// <reference types="vite/client" />

// Provided by the roadmaps-data plugin in vite.config.ts.
declare module "virtual:roadmaps" {
  const roadmaps: import("./lib/types").Roadmap[]
  export default roadmaps
}

// Emitted as a standalone JSON asset so roadmap data is not billed to the JS bundle.
declare module "virtual:roadmaps-url" {
  const roadmapsUrl: string
  export default roadmapsUrl
}

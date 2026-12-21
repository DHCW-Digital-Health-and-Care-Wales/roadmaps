/// <reference types="vite/client" />

// Build-time snapshot for prerendering (src/entry-server.tsx) and tests
// (src/test-setup.ts) only. Never import from client code — use
// `virtual:roadmaps-url` so roadmap JSON stays out of the client JS bundle.
declare module "virtual:roadmaps" {
  const roadmaps: import("./lib/types").Roadmap[]
  export default roadmaps
}

// Emitted as a standalone JSON asset so roadmap data is not billed to the JS bundle.
declare module "virtual:roadmaps-url" {
  const roadmapsUrl: string
  export default roadmapsUrl
}

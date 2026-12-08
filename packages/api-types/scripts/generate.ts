// `pnpm api-types:generate`: writes src/generated/ from apps/api/openapi.json and
// src/public/generated/ from apps/api/openapi-public.json.
import { CONTRACTS, generate } from "./contract.ts"

for (const { document, generated } of CONTRACTS) {
  await generate(generated, document)
}

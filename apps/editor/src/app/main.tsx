import { RouterProvider } from "@tanstack/react-router"
import { StrictMode } from "react"
import { createRoot } from "react-dom/client"

import {
  createInvitationTokenStore,
  takeInvitationToken,
} from "@/features/auth/invitation-token"

import { composeApp } from "./composition"
import { AppProviders } from "./providers"
import { createAppRouter } from "./router"
import "@/styles/globals.css"

const rootElement = document.getElementById("root")
if (!rootElement) {
  throw new Error("Root element #root not found in index.html")
}

// An invitation link's token leaves the address before anything else reads it, the
// router included, and is held in memory in API mode alone (STY-112 D5, D15, D16).
const taken = takeInvitationToken(window.location.hash.replace(/^#/, ""))
if (taken) {
  window.history.replaceState(window.history.state, "", `#${taken.rest}`)
}

const services = composeApp()
const invitationToken = createInvitationTokenStore()
if (taken && services.authClient.mode === "api")
  invitationToken.hold(taken.token)
const router = createAppRouter({
  auth: services.authClient,
  heldState: services.heldState,
  keptSearch: services.keptSearch,
  invitationToken,
})

createRoot(rootElement).render(
  <StrictMode>
    <AppProviders services={services}>
      <RouterProvider router={router} />
    </AppProviders>
  </StrictMode>,
)

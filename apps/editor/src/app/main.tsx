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

// An invitation link's token goes into memory and out of the address before anything
// else reads it, the router included (STY-112 D5, D15).
const invitationToken = createInvitationTokenStore()
const taken = takeInvitationToken(window.location.hash.replace(/^#/, ""))
if (taken) {
  invitationToken.hold(taken.token)
  window.history.replaceState(window.history.state, "", `#${taken.rest}`)
}

const services = composeApp()
const router = createAppRouter({
  auth: services.authClient,
  heldState: services.heldState,
  invitationToken,
})

createRoot(rootElement).render(
  <StrictMode>
    <AppProviders services={services}>
      <RouterProvider router={router} />
    </AppProviders>
  </StrictMode>,
)

import type { IdentityProvider } from "@/domain/auth/api-session"
import type { AuthErrorCode, AuthState } from "@/domain/auth/auth-client"
import type {
  EditableItemField,
  EditableRoadmapField,
  RoadmapChoiceField,
} from "@/domain/roadmap/roadmap-changes"
import type { RoadmapPlacement } from "@/domain/roadmap/roadmap-placement"
import type { ShortNameProblem } from "@/domain/roadmap/short-name"
import type { AppErrorKind, SourceWordedErrorKind } from "@/lib/errors"

/**
 * English copy: the source of truth for every message key (ADR-008). Other catalogues
 * are typed against this shape. Keys are camelCase; plural keys carry CLDR suffixes.
 * Use `{{key}}` for plain values, `{{n, number}}` for formatted numbers and
 * `<strong>…</strong>` for inline `<Trans>` emphasis; `apps/editor/src/i18n/catalogue.test.ts`
 * enforces tag, placeholder, `$t()` and plural parity across catalogues.
 */
export const en = {
  common: {
    appName: "DHCW Roadmap Editor",
    /**
     * The header's name beside the DHCW logo, which already says "DHCW"; the document
     * title and the home link keep the full `appName`.
     */
    headerName: "Roadmap Editor",
    /** The header's name on narrow screens. */
    shortAppName: "Roadmaps",
    loading: "Loading…",
    retry: "Retry",
    close: "Close",
    cancel: "Cancel",
    tryAgain: "Try again",
    /** A page notice's close button, read by assistive technology. */
    dismiss: "Dismiss message",
    /** The item or person the page's address names (STY-315, STY-327). */
    linked: {
      /** Marks it. */
      label: "From your link",
      /** Its name as it takes focus, for assistive technology. */
      name: "{{name}}, from your link",
    },
    /** The languages content is written in, beside their `EN` and `CY` tags (STY-274). */
    contentLanguages: { en: "English", cy: "Welsh" },
    /**
     * People's names as one list (`formatNameList`, STY-168 D9): "Carys Evans, Rhys
     * Pritchard and Nia Williams", or the first few and a count of the rest.
     */
    nameList: {
      /** Between the names before the last two. */
      separator: ", ",
      last: "{{names}} and {{last}}",
      /** Before a last name starting with a vowel, where Welsh writes "ac". */
      lastBeforeVowel: "{{names}} and {{last}}",
      others_one: "{{names}} and {{count, number}} other",
      others_other: "{{names}} and {{count, number}} others",
    },
    /** A time left, e.g. "1 minute and 49 seconds". */
    duration: {
      minutes_one: "{{count, number}} minute",
      minutes_other: "{{count, number}} minutes",
      seconds_one: "{{count, number}} second",
      seconds_other: "{{count, number}} seconds",
      minutesAndSeconds:
        '$t(common.duration.minutes, {"count": {{minutes}} }) and $t(common.duration.seconds, {"count": {{seconds}} })',
    },
    /** A calendar date written out, e.g. "1 October 2026". */
    date: "{{day}} {{month}} {{year}}",
    months: {
      january: "January",
      february: "February",
      march: "March",
      april: "April",
      may: "May",
      june: "June",
      july: "July",
      august: "August",
      september: "September",
      october: "October",
      november: "November",
      december: "December",
    },
  },
  layout: {
    skipToContent: "Skip to main content",
    /** The header's menu of the theme and the session's action (STY-056). */
    account: "Account",
    /** API mode: the same menu's name, with the signed-in person's (STY-109 D19). */
    accountOf: "Account, {{name}}",
    /** Said after the service name in the home link's name: "Roadmap Editor home". */
    homeSuffix: "home",
    /** The DHCW logo's alternative text: the organisation's name. */
    logoAlt: "Digital Health and Care Wales",
    /** Said after a link's name when it opens another tab. */
    opensInNewTab: "(opens in a new tab)",
    phase: {
      tag: "Beta",
      text: "This is a new service. Your feedback will help us improve it.",
      feedback: "Give feedback",
    },
    /** The shell's navigation (STY-054): beside the page, or in a drawer on a phone. */
    navigation: {
      /** The navigation landmark's name. */
      label: "Roadmaps",
      /** The button that opens the drawer, and the drawer's title. */
      menu: "Menu",
      closeMenu: "Close menu",
      /** API mode: above the navigation, the organisation whose workspace it is (STY-109). */
      organisation: "Organisation",
      /** The desktop navigation's button, folding it to a rail of icons (D5). */
      fold: "Fold the navigation",
      /** The same button while folded. */
      unfold: "Open the navigation",
      /** The edge that sets the open navigation's width (STY-064): its name, and what it says it is. */
      resize: "Resize the navigation",
      width: "{{width, number}} pixels wide",
      /**
       * How many roadmaps have unpublished changes (STY-055): the navigation's count, the
       * list of them in the Disconnect question, and the menu button's name, which adds
       * it to "Menu" while there are any (D4).
       */
      unpublished_zero: "No roadmaps have unpublished changes",
      unpublished_one: "{{count, number}} roadmap has unpublished changes",
      unpublished_other: "{{count, number}} roadmaps have unpublished changes",
      menuUnpublished:
        '$t(layout.navigation.menu), $t(layout.navigation.unpublished, {"count": {{roadmaps}} })',
      /**
       * API-mode navigation change counts (STY-219 D2): describes the filter rather than
       * a breakdown — editors see both possible reasons even when only one is present;
       * Viewers see unpublished draft changes only.
       */
      changesEditor_zero:
        "No roadmaps with your private edits or unpublished draft changes",
      changesEditor_one:
        "{{count, number}} roadmap with your private edits or unpublished draft changes",
      changesEditor_other:
        "{{count, number}} roadmaps with your private edits or unpublished draft changes",
      menuChangesEditor:
        '$t(layout.navigation.menu), $t(layout.navigation.changesEditor, {"count": {{roadmaps}} })',
      changesViewer_zero: "No roadmaps with unpublished draft changes",
      changesViewer_one:
        "{{count, number}} roadmap with unpublished draft changes",
      changesViewer_other:
        "{{count, number}} roadmaps with unpublished draft changes",
      menuChangesViewer:
        '$t(layout.navigation.menu), $t(layout.navigation.changesViewer, {"count": {{roadmaps}} })',
    },
    footer: {
      copyright: "© Digital Health and Care Wales",
      repository: "View on GitHub",
      version: "Version {{version}}",
    },
  },
  landing: {
    tagline:
      "Keep your products' public roadmaps up to date: now, next and later.",
    source: "Your roadmaps are currently sourced from Google Sheets.",
    accessNote:
      "You'll need to connect Google so the app can load your roadmaps.",
  },
  auth: {
    connect: "Connect Google",
    reconnect: "Reconnect",
    disconnect: "Disconnect",
    status: {
      initializing: "Getting ready…",
      ready: "Not connected",
      connecting: "Connecting…",
      connected: "Google connected",
      expired: "Session expired",
      error: "Connection failed",
    } satisfies Record<AuthState["status"], string>,
    errors: {
      "script-load-failed":
        "Google couldn't be reached. Check your internet connection and try again.",
      "access-denied":
        "Access wasn't granted, so your roadmaps can't be loaded.",
      "scope-not-granted":
        "Access to Google Sheets is needed to load your roadmaps. Connect again and allow it.",
      unknown:
        "Something went wrong while connecting to Google. Please try again.",
      "popup-closed":
        "The Google window was closed before connecting finished.",
      "popup-blocked":
        "Your browser blocked the Google window. Allow pop-ups for this site and try again.",
      // API mode (STY-107 D9): no Google in these.
      "session-check-failed":
        "The editor couldn't check whether you're signed in. Check your internet connection and try again.",
      "sign-in-failed": "Signing in couldn't start. Try again in a moment.",
      /** Under `auth.signOutFailed`. */
      "sign-out-failed": "You're still signed in. Try again in a moment.",
      "person-mismatch":
        "Someone else signed in to the editor in this browser, so this tab signed you out.",
      /** Under `auth.api.signOutAllIncomplete`. */
      "sign-out-all-incomplete":
        "This session had already ended, so your other sessions are still signed in. Sign in, then choose Sign out everywhere again.",
    } satisfies Record<AuthErrorCode, string>,
    /** Confirmations, shown as a notice at the top of the page (no toasts). */
    notifications: {
      disconnected: "Disconnected from Google",
      /** API mode. */
      "signed-out": "Signed out",
    },
    /** API mode: a sign-out that didn't happen. The reason is `auth.errors.sign-out-failed`. */
    signOutFailed: "Couldn't sign you out",
    /** A failed "Stay connected": the reason (`auth.errors.*`) goes between the two. */
    renewal: {
      failed: "Couldn't keep you connected",
      reconnectLater: "You'll need to reconnect when your session ends.",
      /** API mode. */
      failedApi: "Couldn't keep you signed in",
      signInLater: "You'll need to sign in again when your session ends.",
    },
    /**
     * Asked when an action that needs a session is pressed after it expired; the action
     * carries on once reconnected. A Reconnect from here that fails says why under
     * `failed`, from `auth.errors.*`.
     */
    reconnectDialog: {
      title: "Your session has expired",
      description:
        "Reconnect to Google to carry on. Your changes are kept in this tab.",
      failed: "Couldn't reconnect",
      /**
       * API mode (STY-109 D11, D18): sign in again in a new tab, then say so here. A check
       * that finds no session says `notYet`; one that can't answer says why under `failed`.
       */
      api: {
        description:
          "Sign in again in a new tab, then come back here to carry on. Your changes are kept in this tab.",
        waiting: "Come back here once you've signed in on the new tab.",
        signedIn: "I've signed in",
        notYet: "You're not signed in yet.",
        failed: "Couldn't check your sign-in",
      },
    },
    /** The warning two minutes before the session ends. */
    sessionWarning: {
      title: "Your session is about to end",
      /** Shown with a live countdown, and announced each minute and at 30 seconds. */
      endsIn: "Your session ends in {{remaining}}.",
      afterwards: "After that, you'll need to reconnect.",
      stayConnected: "Stay connected",
      /** API mode (STY-109 D6, 4A): the idle limit, which Stay signed in extends. */
      afterwardsApi: "After that, you'll need to sign in again.",
      staySignedIn: "Stay signed in",
      /** API mode: the 10-hour limit, which only signing in again moves. */
      limitIn: "Your session reaches its 10-hour limit in {{remaining}}.",
      limitAfterwards:
        "Sign in again in a new tab to keep working. Your changes stay in this tab.",
    },
    /** API mode's words for the session (STY-109): no Google in these. */
    api: {
      signOut: "Sign out",
      signOutEverywhere: "Sign out everywhere",
      signInAgain: "Sign in again",
      /** The status the header's live region says, as `auth.status` in Sheets mode. */
      status: {
        initializing: "Getting ready…",
        ready: "Signed out",
        connecting: "Signing in…",
        connected: "Signed in",
        expired: "Session expired",
        error: "Not signed in",
      } satisfies Record<AuthState["status"], string>,
      /** Another person's sign-in, when it took this tab's unsynced local edits with it (STY-198 S2). */
      personMismatchDiscarded: {
        title: "Someone else signed in on this browser",
        description:
          "Unsynced edits in this tab were discarded and this tab signed out, while edits saved privately stay safe. Sign in with your account to carry on.",
      },
      /**
       * Sign out everywhere from a session that had already ended: the API couldn't end
       * the others (STY-109 S3).
       */
      signOutAllIncomplete: "Couldn't sign you out everywhere",
      /** The tab's organisation is no longer one of the person's (STY-109 D14). */
      tenantRemoved:
        "You're no longer a member of that organisation, so this tab has left it.",
      tenantRemovedDiscarded: {
        title: "You're no longer a member of that organisation",
        description:
          "Your private edits to its roadmaps were permanently deleted.",
      },
      /** After the person removed themselves from an organisation (STY-113 D14, STY-198 S2). */
      left: "You left <organisation />.",
      leftDiscarded:
        "You left <organisation />. Your private edits to its roadmaps were permanently deleted.",
      /** Sign out while unsynced local edits remain in this tab (STY-109 D10, STY-198 S1). */
      signOutQuestion: {
        title: "Discard unsynced edits and sign out?",
        description_one:
          "{{count, number}} roadmap has unsynced edits in this tab that signing out will discard, and this can't be undone. Edits saved privately stay safe on your account.",
        description_other:
          "{{count, number}} roadmaps have unsynced edits in this tab that signing out will discard, and this can't be undone. Edits saved privately stay safe on your account.",
        listLabel_one: "{{count, number}} roadmap with unsynced edits",
        listLabel_other: "{{count, number}} roadmaps with unsynced edits",
        confirm: "Discard edits and sign out",
      },
    },
  },
  /** API mode's sign-in, refusals and what follows a sign-in (STY-109, Design 2B). */
  signIn: {
    title: "Sign in to Roadmap Editor",
    withProvider: {
      google: "Sign in with Google",
      entra: "Sign in with Microsoft",
      local_mock: "Sign in with the test provider",
    } satisfies Record<IdentityProvider, string>,
    accessNote: "Access is by invitation from an admin at your organisation.",
    /** A sign-in that didn't finish: the API's `sign_in_failed`, or a code it doesn't know. */
    failed: {
      title: "Couldn't sign you in",
      description: "Sign-in didn't finish. Try signing in again.",
    },
    cancelled: "Sign-in was cancelled before it finished.",
    /** The API couldn't say which providers it enables, or enables none (STY-123). */
    unavailable: {
      title: "Couldn't load sign-in",
      description:
        "Check your internet connection and try again. If it keeps happening, contact Digital Health and Care Wales support.",
    },
    backToRoadmaps: "Back to roadmaps",
    backToSignIn: "Back to sign in",
    tryDifferentAccount: "Try a different account",
    /** Refusals with a page of their own (STY-109 D13). */
    notInvited: {
      kicker: "Invitation required",
      title: "You haven't been invited",
      description:
        "The account you signed in with doesn't have access to the Roadmap Editor yet. Ask an admin at your organisation to send you an invitation link.",
    },
    personDisabled: {
      title: "Your account has been disabled",
      description:
        "Your Roadmap Editor access has been turned off. Contact Digital Health and Care Wales support if you think this is a mistake.",
    },
    entraRequired: {
      title: "Microsoft sign-in is required",
      description:
        "Your account now signs in with Microsoft, which the Roadmap Editor can't do yet. Ask an admin at your organisation for help.",
    },
    /** The API's callback, while the session check answers (STY-109 D16). */
    signingIn: "Signing you in…",
    /** The startup session check couldn't answer (STY-109 D16). */
    checkFailed: {
      title: "Couldn't check your sign-in",
      description: "Check your internet connection and try again.",
    },
    /** A sign-in opened in a new tab, once done (STY-109 D11). */
    signedIn: {
      title: "You're signed in",
      description: "You can close this tab and return to your work.",
      link: "Go to your roadmaps",
    },
    /** Signed in, with no organisation (STY-109 D4). */
    noOrganisation: {
      signedInAs: "Signed in as {{name}}",
      title: "No organisation access",
      description:
        "You aren't a member of an organisation in the Roadmap Editor right now. Ask an admin at your organisation to send you an invitation link if you still need access.",
      account: "Go to your account",
    },
  },
  /** Opening an invitation link and accepting it (STY-112 Designs 1B and 2B, D5–D16). */
  invitation: {
    title: "You've been invited",
    checking: "Checking your invitation…",
    organisation: "Organisation",
    invitedBy: "Invited by",
    role: "Role",
    expires: "Expires",
    acceptWith: {
      google: "Accept and sign in with Google",
      entra: "Accept and sign in with Microsoft",
      local_mock: "Accept and sign in with the test provider",
    } satisfies Record<IdentityProvider, string>,
    emailHint: "You'll need to sign in with the invited email address.",
    /** Someone is already signed in in this browser (D12, D16). */
    signedIn: {
      title: "Already signed in as {{name}} in this browser",
      description:
        "Only accept if this invitation is for you. Accepting starts a fresh sign-in for the invited email address.",
    },
    /** Accepting couldn't start the sign-in; the invitation is still held (D14). */
    acceptFailed: {
      title: "Couldn't start sign-in",
      description: "Check your internet connection and try again.",
    },
    /** Accepting with unsynced local edits in the tab (D12, STY-198 S2). */
    discardQuestion: {
      title: "Discard unsynced edits?",
      description:
        "Accepting signs you in again in this browser, while edits saved privately stay safe.",
      discards_one:
        "Unsynced edits to {{count, number}} roadmap in this tab will be discarded, and this can't be undone.",
      discards_other:
        "Unsynced edits to {{count, number}} roadmaps in this tab will be discarded, and this can't be undone.",
      confirm: "Discard edits and accept",
    },
    /** Any token but a valid pending invitation's, or the API's callback refusing it (D6). */
    unavailable: {
      title: "This invitation link can't be used",
      description:
        "The link may have expired, been cancelled or already been used. Ask whoever sent you the link to send a new one.",
    },
    /** The callback found a verified email other than the invited one (D6). */
    emailMismatch: {
      title: "That account doesn't match this invitation",
      stepsTitle: "To accept your invitation",
      openLink:
        "Open the original invitation link from the message you were sent.",
      signInInvited: "Sign in with the account for the invited email address.",
    },
    /** The lookup, or the providers beside it, couldn't be read (D11). */
    lookupFailed: {
      title: "Couldn't check your invitation",
      description:
        "Check your internet connection and try again. If it keeps happening, contact Digital Health and Care Wales support.",
    },
    /** No token in memory: a refresh, a direct visit, or a sign-in that didn't finish (D10, D11). */
    reopen: {
      title: "Open your invitation link again",
      description:
        "This page can't keep your invitation after a refresh or once you leave it. Open the link from your message again to accept it.",
    },
  },
  /** The Account page (STY-109, Design 3B). */
  account: {
    title: "Account",
    backToRoadmaps: "Back to roadmaps",
    back: "Back",
    profile: "Profile and organisation",
    role: "Role",
    noOrganisation: "You aren't a member of an organisation yet.",
    /** Once the session has ended: the details wait for a new sign-in. */
    expired: "Your session has expired. Sign in again to see your account.",
    /** Shipped roles by their system key (STY-109 D19); any other shows its own name. */
    roles: {
      admin: {
        name: "Admin",
        summary:
          "Manage members, roles and lists, and edit and publish all your organisation's roadmaps.",
      },
      product_lead: {
        name: "Product lead",
        summary:
          "Create, edit and publish roadmaps you're assigned to, and view all your organisation's roadmaps.",
      },
      viewer: {
        name: "Viewer",
        summary:
          "View all your organisation's roadmaps, including unpublished roadmaps.",
      },
    },
    signInMethods: "Sign-in methods",
    providers: {
      google: "Google",
      entra: "Microsoft",
      local_mock: "Test provider",
    } satisfies Record<IdentityProvider, string>,
    lastSignedIn: "Last signed in {{date}} at {{time}}",
    neverSignedIn: "Not used to sign in yet",
    /**
     * A Product Lead's roadmaps, beside their role (STY-197 S6, S7): links, and where to
     * change who leads them (STY-170 D13, D24).
     */
    assignedRoadmaps: {
      title: "Assigned roadmaps",
      titleCount: "Assigned roadmaps ({{total, number}})",
      /** With one or more: the leads are changed from a roadmap's Manage menu. */
      hint: "To add a co-lead or unassign yourself, open a roadmap and choose Assigned leads from its Manage menu, or ask an admin.",
      /** With none, to a member who may add a roadmap. */
      noneHintAdd:
        "Ask an admin or an assigned lead to add you to a roadmap, or add one from the roadmap list.",
      /** With none, to any other member. */
      noneHint: "Ask an admin or an assigned lead to add you to a roadmap.",
      loadFailed: "Couldn't load the assigned roadmaps",
      /** The `Show all` toggle's names: they say whose (WCAG 2.5.3). */
      showAllNamed: "Show all {{total, number}} roadmaps assigned to you",
      showFewerNamed: "Show fewer roadmaps assigned to you",
    },
    sessions: "Sessions",
    sessionLimits:
      "Sessions end after 60 minutes without activity, or 10 hours after you sign in.",
    signOutEverywhereHint:
      "Sign out everywhere ends your sessions on every browser and device.",
    signOutEverywhereQuestion: {
      title: "Sign out everywhere?",
      description:
        "This ends your Roadmap Editor sessions on every browser and device, including this tab.",
      discards_one:
        "Unsynced edits to {{count, number}} roadmap in this tab will be discarded and can't be undone — edits saved privately stay safe.",
      discards_other:
        "Unsynced edits to {{count, number}} roadmaps in this tab will be discarded and can't be undone — edits saved privately stay safe.",
    },
  },
  /** API mode's tenant directory, `/$tenantSlug/members` (STY-178). */
  members: {
    /** The navigation's link to the page, beneath the families' (STY-113 D3). */
    link: "Members",
    title: "Members",
    /** Under the title, to a member who may manage members (STY-113 D12). */
    descriptionManage:
      "Manage people in <organisation />, their roles, invitations and roadmap assignments.",
    /** Under the title, to any other member. */
    description: "People in <organisation /> and the roadmaps they lead.",
    loading: "Loading members…",
    loadFailed: "Couldn't load the members",
    refreshFailed: "Couldn't refresh the members",
    /** In place of `errors.invalid-response`, which names the roadmap data. */
    invalidResponse: "The member list was in an unexpected format.",
    /** Once the session has ended, above the members read before. */
    expired: "Sign in again to load the latest members.",
    /** Once the session has ended, with no members read. */
    connectPrompt: "Sign in again to view the members.",
    count_zero: "No members",
    count_one: "{{count, number}} member",
    count_other: "{{count, number}} members",
    /** How many members hold each shipped role, after the count. */
    roleCount: {
      admin_one: "{{count, number}} Admin",
      admin_other: "{{count, number}} Admins",
      product_lead_one: "{{count, number}} Product lead",
      product_lead_other: "{{count, number}} Product leads",
      viewer_one: "{{count, number}} Viewer",
      viewer_other: "{{count, number}} Viewers",
    },
    /** How many members hold a role the organisation named itself. */
    customRoleCount: "{{name}}: {{count, number}}",
    /** "6 members · 2 Admins, 3 Product leads, 1 Viewer" */
    summary: "<strong>{{members}}</strong> · {{roles}}",
    noPending:
      "<strong>{{members}}</strong> · No pending invitations · {{roles}}",
    invite: {
      title: "Invite a member",
      email: "Work email address",
      hint: "Use an address ending in {{domains}}.",
      provider: "Sign-in provider",
      assignment:
        "You can assign roadmaps to a Product lead once they accept the invitation.",
      create: "Create invitation link",
      loading: "Loading invitation details…",
      existing:
        "{{name}} already uses this address. Check their role in Members before inviting them again.",
      invalid:
        "Enter a work email address using English letters, numbers and punctuation.",
      domain: "Use an email address allowed by this sign-in provider.",
      alreadyPending:
        "This address already has an invitation. Go to Pending invitations and choose Re-invite for a new link.",
      limit:
        "There are too many pending invitations. Try again when someone accepts an invitation or one expires.",
      notPending:
        "This invitation is no longer pending. Check the members and invitations below.",
      createGone:
        "We couldn't find your organisation. Check that you still have access.",
      reissueDomain:
        "This email address is no longer allowed. Ask your colleague for another work address and create a new invitation.",
      reissueProvider:
        "This sign-in option is no longer available. Create a new invitation with an available sign-in option.",
      interrupted:
        "Your session ended before we could create the link. Try again.",
      gone: "This invitation has already gone.",
      unconfirmed:
        "We couldn't confirm the invitation. Check Pending invitations before trying again.",
      failed: "We couldn't create the link. Try again.",
      sessionExpired: "Sign in again to create the link.",
      roleMissing: "That role is no longer available. Choose another role.",
      providerDisabled:
        "That sign-in provider is no longer available. Check the sign-in options.",
      rolesFailed: "Couldn't load the roles",
      providersFailed: "Couldn't load the sign-in options",
      listFailed: "Couldn't load pending invitations",
      loadingList: "Loading pending invitations…",
      pending: "Pending invitations ({{total, number}})",
      by: "Invited by {{name}}",
      platform: "Issued by a platform administrator",
      expires: "{{issuer}} · Expires {{date}}",
      expiredOn: "{{issuer}} · Expired {{date}}",
      expiredBadge: "Expired",
      reissue: "Re-invite",
      confirm: "Send a new link to {{email}}?",
      replaces:
        "The current link will stop working straight away. Copy the new link and send it to your colleague.",
      send: "Create new link",
      created: "Invitation created",
      once: "Copy and send this link now. It's shown once.",
      only: "It expires in seven days ({{date}}) and works only for {{email}}.",
      link: "One-time invitation link",
      copyLink: "Copy link",
      message: "Message to paste into an email or Teams",
      bilingual: "Bilingual (Welsh & English)",
      copyMessage: "Copy message",
      copied: "Copied",
      manual: "Select the text and copy it using your device.",
      done: "Done",
      recovery:
        "The link can only be shown once. Go to Pending invitations and choose Re-invite for a new link.",
      text: "Hi,\n\nI've invited you to join {{organisation}} on the DHCW Roadmap Editor.{{role}}\n\nOpen this one-time link by {{date}} and sign in with {{email}}.\n{{invitationUrl}}\n\nThanks,\n{{name}}",
      role: "Your role will be {{role}}.",
    },
    /** After the signed-in person's own name. */
    you: "(you)",
    /** For a link to someone whose membership has ended or to nobody, alike (STY-327 S3). */
    linkedMissing: "This link doesn't lead to anyone who is a member now.",
    columns: {
      member: "Member",
      role: "Role",
      assignedRoadmaps: "Assigned roadmaps",
      lastSignIn: "Last sign-in",
      actions: "Actions",
    },
    /** The roadmaps each member leads, or why none are listed (STY-182, STY-169 D8). */
    assignedRoadmaps: {
      /** An Admin edits every roadmap without being assigned. */
      all: "All roadmaps (Admin)",
      /** A Viewer leads none. */
      readOnly: "Read-only",
      /** A member who may lead roadmaps, assigned to none. */
      notLeading: "Not leading any roadmaps yet",
      loading: "Loading roadmaps…",
      /** Read out in place of a dash. */
      unknown: {
        failed: "Not loaded",
        none: "No roadmaps",
      },
      /** The `Show all` toggle's names: they say whose (WCAG 2.5.3). */
      showAllNamed: "Show all {{total, number}} roadmaps for {{name}}",
      showFewerNamed: "Show fewer roadmaps for {{name}}",
      loadFailed: "Couldn't load the assigned roadmaps",
    },
    /** After a member's first email, when they have more. */
    moreEmails: "+{{extra, number}} more",
    /** On a phone, under the member's email. */
    lastSignedIn: "Last signed in {{date}}",
    notSignedIn: "Not signed in yet",
    /** Beside a member who can't sign in (STY-113 D12). */
    disabled: "Account disabled",
    /** Member and invitation changes (STY-113 S3). */
    manage: {
      /** On each member's row, before their name for assistive technology. */
      open: "Manage",
      disabledNote: "Their account is disabled, so they can't sign in.",
      save: "Save changes",
      saving: "Saving…",
      removeHeading: "Remove from organisation",
      removeHint:
        "Ends {{name}}'s access to <organisation /> straight away. Past roadmap history stays.",
      removeHintSelf:
        "Ends your access to <organisation /> straight away. Past roadmap history stays.",
      remove: "Remove member",
      /** While the roles load, for assistive technology. */
      rolesLoading: "Loading roles…",
      soleAdmin: {
        titleSelf: "You're the only Admin",
        title: "{{name}} is the only Admin",
        descriptionSelf:
          "<organisation /> must keep at least one Admin. Make another member an Admin before changing your role or leaving. We recommend keeping at least two Admins.",
        description:
          "<organisation /> must keep at least one Admin. Make another member an Admin before changing their role or removing them. We recommend keeping at least two Admins.",
      },
      /** What a role change does beyond the role, read from its permissions (D14). */
      warnings: {
        endsAssignments:
          "{{name}} will be unassigned from their roadmaps straight away.",
        endsAssignmentsSelf:
          "You'll be unassigned from your roadmaps straight away.",
        deletesPrivateEdits:
          "Any edits they saved privately on roadmaps they can no longer edit will be permanently deleted.",
        deletesPrivateEditsSelf:
          "Any edits you saved privately on roadmaps you can no longer edit will be permanently deleted.",
        deletesPrivateEditsTab: "That includes your edits in this tab.",
        keepsPrivateEdits:
          "{{name}} will still be able to edit every roadmap, and their edits saved privately won't be deleted.",
        keepsPrivateEditsSelf:
          "You'll still be able to edit every roadmap, and your edits saved privately won't be deleted.",
        revokesInvitations:
          "Pending invitations they sent will be revoked straight away.",
        revokesInvitationsSelf:
          "Pending invitations you sent will be revoked, and you'll no longer be able to manage members.",
        /** In place of `endsAssignments`, once the assignments are read (STY-169 D3). */
        endsCount_one:
          "{{name}}'s {{count, number}} active roadmap assignment will be removed straight away.",
        endsCount_other:
          "{{name}}'s {{count, number}} active roadmap assignments will be removed straight away.",
        endsCountSelf_one:
          "Your {{count, number}} active roadmap assignment will be removed straight away.",
        endsCountSelf_other:
          "Your {{count, number}} active roadmap assignments will be removed straight away.",
      },
      /** Another Admin changed the member's role while the panel was open (STY-169 D7). */
      roleChangedMeanwhile:
        "{{name}}'s role changed to {{role}} while this was open. Check your changes before saving.",
      /** The roadmaps the member leads (STY-169 D9, D10, 1B2, 1B4, 1B5). */
      roadmaps: {
        heading: "Assigned roadmaps ({{selected, number}} selected)",
        hint: "Choose which roadmaps {{name}} can edit and publish.",
        hintSelf: "Choose which roadmaps you can edit and publish.",
        count_one: "{{count, number}} active roadmap",
        count_other: "{{count, number}} active roadmaps",
        filter: "Filter roadmaps",
        /** Read out while a filter narrows the list. */
        showing: "Showing {{shown, number}} of {{total, number}} roadmaps",
        noMatch: "No roadmaps match the filter “{{query}}”",
        clearFilter: "Clear filter",
        none: "There are no roadmaps to assign yet.",
        /** In place of the checklist, by the role chosen. */
        admin:
          "Admins can edit and publish every roadmap without being assigned.",
        viewer:
          "Viewers have read-only access to all roadmaps. Change {{name}}'s role to Product lead to assign specific roadmaps.",
        viewerSelf: "Viewers have read-only access to all roadmaps.",
        other: "Members with this role can't be assigned roadmaps.",
        selfDemotion:
          "Once you change your role, another admin will need to assign your roadmaps.",
      },
      /** An assignment write that stopped Save changes, and what saved before it (D7). */
      assignments: {
        title: "Not all changes were saved",
        failedAssign: "We couldn't assign <roadmap />. Try again.",
        failedUnassign: "We couldn't unassign <roadmap />. Try again.",
        unconfirmed:
          "We couldn't confirm the change to <roadmap />. Check the roadmaps below before trying again.",
        notEligible:
          "{{name}} can no longer be assigned roadmaps. Check their role before trying again.",
        notFound:
          "<roadmap /> is no longer available. The roadmaps below are up to date.",
        forbidden:
          "You can no longer assign roadmaps. Ask another admin if you need to.",
        assigned: "Assigned: <roadmaps />.",
        unassigned: "Unassigned: <roadmaps />.",
      },
      /** Before saving a direct unassignment (STY-169 D6, 1B6, 3B2). */
      unassign: {
        title_one: "Unassign {{name}} from <title />?",
        title_other: "Unassign {{name}} from {{count, number}} roadmaps?",
        description_one:
          "They'll lose edit access to this roadmap straight away, and any edits they saved privately on it will be permanently deleted.",
        description_other:
          "They'll lose edit access to these roadmaps straight away, and any edits they saved privately on them will be permanently deleted.",
        /** After the first three roadmaps listed. */
        others_one: "and {{count, number}} other",
        others_other: "and {{count, number}} others",
        /** `count` roadmaps would be left with no lead; `<title />` names the one. */
        lastLead_one:
          "<title /> will have no assigned product leads — only admins will be able to edit it until a lead is assigned.",
        lastLead_other:
          "{{count, number}} of these roadmaps will have no assigned product leads — only admins will be able to edit them until a lead is assigned.",
        confirm: "Unassign and save",
      },
      failed: "We couldn't change the role. Try again.",
      /** A role change no answer confirmed held back the roadmaps chosen (STY-169 D7). */
      unconfirmed:
        "We couldn't confirm the role change, so no roadmaps were assigned or unassigned. Check the role below before trying again.",
      roleMissing: "That role is no longer available. Choose another role.",
      interrupted:
        "Your session ended before we could save the change. Try again.",
    },
    remove: {
      title: "Remove {{name}} from <organisation />?",
      description:
        "Their access to <organisation /> ends straight away, and any edits they saved privately in this organisation will be permanently deleted. Their past roadmap history isn't affected, and their access to any other organisations stays unchanged.",
      titleSelf: "Leave <organisation />?",
      descriptionSelf:
        "Your access to <organisation /> ends straight away, and any unsynced edits or edits saved privately in this organisation will be permanently deleted. Your past roadmap history isn't affected, and your access to any other organisations stays unchanged.",
      discards_one:
        "That includes your private edits to {{count, number}} roadmap in this tab.",
      discards_other:
        "That includes your private edits to {{count, number}} roadmaps in this tab.",
      confirmSelf: "Leave organisation",
      failed: "We couldn't remove the member. Try again.",
    },
    revoke: {
      /** On an active pending invitation's row, before its email for assistive technology. */
      open: "Revoke",
      /** On an expired invitation's row: revokes it with no question (D6). */
      dismiss: "Dismiss",
      title: "Revoke the invitation for {{email}}?",
      description:
        "The one-time link sent to {{email}} will stop working straight away. You can invite them again at any time.",
      confirm: "Revoke invitation",
      failed: "We couldn't revoke the invitation. Try again.",
    },
    /** Another Admin's change left this member the only one meanwhile (1C2). */
    lastAdmin: {
      title: "The organisation must keep an Admin",
      description:
        "<organisation /> must keep at least one Admin. Make another member an Admin first. We recommend keeping at least two Admins.",
    },
    notice: {
      revoked: "Revoked the invitation for {{email}}.",
      dismissed: "Dismissed the expired invitation for {{email}}.",
      notPending:
        "The invitation for {{email}} is no longer pending. The lists below are up to date.",
      invitationGone: "The invitation for {{email}} has already gone.",
      roleChanged: "{{name}} is now {{role}}.",
      roleChangedSelf: "Your role is now {{role}}.",
      /** A save of `Manage member` that assigned or unassigned roadmaps (STY-169 D7). */
      assignmentsSaved: "Saved {{name}}'s roadmap assignments.",
      assignmentsSavedSelf: "Saved your roadmap assignments.",
      assignmentsSavedRole:
        "{{name}} is now {{role}}, and their roadmap assignments are saved.",
      assignmentsSavedRoleSelf:
        "Your role is now {{role}}, and your roadmap assignments are saved.",
      /** A change to the person's own role that the session couldn't confirm (D8). */
      roleUnconfirmed:
        "We couldn't confirm your role change. Refresh the page to continue.",
      removed: "Removed {{name}} from <organisation />.",
      memberGone: "{{name}} is no longer a member of <organisation />.",
      unconfirmed:
        "We couldn't confirm the change. Check the members and invitations below before trying again.",
      dismissFailed: "We couldn't dismiss the invitation. Try again.",
      refresh:
        "You left <organisation />, but this page couldn't catch up. Refresh it to continue.",
    },
  },
  roadmaps: {
    title: "Your roadmaps",
    /** API mode's, as the list is the organisation's (STY-170 D5). */
    titleApi: "Roadmaps",
    refresh: "Refresh",
    /**
     * A roadmap's menu, in its header, for a member who may change something about it
     * (STY-306).
     */
    manage: "Manage",
    /** In Manage: opens the roadmap dialog, as Edit in "Product details" does (STY-065 S5). */
    editDetails: "Edit product details",
    loading: "Loading roadmaps…",
    count_zero: "No roadmaps",
    count_one: "{{count, number}} roadmap",
    count_other: "{{count, number}} roadmaps",
    unpublishedCount_one: "{{count, number}} not published",
    unpublishedCount_other: "{{count, number}} not published",
    // "3 roadmaps, 1 not published": the nested keys keep each part's plural forms.
    countWithUnpublished:
      '$t(roadmaps.count, {"count": {{total}} }), $t(roadmaps.unpublishedCount, {"count": {{unpublished}} })',
    /** The link to the families, categories and organisations page. */
    familiesLink: "Families, categories and organisations",
    /** The heading over the roadmaps in no product family, when others have one. */
    noFamily: "No product family",
    /** The shell's navigation's own entries (STY-054); its roadmaps are their titles. */
    navigation: {
      /** The link to the roadmap list, the home page (D4). */
      all: "All roadmaps",
      /** A roadmap with unpublished changes: its title, then what its dot shows (STY-055 D1). */
      changed: "<name />, unpublished changes",
      /** API-mode roadmap accessible name and rail tooltip carrying change cues (STY-219 D3). */
      changeStatePrivate: "<name />, $t(roadmaps.privateEdits.cue)",
      changeStateDraft: "<name />, $t(roadmaps.draftStatus.unpublishedChanges)",
      changeStateBoth:
        "<name />, $t(roadmaps.privateEdits.cue), $t(roadmaps.draftStatus.unpublishedChanges)",
      /** Spelled-out reasons under a roadmap's name in the API-mode changes filter when both apply (2C3). */
      changeReasonsBoth:
        "$t(roadmaps.privateEdits.cue) · $t(roadmaps.draftStatus.unpublishedChanges)",
      /** The box at the top of the navigation (STY-061, STY-317 S6). */
      filter: {
        /** The box's name and placeholder, and the rail's button that opens it (S9). */
        label: "Filter roadmaps",
        clear: "Clear filter",
        /** Said once typing pauses (S6). */
        found_zero: "No roadmaps match the filter",
        found_one: "{{count, number}} roadmap matches the filter",
        found_other: "{{count, number}} roadmaps match the filter",
        /** In place of the families while nothing matches (S4). */
        noMatch: "No roadmaps match the filter “{{query}}”",
        /** Beneath it in API mode: a link to search the organisation instead (STY-320 S12). */
        searchAll: "Search everything for “{{query}}”",
        /** Said once the box is emptied (S5). */
        cleared: "Filter cleared. Showing all roadmaps.",
      },
      /** Said as the count of changes no longer narrows the list (STY-063 S2). */
      showingAll: "Showing all roadmaps",
      /** Said as the count of unpublished changes narrows the list to them (STY-063 S1). */
      showingChanged_one: "Showing only the roadmap with unpublished changes",
      showingChanged_other:
        "Showing only the {{count, number}} roadmaps with unpublished changes",
      /** Said as the API-mode change count narrows navigation (STY-219 D2, D5). */
      showingChangesEditor_one:
        "Showing only the roadmap with your private edits or unpublished draft changes",
      showingChangesEditor_other:
        "Showing only the {{count, number}} roadmaps with your private edits or unpublished draft changes",
      showingChangesViewer_one:
        "Showing only the roadmap with unpublished draft changes",
      showingChangesViewer_other:
        "Showing only the {{count, number}} roadmaps with unpublished draft changes",
      /** Closing and opening the families in the navigation (STY-062). */
      families: {
        /** The button's words while any family is open, and what a screen reader names it (S3). */
        closeAll: "Close all",
        closeAllName: "Close all families",
        /** Its words once every family is closed. */
        openAll: "Open all",
        openAllName: "Open all families",
        /** Said as the button is pressed (S3). */
        allClosed: "All families closed",
        allOpened: "All families open",
        /** Accessible names for closed families in API mode, naming only reasons present inside (STY-219 D3). */
        containsPrivate: "<name />, contains roadmaps with your private edits",
        containsDraft:
          "<name />, contains roadmaps with unpublished draft changes",
        containsBoth:
          "<name />, contains roadmaps with your private edits or unpublished draft changes",
      },
    },
    /** Adding and changing an entry of any shared list, whichever list it is in (STY-274). */
    sharedLists: {
      /** An entry's name, over its English and its Welsh. */
      name: "Name",
      welshOptional: "Welsh (optional)",
      /** In place of an entry's Welsh, or of an abbreviation in either language, when it has none. */
      noWelsh: "None",
      /** Under an entry's name in the interface's language: its name in the other one. */
      otherName: "Welsh: <name />",
      noWelshName: "No Welsh name",
      /** Heads the column of each entry's Change button. */
      actions: "Actions",
      /** A list's tab, or a confirmation's group of roadmaps, with how many it holds. */
      counted: "{{name}} ({{total, number}})",
      /** Each followed by the entry's name, for assistive technology. */
      change: "Change",
      retire: "Retire",
      reinstate: "Reinstate",
      /** Which entries of a list show, once any is retired: each is `counted`. */
      view: {
        label: "Show active or retired",
        active: "Active",
        retired: "Retired",
      },
      /** Under a retired entry's name, the day it was retired. */
      retiredOn: "Retired {{date}}",
      changeTitle: "Change <name />",
      retireTitle: "Retire <name />?",
      reinstateTitle: "Reinstate <name />?",
      /** Before an entry can be retired. */
      checkingUsage: "Checking what uses it…",
      save: "Save changes",
      errors: {
        blank: "Enter a name",
        /** The name holds a character no one can see, often from pasted text (CHO-080). */
        "invisible-character":
          "This name has a hidden character. Clear the name and type it again.",
      },
      /** Asked before a change that affects roadmaps. */
      confirm: {
        title: "Change <name /> on its roadmaps?",
        public:
          "Published roadmaps show the change on the public site after its next nightly update.",
        publicApi:
          "Published roadmaps show the change on the public site after its next update.",
        /** Between a field's old and new value, where a sighted reader sees an arrow. */
        changesTo: "changes to",
        /** How many use the entry, each said only when any does (API mode). */
        publishedVersions: "Published versions: {{total, number}}",
        sharedDrafts: "Shared drafts: {{total, number}}",
        /**
         * For an organisation, which items use: "Published versions: 3 items on 2 roadmaps",
         * the nested keys keeping each part's plural forms. An item in both is in each count.
         */
        publishedVersionItems:
          'Published versions: $t(roadmaps.sharedLists.confirm.items, {"count": {{items}} }) on $t(roadmaps.count, {"count": {{roadmaps}} })',
        sharedDraftItems:
          'Shared drafts: $t(roadmaps.sharedLists.confirm.items, {"count": {{items}} }) on $t(roadmaps.count, {"count": {{roadmaps}} })',
        items_one: "{{count, number}} item",
        items_other: "{{count, number}} items",
        privateEdits:
          "This doesn't count private edits that haven't been saved to a shared draft.",
        /** Over the roadmaps the change affects, each once. */
        published: "Published roadmaps",
        draftsOnly: "In shared drafts only",
        /** Google Sheets mode, in place of `draftsOnly`. */
        notPublished: "Not published",
        /** After a roadmap whose published version uses the entry and whose shared draft doesn't. */
        notInDraft: "(no longer in its shared draft)",
        /** Ends a list, for roadmaps that couldn't be named. */
        others_one: "+ {{count, number}} other roadmap",
        others_other: "+ {{count, number}} other roadmaps",
        /** Returns to the form, with what was typed. */
        back: "Back to edit",
      },
      /** What a write did, at the foot of the page. */
      notice: {
        added: "<name /> added",
        changed: "<name /> changed",
        retired: "<name /> retired. You can find it under Retired.",
        reinstated: "<name /> reinstated. It can be chosen again.",
        /** Someone retired it while its form was open, and a retired entry can't be changed. */
        retiredMeanwhile:
          "<name /> has been retired, so your change wasn't saved. You can reinstate it under Retired.",
        changedPublic:
          "<name /> changed. The public site shows it after its next nightly update.",
        changedPublicApi:
          "<name /> changed. The public site shows it after its next update.",
      },
      /** A change stopped by someone else's. */
      refused: {
        description:
          "Nothing was saved. Choose which to keep for each, then save again.",
        yours: "Your change",
        theirs: "Current value",
        keepMine: "Keep mine",
        useTheirs: "Use theirs",
      },
    },
    /** A roadmap whose own family or category differs from the lists' (STY-027 S4, S8). */
    lists: {
      outOfStep: "Doesn't match its family or category",
      familyNotListed: "Family isn't listed",
      /** Fixing a roadmap whose copied family or category cells differ from the lists (STY-030). */
      match: {
        /** Beside a family the list doesn't have, which "Make it match" can't fix (S3). */
        chooseFamily: "Choose its family under Product details.",
        action: "Make it match",
        confirm: {
          title: "Make <title /> match its family and category?",
          description:
            "This roadmap is published. The public site shows the change after its next nightly update.",
          descriptionApi:
            "This roadmap is published. The public site shows the change after its next update.",
          action: "Make it match",
        },
        notice: {
          matched: "<title /> now matches its family and category",
          matchedPublic:
            "<title /> now matches its family and category. The public site shows it after its next nightly update.",
          matchedPublicApi:
            "<title /> now matches its family and category. The public site shows it after its next update.",
          changed:
            "This roadmap changed while you were looking. Nothing was changed.",
          failed: "Couldn't make the roadmap match",
        },
      },
    },
    /** Adding a roadmap from the list, in the roadmap dialog (STY-041). */
    add: {
      /** The list's button, and the dialog's heading. */
      title: "Add a roadmap",
      submit: "Add roadmap",
      shortName: "Short name",
      titleHint: "The name the public site shows.",
      /** Under the short name, while it gives an address (S3). */
      addressHint:
        "Its public address will end “{{address}}”. It can't be changed here later.",
      /** In place of `addressHint`, until the short name gives an address. */
      shortNameHint:
        "It ends the roadmap's public address. It can't be changed here later.",
      note: "It starts not published, with no items. The public site doesn't show it until you publish it.",
      /** Why a field can't be sent, or was refused (S4, S6); a blank title is `roadmaps.edit.productNameRequired`. */
      errors: {
        shortName: {
          blank: "Enter a short name",
          "invalid-character": "Use only letters, numbers, spaces and hyphens",
          "too-long": "Use {{max, number}} characters or fewer",
          "no-address": "Include a letter from a to z, or a number",
          taken: "This short name is already in use. Choose another.",
        } satisfies Record<ShortNameProblem | "taken", string>,
        notListed: {
          familyId: "This family is no longer listed. Choose another.",
          categoryId: "This category is no longer listed. Choose another.",
        } satisfies Record<RoadmapChoiceField, string>,
      },
      failed: {
        title: "Couldn't add the roadmap",
      },
      /** On the new roadmap's page (S5). */
      added: "<title /> was added. It isn't published yet.",
    },
    /** A roadmap's facts, on its card and under the title of its page (STY-065 S2). */
    facts: {
      /** Names the list of facts on a roadmap's page. */
      name: "Roadmap details",
      /** Before the status label, so it is not read as the service's phase. */
      status: "Status:",
      /** The free-text field the public site shows, not who may edit (STY-168 D4). */
      productLead: "Public product lead: {{name}}",
      /**
       * On a card, in place of the public product lead where leads are assigned
       * (STY-170 D8): `names` is up to two leads by name, the rest counted, or "None".
       */
      assignedLeads: "Assigned leads: {{names}}",
      updated: "Updated {{date}}",
    },
    /** A roadmap's badge on its card, and the title of its page's notice. */
    notPublished: "Not published",
    /** A card's tag, to a Product Lead, on a roadmap they may edit (STY-170 D13). */
    assignedToYou: "Assigned to you",
    /** The roadmap list's switch between every roadmap and the reader's (STY-196 S1). */
    listView: {
      label: "Roadmaps view",
      all: "All roadmaps ({{total, number}})",
      assigned: "Assigned to you ({{total, number}})",
    },
    /** The roadmap list's `Assigned to you` view (STY-196 S1, S3). */
    assigned: {
      count_one: "Showing {{count, number}} roadmap assigned to you",
      count_other: "Showing {{count, number}} roadmaps assigned to you",
      // "Showing 3 roadmaps assigned to you, 1 not published".
      countWithUnpublished:
        '$t(roadmaps.assigned.count, {"count": {{total}} }), $t(roadmaps.unpublishedCount, {"count": {{unpublished}} })',
      empty: {
        title: "No roadmaps assigned to you yet",
        description:
          "Ask an assigned lead or an admin to add you to a roadmap.",
        /** To a member who may add a roadmap. */
        descriptionAdd:
          "Add a roadmap, or ask an assigned lead or an admin to add you to one.",
        showAll: "Show all roadmaps",
      },
    },
    /** A list past its first few: roadmap links (STY-170 D14), a filter's choices. */
    linkList: {
      showAll: "Show all {{total, number}}",
      showFewer: "Show fewer",
    },
    /** Under "Not published" in its page's notice, beside "Publish roadmap" (STY-065 S4). */
    notPublishedNote: "The public site doesn't show this roadmap.",
    /**
     * API-mode shared-draft and active-publication status cue under Assigned leads in the
     * roadmap header (STY-228, Design 3A).
     */
    draftStatus: {
      published:
        "<strong>Published</strong> · {{date}} · No unpublished draft changes.",
      publishedFallback:
        "<strong>Published</strong> · No unpublished draft changes.",
      unpublishedChanges: "Unpublished draft changes",
      unpublishedChangesNote:
        "You're viewing the shared draft. The public site shows the version published on {{date}}.",
      unpublishedChangesNoteFallback:
        "You're viewing the shared draft. The public site shows the version currently published.",
      /** Draft header (`3A2`) when the signed-in editor also holds private edits on screen (STY-249 D1, D5). */
      unpublishedChangesWithPrivate: "Unpublished changes",
      unpublishedChangesWithPrivateNote:
        "You're viewing the latest shared draft and your private edits. The public site shows the version published on {{date}}.",
      unpublishedChangesWithPrivateNoteFallback:
        "You're viewing the latest shared draft and your private edits. The public site shows the version currently published.",
      /** Draft header and earlier-version link opening the active published snapshot (STY-229 S2). */
      viewPublished: "View published version",
      /** Draft header (`3A2`) link comparing the published version with the latest draft (STY-278 S11). */
      seeChanges: "See what's changed",
      reviewDraft: "Review draft",
      publishAfterReview: "You can publish after reviewing the changes.",
      privateExcluded:
        "Your private edits won't be included when you review or publish the shared draft.",
    },
    /**
     * Read-only saved roadmap snapshot view, shareable links and recovery states
     * (`STY-229` S2, S6, S8; `STY-250` D1–D5: `F · Framed paper` for every saved snapshot).
     */
    snapshots: {
      /** Local save date and time, e.g. "18 November 2026, 14:20". */
      dateTime: "{{date}}, {{time}}",
      backToDraft: "Back to shared draft",
      /** Primary action on an unpublished saved snapshot page (`STY-218` D2). */
      publishThisVersion: "Publish this version",
      /** Expanded accessible name for Publish this version, starting with its visible label (WCAG 2.5.3). */
      publishThisVersionDated: "Publish this version — saved on {{date}}",
      copyLink: "Copy link",
      /** Expanded accessible name for Copy link, starting with its visible label (WCAG 2.5.3). */
      copyLinkName: "Copy link to this saved version",
      linkCopied: "Link copied to clipboard.",
      linkCopyFailed:
        "Couldn't copy the link automatically. Copy it from your browser's address bar instead.",
      /** On a saved version beside Copy link, or after the save time on a phone (`STY-305`). */
      readOnly: "Read only",
      kind: {
        published: "Published version",
        latestDraft: "Latest draft",
        earlier: "Earlier version",
      },
      savedBy: "Saved by {{author}}",
      lastPublished: "Last published {{date}}",
      author: {
        system: "System",
        platformJob: "Platform job",
        unavailable: "Name unavailable",
      },
      loading: "Loading saved version…",
      loadFailed: "Couldn't load this saved version",
      refreshFailed: "Couldn't refresh this saved version",
      expired:
        "Sign in again to check this saved version and its current publication status.",
      connectPrompt: "Sign in to open this saved version.",
      empty: {
        title: "No items in this saved version",
        description: "This saved version had no roadmap items.",
      },
      notFound: {
        title: "Saved version not available",
        description:
          "This link doesn't match a saved version you can open here. It may have been entered wrongly, or it may belong to a roadmap you don't have access to.",
      },
      unreadable: {
        title: "This saved version can't be read",
        description:
          "This saved version can't be opened in its current format. Choose another version or return to the shared draft.",
        descriptionDated:
          "The version saved on {{date}} can't be opened in its current format. Choose another version or return to the shared draft.",
        chooseAnother: "Choose another version",
      },
      /** Paginated snapshot history panel and filters (`STY-188` S1, S6–S8, D12–D15; `STY-251` S1–S2). */
      history: {
        trigger: "History",
        title: "Version history",
        listLabel: "Saved versions",
        filterLabel: "Filter version history",
        filterAll: "All versions",
        filterPublished: "Published versions",
        viewingHeading:
          "Viewing {{date}} — load older versions to reach it in this list.",
        neverPublishedSelection:
          "The version you're viewing hasn't been published, so it isn't listed here.",
        neverPublishedSelectionDated:
          "The version saved on {{date}} hasn't been published, so it isn't listed here.",
        nonePublished: "No version of this roadmap has been published yet.",
        noneSaved: "No saved versions yet.",
        showAll: "Show all versions",
        loadOlder: "Load older versions",
        loading: "Loading version history…",
        loadingOlder: "Loading older versions…",
        loadedOlder_one: "Loaded {{count, number}} older version.",
        loadedOlder_other: "Loaded {{count, number}} older versions.",
        loadFailed: "Couldn't load version history",
        refreshFailed: "Couldn't refresh version history",
        loadOlderFailed: "Couldn't load older versions",
        expired: "Sign in again to load version history.",
        unavailable: "Version history isn't available for this roadmap.",
        /** Visually hidden suffix continuing a date link's visible label (WCAG 2.5.3). */
        openVersionSuffix: "— open saved version",
        /** The same, where choosing a version compares it (`STY-286` S10). */
        compareVersionSuffix: "— compare with this version",
        chooseToCompare:
          "Choose a version to compare with the one saved on {{date}}.",
        markers: {
          published: "Published",
          latestDraft: "Latest draft",
          viewing: "Viewing",
          /** The two versions compared, in the history of what a comparison shows (`STY-289` S3). */
          comparingFrom: "Comparing from",
          comparingTo: "Comparing to",
          /** The version a comparison keeps, so it can't be chosen (`STY-286` S10). */
          kept: "Already chosen",
        },
        done: "Done",
      },
    },
    /** The saves that changed an item or the product details, in a side panel (`STY-282`, `STY-289`). */
    history: {
      title: { item: "Item history", product: "Product details history" },
      /** Visually hidden, continuing the **History** button's label (WCAG 2.5.3). */
      of: { item: "of <item />", product: "of the product details" },
      added: "Added to {{placement}}",
      removed: "Removed, was in {{placement}}",
      moved: "Moved from {{from}} to {{to}}",
      /** The save the product details' history starts from. */
      created: "Roadmap created",
      /** A version on the page behind that changed nothing here. */
      unchanged: {
        item: "No change to this item.",
        product: "No change to the product details.",
      },
      loading: "Loading history…",
      loadFailed: "Couldn't load this history",
      refreshFailed: "Couldn't refresh this history",
      expired: "Sign in again to load this history.",
      unavailable: "This history isn't available.",
      /** Above the saves, to a reader with private edits to what it is of (STY-316 S14). */
      privateEdits: {
        item: "Your private edits to this item aren't listed until you save them to the shared draft.",
        product:
          "Your private edits to the product details aren't listed until you save them to the shared draft.",
      },
    },
    review: {
      title: "Review changes",
      view: "Review view",
      changes: "Changes",
      /** Heads the two versions in the changes' **View** menu, where the tabs are off screen (`STY-308`). */
      readInFull: "Read in full",
      publish: "Publish this draft…",
      question: "Publish this draft?",
      confirm: "Publish draft",
      /** Heads the briefing's summary, repeated in the confirmation (`STY-304`). */
      changesToPublish: "Changes to publish",
      removed: "Removed from {{place}} · <name />",
      private:
        "Your private edits are not included in these saved versions or in publication.",
      updated: "Last updated will change to {{date}}.",
      noDate: "The public site will no longer show a Last updated date.",
      identical:
        "Publishing changes which save is public. The content stays the same.",
      newer:
        "A newer draft has been saved. You're still reviewing the same two versions.",
      changed:
        "The published version has changed. Review the latest draft against it.",
      unpublished: "This roadmap is no longer published.",
      latest: "Review latest draft",
      earlier: "Open the reviewed draft as an earlier version",
      already: "The selected draft is already published.",
      original: "Original publication",
      newPublic: "A newer version is now published.",
      unreadable:
        "This draft couldn't be read. Try again or open the other saved version.",
      copyFailed: "Couldn't copy the link. Copy this address instead: {{url}}",
    },
    /**
     * Two saved versions of a roadmap compared, on one page: the older as From, the newer
     * as To, with changed words marked where they sit (`STY-278`).
     */
    comparison: {
      title: "Compare versions",
      /** Expanded accessible name for Copy link, starting with its visible label (WCAG 2.5.3). */
      copyLinkName: "Copy link to this comparison",
      connectPrompt: "Sign in to compare these versions.",
      loading: "Loading the two versions…",
      expired: "Sign in again to check these two versions.",
      refreshFailed: "Couldn't refresh the version saved on {{date}}",
      /** Leaves the comparison for the page it was started from. */
      stop: "Stop comparing",
      /** A menu, on a saved version and on a comparison, of what to compare it with (`STY-286`). */
      compareWith: {
        trigger: "Compare with…",
        /** Heads the menu's versions, naming the one that stays. */
        heading: "Compare the version saved on {{date}} with",
        before: "The version before it",
        published: "What the public sees now",
        latestDraft: "The latest draft",
        savedBy: "{{date}}, {{author}}",
        /** Beside the version the comparison already shows. */
        shown: "Shown",
        another: "Another version…",
        none: "This roadmap has no other saved version yet.",
        loading: "Loading versions…",
        failed: "Couldn't load the versions to compare with.",
      },
      from: "From",
      to: "To",
      /** On a phone, opens who saved the two versions and their notes. */
      savers: "Who saved them and why",
      saver: {
        from: "From: {{author}}",
        to: "To: {{author}}",
      },
      noNote: "No note",
      /**
       * The note over a comparison that says how much changed, then what (`STY-279`).
       * `line` is one sentence of whole phrases, each count or changed thing once: the
       * first of them opens it, and each other takes what is said so far as `before`.
       */
      briefing: {
        title: "Briefing",
        show: "Show full briefing",
        hide: "Hide full briefing",
        line: {
          moved_one: "{{count, number}} item moved",
          moved_other: "{{count, number}} items moved",
          added: {
            first_one: "{{count, number}} item added",
            first_other: "{{count, number}} items added",
            next: "{{before}}, {{count, number}} added",
            last: "{{before}} and {{count, number}} added",
          },
          removed: {
            first_one: "{{count, number}} item removed",
            first_other: "{{count, number}} items removed",
            next: "{{before}}, {{count, number}} removed",
            last: "{{before}} and {{count, number}} removed",
          },
          edited: {
            first_one: "{{count, number}} item edited",
            first_other: "{{count, number}} items edited",
            next: "{{before}}, {{count, number}} edited",
            last: "{{before}} and {{count, number}} edited",
          },
          productDetails: {
            first: "The product details were edited",
            next: "{{before}}, the product details edited",
            last: "{{before}} and the product details edited",
          },
          /** Always last, unless it is all that changed. */
          order: {
            first: "The order of items in {{places}} changed",
            last: "{{before}} and the order of items in {{places}} changed",
          },
          /** The last of several places whose order changed. */
          andPlace: {
            "recently-delivered": "{{places}} and {{place}}",
            now: "{{places}} and {{place}}",
            next: "{{places}} and {{place}}",
            later: "{{places}} and {{place}}",
            "delivered-this-year": "{{places}} and {{place}}",
            "not-doing": "{{places}} and {{place}}",
          } satisfies Record<RoadmapPlacement, string>,
          end: "{{changes}}.",
        },
        /**
         * Where the moved or added items just counted went, only for those that crossed
         * into or out of the delivered and Not doing sections: "(1 to Not doing)", or
         * "(to Not doing)" for the one item there is.
         */
        crossings: {
          all: "{{changes}} ({{places}})",
          some: "{{count, number}} {{place}}",
          movedTo: "to {{place}}",
          movedFrom: "from {{place}}",
          addedTo: "to {{place}}",
        },
        /** After the line, how many of the moved items were edited too. */
        alsoEdited: {
          one: "The moved item was also edited.",
          both: "Both moved items were also edited.",
          all: "All {{count, number}} moved items were also edited.",
          some_one: "{{count, number}} of the moved items was also edited.",
          some_other: "{{count, number}} of the moved items were also edited.",
        },
        groups: {
          moved: "Moved",
          addedOrRemoved: "Added or removed",
          edited: "Edited",
        },
        /** One change in a group, by its name, which goes to it. */
        entries: {
          moved: "<name />: <route>{{from}} to {{to}}</route>",
          order: "<name />: order of items changed",
          added: "<name />: added to {{place}}",
          removed: "<name />: removed, was in {{place}}",
          edited: "<name />: <fields />",
          /** A changed title among an entry's fields, with what it was. */
          renamed: "{{field}} (was “<title />”)",
        },
        same_one: "{{count, number}} item is the same in both versions.",
        same_other: "{{count, number}} items are the same in both versions.",
      },
      /** The way through the changes one by one, and which the reader is at (`STY-287`). */
      steps: {
        previous: "Previous change",
        next: "Next change",
        /** Before the reader has come to the first. */
        total_one: "{{count, number}} change",
        total_other: "{{count, number}} changes",
        at: "Change {{at, number}} of {{total, number}}",
        /** Said to a screen reader after a step, as focus stays on the button. */
        gone: "Change {{at, number}} of {{total, number}}: <name />",
        /** `gone`'s name for a change of order. */
        order: "order of items in {{place}}",
      },
      /** How the changes are shown, in the marked text or side by side (`STY-280`). */
      view: {
        label: "Show the changes",
        "marked-up": "Marked up",
        "before-and-after": "Before and after",
        /** Holds the choices where they don't fit on one row, and names the one in use (`STY-307`). */
        menu: "View",
        menuInUse: "View: {{view}}",
      },
      /** The two versions side by side, and what becomes of an item on either (`STY-280`). */
      sides: {
        older: "Older version",
        newer: "Newer version",
        /** In place of an item that version doesn't have. */
        missing: "Not in this version",
        /** On a moved item's older words, beside where it is now: "Was in Next". */
        wasIn: "Was in {{placement}}",
        /** Where a moved item was: "Moved to Now". */
        movedTo: "Moved to {{placement}}",
      },
      /** The two versions on a card that turns over, where two don't fit side by side (`STY-290`). */
      turning: {
        /** The button that turns the card, by the side it goes to. */
        show: { older: "Show older", newer: "Show newer" },
        /** Visually hidden, continuing that label (WCAG 2.5.3). */
        of: {
          item: "version of <item />",
          product: "version of the product details",
        },
        /** In place of the button, on an item the other version doesn't have. */
        onlyHere: "Only in this version",
        /** Under a field's name, where the other version has that field. */
        notFilledIn: "Not filled in",
      },
      showSame: "Show what's the same",
      hideSame: "Hide what's the same",
      /** The label of a panel that folds away what doesn't differ. */
      same: {
        items_one: "{{count, number}} item the same",
        items_other: "{{count, number}} items the same",
        fields_one: "{{count, number}} field the same",
        fields_other: "{{count, number}} fields the same",
        productDetails: "Product details the same",
      },
      /** An item's label, beside "Removed", "Moved from Next" and "Order changed". */
      added: "Added",
      edited: "Edited",
      /** Heard around marked words by a screen reader; the last two stand for white space. */
      marks: {
        removed: "removed:",
        added: "added:",
        end: "end of change",
        lineBreak: "line break",
        space: "space",
      },
      /** A changed field's name, with its language where the text has both. */
      fields: {
        title: {
          item: "Title",
          product: "Product name",
        },
        statusLabel: "Status",
        in: {
          en: "{{field}} (English)",
          cy: "{{field}} (Welsh)",
        },
      },
      identical: {
        title: "These two versions are the same",
        description: "Both hold the same roadmap items and product details.",
      },
      /** When nothing differs but Last updated, which one of the versions may not have. */
      onlyDate: {
        changed:
          "Only the date the roadmap was last updated has changed, from {{from}} to {{to}}.",
        added:
          "Only the date the roadmap was last updated has been added: {{to}}.",
        removed:
          "Only the date the roadmap was last updated has been removed: {{from}}.",
      },
      /** In place of a comparison, when a version couldn't be read. */
      failure: {
        one: "One of these versions couldn't be opened, so they can't be compared.",
        both: "Neither of these versions could be opened, so they can't be compared.",
        /** Heads what is said of a version: which it is and when it was saved, if known. */
        dated: "{{name}}, {{date}}",
        place: {
          first: "First version in this link",
          second: "Second version in this link",
        },
        open: "Open the version saved on {{date}}",
        unreadable: "This saved version can't be opened in its current format.",
      },
    },
    /**
     * Under a roadmap's facts, to a member who may not change it: a Viewer, or a
     * Product Lead not assigned to it (STY-139 S3).
     */
    readOnly: "Only admins and assigned product leads can change this roadmap.",
    /**
     * Who may edit a roadmap as its assigned leads, under its facts on its page in API
     * mode, apart from the public product lead (STY-180, STY-168 D4, D9).
     */
    assignedLeads: {
      label: "Assigned leads:",
      none: "None",
      /** The person reading, among the leads. */
      you: "{{name}} (you)",
      /** The name of the block under the facts. */
      group: "Assigned leads",
      /** Manage's item, before the leads are read. */
      menu: "Assigned leads",
      /** Manage's item, once they are. */
      menuCount: "Assigned leads ({{total, number}})",
      loadFailed: "Couldn't load the assigned leads",
      /**
       * In place of the leads, to a member who may not change the roadmap: who can help,
       * as they may ask. `names` is the leads, or the one lead, by name.
       */
      viewOnly: {
        none: "<strong>View only</strong> — no product leads are assigned yet. Ask an admin to assign a lead.",
        /** To a member who could lead it: they may ask its lead. */
        oneLead:
          "<strong>View only</strong> — led by {{names}}. Ask {{names}} or an admin if you need edit access.",
        leads:
          "<strong>View only</strong> — led by {{names}}. Ask an assigned lead or an admin if you need edit access.",
        /** To a member who may lead no roadmap: only an admin can give access. */
        viewer:
          "<strong>View only</strong> — led by {{names}}. Ask an admin if you need edit access.",
      },
      /** The `Assigned leads` side panel (D4, D10). */
      panel: {
        title: "Assigned leads",
        heading: "Who can edit this roadmap ({{total, number}})",
        headingUncounted: "Who can edit this roadmap",
        none: "No product leads are assigned to this roadmap yet.",
        adminNote:
          "As an admin, you can edit every roadmap without being assigned.",
        leadNote: "Admins can also edit every roadmap without being assigned.",
        /** Beside another lead, to a lead who may not unassign them. */
        coLead: "Co-lead",
        unassign: "Unassign",
        /** The accessible name of a lead's Unassign. */
        unassignNamed: "Unassign {{name}}",
        unassignMyself: "Unassign myself",
        publishing: "You can unassign yourself once publishing has finished.",
        assignLabel: "Assign a product lead",
        addCoLeadLabel: "Add a co-lead",
        choose: "Choose a product lead",
        assign: "Assign",
        addCoLead: "Add co-lead",
        eligible: "Only product leads can be assigned.",
        noCandidates: "There are no product leads to assign yet.",
        allAssigned: "Every product lead is already assigned.",
        publicHeading: "Shown on the public site",
        publicNote:
          "Changing assigned leads doesn't change what appears on the public site.",
        done: "Done",
        assigned: "{{name}} is now an assigned lead.",
        unassigned: "{{name}} is no longer an assigned lead.",
        notEligible:
          "{{name}} can no longer be assigned. The list of product leads is up to date now.",
        notFound:
          "That change couldn't be made. The roadmap or the person may have been removed, so the leads have been updated.",
        unconfirmed:
          "We couldn't confirm the change. Check the leads before trying again.",
      },
      /** Unassigning a lead (`3B2`), or the reader unassigning themselves (`3A3`, D2, D4, STY-198 S3). */
      unassign: {
        title: "Unassign {{name}} from <title />?",
        description:
          "They'll lose edit access to this roadmap straight away, and any edits they saved privately on it will be permanently deleted.",
        again: "You can assign {{name}} again at any time.",
        confirm: "Unassign {{name}}",
        titleSelf: "Unassign yourself from <title />?",
        descriptionSelf:
          "You'll lose edit access to this roadmap straight away, and any edits you saved privately on it will be permanently deleted.",
        descriptionSelfAdmin:
          "You'll still be able to edit this roadmap as an admin, and your edits saved privately won't be deleted.",
        discards_one:
          "You'll lose edit access straight away, and your {{count, number}} private edit on this roadmap will be permanently deleted. This can't be undone.",
        discards_other:
          "You'll lose edit access straight away, and your {{count, number}} private edits on this roadmap will be permanently deleted. This can't be undone.",
        confirmSelf: "Unassign myself",
        confirmSelfDiscarding: "Delete edits and unassign myself",
        /** `names` is the leads who stay, `count` how many. */
        remains_one: "{{names}} will remain an assigned lead.",
        remains_other: "{{names}} will remain assigned leads.",
        lastLead:
          "No product leads will be assigned — only admins will be able to edit this roadmap until a lead is assigned.",
      },
      /** Above the page once the reader has unassigned themselves (`3C4`, D7, STY-198 S3). */
      left: {
        title: "You're no longer assigned to <title />",
        discarded:
          "Your private edits were permanently deleted and this page is now view only.",
        viewOnly: "This page is now view only.",
        /** For a member who may still edit the roadmap without being assigned. */
        discardedOnly: "Your private edits were permanently deleted.",
      },
    },
    empty: {
      title: "No roadmaps yet",
      /** True of either data source: it names neither (DEF-046). */
      description: "Roadmaps will show here once they're added.",
    },
    /** In both modes, and in the write hold (STY-170 D21). */
    loadFailed: "Couldn't load the roadmaps",
    refreshFailed: "Couldn't refresh the roadmaps",
    /** Over `errors.not-implemented`, on any screen the data source can't serve yet (STY-107 D11). */
    notAvailableTitle: "Not available yet",
    expired: {
      title: "Your session has expired",
      description: "Reconnect to Google to load your latest roadmaps.",
      /** API mode (STY-109 D12). */
      descriptionApi: "Sign in again to load your latest roadmaps.",
    },
    detail: {
      title: "Roadmap",
      back: "Back to roadmaps",
      connectPrompt: "Connect Google to view this roadmap.",
      /** API mode, once the session has ended (STY-109 D12). */
      connectPromptApi: "Sign in again to view this roadmap.",
      notFoundTitle: "Roadmap not found",
      notFoundDescription: "This roadmap doesn't exist or is no longer listed.",
      /** In place of `notFoundDescription` once pending changes were lost with it. */
      removedDescription:
        "This roadmap was removed from the list, so your changes to it couldn't be kept.",
    },
    /**
     * What the product a roadmap is for is about, in a disclosure on the roadmap's page
     * (STY-065 S3).
     */
    productDetails: {
      title: "Product details",
      empty: "There are no product details yet.",
      fields: {
        vision: "Vision",
        serviceDescription: "Service description",
        family: "Family",
        category: "Category",
      },
    },
    /**
     * A roadmap's placement navigation (STY-053): the header's "Jump to" narrower than a
     * tablet, its row of links from one (STY-065 S6, S7).
     */
    jumpTo: {
      /** The menu button, before the page has reached a placement (D8). */
      menu: "Jump to",
      /** The menu button, naming the placement the page is in (S3). */
      current: "Jump to: {{name}}",
      /** Names the row of placement links, the jump control from a tablet's width. */
      links: "Horizons and sections",
      /**
       * A placement or the unplaced items, for screen readers: its name, how many items
       * it holds, and whether any has an unpublished change (S2).
       */
      target_zero: "{{name}}, no items",
      target_one: "{{name}}, {{count, number}} item",
      target_other: "{{name}}, {{count, number}} items",
      /** A placement with no items is still marked while its order is pending. */
      targetPending_zero: "{{name}}, no items, unpublished changes",
      targetPending_one:
        "{{name}}, {{count, number}} item, unpublished changes",
      targetPending_other:
        "{{name}}, {{count, number}} items, unpublished changes",
    },
    /**
     * The switch between a roadmap's two views of its items (STY-067): from a tablet's
     * width a group of two buttons named `label`, narrower one button, `compactView`.
     */
    view: {
      label: "View",
      cards: "Cards",
      compact: "Compact",
      compactView: "Compact view",
    },
    /** A roadmap's items, on its page. */
    items: {
      loading: "Loading roadmap items…",
      loadFailed: "Couldn't load this roadmap's items",
      refreshFailed: "Couldn't refresh this roadmap's items",
      /** In place of `errors.invalid-data`, which is about the roadmap list. */
      invalidData:
        "This roadmap's items aren't in the expected format in the spreadsheet. Ask the spreadsheet owner to check them.",
      /** In place of going to the item the address names, once the items are read without it. */
      linkedMissing: "This item isn't on this roadmap",
      /**
       * In its place, where a colleague has removed the item since (STY-319): `unnamed` where
       * their name can't be shown, `<name />` then being what the history says instead.
       */
      linkedRemoved: {
        by: "<name /> removed “<title />” on <time />",
        unnamed: "“<title />” was removed on <time />. Removed by: <name />",
      },
      /** A roadmap with none, in a panel that holds "Add an item" (STY-046 S8). */
      empty: {
        title: "No items yet",
        description: "Add what the product is doing now, next and later.",
        /**
         * In place of `description`, to a member who may not change the roadmap (STY-139
         * S2).
         */
        readOnly:
          "What the product is doing now, next and later will show here.",
      },
      /**
       * A placement with no items: in a co-lead's review of its order, and under its
       * heading to a member who may not change the roadmap (STY-139 S2).
       */
      noneInPlacement: "No items",
      /**
       * Ends each placement's items: opens a title field that adds an item there
       * (STY-080).
       */
      quickAdd: {
        open: "Add an item",
        /** In place of `open`, in a placement that has no items. */
        first: "Add the first item",
        /** Continues `open` or `first` for assistive technology: "Add an item to Next". */
        to: "to {{placement}}",
        /** The title field's name, for assistive technology. */
        field: "Title of a new item in {{placement}}",
        add: "Add",
        /** The button inside the field's end that opens the item dialog, and its tooltip. */
        more: "Add more details",
        /** Said once an item is added, the field open for the next. */
        added: "“{{title}}” was added to {{placement}}.",
      },
      /** The headings, worded as the values a Product Lead types (D10). */
      placements: {
        "recently-delivered": "Recently delivered",
        now: "Now",
        next: "Next",
        later: "Later",
        "delivered-this-year": "Delivered this year",
        "not-doing": "Not doing",
      } satisfies Record<RoadmapPlacement, string>,
      /** The group of items with no recognised horizon, which the public site leaves out. */
      unplaced: {
        title: "Not on the public roadmap",
        description:
          "These items need a horizon before the public site shows them.",
        /** `horizon` is the text as written in the item's horizon. */
        unknownHorizon: "Horizon “{{horizon}}” isn't recognised",
        noHorizon: "No horizon",
      },
      fields: {
        phase: "Phase",
        description: "Description",
        expectedOutcome: "Expected outcome",
        tags: "Tags",
        organisations: "Organisations",
        details: "Details",
      },
      /**
       * A row of the compact view: its chevron, which opens it to the item's other
       * fields, named for the item (STY-067 S6).
       */
      row: {
        show: "Show the rest of {{item}}",
        hide: "Hide the rest of {{item}}",
      },
      /** The menu of what an item can do, on a card or a row (STY-316). */
      menu: {
        /** The name of its button, which shows an icon only, for assistive technology. */
        name: "More for <item />",
        /** The button's tooltip. */
        more: "More",
        /** From Move's choices to the rest of the menu. */
        back: "Back",
        /** Said, and shown beside the button, once the item's link is copied. */
        linkCopied: "Link copied",
        /** The browser refused to copy the link. */
        copyRefused: {
          title: "Couldn't copy the link",
          description: "Copy this address instead.",
          /** Names the field that holds the address, for assistive technology. */
          address: "Address of this item",
        },
      },
      /**
       * A field of a card that runs past three lines is cut, with a button that shows the
       * rest in place (STY-066). The button's name is its words, then `of` for the field:
       * "Show more of the description of First item".
       */
      cut: {
        more: "Show more",
        less: "Show less",
        of: {
          phase: "of the phase of {{item}}",
          description: "of the description of {{item}}",
          expectedOutcome: "of the expected outcome of {{item}}",
          tags: "of the tags of {{item}}",
          organisations: "of the organisations of {{item}}",
          details: "of the details of {{item}}",
        },
      },
    },
    /** Editing a roadmap's English text, kept pending until published or saved. */
    edit: {
      /** Followed by what is edited, for assistive technology: "Edit First item". */
      edit: "Edit",
      /** Confirms a form: not "Save", which names the write on an unpublished roadmap. */
      done: "Done",
      /** Followed by what is undone, for assistive technology. */
      undo: "Undo changes",
      /** The tag on whatever holds a pending change. */
      changed: "Changed",
      /**
       * The tag on an item added and not yet published, and what drops it; each is
       * followed by the item's title, for assistive technology (STY-046).
       */
      new: "New",
      remove: "Remove",
      /**
       * The tag on an item removed and not yet published, and what puts it back; the
       * button is followed by the item's title, for assistive technology (STY-049).
       */
      removed: "Removed",
      undoRemoval: "Undo removal",
      /** The question Remove asks first, Not doing offered first (STY-049 S1). */
      removal: {
        title: "Remove “<title />”?",
        /** When the item goes: published, saved, or at once for a new item (S9, S10). */
        when: {
          publish: "It leaves the public roadmap when you publish.",
          save: "It leaves the roadmap when you save.",
          draft: "It leaves the shared draft when you save.",
          new: "It's new, so it goes straight away.",
        },
        /** Said beside "Move to Not doing", unless the item is in Not doing or unplaced (S11). */
        notDoing: {
          publish:
            "To show readers the work was dropped, move it to Not doing instead.",
          save: "To show the work was dropped, move it to Not doing instead.",
          draft: "To show the work was dropped, move it to Not doing instead.",
        },
        moveToNotDoing: "Move to Not doing",
        confirm: "Remove",
      },
      titleRequired: "Enter a title",
      /** A roadmap's title, labelled "Product name", left blank. */
      productNameRequired: "Enter a product name",
      /** A new item with no horizon or section chosen (STY-046 S2). */
      placementRequired: "Choose a horizon or section",
      /** Read before an error message by assistive technology. */
      errorPrefix: "Error:",
      /** Each label says the field is the English, in Welsh (Welsh is not edited yet). */
      itemFields: {
        title: "Title",
        description: "Description",
        expectedOutcome: "Expected outcome",
        phase: "Phase",
        /** Not English text, so its Welsh label says nothing of English. */
        placement: "Horizon or section",
        tags: "Tags",
        /** Not English text either: chosen from a list named in both languages. */
        organisationIds: "Organisations",
        details: "Details",
      } satisfies Record<EditableItemField, string>,
      /**
       * One checkbox of the form's organisations: "Cardiff and Vale (CAVUHB)" (STY-034),
       * or its short name alone when it has no abbreviation or the two are the same
       * (STY-272), and its preview when one is added (STY-246). The whole label is marked
       * in the short name's language (ADR-008), so neither catalogue adds a word to the
       * names and punctuation.
       */
      organisationChoice: "<shortName /> (<abbreviation />)",
      /**
       * Organisations the item names that the list doesn't hold, comma separated
       * ("CAVHB, Mars"): publishing a changed choice drops them (STY-034 S4).
       */
      unknownOrganisations_one:
        "{{entries}} isn't recognised. Changing the organisations will remove it.",
      unknownOrganisations_other:
        "{{entries}} aren't recognised. Changing the organisations will remove them.",
      /** What a form's Organisations field adds to `openingField` (STY-038). */
      organisations: {
        /** Follows the field's button, for assistive technology: "Change organisations". */
        subject: "organisations",
        /** In place of the chosen organisations' names, when none is chosen. */
        none: "No organisations",
      },
      /** An item's Tags field (STY-037); tags themselves stay as typed, in English. */
      tags: {
        /** Follows the field's button, for assistive technology: "Change tags". */
        subject: "tags",
        /** In place of the item's tags, when it has none. */
        none: "No tags",
        /** Names the list of the item's tags, for assistive technology. */
        onItem: "Tags on this item",
        /** Each followed by its tag, for assistive technology: "Rename Patients". */
        rename: "Rename",
        remove: "Remove",
        /** Names the field holding a tag's name while it is changed. */
        renameField: "Rename {{tag}}",
        /** Keeps the new name; followed by the tag, for assistive technology. */
        update: "Update",
        /** Keeps the old name: "Cancel renaming Patients", for assistive technology. */
        cancelRename: "Cancel",
        cancelRenameSubject: "renaming {{tag}}",
        /** Labels the field for a new tag. */
        add: "Add a tag",
        /** The button beside it: "Add tag", for assistive technology. */
        addButton: "Add",
        addButtonSubject: "tag",
        /** Heads the tags the roadmap's other items carry, each a button that adds it. */
        elsewhere: "Used elsewhere in this roadmap",
        /** One of them, for assistive technology; `count` is how many items carry it. */
        offer_one: "Add {{tag}}, on {{count, number}} other item",
        offer_other: "Add {{tag}}, on {{count, number}} other items",
        /**
         * API mode: heads the other tags the organisation uses, each a button that adds
         * it (STY-253).
         */
        others: "Other tags in use",
        /** One of them, for assistive technology. */
        offerOfTenant: "Add {{tag}}",
        /** Under them, when more match than are shown. */
        moreOthers_one: "{{count, number}} more. Type to narrow the list.",
        moreOthers_other: "{{count, number}} more. Type to narrow the list.",
        /** In their place, when none holds what is typed in "Add a tag". */
        noMatch: "No other tag matches “{{typed}}”.",
        /** Announced; `tags` are comma separated. */
        added: "Added {{tags}}.",
        removed: "Removed “{{tag}}”.",
        /** Beside `removed`: "Undo removing Patients", for assistive technology. */
        undoRemove: "Undo",
        undoRemoveSubject: "removing {{tag}}",
        /** Announced once a removal is undone. */
        putBack: "Put back “{{tag}}”.",
        /** What the field says when a tag is not kept as typed. */
        notes: {
          /** `tag` is the item's own, which `typed` repeats, whatever its capitals. */
          repeat: "“{{tag}}” is already on this item.",
          /** A typed tag takes the roadmap's spelling (STY-037 S21). */
          respelt: "Added as “{{tag}}”, as other items spell it.",
          respeltRename: "Renamed to “{{tag}}”, as other items spell it.",
          /** API mode: the spelling may come from another roadmap (STY-253 D3). */
          respeltInUse: "Added as “{{tag}}”, the spelling already in use.",
          /** Also when new capitals alone leave the name as it was (STY-253 D6). */
          respeltRenameInUse: "Set to “{{tag}}”, the spelling already in use.",
          /** The tag `typed` was renamed to `tag`, which the item has (STY-037 S6). */
          merged:
            "“{{tag}}” is already on this item, so “{{typed}}” was removed.",
          /** API mode: a tag's Welsh name typed in place of its English (STY-317 S5, S8). */
          welsh:
            "“{{typed}}” is the Welsh name of “{{tag}}”, so that tag was used.",
        },
        /** API mode: said of the field, and keeps the form open, until one is chosen (STY-317 D3). */
        shared:
          "More than one tag has the Welsh name “{{typed}}”. Choose the one you mean.",
        /** Beside that tag, over a button for each that has the name. */
        which: "Which tag do you mean by “<typed />”?",
        /** Under the tags of an item that has Welsh tags, in place of the button (S20). */
        welshLocked:
          "These tags have Welsh versions, so they can't be changed here yet.",
      },
      /** An item's Details field (STY-039); details themselves stay as typed, in English. */
      details: {
        /** Follows the field's button, for assistive technology: "Change details". */
        subject: "details",
        /** In place of the item's details, when it has none. */
        none: "No details",
        /** Under the field's label, shut or open. */
        hint: "The public site lists these under “What this covers”.",
        /** Under the open list. */
        keys: "Press Enter for a new detail. To nest one, start it with a hyphen.",
        /** Names a detail's text, for assistive technology: its place and level (S24). */
        name: {
          top: "Detail {{position, number}} of {{total, number}}, top level",
          nested:
            "Detail {{position, number}} of {{total, number}}, nested under “{{parent}}”",
        },
        /** Names the buttons under the list, which act on the detail being written. */
        selected: "The detail selected",
        /** Each followed by that detail, for assistive technology: "Move in Dermatology". */
        actions: {
          moveOut: "Move out",
          moveIn: "Move in",
          moveUp: "Move up",
          moveDown: "Move down",
          remove: "Remove",
        },
        /** Follows a button's word when the detail has no text yet. */
        emptySubject: "the empty detail",
        /** Why a button can't act on the detail (S3, S23). */
        refused: {
          first: "The first detail has nothing above it to nest under.",
          nested: "It is already nested under the detail above.",
          deepest: "A list has three levels, so this can't go deeper.",
          top: "It is already at the top level.",
          firstAtLevel: "It is already the first at its level.",
          lastAtLevel: "It is already the last at its level.",
          nothing: "There is no detail to remove.",
        },
        /** Announced; `parent` is the detail it is now nested under. */
        said: {
          movedIn: "Moved in, under “{{parent}}”.",
          movedOutTop: "Moved out, to the top level.",
          movedOutUnder: "Moved out, under “{{parent}}”.",
          newTop: "New detail at the top level.",
          newUnder: "New detail under “{{parent}}”.",
          movedUp: "Moved up.",
          movedDown: "Moved down.",
          joined: "Joined to the detail above.",
          removedEmpty: "Removed the empty detail.",
          /** Lines pasted, each a detail. */
          added_one: "Added {{count, number}} detail.",
          added_other: "Added {{count, number}} details.",
          removed: "Removed “{{detail}}”.",
          /** Follows `removed`, when details were nested under the one removed (S25). */
          nestedMoved_one: "The detail under it moved up a level.",
          nestedMoved_other:
            "The {{count, number}} details under it moved up a level.",
          /** Once a removal is undone. */
          putBack: "Put back “{{detail}}”.",
        },
        /** Beside `removed`: "Undo removing Dermatology", for assistive technology. */
        undoRemove: "Undo",
        undoRemoveSubject: "removing {{detail}}",
        /** Under the details of an item that has Welsh details, in place of the button (S18). */
        welshLocked:
          "These details have Welsh versions, so they can't be changed here yet.",
      },
      /**
       * The button of a field that opens on request (EPC-009): "Add" while the field
       * holds nothing, "Close" while it is open. Followed by the field's subject, for
       * assistive technology: "Change organisations".
       */
      openingField: {
        change: "Change",
        add: "Add",
        close: "Close",
      },
      /** Followed by the item's title, for assistive technology: "Move First item". */
      move: "Move",
      /** Heads the list of places an item can move to. */
      moveTo: "Move to",
      /**
       * Said once an item has moved to another placement from its Move menu, with where
       * it shows there (STY-071 S5).
       */
      movedTo:
        "Moved to {{placement}}. {{position, number}} of {{count, number}}.",
      /** Said once an unplaced item is given a placement from its Move menu. */
      placedIn:
        "Placed in {{placement}}. {{position, number}} of {{count, number}}.",
      /**
       * The moved mark's label on the item last moved, saying how it moved (STY-071):
       * no position, which the status line says.
       */
      movedMark: {
        top: "Moved to the top",
        up: "Moved up",
        down: "Moved down",
        bottom: "Moved to the bottom",
        /** An item moved to another placement: "Moved from Now". */
        from: "Moved from {{placement}}",
        /** An unplaced item given a placement. */
        placed: "Placed",
        /**
         * All a "Moved" label shows, after its arrow, in a list too narrow for it (S3);
         * "Placed" shows whole (D19).
         */
        short: "Moved",
      },
      /** A placement's order, changed from an item's Move menu (STY-050). */
      order: {
        /** Heads the Move menu's choices of position: "In Now: 4 of 4". */
        position: "In {{placement}}: {{position, number}} of {{count, number}}",
        toTop: "To the top",
        upOne: "Up one",
        downOne: "Down one",
        toBottom: "To the bottom",
        /** Said once an item has moved, with its new position. */
        moved: {
          top: "Moved to the top. {{position, number}} of {{count, number}}.",
          up: "Moved up. {{position, number}} of {{count, number}}.",
          down: "Moved down. {{position, number}} of {{count, number}}.",
          bottom:
            "Moved to the bottom. {{position, number}} of {{count, number}}.",
        },
        /** The tag beside a placement's heading, and its line in "What changes". */
        changed: "Order changed",
        /** Followed by the placement, for assistive technology: "Undo order Now". */
        undo: "Undo order",
        /** Said once a placement's order is undone. */
        undone: "Order of {{placement}} undone",
      },
      /** The form's placement choice for an unplaced item, until one is chosen. */
      choosePlacement: "Choose a horizon or section",
      /** Heads the item dialog while it edits an item (STY-044). */
      itemHeading: "Edit this item",
      /** The item dialog while it adds an item (STY-046). */
      addItem: {
        /** The page's button, an empty roadmap's, and the dialog's heading. */
        title: "Add an item",
        /** Keeps the item pending and closes the dialog. */
        submit: "Add item",
        /** Keeps it pending and empties the form for the next. */
        another: "Add and start another",
        /** Under the fields: the button that makes it public, or saves it. */
        note: {
          publish: "It stays unpublished until you choose “Publish changes”.",
          save: "It isn't saved until you choose “Save changes”.",
          draft: "It stays private until you save to the shared draft.",
        },
        /** Announced in the dialog after "Add and start another". */
        added: "“<title />” was added.",
      },
      /** Heads the roadmap dialog while it edits the product details (STY-043). */
      roadmapHeading: "Edit product details",
      roadmapFields: {
        /** The roadmap's title, which is the name of the product it is for. */
        title: "Product name",
        statusLabel: "Status",
        /** The free-text field the public site shows (STY-168 D4). */
        productLead: "Public product lead",
        vision: "Vision",
        serviceDescription: "Service description",
        familyId: "Family",
        categoryId: "Category",
        /** Says it is the roadmap's date, among fields about the product. */
        lastUpdated: "Roadmap last updated",
      } satisfies Record<EditableRoadmapField, string>,
      /** Fills a date field with today's date (STY-036 S3). */
      today: "Today",
      /** A date field holding a date after today (STY-036 S4). */
      dateInFuture: "Enter today's date or an earlier one",
      /** A date field the browser couldn't read as a date, such as one half typed. */
      dateInvalid: "Enter a real date, or clear the field",
      /**
       * Text longer than its field may hold, counted as the API counts it (STY-155 S2):
       * a field's text, an item's details, or a quick add's title.
       */
      tooLong: "Use {{max, number}} characters or fewer",
      /** A tag added or renamed longer than a tag may hold (STY-155 S2). */
      tagTooLong: "Use {{max, number}} characters or fewer in each tag",
      /** A tag added or renamed that holds a character no one can see (CHO-080). */
      tagInvisibleCharacter:
        "A tag you added or renamed has a hidden character. Remove that tag and type it again.",
      /** The choices that leave a roadmap in no family or category (STY-028). */
      noFamily: "No family",
      noCategory: "No category",
      /** A family the roadmap's row names that the family list doesn't have. */
      familyNotListed: "{{name}} (not listed)",
      /** A category or organisation kept where it is, but no longer offered (STY-271). */
      retired: "Retired",
      /** A retired category as a choice, whose option holds plain text alone. */
      categoryRetired: "{{name}} (Retired)",
      /** In place of a family, category or organisation no list names. */
      nameUnavailable: "Name unavailable",
      /** Under a retired choice's field, while it is chosen (STY-271 S2). */
      retiredHint: {
        /** One the shared draft holds. */
        keepCategory:
          "This category is retired. You can keep it, but once you save another choice you can't go back to it.",
        /** One only this edit holds, which a save refuses. */
        replaceCategory:
          "This category is retired. Choose another category or “No category” before you save.",
        unavailableCategory:
          "This category isn't available. Choose another category or “No category” before you save.",
        keepOrganisation:
          "<name /> is retired. You can keep it, but once you save this item without it you can't add it back.",
        removeOrganisation: "<name /> is retired. Untick it before you save.",
        unavailableOrganisation:
          "One of this item's organisations isn't available. Untick “Name unavailable” before you save.",
      },
      /** In place of a choice, when its list can't be read (STY-028 S6). */
      choiceUnavailable: {
        familyId: "The family can't be changed right now.",
        categoryId: "The category can't be changed right now.",
      } satisfies Record<RoadmapChoiceField, string>,
    },
    /** Publishing or unpublishing a roadmap from its page, written at once (STY-035). */
    publishRoadmap: {
      action: {
        publish: "Publish roadmap",
        unpublish: "Unpublish roadmap",
      },
      confirm: {
        title: {
          publish: "Publish <title />?",
          unpublish: "Unpublish <title />?",
        },
        note: {
          publish: "It shows on the public site after its next nightly update.",
          publishApi:
            "It shows on the public site after the site's next update.",
          unpublish: "It leaves the public site after its next nightly update.",
          unpublishApi:
            "It leaves the public site after the site's next update.",
        },
        /** Publishing a roadmap with no item in a horizon or section (STY-042 S3). */
        noItems: "The public site will show it with no items.",
        /** Publishing a roadmap with pending edits, which go with it (S5). */
        withChanges_one: "Your unsaved change goes public with it.",
        withChanges_other:
          "Your {{count, number}} unsaved changes go public with it.",
        /** Unpublishing a roadmap with pending edits, which stay pending (S7). */
        keepsChanges_one: "Your unpublished change stays, to save later.",
        keepsChanges_other:
          "Your {{count, number}} unpublished changes stay, to save later.",
        saveAndPublish: "Save and publish",
      },
      notice: {
        published:
          "<title /> is published. The public site shows it after its next nightly update.",
        publishedApi:
          "<title /> is published. The public site shows it after its next update.",
        savedAndPublished:
          "Changes saved and <title /> published. The public site shows it after its next nightly update.",
        savedAndPublishedApi:
          "Changes saved and <title /> published. The public site shows it after its next update.",
        unpublished:
          "<title /> is unpublished. It leaves the public site after its next nightly update.",
        unpublishedApi:
          "<title /> is unpublished. It leaves the public site after the site's next update.",
        changed:
          "This roadmap changed while you were looking. Nothing was changed.",
        failed: {
          publish: "Couldn't publish <title />",
          unpublish: "Couldn't unpublish <title />",
        },
        /** Publishing refused, as the public site's nightly update would fail (S4). */
        refused: {
          description:
            "Publishing it would stop the public site updating. Fix the spreadsheet, then publish again.",
          problems: {
            itemsMissing:
              "No tab is called “{{location}}”, the name in its Sheet cell.",
            titleMissing: "The “{{location}}” tab has no Title column.",
            placementMissing: "The “{{location}}” tab has no Horizon column.",
            shortColour:
              "Its colour {{colour}} has 3 digits. Write it with 6, like {{long}}.",
            idTaken:
              "“<title />” is published with the same web address. Unpublish it, or change one of their Sheet cells.",
          },
        },
      },
    },
    /** Writing a roadmap's pending changes: "publish" if published, "save" if not. */
    publish: {
      pending: {
        publish_one: "{{count, number}} unpublished change",
        publish_other: "{{count, number}} unpublished changes",
        save_one: "{{count, number}} change to save",
        save_other: "{{count, number}} changes to save",
      },
      /** On a roadmap's card in the list. */
      marker: {
        publish: "Unpublished changes",
        save: "Changes to save",
      },
      /** The buttons' names, and the publish dialog's and the review's buttons. */
      action: {
        publish: "Publish changes",
        save: "Save changes",
        draft: "Save to shared draft",
      },
      /** The name of the foot bar's Discard. */
      discardAll: "Discard all changes",
      /**
       * The foot bar's short labels (STY-052 D11): each is the start of its name,
       * `action.*` or `discardAll`, so a spoken command finds it.
       */
      bar: {
        publish: "Publish",
        save: "Save",
        draft: "Save to shared draft",
        discard: "Discard",
      },
      discard: {
        title: "Discard all changes to this roadmap?",
        description:
          "Every change you've made here will be lost. This can't be undone.",
        confirm: "Discard all changes",
      },
      dialog: {
        title: {
          publish: "Publish these changes?",
          save: "Save these changes?",
        },
        note: {
          publish: "The public site shows them after its next nightly update.",
          publishApi: "The public site shows them after its next update.",
          save: "This roadmap isn't published, so nothing will be public.",
        },
        /** Lists what changes, by roadmap section or item title, new items last. */
        changes: "What changes",
        /** Under the title of an item that is new, in place of its changed fields. */
        newItem: "New item",
        /** In place of `newItem` for a new item with only a title (STY-082). */
        newItemTitleOnly: "New item, title only",
        /** Under the title of an item removed, in place of its changed fields (STY-049 S5). */
        removed: "Removed",
      },
      /**
       * The tick box that sets the roadmap's `Last updated` to today in the same write,
       * here and on "Publish roadmap" (STY-036 S6).
       */
      markUpdated: "Mark as updated today",
      notice: {
        published:
          "Changes published. The public site shows them after its next nightly update.",
        publishedApi:
          "Changes published. The public site shows them after its next update.",
        saved: "Changes saved",
        failed: {
          publish: "Couldn't publish your changes",
          save: "Couldn't save your changes",
          draft: "Couldn't save your changes to the shared draft",
        },
        /** After a failed publish or save: nothing pending is lost. */
        kept: "Your changes are kept in this tab.",
        /** After a failed API-mode save to the shared draft: private edits and note stay. */
        keptDraft: "Your private edits are kept.",
        /**
         * A publish stopped by choices no longer listed (STY-149): a line per list naming
         * them, as its form labels it, by item for an item's (STY-271), then what to do.
         */
        notListed: {
          title: "Some choices are no longer listed",
          family: "Family: <names />",
          category: "Category: <names />",
          tags_one: "Tag on “<item />”: <names />",
          tags_other: "Tags on “<item />”: <names />",
          organisations_one: "Organisation on “<item />”: <names />",
          organisations_other: "Organisations on “<item />”: <names />",
          change: {
            publish:
              "Nothing was published. Change these choices, then publish again.",
            save: "Nothing was saved. Change these choices, then save again.",
            draft:
              "Nothing was saved to the shared draft. Change these choices, then save again.",
          },
        },
        /**
         * An API-mode save stopped by new tags past the organisation's limit (CHO-082 S2):
         * a line naming them, one per item naming any retired tags, then what to do.
         */
        tagLimit: {
          title: "Your organisation has reached its tag limit",
          notAdded_one: "New tag that couldn't be added: <names />",
          notAdded_other: "New tags that couldn't be added: <names />",
          retired_one: "Tag no longer listed on “<item />”: <names />",
          retired_other: "Tags no longer listed on “<item />”: <names />",
          change:
            "Nothing was saved to the shared draft. Remove the tags named here or use existing ones, then save again.",
          support:
            "If your organisation needs more tags, contact Digital Health and Care Wales support.",
        },
        /** A publish stopped by someone else's changes, reviewed field by field. */
        refused: {
          /** While any field or order is still to decide. */
          title: "Someone else has changed this roadmap too",
          /** API-mode shared-draft conflict title (`2B3`, `2C3`, STY-187 S2). */
          titleDraft: "Someone else saved changes to the shared draft",
          /** Once every field is decided, while removed items are still reported. */
          partialTitle: "Some changes couldn't be kept",
          nothing: {
            publish: "Nothing was published.",
            save: "Nothing was saved.",
            draft: "Nothing was saved to the shared draft.",
          },
          choose: {
            publish: "Choose which to keep for each, then publish again.",
            save: "Choose which to keep for each, then save again.",
            draft:
              "Choose which to keep for each, then save to the shared draft again.",
          },
          /**
           * What leads the line naming a field to decide, before the field's name:
           * "First item:", or "Product details:" (the name is a node, for its icon).
           */
          targetLead: "<subject />:",
          yours: "Your change",
          yoursDraft: "Your private edit",
          theirs: "Current text",
          theirsDraft: "Shared draft",
          /** A placement's order to decide, as its field: "Now: Order" (STY-050). */
          orderField: "Order",
          /** Heads the order "Keep mine" would publish, then the one found. */
          yourOrder: "Your order",
          yourOrderDraft: "Your private order",
          currentOrder: "Current order",
          currentOrderDraft: "Shared draft order",
          /** In place of a value that is blank. */
          empty: "No text",
          /** Followed by the field, for assistive technology. */
          keepMine: "Keep mine",
          /** Followed by the field, for assistive technology. */
          useTheirs: "Use theirs",
          /**
           * In place of the choice, for tags that gained Welsh versions after they were
           * edited (STY-037 S22): the change can only be given up.
           */
          welshTags:
            "These tags now have Welsh versions, so they can't be changed here yet.",
          /** The same, of an item's details (STY-039 S19). */
          welshDetails:
            "These details now have Welsh versions, so they can't be changed here yet.",
          /** Followed by the field, for assistive technology. */
          discardMine: "Discard my change",
          /**
           * An item removed that someone else changed (STY-049 S6): "Removed" is the
           * Product Lead's change, beside each field changed; each button is followed by
           * the item's title, for assistive technology.
           */
          removal: {
            yours: "Removed",
            removeAnyway: "Remove anyway",
            keepItem: "Keep the item",
            /**
             * Under a field whose Welsh changed, or whose horizon as written changed
             * while it is unplaced: what only the item shows, which the English may not.
             */
            welsh: "In Welsh: <welsh />",
            writtenAs: "Written as “{{horizon}}”",
          },
          /** `title` is the item's title as it was loaded. */
          removed:
            "Someone else has removed or changed “<title />”, so your changes to it couldn't be kept.",
          otherKept: "Your other changes are kept in this tab.",
          otherKeptDraft: "Your other private edits are kept.",
          /** Opens the review in a dialog, from the notice at the foot (STY-052 D12). */
          review: "Review the changes",
          /** In the review, once every field is decided and changes are left (D16). */
          decided: {
            publish: "Every change is decided. Publish when you're ready.",
            save: "Every change is decided. Save when you're ready.",
            draft:
              "Every change is decided. Save to the shared draft when you're ready.",
          },
          /** In the review, once every field is decided and nothing is left (D22). */
          nothingLeft: {
            publish: "Every change is decided. Nothing is left to publish.",
            save: "Every change is decided. Nothing is left to save.",
            draft:
              "Every change is decided. Nothing is left to save to the shared draft.",
          },
        },
      },
    },
    /** API-mode Save to shared draft (`2A1`), Save and publish (`2A2`), split button (`2B1`) and post-save confirmation (`2C2` / `2B4`, STY-187, STY-217). */
    draftSave: {
      title: "Save to shared draft?",
      splitButton: {
        group: "Save options",
        moreOptions: "More save options",
      },
      descriptionPublished_one:
        "Your {{count, number}} private edit will be added to the shared draft for colleagues to review. The public site will keep showing the version published on {{date}}.",
      descriptionPublished_other:
        "Your {{count, number}} private edits will be added to the shared draft for colleagues to review. The public site will keep showing the version published on {{date}}.",
      descriptionPublishedFallback_one:
        "Your {{count, number}} private edit will be added to the shared draft for colleagues to review. The public site will keep showing the version currently published.",
      descriptionPublishedFallback_other:
        "Your {{count, number}} private edits will be added to the shared draft for colleagues to review. The public site will keep showing the version currently published.",
      descriptionUnpublished_one:
        "Your {{count, number}} private edit will be added to the shared draft for colleagues to review. This roadmap isn't published, so nothing will be public.",
      descriptionUnpublished_other:
        "Your {{count, number}} private edits will be added to the shared draft for colleagues to review. This roadmap isn't published, so nothing will be public.",
      note: {
        label: "Note for version history (optional)",
        counter: "{{count, number}} / {{max, number}} characters",
        hint: "Everyone in <organisation />, including Viewers, can read this note.",
        hintGeneric:
          "Everyone in your organisation, including Viewers, can read this note.",
        overLimitAnnouncement:
          "Note is too long: {{count, number}} of {{max, number}} characters.",
      },
      saveAndPublish: {
        readyPrompt: "Ready to update the public site?",
        shortcut: "Save and publish…",
        title: "Save and publish <title />?",
        description_one:
          "Your {{count, number}} private edit will be saved to the shared draft and published straight away.",
        description_other:
          "Your {{count, number}} private edits will be saved to the shared draft and published straight away.",
        warningTitle:
          "The published version will include the current shared draft",
        warningBody:
          "This merges your private edits with the current shared draft, including any non-overlapping changes co-leads saved in the meantime, and makes that version the published version on the public site. The public site shows it after its next update.",
        confirm: "Save and publish",
        back: "Back",
        notice: {
          published:
            "Changes saved and published. The public site shows them after its next update.",
          savedNotPublishedTitle:
            "Already saved to shared draft — not published",
          savedNotPublishedBody:
            "An earlier save had already added your edits to the shared draft, so nothing was published.",
          forbidden:
            "You can't publish this roadmap. Ask an admin if you need permission to publish.",
          failed: "Couldn't save and publish your changes",
          snapshotUnreadable:
            "This roadmap couldn't be read for publishing. Refresh the page and try again.",
        },
      },
      postSave: {
        title: "Saved to shared draft",
        published:
          "Colleagues can review these changes. The public site still shows the version published on {{date}}.",
        publishedFallback:
          "Colleagues can review these changes. The public site still shows the version currently published.",
        unpublished:
          "Colleagues can review these changes. This roadmap isn't published yet.",
        alreadyPublished:
          "The shared draft matches the version on the public site.",
      },
    },
    /** Strings shared across API-mode publication and unpublish confirmation and recovery (STY-218 D3, D5, D7). */
    publication: {
      savedOnBy: "Saved on <time /> by {{author}}",
      savedByOnly: "Saved by {{author}}",
      checkingCurrent: "Checking which version is currently published…",
      expired: {
        title: "Your session has expired",
        description:
          "Sign in again in a new tab, then come back here. We'll recheck your access and what's published before you confirm.",
        rechecking: "Rechecking your access and publication status…",
        rechecked:
          "Your access and publication status have been rechecked. Review the details before you confirm.",
        recheckFailed:
          "Couldn't recheck publication status. Retry before you confirm.",
      },
      forbiddenEditLost:
        "You can no longer edit or publish this roadmap. Any private edits you saved on the server were deleted when your editing access ended.",
    },
    /** Exact-version publication confirmation and Pass 2 recovery on a saved snapshot page (STY-218 S3, S4, S7, S8, D3–D7). */
    publishVersion: {
      title: {
        latest: "Publish the latest draft?",
        earlier: "Publish an earlier version?",
        first: "Publish <title />?",
      },
      publicItems_zero: "0 public items",
      publicItems_one: "{{count, number}} public item",
      publicItems_other: "{{count, number}} public items",
      replaces: {
        dated:
          "At its next update, the public site will replace the version saved on {{date}} with this one.",
        publishedOn:
          "At its next update, the public site will replace the version published on {{date}} with this one.",
        fallback:
          "At its next update, the public site will replace the currently published version with this one.",
        first: "At its next update, the public site will show this version.",
      },
      unchangedDraft: {
        dated: "The shared draft stays unchanged (as saved on {{date}}).",
        plain: "The shared draft stays unchanged.",
      },
      newerDraftFound:
        "A newer version of the shared draft has been saved since you opened this page. Confirming still publishes this saved version, not the newer draft.",
      noItems: {
        title: "No public items",
        description: "The public site will show it with no items.",
      },
      privateEdits: {
        checking: "Checking whether you have private edits…",
        syncedTitle_one: "Your private edit stays private",
        syncedTitle_other: "Your {{count, number}} private edits stay private",
        syncedTitleServer: "Your private edits stay private",
        syncedBody:
          "Publishing uses this saved version and won't include your private edits. Saving adds them to the current shared draft as a new version and can't change this saved version.",
        unsyncedTitle_one: "Your private edit is only in this tab",
        unsyncedTitle_other:
          "Your {{count, number}} private edits are only in this tab",
        unsyncedBody:
          "Publishing uses this saved version and won't include your private edits. Return to the draft to retry saving them privately before adding them to the shared draft — saving creates a new shared draft version and can't change this saved version.",
        returnToDraftSave: "Return to draft to save",
        returnToDraftRetry: "Return to draft to retry",
        checkFailedTitle: "Couldn't check your private edits",
        checkFailedBody:
          "Publishing uses this saved version and won't include any private edits you hold. You can retry the check, or still publish this saved version.",
      },
      conflict: {
        replacedTitle: "Someone else changed the published version",
        replacedBodyDated:
          "Nothing was published. The public site now shows the version saved on {{date}}. Review the updated details before you confirm again.",
        replacedBodyFallback:
          "Nothing was published. Check the newly published version and review the updated details before you confirm again.",
        unpublishedTitle: "Someone else unpublished this roadmap",
        unpublishedBody:
          "Nothing was published. Check with the other leads or an admin before you publish it again, or confirm below to publish this version.",
        alreadyPublishedTitle: "This version is already published",
        alreadyPublishedBody:
          "Someone else published this version while you were reviewing it. Nothing new was published.",
      },
      confirm: {
        latest: "Publish version",
        earlier: "Publish earlier version",
        done: "Done",
      },
      notice: {
        publishedDated:
          "Published the version saved on {{date}}. The public site shows it after its next update.",
        publishedFallback:
          "This version is published. The public site shows it after its next update.",
        unreadableTitle: "This saved version can't be published",
        unreadableBody:
          "This saved version couldn't be read to publish. Choose another version from History.",
        forbiddenPublishOnly:
          "You can no longer publish this roadmap. Ask an admin if you need permission to publish.",
        forbiddenEditLostWithLocal:
          "You can no longer edit or publish this roadmap. Your saved private edits were deleted when your editing access ended. Return to the shared draft to copy or discard any edits left in this tab.",
        failedTitle: "Couldn't publish this version",
      },
    },
    /** API-mode unpublish confirmation and notices via Manage -> Unpublish roadmap (STY-218 S3, S7, D5, D7). */
    unpublishRoadmap: {
      currentlyPublished: "Currently published",
      publishedOn: "Published on {{date}}",
      raceWarning:
        "Unpublishing removes whichever version is published when your request arrives, even if another lead has just published a different version.",
      keepsVersions:
        "It leaves the public site after the site's next update. The shared draft and all saved versions stay in the editor — it never falls back to an older version.",
      keepsPrivateEdits_one: "Your private edit stays private.",
      keepsPrivateEdits_other:
        "Your {{count, number}} private edits stay private.",
      keepsPrivateEditsServer: "Your private edits stay private.",
      notice: {
        unpublished:
          "<title /> is unpublished. The public site removes it after its next update. All saved versions stay in the editor.",
        alreadyUnpublished: "<title /> is already unpublished.",
        refreshFailedTitle: "Couldn't check publication status for <title />",
        forbiddenPublishOnly:
          "You can no longer unpublish this roadmap. Ask an admin if you need permission to publish.",
      },
    },
    /** API-mode live private edits, sync status, recovery and discard (STY-186, Design 1A). */
    privateEdits: {
      /** Card and navigation cue naming the signed-in editor's private edits (STY-189, Design 1C). */
      cue: "Your private edits",
      count_one: "{{count, number}} private edit",
      count_other: "{{count, number}} private edits",
      /** Accessible name for the foot bar's Discard button in API mode. */
      discardAction: "Discard private edits",
      status: {
        syncing: "Syncing…",
        saving: "Saving…",
        discarding: "Discarding…",
        savedAt: "Saved privately · {{time}}",
        saved: "Saved privately",
        notSynced: "Not synced",
        outOfDate: "Out of date",
        tabOnly: "In this tab only",
      },
      loadFailed: {
        title: "Couldn't load your private edits",
        description:
          "Check your connection and try again before making changes. Editing is paused until your private edits are checked.",
      },
      orphans: {
        title_one: "{{count, number}} private edit was dropped",
        title_other: "{{count, number}} private edits were dropped",
        description_one:
          "An item you edited was removed from this roadmap while you were away, so that private edit could no longer be applied.",
        description_other:
          "Items you edited were removed from this roadmap while you were away, so those private edits could no longer be applied.",
      },
      syncFailed: {
        title: "Couldn't sync your private edits",
        description_one:
          "{{count, number}} edit in this tab hasn't synced yet. Your work is kept here until you retry.",
        description_other:
          "{{count, number}} edits in this tab haven't synced yet. Your work is kept here until you retry.",
        descriptionFallback:
          "Your latest private change couldn't be synced. Try again once your connection is back.",
      },
      syncInvalid: {
        title: "Your latest private edit couldn't be saved",
        description:
          "Undo or shorten your last change, or discard your private edits to start again.",
      },
      staleConflict: {
        title: "You changed your private edits in another tab",
        newerScratch_one:
          "Newer private edits were saved in another tab or device. Load the latest version to continue — {{count, number}} unsynced edit in this tab will be replaced.",
        newerScratch_other:
          "Newer private edits were saved in another tab or device. Load the latest version to continue — {{count, number}} unsynced edits in this tab will be replaced.",
        newerScratchNone:
          "Newer private edits were saved in another tab or device. Load the latest version to continue.",
        absent_one:
          "Your private edits were saved or discarded in another tab or device. Load the latest version to continue — {{count, number}} unsynced edit in this tab will be cleared.",
        absent_other:
          "Your private edits were saved or discarded in another tab or device. Load the latest version to continue — {{count, number}} unsynced edits in this tab will be cleared.",
        absentNone:
          "Your private edits were saved or discarded in another tab or device. Load the latest version to continue.",
        checkFailed_one:
          "Your private edits changed in another tab or device, and we couldn't check what is saved now. Load the latest version to continue — {{count, number}} unsynced edit in this tab may be replaced.",
        checkFailed_other:
          "Your private edits changed in another tab or device, and we couldn't check what is saved now. Load the latest version to continue — {{count, number}} unsynced edits in this tab may be replaced.",
        checkFailedNone:
          "Your private edits changed in another tab or device, and we couldn't check what is saved now. Load the latest version to continue.",
        loadLatest: "Load latest",
      },
      forbidden: {
        title: "You can no longer edit this roadmap",
        description:
          "Your saved private edits were deleted when your editing access ended. Copy anything you need from this tab before discarding, and ask an assigned lead or an admin for access.",
        descriptionCleared:
          "Your editing access to this roadmap has ended, and your saved private edits were deleted. Ask an assigned lead or an admin for access.",
      },
      unreadable: {
        title: "We couldn't read your saved private edits",
        description:
          "Your saved private edits for this roadmap are in a format this editor can't read. Discard them to start editing again, or refresh if you cleared them in another tab.",
        discardFailed:
          "We couldn't discard those private edits just now. Check your connection and try again.",
        discard: "Discard private edits",
      },
      notFound: {
        title: "This roadmap is no longer available",
        description:
          "It may have been retired or removed. Your private edits can't be saved here.",
      },
      discard: {
        title: "Discard your private edits?",
        description:
          "Your private edits to this roadmap will be permanently deleted from this tab and your account. This can't be undone.",
        confirm: "Discard private edits",
        tabOnlyTitle: "Discard edits from this tab?",
        tabOnlyDescription:
          "Your saved private edits were already deleted when your editing access ended. Discarding removes the remaining edits from this tab. This can't be undone.",
        tabOnlyConfirm: "Discard edits",
        unreadableTitle: "Discard unreadable private edits?",
        unreadableDescription:
          "This permanently deletes the unreadable private edits saved for this roadmap so you can start editing again. This can't be undone.",
        unreadableConfirm: "Discard private edits",
      },
      holdReason: {
        loading:
          "Loading your private edits… You can confirm once they finish loading.",
        loadFailed:
          "Couldn't load your private edits. Close this dialog and retry before making changes.",
        staleConflict:
          "Your private edits changed in another tab. Close this dialog and choose Load latest to continue.",
        unreadable:
          "Your saved private edits couldn't be read. Close this dialog and discard them to continue editing.",
      },
      announcements: {
        discarded: "Private edits discarded.",
        discardedTabOnly: "Edits discarded from this tab.",
        alreadySaved: "Your private edits were already saved.",
        synced: "Private edits synced.",
        loadedLatest: "Loaded the latest private edits.",
      },
    },
    /** Why a write failed, for every surface that writes (CHO-004). `action` is `writeFailure.action.*`. */
    writeFailure: {
      /** What the account isn't allowed to do, in `forbidden`. */
      action: {
        lists: "change roadmaps",
        publish: "change this roadmap",
        families: "change families",
        categories: "change categories",
        organisations: "change organisations",
        add: "add roadmaps",
        leads: "change this roadmap's leads",
      },
      unauthenticated: "Your session has expired. Reconnect, then try again.",
      forbidden:
        "This Google account isn't allowed to {{action}}. Ask the spreadsheet owner for edit access.",
      /** The account may edit the spreadsheet, but not a part the write changes (STY-051 S7). */
      protected:
        "Part of the spreadsheet is protected, so nothing was changed. Ask its owner to let this account edit it.",
      "not-found":
        "The spreadsheet couldn't be found. Check that it still exists.",
      "rate-limited":
        "Too many requests right now. Wait a moment and try again.",
      network:
        "Couldn't connect. Check your internet connection and try again.",
      "invalid-response": "The answer was in an unexpected format.",
      "invalid-data":
        "The family list isn't in the expected format in the spreadsheet. Ask the spreadsheet owner to check it.",
      "not-implemented": "This can't be changed here yet.",
      unknown: "Something went wrong. Please try again.",
      /** In place of the above, where the wording differs beyond what is changed. */
      publish: {
        "not-found": "This roadmap is no longer listed.",
        "invalid-data":
          "This roadmap isn't in the expected format in the spreadsheet. Ask the spreadsheet owner to check it.",
      },
      add: {
        unauthenticated:
          "Your session expired before it could be added. Try again.",
        "invalid-data":
          "The template for new roadmaps is missing or isn't in the expected format in the spreadsheet. Ask the spreadsheet owner to check it.",
      },
    },
    /**
     * These messages override `writeFailure` in API mode (DEF-046).
     * `publishForbidden` also names an assigned lead (STY-181).
     * `action` is `writeFailure.action.*`.
     */
    writeFailureApi: {
      publishForbidden:
        "You can no longer change this roadmap. Ask an assigned lead or an admin for access.",
      forbidden:
        "Your role doesn't let you {{action}}. Ask an admin for access.",
      protected:
        "Part of this is protected, so nothing was changed. Ask an admin to let you change it.",
      "not-found":
        "What you were working on may have been removed, or your access may have ended, so nothing was changed. Ask an admin to check.",
      "invalid-data":
        "The answer wasn't in the expected format, so nothing was changed. Try again later.",
    } satisfies Record<SourceWordedErrorKind | "publishForbidden", string>,
    /** The page listing the families, categories and organisations (STY-029, STY-033), linked from the list. */
    families: {
      title: "Families, categories and organisations",
      description:
        "The product families and categories that group your roadmaps, and the organisations your items can be for.",
      connectPrompt:
        "Connect Google to view the families, categories and organisations.",
      /** API mode, once the session has ended (STY-109 D12). */
      connectPromptApi:
        "Sign in again to view the families, categories and organisations.",
      loading: "Loading families, categories and organisations…",
      loadFailed: "Couldn't load the families, categories and organisations",
      refreshFailed:
        "Couldn't refresh the families, categories and organisations",
      heading: "Families",
      /** Under the heading, to a member whose role may not change the families (STY-133). */
      readOnly: "Only admins can add or change families.",
      noRoadmaps: "No roadmaps",
      add: "Add a family",
      /** In place of the families and Add, without a usable list (S7). */
      unavailable: {
        title: "Families can't be changed right now",
        description:
          "The spreadsheet's Families tab is missing or isn't in the expected format. Ask the spreadsheet owner to check it.",
      },
      form: {
        name: "Name",
        colour: "Colour",
        /** Where the chosen colour's name goes, before one is chosen. */
        noColour: "No colour chosen",
        customColour: "Custom colour {{colour}}",
        /** Under the chosen colour, and after its name to a screen reader. */
        colourUse: {
          same: "Used by <names/>",
          similar: "Similar to <names/>",
        },
        palette: {
          dhcw: "DHCW colours",
          more: "More colours",
        },
        colours: {
          dhcwNavy: "DHCW navy",
          dhcwBlue: "DHCW blue",
          nhsBlue: "NHS blue",
          brightBlue: "Bright blue",
          slate: "Slate",
          grey: "Grey",
          violet: "Violet",
          plum: "Plum",
          darkRed: "Dark red",
          red: "Red",
          bronze: "Bronze",
          gold: "Gold",
          amber: "Amber",
          green: "Green",
          darkGreen: "Dark green",
          darkTeal: "Dark teal",
          clay: "Clay",
          rust: "Rust",
          olive: "Olive",
          moss: "Moss",
          teal: "Teal",
          petrol: "Petrol",
          purple: "Purple",
          mulberry: "Mulberry",
          coral: "Coral",
          orange: "Orange",
          lime: "Lime",
          leafGreen: "Leaf green",
          turquoise: "Turquoise",
          cyan: "Cyan",
          amethyst: "Amethyst",
          pink: "Pink",
          salmon: "Salmon",
          sand: "Sand",
          straw: "Straw",
          paleGreen: "Pale green",
          aqua: "Aqua",
          sky: "Sky",
          lilac: "Lilac",
          rose: "Rose",
        },
        /** Beside a dot like the ones it explains. */
        dotMeans:
          "Another family uses this colour or a similar one. Choose it to see which family.",
        useCustomColour: "Use a custom colour",
        hexColour: "Hex colour",
        hexColourHint: "For example, #00796b",
        add: "Add family",
        errors: {
          taken: "Another family has this name",
          "not-chosen": "Choose a colour",
          invalid: "Enter a colour like #00796b",
        },
      },
      /** Asked before a change that rewrites roadmaps (S3). */
      confirm: {
        roadmaps_zero: "It has no roadmaps now.",
        roadmaps_one: "This changes {{count, number}} roadmap.",
        roadmaps_other: "This changes all {{count, number}} roadmaps.",
        notPublic: "None of them is published, so nothing will be public.",
        /** API mode, for a family only shared drafts use (STY-274). */
        notPublicApi:
          "No published version uses this family, so the public site won't change.",
        /** When a re-read found different roadmaps in the family (S8). */
        membersChanged:
          "The roadmaps in this family have changed. Check them again.",
        action: "Change family",
      },
      /** A change stopped by someone else's (S5). */
      refused: { title: "Someone else has changed this family" },
      notice: {
        gone: "This family is no longer listed, so your change wasn't saved.",
        failed: {
          add: "Couldn't add the family",
          change: "Couldn't change the family",
        },
        /** In the Add form, which keeps what was typed (CHO-082 S2). */
        limitReached: {
          title: "Your organisation has reached its product family limit",
          description:
            "The family wasn't added. If your organisation needs more product families, contact Digital Health and Care Wales support.",
        },
      },
      /** The categories: a table, which an admin changes in API mode (STY-245). */
      categories: {
        heading: "Categories",
        /** Google Sheets mode. */
        description: "Categories can't be changed here yet.",
        /** API mode, to a member whose role may not change them. */
        readOnly: "Only admins can add, change or retire categories.",
        none: "No categories are listed.",
        columns: { category: "Category" },
        add: "Add a category",
        submit: "Add category",
        /** Also when it isn't known whether a retired category has the name. */
        taken: "This name is already in use. Choose another.",
        /** Only a retired category has the name: reinstating it may do instead of adding one. */
        takenByRetired: {
          add: "A retired category already uses this name. You can reinstate it under Retired, or choose another name.",
          change:
            "A retired category already uses this name. Choose another name.",
        },
        /** For a category only shared drafts use. */
        notPublic:
          "No published version uses this category, so the public site won't change.",
        confirm: "Change category",
        retire: {
          description:
            "Roadmaps that already use this category keep it, including on the public site. It can't be chosen for any others.",
          /** When no shared draft or published version uses it. */
          unused: "No roadmaps use this category.",
          reserved:
            "Its name stays reserved, so no other category can use it. You can reinstate it at any time.",
          confirm: "Retire category",
        },
        reinstate: {
          description: "It can be chosen for roadmaps again.",
          confirm: "Reinstate category",
        },
        /** Over the retired categories. */
        retiredNote:
          "Retired categories stay on the roadmaps that already use them, but can't be chosen for any others.",
        refused: "Someone else has changed this category",
        gone: "This category is no longer listed, so your change wasn't saved.",
        failed: {
          add: "Couldn't add the category",
          change: "Couldn't change the category",
          retire: "Couldn't retire the category",
          reinstate: "Couldn't reinstate the category",
          usage: "Couldn't check what uses this category",
        },
        /** In the Add form, which keeps what was typed (CHO-082 D6). */
        limitReached: {
          title: "Your organisation has reached its category limit",
          description:
            "The category wasn't added. Retired categories count towards the limit too. If your organisation needs more categories, contact Digital Health and Care Wales support.",
        },
      },
      /** The organisations an item can be for: a table, which an admin changes in API mode (STY-246). */
      organisations: {
        heading: "Organisations",
        /** Google Sheets mode. */
        description: "Organisations can't be changed here yet.",
        /** API mode, to a member whose role may not change them. */
        readOnly: "Only admins can add, change or retire organisations.",
        none: "No organisations are listed.",
        /** Also what the form calls the first two. */
        columns: {
          name: "Full name",
          shortName: "Short name",
          abbreviation: "Abbreviation",
        },
        /** Tags an organisation that stands for work across Wales. */
        national: "National",
        /** In place of an abbreviation, seen only by assistive technology in the table. */
        noAbbreviation: "None",
        add: "Add an organisation",
        submit: "Add organisation",
        form: {
          abbreviation: "Abbreviation (optional)",
          national: "National organisation",
          /** "All of Wales" is the public site's own heading in its organisation filter. */
          nationalHint:
            "Listed first here, and under “All of Wales” in the public site's filter unless the site already gives it another group.",
          /** Said while typing; it can still be saved. */
          shortNameShared:
            "Another organisation uses this short name. Item cards show only the short name.",
        },
        errors: {
          nameBlank: "Enter a full name",
          shortNameBlank: "Enter a short name",
          "invisible-character":
            "This has a hidden character. Clear it and type it again.",
          /** A Welsh abbreviation was given alone. */
          "needs-english":
            "Enter an English abbreviation too, or clear the Welsh one",
          /** Each also when it isn't known whether a retired organisation has it. */
          nameTaken: "This name is already in use. Choose another.",
          abbreviationTaken:
            "This abbreviation is already in use. Choose another.",
          /** Only a retired organisation has it: reinstating that may do instead of adding one. */
          nameTakenByRetired: {
            add: "A retired organisation already uses this name. You can reinstate it under Retired, or choose another name.",
            change:
              "A retired organisation already uses this name. Choose another name.",
          },
          abbreviationTakenByRetired: {
            add: "A retired organisation already uses this abbreviation. You can reinstate it under Retired, or choose another abbreviation.",
            change:
              "A retired organisation already uses this abbreviation. Choose another abbreviation.",
          },
        },
        /** How the organisation will show, a line for each interface language. */
        preview: {
          title: "Display preview",
          /** Until there is an English short name. */
          empty: "Enter an English short name to see how it will show.",
          /** Beside the Welsh line, when any of it is the English. */
          fallback: "Uses English where there's no Welsh",
          note: "This is how it shows when choosing an item's organisations. Item cards show only the short name.",
        },
        /** In the confirmation, whether the organisation is national before and after. */
        nationalYes: "Yes",
        nationalNo: "No",
        /** For an organisation only shared drafts use. */
        notPublic:
          "No published version uses this organisation, so the public site won't change.",
        confirm: "Change organisation",
        retire: {
          description:
            "Items that already use this organisation keep it, including on the public site. It can't be chosen for any others.",
          /** When no item in a shared draft or published version uses it. */
          unused: "No items use this organisation.",
          reserved:
            "Its full name and any abbreviation stay reserved, so no other organisation can use them. You can reinstate it at any time.",
          confirm: "Retire organisation",
        },
        reinstate: {
          description: "It can be chosen for items again.",
          confirm: "Reinstate organisation",
        },
        /** Over the retired organisations. */
        retiredNote:
          "Retired organisations stay on the items that already use them, but can't be chosen for any others.",
        refused: "Someone else has changed this organisation",
        gone: "This organisation is no longer listed, so your change wasn't saved.",
        failed: {
          add: "Couldn't add the organisation",
          change: "Couldn't change the organisation",
          retire: "Couldn't retire the organisation",
          reinstate: "Couldn't reinstate the organisation",
          usage: "Couldn't check what uses this organisation",
        },
        /** In the Add form, which keeps what was typed (CHO-082 D6). */
        limitReached: {
          title: "The list of organisations is full",
          description:
            "The organisation wasn't added. Retired organisations count towards the limit too. If you need more organisations in the list, contact Digital Health and Care Wales support.",
        },
      },
    },
    /**
     * A write the app couldn't read back holds the whole app until a Refresh reads it
     * (DEF-015): `landed` once it was written, `lost` once its answer was lost.
     */
    hold: {
      title: {
        landed: {
          publish: "Your changes were published",
          save: "Your changes were saved",
          draft: "Your changes were saved to the shared draft",
          published: "This roadmap was published",
          unpublished: "This roadmap was unpublished",
          added: "The roadmap was added",
          family: "The family was saved",
          category: "The category was saved",
          organisation: "The organisation was saved",
          matched: "The roadmap now matches its family and category",
        },
        lost: {
          publish: "Your changes may have been published",
          save: "Your changes may have been saved",
          draft: "Your changes may have been saved to the shared draft",
          published: "This roadmap may have been published",
          unpublished: "This roadmap may have been unpublished",
          added: "The roadmap may have been added",
          family: "The family may have been saved",
          category: "The category may have been saved",
          organisation: "The organisation may have been saved",
          matched: "The roadmap may now match its family and category",
        },
      },
      description: {
        landed:
          "This page couldn't be updated to show it. Refresh before you carry on.",
        lost: "The answer was lost. Refresh to check before you carry on.",
      },
      reconnect: "Reconnect to refresh your roadmaps.",
      /** API mode (STY-109 D12). */
      signInAgain: "Sign in again to refresh your roadmaps.",
    },
    /** Asked on Disconnect while changes are pending. */
    disconnect: {
      title: "Keep your changes?",
      description_one:
        "You've changed {{count, number}} roadmap without publishing or saving it. Keep the changes in this tab for when you connect again, or discard them.",
      description_other:
        "You've changed {{count, number}} roadmaps without publishing or saving them. Keep the changes in this tab for when you connect again, or discard them.",
      keep: "Keep changes and disconnect",
      discard: "Discard changes and disconnect",
    },
    /** On the start page, after Disconnect kept changes. */
    waiting: {
      title_one: "Changes to {{count, number}} roadmap are waiting",
      title_other: "Changes to {{count, number}} roadmaps are waiting",
      description:
        "Connect Google to publish or save them. Closing or reloading this tab loses them.",
    },
  },
  /** API mode's search of an organisation, in the header and on its results page (STY-320). */
  search: {
    /** The page's heading, the button that searches, and the one that opens the box. */
    title: "Search",
    /** Each box's name and placeholder. */
    label: "Search roadmaps, items and people",
    clear: "Clear search",
    /** On the page before anything is searched for. */
    hint: "Find roadmaps and items by the words in them, and people by name, in English or Welsh. You can also use the filters on their own.",
    /**
     * After signing in, in a browser that refuses to store anything: whether there was a
     * search isn't known.
     */
    notKept:
      "If you followed a link to a search, open it again. Your browser couldn't keep the search while you signed in.",
    /** How many results there are, over them. */
    count_one: "{{count, number}} result",
    count_other: "{{count, number}} results",
    /** The same for a screen reader, once the search settles. */
    found_one: "{{count, number}} result for “{{query}}”.",
    found_other: "{{count, number}} results for “{{query}}”.",
    /** Each kind of result, heading its own, and naming what couldn't be loaded. */
    roadmaps: "Roadmaps",
    items: "Items",
    people: "People",
    counted: "{{name}} ({{total, number}})",
    loading: {
      roadmaps: "Loading roadmaps…",
      items: "Loading items…",
      people: "Loading people…",
      leads: "Loading assigned leads…",
      filters: "Loading filters…",
    },
    /** Adds more of one kind's results to its list; followed by the kind, for a screen reader. */
    more: "Show {{count, number}} more",
    /** Before a list of what couldn't be loaded, by the names above. */
    missing: {
      title: "Couldn't load everything",
      description:
        "Some results may be missing or out of date. Search again to load:",
      said: "Some results may be missing.",
    },
    none: {
      title: "Nothing matches “{{query}}”",
      searched:
        "We looked in the names and details of roadmaps, the titles, text and tags of their items, and people's names.",
      nearest: "Did you mean <offer>{{word}}</offer>?",
    },
    /** A field's name before its text, or before the words that matched in it. */
    field: "{{name}}:",
    /** Under the header's box, as someone types there and before (STY-323). */
    box: {
      /** Names the list, for a screen reader. */
      list: "Search suggestions",
      /** The keys that go to the box, shown in it. */
      shortcut: { apple: "⌘K", other: "Ctrl+K" },
      /** Before anything is typed, over each group of places to go. */
      recent: "Recent searches",
      assigned: "Roadmaps assigned to you",
      pages: "Go to",
      /** The last row, which opens the results page; counted once that is known. */
      seeAll: "See all results",
      seeAllCounted: "See all results ({{total, number}})",
      /** `names` is what couldn't be loaded, such as "Items, People". */
      missing:
        "Couldn't load: {{names}}. Some results may be missing or out of date.",
      expired: "Your session has expired. Sign in again to search.",
      /** For a screen reader, after the number of results, if any. */
      offersFound: "Filters to choose: {{total, number}}.",
      pagesFound: "Pages to go to: {{total, number}}.",
    },
    /** The results page's filters (STY-322). */
    filters: {
      /** The panel's heading, and the button that opens it on a phone. */
      title: "Filters",
      hint: "The number beside a choice is how many items match it and the rest of your search.",
      /** Each filter's name, heading its choices and before each one chosen. */
      keys: {
        in: "Horizon or section",
        tag: "Tag",
        /**
         * The organisations the work is for: "Organisation" names the one that keeps the
         * roadmaps, in the sidebar.
         */
        for: "Who it's for",
        family: "Family",
        category: "Category",
        lead: "Assigned lead",
        is: "Public site",
        missing: "Missing",
        /** Typed only, as `roadmap:` and `title:`; the second holds words. */
        roadmap: "Roadmap",
        title: "Title",
      },
      /** The choices of "Public site". A roadmap can be both. */
      states: {
        published: "Published",
        "not-public": "Not public yet",
      },
      /** Over those choices. */
      statesNote:
        "This goes by an item's roadmap, not the item itself. A published roadmap with unpublished changes is in both.",
      /** A choice of "Missing": a title or other text that is in English alone. */
      welsh: "Welsh",
      /** A choice's number, for a screen reader. */
      items_one: "{{count, number}} item",
      items_other: "{{count, number}} items",
      /** For a screen reader, once the results of filters with no words are in. */
      found_one: "{{count, number}} result.",
      found_other: "{{count, number}} results.",
      /** Names the list of filters chosen, for a screen reader. */
      chosen: "Chosen filters",
      choice: "{{filter}}: <name />",
      /** One that leaves out what matches it. */
      choiceLeftOut: "{{filter}}: <strong>except</strong> <name />",
      /** A choice's name, and what tells it from another of the same name. */
      apart: "<name /> (<apart />)",
      /** Before a chosen filter, for a screen reader: its button removes it. */
      remove: "Remove",
      clearAll: "Clear all",
      retired: "<name /> (Retired)",
      /** In place of a choice's name: none has the ID in the address, or it isn't read yet. */
      unknown: "unknown (finds nothing now)",
      nameLoading: "loading its name…",
      /** A filter typed, as `tag:cyber`, with a value that is nothing's name; the second with `-`. */
      noneCalled:
        "There's no “{{value}}” in the filter “{{filter}}”, so we searched for it as words.",
      noneCalledLeftOut:
        "There's no “{{value}}” in the filter “{{filter}}”, so we left out results with those words.",
      /** Before the filters that the words typed name. */
      offers: "Filter by",
      offer: "{{filter}}: <name /> ({{count, number}})",
      /** Work for the whole country that filtering by a health board leaves out. */
      national_one: "{{count, number}} more item is for <name />.",
      national_other: "{{count, number}} more items are for <name />.",
      include: "Include <name />",
      /** The button that closes the filters on a phone. */
      show_one: "Show {{count, number}} result",
      show_other: "Show {{count, number}} results",
      /** While the number isn't known. */
      showAny: "Show results",
      none: {
        title: "Nothing matches these filters",
        titleWords: "Nothing matches “{{query}}” with these filters",
        hint: "Try removing a filter.",
        /** `results` is `search.count`. */
        remove: "Remove <filter /> ({{results}})",
      },
    },
  },
  errors: {
    unauthenticated: "Your session has expired. Reconnect to continue.",
    forbidden:
      "You don't have access to this spreadsheet. Ask the spreadsheet owner for access.",
    protected:
      "Part of the spreadsheet is protected, so nothing was changed. Ask its owner to let this account edit it.",
    "not-found":
      "The spreadsheet couldn't be found. Check that it still exists.",
    "rate-limited": "Too many requests right now. Wait a moment and try again.",
    network: "Couldn't connect. Check your internet connection and try again.",
    "invalid-response": "The roadmap data was in an unexpected format.",
    "invalid-data":
      "The list of roadmaps in the spreadsheet isn't in the expected format. Ask the spreadsheet owner to check it.",
    "not-implemented": "This part of the editor isn't available yet.",
    unknown: "Something went wrong. Please try again.",
  } satisfies Record<AppErrorKind, string>,
  /**
   * In place of `errors`', in API mode, where an admin rather than a spreadsheet's owner
   * can put it right (DEF-046).
   */
  errorsApi: {
    forbidden:
      "You don't have access to this organisation's roadmaps. Ask an admin for access.",
    protected:
      "Part of this is protected, so nothing was changed. Ask an admin to let you change it.",
    "not-found":
      "What you're looking for may have been removed, or your access may have ended. Ask an admin to check.",
    "invalid-data":
      "The roadmap data isn't in the expected format. Try again later.",
  } satisfies Record<SourceWordedErrorKind, string>,
  notFound: {
    title: "Page not found",
    description: "The page you're looking for doesn't exist.",
    home: "Go to the home page",
  },
  theme: {
    switchToDark: "Switch to dark theme",
    switchToLight: "Switch to light theme",
  },
  language: {
    label: "Language",
  },
} as const

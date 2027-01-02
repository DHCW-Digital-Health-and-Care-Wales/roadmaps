import type { Catalogue } from "../catalogue"
import type { en } from "./en"

/** Welsh plural categories (CLDR): 0, 1, 2, 3, 6 and everything else. */
type WelshPluralCategory = "zero" | "one" | "two" | "few" | "many" | "other"

/**
 * Welsh copy (ADR-008). Machine-assisted: a fluent Welsh speaker must review it before a
 * public launch. Typed against `en`, so a missing or extra key fails type checking.
 */
export const cy = {
  common: {
    appName: "Golygydd Mapiau Trywydd IGDC",
    headerName: "Golygydd Mapiau Trywydd",
    shortAppName: "Mapiau Trywydd",
    loading: "Wrthi'n llwytho…",
    retry: "Ceisio eto",
    cancel: "Canslo",
    tryAgain: "Rhoi cynnig arall arni",
    close: "Cau",
    dismiss: "Cau'r neges",
    linked: {
      label: "O'ch dolen",
      name: "{{name}}, o'ch dolen",
    },
    contentLanguages: { en: "Saesneg", cy: "Cymraeg" },
    nameList: {
      separator: ", ",
      last: "{{names}} a {{last}}",
      lastBeforeVowel: "{{names}} ac {{last}}",
      others_zero: "{{names}} a {{count, number}} arall",
      others_one: "{{names}} ac un arall",
      others_two: "{{names}} a {{count, number}} arall",
      others_few: "{{names}} a {{count, number}} arall",
      others_many: "{{names}} a {{count, number}} arall",
      others_other: "{{names}} a {{count, number}} arall",
    },
    duration: {
      minutes_zero: "{{count, number}} munud",
      minutes_one: "{{count, number}} munud",
      minutes_two: "{{count, number}} funud",
      minutes_few: "{{count, number}} munud",
      minutes_many: "{{count, number}} munud",
      minutes_other: "{{count, number}} munud",
      seconds_zero: "{{count, number}} eiliad",
      seconds_one: "{{count, number}} eiliad",
      seconds_two: "{{count, number}} eiliad",
      seconds_few: "{{count, number}} eiliad",
      seconds_many: "{{count, number}} eiliad",
      seconds_other: "{{count, number}} eiliad",
      minutesAndSeconds:
        '$t(common.duration.minutes, {"count": {{minutes}} }), $t(common.duration.seconds, {"count": {{seconds}} })',
    },
    date: "{{day}} {{month}} {{year}}",
    months: {
      january: "Ionawr",
      february: "Chwefror",
      march: "Mawrth",
      april: "Ebrill",
      may: "Mai",
      june: "Mehefin",
      july: "Gorffennaf",
      august: "Awst",
      september: "Medi",
      october: "Hydref",
      november: "Tachwedd",
      december: "Rhagfyr",
    },
  },
  layout: {
    skipToContent: "Neidio i'r prif gynnwys",
    account: "Cyfrif",
    accountOf: "Cyfrif, {{name}}",
    homeSuffix: "hafan",
    logoAlt: "Iechyd a Gofal Digidol Cymru",
    /** Said after a link's name when it opens another tab. */
    opensInNewTab: "(yn agor mewn tab newydd)",
    phase: {
      tag: "Beta",
      text: "Mae hwn yn wasanaeth newydd. Bydd eich adborth yn ein helpu i'w wella.",
      feedback: "Rhoi adborth",
    },
    navigation: {
      label: "Mapiau trywydd",
      menu: "Dewislen",
      closeMenu: "Cau'r ddewislen",
      organisation: "Sefydliad",
      fold: "Plygu'r llywio",
      unfold: "Agor y llywio",
      resize: "Newid lled y llywio",
      width: "{{width, number}} picsel o led",
      unpublished_zero: "Dim mapiau trywydd â newidiadau heb eu cyhoeddi",
      unpublished_one:
        "{{count, number}} map trywydd â newidiadau heb eu cyhoeddi",
      unpublished_two:
        "{{count, number}} fap trywydd â newidiadau heb eu cyhoeddi",
      unpublished_few:
        "{{count, number}} map trywydd â newidiadau heb eu cyhoeddi",
      unpublished_many:
        "{{count, number}} map trywydd â newidiadau heb eu cyhoeddi",
      unpublished_other:
        "{{count, number}} o fapiau trywydd â newidiadau heb eu cyhoeddi",
      menuUnpublished:
        '$t(layout.navigation.menu), $t(layout.navigation.unpublished, {"count": {{roadmaps}} })',
      changesEditor_zero:
        "Dim mapiau trywydd â'ch golygiadau preifat neu newidiadau drafft heb eu cyhoeddi",
      changesEditor_one:
        "{{count, number}} map trywydd â'ch golygiadau preifat neu newidiadau drafft heb eu cyhoeddi",
      changesEditor_two:
        "{{count, number}} fap trywydd â'ch golygiadau preifat neu newidiadau drafft heb eu cyhoeddi",
      changesEditor_few:
        "{{count, number}} map trywydd â'ch golygiadau preifat neu newidiadau drafft heb eu cyhoeddi",
      changesEditor_many:
        "{{count, number}} map trywydd â'ch golygiadau preifat neu newidiadau drafft heb eu cyhoeddi",
      changesEditor_other:
        "{{count, number}} o fapiau trywydd â'ch golygiadau preifat neu newidiadau drafft heb eu cyhoeddi",
      menuChangesEditor:
        '$t(layout.navigation.menu), $t(layout.navigation.changesEditor, {"count": {{roadmaps}} })',
      changesViewer_zero:
        "Dim mapiau trywydd â newidiadau drafft heb eu cyhoeddi",
      changesViewer_one:
        "{{count, number}} map trywydd â newidiadau drafft heb eu cyhoeddi",
      changesViewer_two:
        "{{count, number}} fap trywydd â newidiadau drafft heb eu cyhoeddi",
      changesViewer_few:
        "{{count, number}} map trywydd â newidiadau drafft heb eu cyhoeddi",
      changesViewer_many:
        "{{count, number}} map trywydd â newidiadau drafft heb eu cyhoeddi",
      changesViewer_other:
        "{{count, number}} o fapiau trywydd â newidiadau drafft heb eu cyhoeddi",
      menuChangesViewer:
        '$t(layout.navigation.menu), $t(layout.navigation.changesViewer, {"count": {{roadmaps}} })',
    },
    footer: {
      copyright: "© Iechyd a Gofal Digidol Cymru",
      repository: "Gweld ar GitHub",
      version: "Fersiwn {{version}}",
    },
  },
  landing: {
    tagline:
      "Cadw mapiau trywydd cyhoeddus eich cynhyrchion yn gyfredol: nawr, nesaf a hwyrach.",
    source: "Ar hyn o bryd, daw eich mapiau trywydd o Google Sheets.",
    accessNote:
      "Bydd angen i chi gysylltu â Google er mwyn i'r ap lwytho eich mapiau trywydd.",
  },
  auth: {
    connect: "Cysylltu â Google",
    reconnect: "Ailgysylltu",
    disconnect: "Datgysylltu",
    status: {
      initializing: "Wrthi'n paratoi…",
      ready: "Heb gysylltu",
      connecting: "Wrthi'n cysylltu…",
      connected: "Wedi cysylltu â Google",
      expired: "Sesiwn wedi dod i ben",
      error: "Methodd y cysylltiad",
    },
    errors: {
      "script-load-failed":
        "Doedd dim modd cyrraedd Google. Gwiriwch eich cysylltiad â'r rhyngrwyd a rhowch gynnig arall arni.",
      "access-denied":
        "Ni roddwyd mynediad, felly does dim modd llwytho eich mapiau trywydd.",
      "scope-not-granted":
        "Mae angen mynediad at Google Sheets i lwytho eich mapiau trywydd. Cysylltwch eto a'i ganiatáu.",
      unknown:
        "Aeth rhywbeth o'i le wrth gysylltu â Google. Rhowch gynnig arall arni.",
      "popup-closed": "Caewyd ffenestr Google cyn i'r cysylltu orffen.",
      "popup-blocked":
        "Mae eich porwr wedi rhwystro ffenestr Google. Caniatewch ffenestri naid ar gyfer y wefan hon a rhowch gynnig arall arni.",
      "session-check-failed":
        "Doedd dim modd i'r golygydd wirio a ydych wedi mewngofnodi. Gwiriwch eich cysylltiad â'r rhyngrwyd a rhowch gynnig arall arni.",
      "sign-in-failed":
        "Doedd dim modd dechrau mewngofnodi. Rhowch gynnig arall arni mewn munud.",
      "sign-out-failed":
        "Rydych wedi mewngofnodi o hyd. Rhowch gynnig arall arni mewn munud.",
      "person-mismatch":
        "Mewngofnododd rhywun arall i'r golygydd yn y porwr hwn, felly mae'r tab hwn wedi'ch allgofnodi.",
      "sign-out-all-incomplete":
        "Roedd y sesiwn hon wedi dod i ben yn barod, felly mae eich sesiynau eraill wedi mewngofnodi o hyd. Mewngofnodwch, yna dewiswch Allgofnodi ym mhobman eto.",
    },
    notifications: {
      disconnected: "Wedi datgysylltu o Google",
      "signed-out": "Wedi allgofnodi",
    },
    signOutFailed: "Doedd dim modd eich allgofnodi",
    renewal: {
      failed: "Doedd dim modd cadw eich cysylltiad",
      reconnectLater:
        "Bydd angen i chi ailgysylltu pan ddaw eich sesiwn i ben.",
      failedApi: "Doedd dim modd eich cadw wedi mewngofnodi",
      signInLater:
        "Bydd angen i chi fewngofnodi eto pan ddaw eich sesiwn i ben.",
    },
    reconnectDialog: {
      title: "Mae eich sesiwn wedi dod i ben",
      description:
        "Ailgysylltwch â Google i barhau. Mae eich newidiadau wedi'u cadw yn y tab hwn.",
      failed: "Doedd dim modd ailgysylltu",
      api: {
        description:
          "Mewngofnodwch eto mewn tab newydd, yna dewch yn ôl yma i barhau. Mae eich newidiadau wedi'u cadw yn y tab hwn.",
        waiting: "Dewch yn ôl yma ar ôl mewngofnodi yn y tab newydd.",
        signedIn: "Rydw i wedi mewngofnodi",
        notYet: "Dydych chi ddim wedi mewngofnodi eto.",
        failed: "Doedd dim modd gwirio eich mewngofnodi",
      },
    },
    sessionWarning: {
      title: "Mae eich sesiwn ar fin dod i ben",
      endsIn: "Bydd eich sesiwn yn dod i ben ymhen {{remaining}}.",
      afterwards: "Ar ôl hynny, bydd angen i chi ailgysylltu.",
      stayConnected: "Aros yn gysylltiedig",
      afterwardsApi: "Ar ôl hynny, bydd angen i chi fewngofnodi eto.",
      staySignedIn: "Aros wedi mewngofnodi",
      limitIn:
        "Bydd eich sesiwn yn cyrraedd ei therfyn o 10 awr ymhen {{remaining}}.",
      limitAfterwards:
        "Mewngofnodwch eto mewn tab newydd i barhau i weithio. Bydd eich newidiadau'n aros yn y tab hwn.",
    },
    api: {
      signOut: "Allgofnodi",
      signOutEverywhere: "Allgofnodi ym mhobman",
      signInAgain: "Mewngofnodi eto",
      status: {
        initializing: "Wrthi'n paratoi…",
        ready: "Wedi allgofnodi",
        connecting: "Wrthi'n mewngofnodi…",
        connected: "Wedi mewngofnodi",
        expired: "Sesiwn wedi dod i ben",
        error: "Heb fewngofnodi",
      },
      personMismatchDiscarded: {
        title: "Mewngofnododd rhywun arall ar y porwr hwn",
        description:
          "Cafodd golygiadau heb eu cysoni yn y tab hwn eu taflu a chafodd y tab hwn ei allgofnodi, tra bod golygiadau a gadwyd yn breifat yn aros yn ddiogel. Mewngofnodwch gyda'ch cyfrif i barhau.",
      },
      signOutAllIncomplete: "Doedd dim modd eich allgofnodi ym mhobman",
      tenantRemoved:
        "Dydych chi ddim yn aelod o'r sefydliad hwnnw mwyach, felly mae'r tab hwn wedi'i adael.",
      tenantRemovedDiscarded: {
        title: "Dydych chi ddim yn aelod o'r sefydliad hwnnw mwyach",
        description:
          "Cafodd eich golygiadau preifat i'w fapiau trywydd eu dileu'n barhaol.",
      },
      left: "Rydych chi wedi gadael <organisation />.",
      leftDiscarded:
        "Rydych chi wedi gadael <organisation />. Cafodd eich golygiadau preifat i'w fapiau trywydd eu dileu'n barhaol.",
      signOutQuestion: {
        title: "Taflu golygiadau heb eu cysoni ac allgofnodi?",
        description_zero:
          "Does dim mapiau trywydd â golygiadau heb eu cysoni yn y tab hwn.",
        description_one:
          "Mae gan {{count, number}} map trywydd olygiadau heb eu cysoni yn y tab hwn y bydd allgofnodi'n eu taflu, ac mae hyn yn derfynol. Mae golygiadau a gadwyd yn breifat yn aros yn ddiogel ar eich cyfrif.",
        description_two:
          "Mae gan {{count, number}} fap trywydd olygiadau heb eu cysoni yn y tab hwn y bydd allgofnodi'n eu taflu, ac mae hyn yn derfynol. Mae golygiadau a gadwyd yn breifat yn aros yn ddiogel ar eich cyfrif.",
        description_few:
          "Mae gan {{count, number}} map trywydd olygiadau heb eu cysoni yn y tab hwn y bydd allgofnodi'n eu taflu, ac mae hyn yn derfynol. Mae golygiadau a gadwyd yn breifat yn aros yn ddiogel ar eich cyfrif.",
        description_many:
          "Mae gan {{count, number}} map trywydd olygiadau heb eu cysoni yn y tab hwn y bydd allgofnodi'n eu taflu, ac mae hyn yn derfynol. Mae golygiadau a gadwyd yn breifat yn aros yn ddiogel ar eich cyfrif.",
        description_other:
          "Mae gan {{count, number}} o fapiau trywydd olygiadau heb eu cysoni yn y tab hwn y bydd allgofnodi'n eu taflu, ac mae hyn yn derfynol. Mae golygiadau a gadwyd yn breifat yn aros yn ddiogel ar eich cyfrif.",
        listLabel_zero: "Dim mapiau trywydd â golygiadau heb eu cysoni",
        listLabel_one:
          "{{count, number}} map trywydd â golygiadau heb eu cysoni",
        listLabel_two:
          "{{count, number}} fap trywydd â golygiadau heb eu cysoni",
        listLabel_few:
          "{{count, number}} map trywydd â golygiadau heb eu cysoni",
        listLabel_many:
          "{{count, number}} map trywydd â golygiadau heb eu cysoni",
        listLabel_other:
          "{{count, number}} o fapiau trywydd â golygiadau heb eu cysoni",
        confirm: "Taflu golygiadau ac allgofnodi",
      },
    },
  },
  signIn: {
    title: "Mewngofnodi i'r Golygydd Mapiau Trywydd",
    withProvider: {
      google: "Mewngofnodi gyda Google",
      entra: "Mewngofnodi gyda Microsoft",
      local_mock: "Mewngofnodi gyda'r darparwr prawf",
    },
    accessNote: "Mae mynediad drwy wahoddiad gan weinyddwr yn eich sefydliad.",
    failed: {
      title: "Doedd dim modd eich mewngofnodi",
      description:
        "Wnaeth y mewngofnodi ddim gorffen. Rhowch gynnig arall arni.",
    },
    cancelled: "Cafodd y mewngofnodi ei ganslo cyn iddo orffen.",
    unavailable: {
      title: "Doedd dim modd llwytho'r mewngofnodi",
      description:
        "Gwiriwch eich cysylltiad â'r rhyngrwyd a rhowch gynnig arall arni. Os yw hyn yn dal i ddigwydd, cysylltwch â thîm cymorth Iechyd a Gofal Digidol Cymru.",
    },
    backToRoadmaps: "Yn ôl i'r mapiau trywydd",
    backToSignIn: "Yn ôl i fewngofnodi",
    tryDifferentAccount: "Rhoi cynnig ar gyfrif gwahanol",
    notInvited: {
      kicker: "Angen gwahoddiad",
      title: "Dydych chi ddim wedi cael gwahoddiad",
      description:
        "Does gan y cyfrif y gwnaethoch fewngofnodi ag ef ddim mynediad i'r Golygydd Mapiau Trywydd eto. Gofynnwch i weinyddwr yn eich sefydliad anfon dolen wahoddiad atoch.",
    },
    personDisabled: {
      title: "Mae eich cyfrif wedi'i analluogi",
      description:
        "Mae eich mynediad i'r Golygydd Mapiau Trywydd wedi'i ddiffodd. Cysylltwch â thîm cymorth Iechyd a Gofal Digidol Cymru os ydych chi'n credu bod hyn yn gamgymeriad.",
    },
    entraRequired: {
      title: "Mae angen mewngofnodi gyda Microsoft",
      description:
        "Mae eich cyfrif bellach yn mewngofnodi gyda Microsoft, a dydy'r Golygydd Mapiau Trywydd ddim yn gallu gwneud hynny eto. Gofynnwch i weinyddwr yn eich sefydliad am help.",
    },
    signingIn: "Wrthi'n eich mewngofnodi…",
    checkFailed: {
      title: "Doedd dim modd gwirio eich mewngofnodi",
      description:
        "Gwiriwch eich cysylltiad â'r rhyngrwyd a rhowch gynnig arall arni.",
    },
    signedIn: {
      title: "Rydych wedi mewngofnodi",
      description: "Gallwch gau'r tab hwn a mynd yn ôl at eich gwaith.",
      link: "Mynd i'ch mapiau trywydd",
    },
    noOrganisation: {
      signedInAs: "Wedi mewngofnodi fel {{name}}",
      title: "Dim mynediad i sefydliad",
      description:
        "Dydych chi ddim yn aelod o sefydliad yn y Golygydd Mapiau Trywydd ar hyn o bryd. Gofynnwch i weinyddwr yn eich sefydliad anfon dolen wahoddiad atoch os oes angen mynediad arnoch o hyd.",
      account: "Mynd i'ch cyfrif",
    },
  },
  invitation: {
    title: "Rydych wedi cael gwahoddiad",
    checking: "Wrthi'n gwirio eich gwahoddiad…",
    organisation: "Sefydliad",
    invitedBy: "Gwahoddwyd gan",
    role: "Rôl",
    expires: "Yn dod i ben",
    acceptWith: {
      google: "Derbyn a mewngofnodi gyda Google",
      entra: "Derbyn a mewngofnodi gyda Microsoft",
      local_mock: "Derbyn a mewngofnodi gyda'r darparwr prawf",
    },
    emailHint:
      "Mewngofnodwch gyda'r cyfeiriad e-bost yr anfonwyd y gwahoddiad hwn ato.",
    signedIn: {
      title: "Wedi mewngofnodi fel {{name}} yn y porwr hwn yn barod",
      description:
        "Derbyniwch dim ond os yw'r gwahoddiad hwn ar eich cyfer chi. Mae derbyn yn dechrau mewngofnodi newydd ar gyfer y cyfeiriad e-bost a wahoddwyd.",
    },
    acceptFailed: {
      title: "Doedd dim modd dechrau'r mewngofnodi",
      description:
        "Gwiriwch eich cysylltiad â'r rhyngrwyd a rhowch gynnig arall arni.",
    },
    discardQuestion: {
      title: "Taflu golygiadau heb eu cysoni?",
      description:
        "Mae derbyn yn eich mewngofnodi eto yn y porwr hwn, tra bod golygiadau a gadwyd yn breifat yn aros yn ddiogel.",
      discards_zero:
        "Does dim mapiau trywydd â golygiadau heb eu cysoni yn y tab hwn.",
      discards_one:
        "Bydd golygiadau heb eu cysoni i {{count, number}} map trywydd yn y tab hwn yn cael eu taflu, ac mae hyn yn derfynol.",
      discards_two:
        "Bydd golygiadau heb eu cysoni i {{count, number}} fap trywydd yn y tab hwn yn cael eu taflu, ac mae hyn yn derfynol.",
      discards_few:
        "Bydd golygiadau heb eu cysoni i {{count, number}} map trywydd yn y tab hwn yn cael eu taflu, ac mae hyn yn derfynol.",
      discards_many:
        "Bydd golygiadau heb eu cysoni i {{count, number}} map trywydd yn y tab hwn yn cael eu taflu, ac mae hyn yn derfynol.",
      discards_other:
        "Bydd golygiadau heb eu cysoni i {{count, number}} o fapiau trywydd yn y tab hwn yn cael eu taflu, ac mae hyn yn derfynol.",
      confirm: "Taflu golygiadau a derbyn",
    },
    unavailable: {
      title: "Does dim modd defnyddio'r ddolen wahoddiad hon",
      description:
        "Efallai fod y ddolen wedi dod i ben, wedi'i chanslo neu wedi'i defnyddio'n barod. Gofynnwch i bwy bynnag a anfonodd y ddolen atoch anfon un newydd.",
    },
    emailMismatch: {
      title: "Dydy'r cyfrif hwnnw ddim yn cyfateb i'r gwahoddiad hwn",
      stepsTitle: "I dderbyn eich gwahoddiad",
      openLink:
        "Agorwch y ddolen wahoddiad wreiddiol o'r neges a anfonwyd atoch.",
      signInInvited:
        "Mewngofnodwch gyda'r cyfrif ar gyfer y cyfeiriad e-bost a wahoddwyd.",
    },
    lookupFailed: {
      title: "Doedd dim modd gwirio eich gwahoddiad",
      description:
        "Gwiriwch eich cysylltiad â'r rhyngrwyd a rhowch gynnig arall arni. Os yw hyn yn dal i ddigwydd, cysylltwch â thîm cymorth Iechyd a Gofal Digidol Cymru.",
    },
    reopen: {
      title: "Agorwch eich dolen wahoddiad eto",
      description:
        "Dydy'r dudalen hon ddim yn gallu cadw eich gwahoddiad ar ôl ei hadnewyddu neu ar ôl i chi ei gadael. Agorwch y ddolen o'ch neges eto i'w dderbyn.",
    },
  },
  account: {
    title: "Cyfrif",
    backToRoadmaps: "Yn ôl i'r mapiau trywydd",
    back: "Yn ôl",
    profile: "Proffil a sefydliad",
    role: "Rôl",
    noOrganisation: "Dydych chi ddim yn aelod o sefydliad eto.",
    expired:
      "Mae eich sesiwn wedi dod i ben. Mewngofnodwch eto i weld eich cyfrif.",
    roles: {
      admin: {
        name: "Gweinyddwr",
        summary:
          "Rheoli aelodau, rolau a rhestrau, a golygu a chyhoeddi holl fapiau trywydd eich sefydliad.",
      },
      product_lead: {
        name: "Arweinydd cynnyrch",
        summary:
          "Creu, golygu a chyhoeddi'r mapiau trywydd sydd wedi'u neilltuo i chi, a gweld holl fapiau trywydd eich sefydliad.",
      },
      viewer: {
        name: "Gwyliwr",
        summary:
          "Gweld holl fapiau trywydd eich sefydliad, gan gynnwys mapiau trywydd heb eu cyhoeddi.",
      },
    },
    signInMethods: "Ffyrdd o fewngofnodi",
    providers: {
      google: "Google",
      entra: "Microsoft",
      local_mock: "Darparwr prawf",
    },
    lastSignedIn: "Wedi mewngofnodi ddiwethaf {{date}} am {{time}}",
    neverSignedIn: "Heb ei ddefnyddio i fewngofnodi eto",
    assignedRoadmaps: {
      title: "Mapiau trywydd a neilltuwyd",
      titleCount: "Mapiau trywydd a neilltuwyd ({{total, number}})",
      hint: "I ychwanegu cyd-arweinydd neu ddad-neilltuo eich hun, agorwch fap trywydd a dewiswch Arweinwyr penodedig o'i ddewislen Rheoli, neu gofynnwch i weinyddwr.",
      noneHintAdd:
        "Gofynnwch i weinyddwr neu arweinydd penodedig eich ychwanegu at fap trywydd, neu ychwanegwch fap trywydd o'r rhestr mapiau trywydd.",
      noneHint:
        "Gofynnwch i weinyddwr neu arweinydd penodedig eich ychwanegu at fap trywydd.",
      loadFailed: "Doedd dim modd llwytho'r mapiau trywydd a neilltuwyd",
      showAllNamed:
        "Dangos pob un o'r {{total, number}}: mapiau trywydd a neilltuwyd i chi",
      showFewerNamed: "Dangos llai: mapiau trywydd a neilltuwyd i chi",
    },
    sessions: "Sesiynau",
    sessionLimits:
      "Mae sesiynau'n dod i ben ar ôl 60 munud heb weithgarwch, neu 10 awr ar ôl i chi fewngofnodi.",
    signOutEverywhereHint:
      "Mae allgofnodi ym mhobman yn dod â'ch sesiynau i ben ar bob porwr a dyfais.",
    signOutEverywhereQuestion: {
      title: "Allgofnodi ym mhobman?",
      description:
        "Mae hyn yn dod â'ch sesiynau yn y Golygydd Mapiau Trywydd i ben ar bob porwr a dyfais, gan gynnwys y tab hwn.",
      discards_zero:
        "Does dim mapiau trywydd â golygiadau heb eu cysoni yn y tab hwn.",
      discards_one:
        "Bydd golygiadau heb eu cysoni i {{count, number}} map trywydd yn y tab hwn yn cael eu taflu ac mae hyn yn derfynol — mae golygiadau a gadwyd yn breifat yn aros yn ddiogel.",
      discards_two:
        "Bydd golygiadau heb eu cysoni i {{count, number}} fap trywydd yn y tab hwn yn cael eu taflu ac mae hyn yn derfynol — mae golygiadau a gadwyd yn breifat yn aros yn ddiogel.",
      discards_few:
        "Bydd golygiadau heb eu cysoni i {{count, number}} map trywydd yn y tab hwn yn cael eu taflu ac mae hyn yn derfynol — mae golygiadau a gadwyd yn breifat yn aros yn ddiogel.",
      discards_many:
        "Bydd golygiadau heb eu cysoni i {{count, number}} map trywydd yn y tab hwn yn cael eu taflu ac mae hyn yn derfynol — mae golygiadau a gadwyd yn breifat yn aros yn ddiogel.",
      discards_other:
        "Bydd golygiadau heb eu cysoni i {{count, number}} o fapiau trywydd yn y tab hwn yn cael eu taflu ac mae hyn yn derfynol — mae golygiadau a gadwyd yn breifat yn aros yn ddiogel.",
    },
  },
  /** API mode's tenant directory, `/$tenantSlug/members` (STY-178). */
  members: {
    link: "Aelodau",
    title: "Aelodau",
    descriptionManage:
      "Rheoli pobl yn <organisation />, eu rolau, eu gwahoddiadau a'r mapiau trywydd a neilltuwyd iddynt.",
    description:
      "Pobl yn <organisation /> a'r mapiau trywydd y maent yn eu harwain.",
    loading: "Wrthi'n llwytho aelodau…",
    loadFailed: "Doedd dim modd llwytho'r aelodau",
    refreshFailed: "Doedd dim modd adnewyddu'r aelodau",
    invalidResponse: "Roedd y rhestr aelodau mewn fformat annisgwyl.",
    expired: "Mewngofnodwch eto i lwytho'r aelodau diweddaraf.",
    connectPrompt: "Mewngofnodwch eto i weld yr aelodau.",
    count_zero: "Dim aelodau",
    count_one: "{{count, number}} aelod",
    count_two: "{{count, number}} aelod",
    count_few: "{{count, number}} aelod",
    count_many: "{{count, number}} aelod",
    count_other: "{{count, number}} o aelodau",
    roleCount: {
      admin_zero: "{{count, number}} Gweinyddwr",
      admin_one: "{{count, number}} Gweinyddwr",
      admin_two: "{{count, number}} Weinyddwr",
      admin_few: "{{count, number}} Gweinyddwr",
      admin_many: "{{count, number}} Gweinyddwr",
      admin_other: "{{count, number}} o Weinyddwyr",
      product_lead_zero: "{{count, number}} Arweinydd cynnyrch",
      product_lead_one: "{{count, number}} Arweinydd cynnyrch",
      product_lead_two: "{{count, number}} Arweinydd cynnyrch",
      product_lead_few: "{{count, number}} Arweinydd cynnyrch",
      product_lead_many: "{{count, number}} Arweinydd cynnyrch",
      product_lead_other: "{{count, number}} o Arweinwyr cynnyrch",
      viewer_zero: "{{count, number}} Gwyliwr",
      viewer_one: "{{count, number}} Gwyliwr",
      viewer_two: "{{count, number}} Wyliwr",
      viewer_few: "{{count, number}} Gwyliwr",
      viewer_many: "{{count, number}} Gwyliwr",
      viewer_other: "{{count, number}} o Wylwyr",
    },
    customRoleCount: "{{name}}: {{count, number}}",
    summary: "<strong>{{members}}</strong> · {{roles}}",
    noPending:
      "<strong>{{members}}</strong> · Dim gwahoddiadau yn aros · {{roles}}",
    invite: {
      title: "Gwahodd aelod",
      email: "Cyfeiriad e-bost gwaith",
      hint: "Defnyddiwch gyfeiriad sy'n gorffen gyda {{domains}}.",
      provider: "Darparwr mewngofnodi",
      assignment:
        "Gallwch neilltuo mapiau trywydd i Arweinydd cynnyrch ar ôl iddo dderbyn y gwahoddiad.",
      create: "Creu dolen wahoddiad",
      loading: "Wrthi'n llwytho manylion y gwahoddiad…",
      existing:
        "Mae {{name}} eisoes yn defnyddio'r cyfeiriad hwn. Gwiriwch y rôl yn Aelodau cyn anfon gwahoddiad arall.",
      invalid:
        "Rhowch gyfeiriad e-bost gwaith gan ddefnyddio llythrennau Saesneg, rhifau ac atalnodi.",
      domain:
        "Defnyddiwch gyfeiriad e-bost y mae'r darparwr mewngofnodi hwn yn ei ganiatáu.",
      alreadyPending:
        "Mae gan y cyfeiriad hwn wahoddiad yn barod. Ewch i Gwahoddiadau yn aros a dewiswch Ailwahodd i gael dolen newydd.",
      limit:
        "Mae gormod o wahoddiadau yn aros. Rhowch gynnig arall arni pan fydd rhywun yn derbyn gwahoddiad neu pan ddaw un i ben.",
      notPending:
        "Dydy'r gwahoddiad hwn ddim yn aros bellach. Gwiriwch yr aelodau a'r gwahoddiadau isod.",
      createGone:
        "Doedd dim modd dod o hyd i'ch sefydliad. Gwiriwch fod gennych chi fynediad o hyd.",
      reissueDomain:
        "Dydy'r cyfeiriad e-bost hwn ddim yn cael ei ganiatáu bellach. Gofynnwch i'ch cydweithiwr am gyfeiriad gwaith arall a chreu gwahoddiad newydd.",
      reissueProvider:
        "Dydy'r opsiwn mewngofnodi hwn ddim ar gael bellach. Crëwch wahoddiad newydd gydag opsiwn mewngofnodi sydd ar gael.",
      interrupted:
        "Daeth eich sesiwn i ben cyn i ni allu creu'r ddolen. Rhowch gynnig arall arni.",
      gone: "Mae'r gwahoddiad hwn eisoes wedi mynd.",
      unconfirmed:
        "Doedd dim modd cadarnhau'r gwahoddiad. Gwiriwch y gwahoddiadau sy'n aros cyn rhoi cynnig arall arni.",
      failed: "Doedd dim modd creu'r ddolen. Rhowch gynnig arall arni.",
      sessionExpired: "Mewngofnodwch eto i greu'r ddolen.",
      roleMissing: "Dydy'r rôl honno ddim ar gael bellach. Dewiswch rôl arall.",
      providerDisabled:
        "Dydy'r darparwr mewngofnodi hwnnw ddim ar gael bellach. Gwiriwch yr opsiynau mewngofnodi.",
      rolesFailed: "Doedd dim modd llwytho'r rolau",
      providersFailed: "Doedd dim modd llwytho'r opsiynau mewngofnodi",
      listFailed: "Doedd dim modd llwytho'r gwahoddiadau sy'n aros",
      loadingList: "Wrthi'n llwytho'r gwahoddiadau sy'n aros…",
      pending: "Gwahoddiadau yn aros ({{total, number}})",
      by: "Gwahoddwyd gan {{name}}",
      platform: "Cyhoeddwyd gan weinyddwr y platfform",
      expires: "{{issuer}} · Yn dod i ben {{date}}",
      expiredOn: "{{issuer}} · Daeth i ben {{date}}",
      expiredBadge: "Wedi dod i ben",
      reissue: "Ailwahodd",
      confirm: "Anfon dolen newydd at {{email}}?",
      replaces:
        "Bydd y ddolen bresennol yn stopio gweithio ar unwaith. Copïwch y ddolen newydd a'i hanfon at eich cydweithiwr.",
      send: "Creu dolen newydd",
      created: "Gwahoddiad wedi'i greu",
      once: "Copïwch ac anfonwch y ddolen nawr. Dim ond unwaith y caiff ei dangos.",
      only: "Daw i ben ymhen saith diwrnod ({{date}}) a dim ond gyda {{email}} y bydd yn gweithio.",
      link: "Dolen wahoddiad untro",
      copyLink: "Copïo'r ddolen",
      message: "Neges i'w gludo i e-bost neu Teams",
      bilingual: "Dwyieithog (Cymraeg a Saesneg)",
      copyMessage: "Copïo'r neges",
      copied: "Wedi copïo",
      manual: "Dewiswch y testun a'i gopïo ar eich dyfais.",
      done: "Wedi gorffen",
      recovery:
        "Dim ond unwaith y gellir dangos y ddolen. Ewch i Gwahoddiadau yn aros a dewiswch Ailwahodd i gael dolen newydd.",
      text: "Helo,\n\nRwyf wedi eich gwahodd i ymuno â {{organisation}} yng Ngolygydd Mapiau Trywydd IGDC.{{role}}\n\nAgorwch y ddolen untro hon erbyn {{date}} a mewngofnodwch gyda {{email}}.\n{{invitationUrl}}\n\nDiolch,\n{{name}}",
      role: "Eich rôl fydd {{role}}.",
    },
    you: "(chi)",
    linkedMissing:
      "Dydy'r ddolen hon ddim yn arwain at unrhyw un sy'n aelod nawr.",
    columns: {
      member: "Aelod",
      role: "Rôl",
      assignedRoadmaps: "Mapiau trywydd a neilltuwyd",
      lastSignIn: "Mewngofnodi diwethaf",
      actions: "Camau gweithredu",
    },
    assignedRoadmaps: {
      all: "Pob map trywydd (Gweinyddwr)",
      readOnly: "Darllen yn unig",
      notLeading: "Ddim yn arwain unrhyw fapiau trywydd eto",
      loading: "Wrthi'n llwytho mapiau trywydd…",
      unknown: {
        failed: "Heb ei lwytho",
        none: "Dim mapiau trywydd",
      },
      showAllNamed:
        "Dangos pob un o'r {{total, number}}: mapiau trywydd {{name}}",
      showFewerNamed: "Dangos llai: mapiau trywydd {{name}}",
      loadFailed: "Doedd dim modd llwytho'r mapiau trywydd a neilltuwyd",
    },
    moreEmails: "+{{extra, number}} arall",
    lastSignedIn: "Wedi mewngofnodi ddiwethaf {{date}}",
    notSignedIn: "Heb fewngofnodi eto",
    disabled: "Cyfrif wedi'i analluogi",
    manage: {
      open: "Rheoli",
      disabledNote:
        "Mae eu cyfrif wedi'i analluogi, felly allan nhw ddim mewngofnodi.",
      save: "Cadw newidiadau",
      saving: "Wrthi'n cadw…",
      removeHeading: "Tynnu o'r sefydliad",
      removeHint:
        "Mae'n dod â mynediad {{name}} i <organisation /> i ben ar unwaith. Bydd hanes mapiau trywydd y gorffennol yn aros.",
      removeHintSelf:
        "Mae'n dod â'ch mynediad i <organisation /> i ben ar unwaith. Bydd hanes mapiau trywydd y gorffennol yn aros.",
      remove: "Tynnu aelod",
      rolesLoading: "Wrthi'n llwytho rolau…",
      soleAdmin: {
        titleSelf: "Chi yw'r unig Weinyddwr",
        title: "{{name}} yw'r unig Weinyddwr",
        descriptionSelf:
          "Rhaid i <organisation /> gadw o leiaf un Gweinyddwr. Gwnewch aelod arall yn Weinyddwr cyn newid eich rôl neu adael. Rydym yn argymell cadw o leiaf ddau Weinyddwr.",
        description:
          "Rhaid i <organisation /> gadw o leiaf un Gweinyddwr. Gwnewch aelod arall yn Weinyddwr cyn newid eu rôl neu eu tynnu. Rydym yn argymell cadw o leiaf ddau Weinyddwr.",
      },
      warnings: {
        endsAssignments:
          "Bydd neilltuo {{name}} i fapiau trywydd yn dod i ben ar unwaith.",
        endsAssignmentsSelf:
          "Bydd eich neilltuo i fapiau trywydd yn dod i ben ar unwaith.",
        deletesPrivateEdits:
          "Bydd unrhyw olygiadau a gadwon nhw'n breifat ar fapiau trywydd na allan nhw eu golygu mwyach yn cael eu dileu'n barhaol.",
        deletesPrivateEditsSelf:
          "Bydd unrhyw olygiadau a gadwoch chi'n breifat ar fapiau trywydd na allwch chi eu golygu mwyach yn cael eu dileu'n barhaol.",
        deletesPrivateEditsTab:
          "Mae hynny'n cynnwys eich golygiadau yn y tab hwn.",
        keepsPrivateEdits:
          "Bydd {{name}} yn dal i allu golygu pob map trywydd, a fydd eu golygiadau a gadwyd yn breifat ddim yn cael eu dileu.",
        keepsPrivateEditsSelf:
          "Byddwch chi'n dal i allu golygu pob map trywydd, a fydd eich golygiadau a gadwyd yn breifat ddim yn cael eu dileu.",
        revokesInvitations:
          "Bydd y gwahoddiadau yn aros a anfonon nhw'n cael eu dirymu ar unwaith.",
        revokesInvitationsSelf:
          "Bydd y gwahoddiadau yn aros a anfonoch chi'n cael eu dirymu, a fyddwch chi ddim yn gallu rheoli aelodau mwyach.",
        endsCount_zero:
          "Bydd {{count, number}} neilltuad map trywydd gweithredol {{name}} yn dod i ben ar unwaith.",
        endsCount_one:
          "Bydd {{count, number}} neilltuad map trywydd gweithredol {{name}} yn dod i ben ar unwaith.",
        endsCount_two:
          "Bydd {{count, number}} neilltuad map trywydd gweithredol {{name}} yn dod i ben ar unwaith.",
        endsCount_few:
          "Bydd {{count, number}} neilltuad map trywydd gweithredol {{name}} yn dod i ben ar unwaith.",
        endsCount_many:
          "Bydd {{count, number}} neilltuad map trywydd gweithredol {{name}} yn dod i ben ar unwaith.",
        endsCount_other:
          "Bydd {{count, number}} neilltuad map trywydd gweithredol {{name}} yn dod i ben ar unwaith.",
        endsCountSelf_zero:
          "Bydd eich {{count, number}} neilltuad map trywydd gweithredol yn dod i ben ar unwaith.",
        endsCountSelf_one:
          "Bydd eich {{count, number}} neilltuad map trywydd gweithredol yn dod i ben ar unwaith.",
        endsCountSelf_two:
          "Bydd eich {{count, number}} neilltuad map trywydd gweithredol yn dod i ben ar unwaith.",
        endsCountSelf_few:
          "Bydd eich {{count, number}} neilltuad map trywydd gweithredol yn dod i ben ar unwaith.",
        endsCountSelf_many:
          "Bydd eich {{count, number}} neilltuad map trywydd gweithredol yn dod i ben ar unwaith.",
        endsCountSelf_other:
          "Bydd eich {{count, number}} neilltuad map trywydd gweithredol yn dod i ben ar unwaith.",
      },
      roleChangedMeanwhile:
        "Newidiodd rôl {{name}} i {{role}} tra oedd hwn ar agor. Gwiriwch eich newidiadau cyn cadw.",
      roadmaps: {
        heading:
          "Mapiau trywydd a neilltuwyd ({{selected, number}} wedi'u dewis)",
        hint: "Dewiswch pa fapiau trywydd y gall {{name}} eu golygu a'u cyhoeddi.",
        hintSelf:
          "Dewiswch pa fapiau trywydd y gallwch chi eu golygu a'u cyhoeddi.",
        count_zero: "Dim mapiau trywydd gweithredol",
        count_one: "{{count, number}} map trywydd gweithredol",
        count_two: "{{count, number}} fap trywydd gweithredol",
        count_few: "{{count, number}} map trywydd gweithredol",
        count_many: "{{count, number}} map trywydd gweithredol",
        count_other: "{{count, number}} o fapiau trywydd gweithredol",
        filter: "Hidlo mapiau trywydd",
        showing: "Yn dangos {{shown, number}} o {{total, number}} map trywydd",
        noMatch: "Does dim mapiau trywydd yn cyfateb i'r hidlydd “{{query}}”",
        clearFilter: "Clirio'r hidlydd",
        none: "Does dim mapiau trywydd i'w neilltuo eto.",
        admin:
          "Gall gweinyddwyr olygu a chyhoeddi pob map trywydd heb gael eu neilltuo.",
        viewer:
          "Mae gan wylwyr fynediad darllen yn unig i bob map trywydd. Newidiwch rôl {{name}} i Arweinydd cynnyrch i neilltuo mapiau trywydd penodol.",
        viewerSelf:
          "Mae gan wylwyr fynediad darllen yn unig i bob map trywydd.",
        other:
          "All aelodau sydd â'r rôl hon ddim cael eu neilltuo i fapiau trywydd.",
        selfDemotion:
          "Ar ôl i chi newid eich rôl, bydd angen i weinyddwr arall neilltuo eich mapiau trywydd.",
      },
      assignments: {
        title: "Chafodd ddim pob newid ei gadw",
        failedAssign:
          "Doedd dim modd neilltuo <roadmap />. Rhowch gynnig arall arni.",
        failedUnassign:
          "Doedd dim modd dad-neilltuo <roadmap />. Rhowch gynnig arall arni.",
        unconfirmed:
          "Doedd dim modd cadarnhau'r newid i <roadmap />. Gwiriwch y mapiau trywydd isod cyn rhoi cynnig arall arni.",
        notEligible:
          "Does dim modd neilltuo mapiau trywydd i {{name}} mwyach. Gwiriwch eu rôl cyn rhoi cynnig arall arni.",
        notFound:
          "Dydy <roadmap /> ddim ar gael mwyach. Mae'r mapiau trywydd isod yn gyfredol.",
        forbidden:
          "Allwch chi ddim neilltuo mapiau trywydd mwyach. Gofynnwch i weinyddwr arall os oes angen.",
        assigned: "Wedi neilltuo: <roadmaps />.",
        unassigned: "Wedi dad-neilltuo: <roadmaps />.",
      },
      unassign: {
        title_zero: "Dad-neilltuo {{name}} o {{count, number}} map trywydd?",
        title_one: "Dad-neilltuo {{name}} o <title />?",
        title_two: "Dad-neilltuo {{name}} o {{count, number}} fap trywydd?",
        title_few: "Dad-neilltuo {{name}} o {{count, number}} map trywydd?",
        title_many: "Dad-neilltuo {{name}} o {{count, number}} map trywydd?",
        title_other:
          "Dad-neilltuo {{name}} o {{count, number}} o fapiau trywydd?",
        description_zero:
          "Byddan nhw'n colli mynediad golygu i'r mapiau trywydd hyn ar unwaith, a bydd unrhyw olygiadau a gadwon nhw'n breifat arnyn nhw yn cael eu dileu'n barhaol.",
        description_one:
          "Byddan nhw'n colli mynediad golygu i'r map trywydd hwn ar unwaith, a bydd unrhyw olygiadau a gadwon nhw'n breifat arno yn cael eu dileu'n barhaol.",
        description_two:
          "Byddan nhw'n colli mynediad golygu i'r mapiau trywydd hyn ar unwaith, a bydd unrhyw olygiadau a gadwon nhw'n breifat arnyn nhw yn cael eu dileu'n barhaol.",
        description_few:
          "Byddan nhw'n colli mynediad golygu i'r mapiau trywydd hyn ar unwaith, a bydd unrhyw olygiadau a gadwon nhw'n breifat arnyn nhw yn cael eu dileu'n barhaol.",
        description_many:
          "Byddan nhw'n colli mynediad golygu i'r mapiau trywydd hyn ar unwaith, a bydd unrhyw olygiadau a gadwon nhw'n breifat arnyn nhw yn cael eu dileu'n barhaol.",
        description_other:
          "Byddan nhw'n colli mynediad golygu i'r mapiau trywydd hyn ar unwaith, a bydd unrhyw olygiadau a gadwon nhw'n breifat arnyn nhw yn cael eu dileu'n barhaol.",
        others_zero: "a {{count, number}} arall",
        others_one: "ac un arall",
        others_two: "a {{count, number}} arall",
        others_few: "a {{count, number}} arall",
        others_many: "a {{count, number}} arall",
        others_other: "a {{count, number}} arall",
        lastLead_zero:
          "Fydd dim arweinwyr cynnyrch wedi'u neilltuo i {{count, number}} o'r mapiau trywydd hyn — dim ond gweinyddwyr fydd yn gallu eu golygu nes bod arweinydd wedi'i neilltuo.",
        lastLead_one:
          "Fydd dim arweinwyr cynnyrch wedi'u neilltuo i <title /> — dim ond gweinyddwyr fydd yn gallu ei olygu nes bod arweinydd wedi'i neilltuo.",
        lastLead_two:
          "Fydd dim arweinwyr cynnyrch wedi'u neilltuo i {{count, number}} o'r mapiau trywydd hyn — dim ond gweinyddwyr fydd yn gallu eu golygu nes bod arweinydd wedi'i neilltuo.",
        lastLead_few:
          "Fydd dim arweinwyr cynnyrch wedi'u neilltuo i {{count, number}} o'r mapiau trywydd hyn — dim ond gweinyddwyr fydd yn gallu eu golygu nes bod arweinydd wedi'i neilltuo.",
        lastLead_many:
          "Fydd dim arweinwyr cynnyrch wedi'u neilltuo i {{count, number}} o'r mapiau trywydd hyn — dim ond gweinyddwyr fydd yn gallu eu golygu nes bod arweinydd wedi'i neilltuo.",
        lastLead_other:
          "Fydd dim arweinwyr cynnyrch wedi'u neilltuo i {{count, number}} o'r mapiau trywydd hyn — dim ond gweinyddwyr fydd yn gallu eu golygu nes bod arweinydd wedi'i neilltuo.",
        confirm: "Dad-neilltuo a chadw",
      },
      failed: "Doedd dim modd newid y rôl. Rhowch gynnig arall arni.",
      /** A role change no answer confirmed held back the roadmaps chosen (STY-169 D7). */
      unconfirmed:
        "Doedd dim modd cadarnhau'r newid i'r rôl, felly chafodd dim mapiau trywydd eu neilltuo na'u dad-neilltuo. Gwiriwch y rôl isod cyn rhoi cynnig arall arni.",
      roleMissing: "Dydy'r rôl honno ddim ar gael bellach. Dewiswch rôl arall.",
      interrupted:
        "Daeth eich sesiwn i ben cyn i ni allu cadw'r newid. Rhowch gynnig arall arni.",
    },
    remove: {
      title: "Tynnu {{name}} o <organisation />?",
      description:
        "Daw eu mynediad i <organisation /> i ben ar unwaith, a bydd unrhyw olygiadau a gadwon nhw'n breifat yn y sefydliad hwn yn cael eu dileu'n barhaol. Fydd hyn ddim yn effeithio ar hanes eu mapiau trywydd, a bydd eu mynediad i unrhyw sefydliadau eraill yn aros yr un fath.",
      titleSelf: "Gadael <organisation />?",
      descriptionSelf:
        "Daw eich mynediad i <organisation /> i ben ar unwaith, a bydd unrhyw olygiadau heb eu cysoni neu a gadwyd yn breifat yn y sefydliad hwn yn cael eu dileu'n barhaol. Fydd hyn ddim yn effeithio ar hanes eich mapiau trywydd, a bydd eich mynediad i unrhyw sefydliadau eraill yn aros yr un fath.",
      discards_zero:
        "Mae hynny'n cynnwys eich golygiadau preifat i {{count, number}} map trywydd yn y tab hwn.",
      discards_one:
        "Mae hynny'n cynnwys eich golygiadau preifat i {{count, number}} map trywydd yn y tab hwn.",
      discards_two:
        "Mae hynny'n cynnwys eich golygiadau preifat i {{count, number}} fap trywydd yn y tab hwn.",
      discards_few:
        "Mae hynny'n cynnwys eich golygiadau preifat i {{count, number}} map trywydd yn y tab hwn.",
      discards_many:
        "Mae hynny'n cynnwys eich golygiadau preifat i {{count, number}} map trywydd yn y tab hwn.",
      discards_other:
        "Mae hynny'n cynnwys eich golygiadau preifat i {{count, number}} o fapiau trywydd yn y tab hwn.",
      confirmSelf: "Gadael y sefydliad",
      failed: "Doedd dim modd tynnu'r aelod. Rhowch gynnig arall arni.",
    },
    revoke: {
      open: "Dirymu",
      dismiss: "Diystyru",
      title: "Dirymu'r gwahoddiad i {{email}}?",
      description:
        "Bydd y ddolen untro a anfonwyd at {{email}} yn stopio gweithio ar unwaith. Gallwch eu gwahodd eto unrhyw bryd.",
      confirm: "Dirymu'r gwahoddiad",
      failed: "Doedd dim modd dirymu'r gwahoddiad. Rhowch gynnig arall arni.",
    },
    lastAdmin: {
      title: "Rhaid i'r sefydliad gadw Gweinyddwr",
      description:
        "Rhaid i <organisation /> gadw o leiaf un Gweinyddwr. Gwnewch aelod arall yn Weinyddwr yn gyntaf. Rydym yn argymell cadw o leiaf ddau Weinyddwr.",
    },
    notice: {
      revoked: "Wedi dirymu'r gwahoddiad i {{email}}.",
      dismissed: "Wedi diystyru'r gwahoddiad a ddaeth i ben i {{email}}.",
      notPending:
        "Dydy'r gwahoddiad i {{email}} ddim yn aros bellach. Mae'r rhestrau isod yn gyfredol.",
      invitationGone: "Mae'r gwahoddiad i {{email}} eisoes wedi mynd.",
      roleChanged: "{{role}} yw {{name}} nawr.",
      roleChangedSelf: "{{role}} yw eich rôl nawr.",
      assignmentsSaved: "Wedi cadw neilltuadau mapiau trywydd {{name}}.",
      assignmentsSavedSelf: "Wedi cadw eich neilltuadau mapiau trywydd.",
      assignmentsSavedRole:
        "{{role}} yw {{name}} nawr, ac mae eu neilltuadau mapiau trywydd wedi'u cadw.",
      assignmentsSavedRoleSelf:
        "{{role}} yw eich rôl nawr, ac mae eich neilltuadau mapiau trywydd wedi'u cadw.",
      roleUnconfirmed:
        "Doedd dim modd cadarnhau newid eich rôl. Adnewyddwch y dudalen i barhau.",
      removed: "Wedi tynnu {{name}} o <organisation />.",
      memberGone: "Dydy {{name}} ddim yn aelod o <organisation /> mwyach.",
      unconfirmed:
        "Doedd dim modd cadarnhau'r newid. Gwiriwch yr aelodau a'r gwahoddiadau isod cyn rhoi cynnig arall arni.",
      dismissFailed:
        "Doedd dim modd diystyru'r gwahoddiad. Rhowch gynnig arall arni.",
      refresh:
        "Rydych chi wedi gadael <organisation />, ond doedd y dudalen hon ddim yn gallu dal i fyny. Adnewyddwch hi i barhau.",
    },
  },
  roadmaps: {
    title: "Eich mapiau trywydd",
    titleApi: "Mapiau trywydd",
    refresh: "Adnewyddu",
    manage: "Rheoli",
    editDetails: "Golygu manylion y cynnyrch",
    loading: "Wrthi'n llwytho mapiau trywydd…",
    // Small numerals take a singular noun, and "dau" (2) softens "map" to "fap";
    // larger counts read naturally as "o" plus the softened plural.
    count_zero: "Dim mapiau trywydd",
    count_one: "{{count, number}} map trywydd",
    count_two: "{{count, number}} fap trywydd",
    count_few: "{{count, number}} map trywydd",
    count_many: "{{count, number}} map trywydd",
    count_other: "{{count, number}} o fapiau trywydd",
    unpublishedCount_zero: "Dim heb eu cyhoeddi",
    unpublishedCount_one: "{{count, number}} heb ei gyhoeddi",
    unpublishedCount_two: "{{count, number}} heb eu cyhoeddi",
    unpublishedCount_few: "{{count, number}} heb eu cyhoeddi",
    unpublishedCount_many: "{{count, number}} heb eu cyhoeddi",
    unpublishedCount_other: "{{count, number}} heb eu cyhoeddi",
    countWithUnpublished:
      '$t(roadmaps.count, {"count": {{total}} }), $t(roadmaps.unpublishedCount, {"count": {{unpublished}} })',
    noFamily: "Dim teulu cynnyrch",
    navigation: {
      all: "Pob map trywydd",
      changed: "<name />, newidiadau heb eu cyhoeddi",
      changeStatePrivate: "<name />, $t(roadmaps.privateEdits.cue)",
      changeStateDraft: "<name />, $t(roadmaps.draftStatus.unpublishedChanges)",
      changeStateBoth:
        "<name />, $t(roadmaps.privateEdits.cue), $t(roadmaps.draftStatus.unpublishedChanges)",
      changeReasonsBoth:
        "$t(roadmaps.privateEdits.cue) · $t(roadmaps.draftStatus.unpublishedChanges)",
      filter: {
        label: "Hidlo mapiau trywydd",
        clear: "Clirio'r hidlydd",
        found_zero: "Dim mapiau trywydd yn cyfateb i'r hidlydd",
        found_one: "{{count, number}} map trywydd yn cyfateb i'r hidlydd",
        found_two: "{{count, number}} fap trywydd yn cyfateb i'r hidlydd",
        found_few: "{{count, number}} map trywydd yn cyfateb i'r hidlydd",
        found_many: "{{count, number}} map trywydd yn cyfateb i'r hidlydd",
        found_other:
          "{{count, number}} o fapiau trywydd yn cyfateb i'r hidlydd",
        noMatch: "Does dim mapiau trywydd yn cyfateb i'r hidlydd “{{query}}”",
        searchAll: "Chwilio ym mhobman am “{{query}}”",
        cleared: "Hidlydd wedi'i glirio. Yn dangos pob map trywydd.",
      },
      showingAll: "Yn dangos pob map trywydd",
      showingChanged_zero:
        "Dim mapiau trywydd â newidiadau heb eu cyhoeddi i'w dangos",
      showingChanged_one:
        "Yn dangos y map trywydd â newidiadau heb eu cyhoeddi yn unig",
      showingChanged_two:
        "Yn dangos y {{count, number}} fap trywydd â newidiadau heb eu cyhoeddi yn unig",
      showingChanged_few:
        "Yn dangos y {{count, number}} map trywydd â newidiadau heb eu cyhoeddi yn unig",
      showingChanged_many:
        "Yn dangos y {{count, number}} map trywydd â newidiadau heb eu cyhoeddi yn unig",
      showingChanged_other:
        "Yn dangos y {{count, number}} o fapiau trywydd â newidiadau heb eu cyhoeddi yn unig",
      showingChangesEditor_zero:
        "Dim mapiau trywydd â'ch golygiadau preifat neu newidiadau drafft heb eu cyhoeddi i'w dangos",
      showingChangesEditor_one:
        "Yn dangos y map trywydd â'ch golygiadau preifat neu newidiadau drafft heb eu cyhoeddi yn unig",
      showingChangesEditor_two:
        "Yn dangos y {{count, number}} fap trywydd â'ch golygiadau preifat neu newidiadau drafft heb eu cyhoeddi yn unig",
      showingChangesEditor_few:
        "Yn dangos y {{count, number}} map trywydd â'ch golygiadau preifat neu newidiadau drafft heb eu cyhoeddi yn unig",
      showingChangesEditor_many:
        "Yn dangos y {{count, number}} map trywydd â'ch golygiadau preifat neu newidiadau drafft heb eu cyhoeddi yn unig",
      showingChangesEditor_other:
        "Yn dangos y {{count, number}} o fapiau trywydd â'ch golygiadau preifat neu newidiadau drafft heb eu cyhoeddi yn unig",
      showingChangesViewer_zero:
        "Dim mapiau trywydd â newidiadau drafft heb eu cyhoeddi i'w dangos",
      showingChangesViewer_one:
        "Yn dangos y map trywydd â newidiadau drafft heb eu cyhoeddi yn unig",
      showingChangesViewer_two:
        "Yn dangos y {{count, number}} fap trywydd â newidiadau drafft heb eu cyhoeddi yn unig",
      showingChangesViewer_few:
        "Yn dangos y {{count, number}} map trywydd â newidiadau drafft heb eu cyhoeddi yn unig",
      showingChangesViewer_many:
        "Yn dangos y {{count, number}} map trywydd â newidiadau drafft heb eu cyhoeddi yn unig",
      showingChangesViewer_other:
        "Yn dangos y {{count, number}} o fapiau trywydd â newidiadau drafft heb eu cyhoeddi yn unig",
      families: {
        closeAll: "Cau pob un",
        closeAllName: "Cau pob un o'r teuluoedd",
        openAll: "Agor pob un",
        openAllName: "Agor pob un o'r teuluoedd",
        allClosed: "Pob teulu ar gau",
        allOpened: "Pob teulu ar agor",
        containsPrivate:
          "<name />, yn cynnwys mapiau trywydd â'ch golygiadau preifat",
        containsDraft:
          "<name />, yn cynnwys mapiau trywydd â newidiadau drafft heb eu cyhoeddi",
        containsBoth:
          "<name />, yn cynnwys mapiau trywydd â'ch golygiadau preifat neu newidiadau drafft heb eu cyhoeddi",
      },
    },
    familiesLink: "Teuluoedd, categorïau a sefydliadau",
    sharedLists: {
      name: "Enw",
      welshOptional: "Cymraeg (dewisol)",
      noWelsh: "Dim",
      otherName: "Saesneg: <name />",
      noWelshName: "Dim enw Cymraeg",
      actions: "Camau gweithredu",
      counted: "{{name}} ({{total, number}})",
      change: "Newid",
      retire: "Ymddeol",
      reinstate: "Adfer",
      view: {
        label: "Dangos y rhai gweithredol neu'r rhai wedi'u hymddeol",
        active: "Gweithredol",
        retired: "Wedi'u hymddeol",
      },
      retiredOn: "Wedi'i ymddeol ar {{date}}",
      changeTitle: "Newid <name />",
      retireTitle: "Ymddeol <name />?",
      reinstateTitle: "Adfer <name />?",
      checkingUsage: "Wrthi'n gwirio beth sy'n ei ddefnyddio…",
      save: "Cadw'r newidiadau",
      errors: {
        blank: "Rhowch enw",
        "invisible-character":
          "Mae nod cudd yn yr enw hwn. Cliriwch yr enw a'i deipio eto.",
      },
      confirm: {
        title: "Newid <name /> ar ei fapiau trywydd?",
        public:
          "Bydd y mapiau trywydd sydd wedi'u cyhoeddi yn dangos y newid ar y wefan gyhoeddus ar ôl ei diweddariad nesaf dros nos.",
        publicApi:
          "Bydd y mapiau trywydd sydd wedi'u cyhoeddi yn dangos y newid ar y wefan gyhoeddus ar ôl ei diweddariad nesaf.",
        changesTo: "yn newid i",
        publishedVersions: "Fersiynau a gyhoeddwyd: {{total, number}}",
        sharedDrafts: "Drafftiau a rennir: {{total, number}}",
        publishedVersionItems:
          'Fersiynau a gyhoeddwyd: $t(roadmaps.sharedLists.confirm.items, {"count": {{items}} }) ar $t(roadmaps.count, {"count": {{roadmaps}} })',
        sharedDraftItems:
          'Drafftiau a rennir: $t(roadmaps.sharedLists.confirm.items, {"count": {{items}} }) ar $t(roadmaps.count, {"count": {{roadmaps}} })',
        items_zero: "{{count, number}} eitem",
        items_one: "{{count, number}} eitem",
        items_two: "{{count, number}} eitem",
        items_few: "{{count, number}} eitem",
        items_many: "{{count, number}} eitem",
        items_other: "{{count, number}} o eitemau",
        privateEdits:
          "Dydy hyn ddim yn cyfrif golygiadau preifat sydd heb eu cadw i ddrafft a rennir.",
        published: "Mapiau trywydd wedi'u cyhoeddi",
        draftsOnly: "Mewn drafftiau a rennir yn unig",
        notPublished: "Heb eu cyhoeddi",
        notInDraft: "(ddim yn ei ddrafft a rennir mwyach)",
        others_zero: "+ {{count, number}} map trywydd arall",
        others_one: "+ {{count, number}} map trywydd arall",
        others_two: "+ {{count, number}} fap trywydd arall",
        others_few: "+ {{count, number}} map trywydd arall",
        others_many: "+ {{count, number}} map trywydd arall",
        others_other: "+ {{count, number}} o fapiau trywydd eraill",
        back: "Yn ôl i olygu",
      },
      notice: {
        added: "<name /> wedi'i ychwanegu",
        changed: "<name /> wedi'i newid",
        retired: "<name /> wedi'i ymddeol. Mae i'w weld o dan Wedi'u hymddeol.",
        reinstated: "<name /> wedi'i adfer. Mae modd ei ddewis eto.",
        retiredMeanwhile:
          "Mae <name /> wedi'i ymddeol, felly chafodd eich newid mo'i gadw. Gallwch ei adfer o dan Wedi'u hymddeol.",
        changedPublic:
          "<name /> wedi'i newid. Bydd y wefan gyhoeddus yn ei ddangos ar ôl ei diweddariad nesaf dros nos.",
        changedPublicApi:
          "<name /> wedi'i newid. Bydd y wefan gyhoeddus yn ei ddangos ar ôl ei diweddariad nesaf.",
      },
      refused: {
        description:
          "Chafodd dim byd ei gadw. Dewiswch pa un i'w gadw ar gyfer pob un, yna cadwch eto.",
        yours: "Eich newid",
        theirs: "Gwerth presennol",
        keepMine: "Cadw fy un i",
        useTheirs: "Defnyddio'u un nhw",
      },
    },
    lists: {
      outOfStep: "Yn wahanol i'w deulu neu gategori",
      familyNotListed: "Teulu heb ei restru",
      match: {
        /** Beside a family the list doesn't have, which "Make it match" can't fix (S3). */
        chooseFamily: "Dewiswch ei deulu o dan Manylion y cynnyrch.",
        action: "Gwneud iddo gyfateb",
        confirm: {
          title: "Gwneud i <title /> gyfateb i'w deulu a'i gategori?",
          description:
            "Mae'r map trywydd hwn wedi'i gyhoeddi. Bydd y wefan gyhoeddus yn dangos y newid ar ôl ei diweddariad nesaf dros nos.",
          descriptionApi:
            "Mae'r map trywydd hwn wedi'i gyhoeddi. Bydd y wefan gyhoeddus yn dangos y newid ar ôl ei diweddariad nesaf.",
          action: "Gwneud iddo gyfateb",
        },
        notice: {
          matched: "Mae <title /> bellach yn cyfateb i'w deulu a'i gategori",
          matchedPublic:
            "Mae <title /> bellach yn cyfateb i'w deulu a'i gategori. Bydd y wefan gyhoeddus yn ei ddangos ar ôl ei diweddariad nesaf dros nos.",
          matchedPublicApi:
            "Mae <title /> bellach yn cyfateb i'w deulu a'i gategori. Bydd y wefan gyhoeddus yn ei ddangos ar ôl ei diweddariad nesaf.",
          changed:
            "Newidiodd y map trywydd hwn tra oeddech chi'n edrych. Chafodd dim byd ei newid.",
          failed: "Doedd dim modd gwneud i'r map trywydd gyfateb",
        },
      },
    },
    add: {
      title: "Ychwanegu map trywydd",
      submit: "Ychwanegu'r map trywydd",
      shortName: "Enw byr",
      titleHint: "Yr enw mae'r wefan gyhoeddus yn ei ddangos.",
      addressHint:
        "Bydd ei gyfeiriad cyhoeddus yn gorffen â “{{address}}”. Does dim modd ei newid yma wedyn.",
      shortNameHint:
        "Mae'n gorffen cyfeiriad cyhoeddus y map trywydd. Does dim modd ei newid yma wedyn.",
      note: "Mae'n dechrau heb ei gyhoeddi, heb eitemau. Fydd y wefan gyhoeddus ddim yn ei ddangos nes i chi ei gyhoeddi.",
      errors: {
        shortName: {
          blank: "Rhowch enw byr",
          "invalid-character":
            "Defnyddiwch lythrennau, rhifau, bylchau a chysylltnodau yn unig",
          "too-long": "Defnyddiwch {{max, number}} nod neu lai",
          "no-address": "Cynhwyswch lythyren o a i z, neu rif",
          taken:
            "Mae'r enw byr hwn yn cael ei ddefnyddio eisoes. Dewiswch un arall.",
        },
        notListed: {
          familyId:
            "Dydy'r teulu hwn ddim wedi'i restru mwyach. Dewiswch un arall.",
          categoryId:
            "Dydy'r categori hwn ddim wedi'i restru mwyach. Dewiswch un arall.",
        },
      },
      failed: {
        title: "Doedd dim modd ychwanegu'r map trywydd",
      },
      added: "Cafodd <title /> ei ychwanegu. Dydy e ddim wedi'i gyhoeddi eto.",
    },
    facts: {
      name: "Manylion y map trywydd",
      status: "Statws:",
      productLead: "Arweinydd cynnyrch cyhoeddus: {{name}}",
      assignedLeads: "Arweinwyr penodedig: {{names}}",
      updated: "Diweddarwyd {{date}}",
    },
    notPublished: "Heb ei gyhoeddi",
    assignedToYou: "Neilltuwyd i chi",
    listView: {
      label: "Golwg mapiau trywydd",
      all: "Pob map trywydd ({{total, number}})",
      assigned: "Neilltuwyd i chi ({{total, number}})",
    },
    assigned: {
      // As `roadmaps.count`: "dau" (2) softens "map" to "fap", larger counts take "o".
      count_zero: "Yn dangos dim mapiau trywydd a neilltuwyd i chi",
      count_one: "Yn dangos {{count, number}} map trywydd a neilltuwyd i chi",
      count_two: "Yn dangos {{count, number}} fap trywydd a neilltuwyd i chi",
      count_few: "Yn dangos {{count, number}} map trywydd a neilltuwyd i chi",
      count_many: "Yn dangos {{count, number}} map trywydd a neilltuwyd i chi",
      count_other:
        "Yn dangos {{count, number}} o fapiau trywydd a neilltuwyd i chi",
      countWithUnpublished:
        '$t(roadmaps.assigned.count, {"count": {{total}} }), $t(roadmaps.unpublishedCount, {"count": {{unpublished}} })',
      empty: {
        title: "Does dim mapiau trywydd wedi'u neilltuo i chi eto",
        description:
          "Gofynnwch i arweinydd penodedig neu weinyddwr eich ychwanegu at fap trywydd.",
        descriptionAdd:
          "Ychwanegwch fap trywydd, neu gofynnwch i arweinydd penodedig neu weinyddwr eich ychwanegu at un.",
        showAll: "Dangos pob map trywydd",
      },
    },
    linkList: {
      showAll: "Dangos pob un o'r {{total, number}}",
      showFewer: "Dangos llai",
    },
    notPublishedNote:
      "Dydy'r wefan gyhoeddus ddim yn dangos y map trywydd hwn.",
    draftStatus: {
      published:
        "<strong>Cyhoeddwyd</strong> · {{date}} · Dim newidiadau drafft heb eu cyhoeddi.",
      publishedFallback:
        "<strong>Cyhoeddwyd</strong> · Dim newidiadau drafft heb eu cyhoeddi.",
      unpublishedChanges: "Newidiadau drafft heb eu cyhoeddi",
      unpublishedChangesNote:
        "Rydych chi'n gweld y drafft a rennir. Mae'r wefan gyhoeddus yn dangos y fersiwn a gyhoeddwyd ar {{date}}.",
      unpublishedChangesNoteFallback:
        "Rydych chi'n gweld y drafft a rennir. Mae'r wefan gyhoeddus yn dangos y fersiwn sydd wedi'i chyhoeddi ar hyn o bryd.",
      unpublishedChangesWithPrivate: "Newidiadau heb eu cyhoeddi",
      unpublishedChangesWithPrivateNote:
        "Rydych chi'n gweld y drafft diweddaraf a rennir a'ch golygiadau preifat. Mae'r wefan gyhoeddus yn dangos y fersiwn a gyhoeddwyd ar {{date}}.",
      unpublishedChangesWithPrivateNoteFallback:
        "Rydych chi'n gweld y drafft diweddaraf a rennir a'ch golygiadau preifat. Mae'r wefan gyhoeddus yn dangos y fersiwn sydd wedi'i chyhoeddi ar hyn o bryd.",
      viewPublished: "Gweld y fersiwn a gyhoeddwyd",
      seeChanges: "Gweld beth sydd wedi newid",
      reviewDraft: "Adolygu'r drafft",
      publishAfterReview: "Gallwch gyhoeddi ar ôl adolygu'r newidiadau.",
      privateExcluded:
        "Fydd eich golygiadau preifat ddim yn cael eu cynnwys pan fyddwch chi'n adolygu neu'n cyhoeddi'r drafft a rennir.",
    },
    snapshots: {
      dateTime: "{{date}}, {{time}}",
      backToDraft: "Yn ôl at y drafft a rennir",
      publishThisVersion: "Cyhoeddi'r fersiwn hon",
      publishThisVersionDated: "Cyhoeddi'r fersiwn hon — cadwyd ar {{date}}",
      copyLink: "Copïo'r ddolen",
      copyLinkName: "Copïo'r ddolen i'r fersiwn hon a gadwyd",
      linkCopied: "Wedi copïo'r ddolen.",
      linkCopyFailed:
        "Doedd dim modd copïo'r ddolen yn awtomatig. Copïwch hi o far cyfeiriad eich porwr yn lle hynny.",
      readOnly: "Darllen yn unig",
      kind: {
        published: "Fersiwn a gyhoeddwyd",
        latestDraft: "Drafft diweddaraf",
        earlier: "Fersiwn cynharach",
      },
      savedBy: "Cadwyd gan {{author}}",
      lastPublished: "Cyhoeddwyd ddiwethaf ar {{date}}",
      author: {
        system: "Y system",
        platformJob: "Tasg y platfform",
        unavailable: "Enw ddim ar gael",
      },
      loading: "Wrthi'n llwytho'r fersiwn a gadwyd…",
      loadFailed: "Doedd dim modd llwytho'r fersiwn hon a gadwyd",
      refreshFailed: "Doedd dim modd adnewyddu'r fersiwn hon a gadwyd",
      expired:
        "Mewngofnodwch eto i wirio'r fersiwn hon a gadwyd a beth sydd wedi'i gyhoeddi ar hyn o bryd.",
      connectPrompt: "Mewngofnodwch i agor y fersiwn hon a gadwyd.",
      empty: {
        title: "Dim eitemau yn y fersiwn hon a gadwyd",
        description:
          "Doedd gan y fersiwn hon a gadwyd ddim eitemau map trywydd.",
      },
      notFound: {
        title: "Dydy'r fersiwn hon a gadwyd ddim ar gael",
        description:
          "Dydy'r ddolen hon ddim yn cyfateb i fersiwn a gadwyd y gallwch chi ei hagor yma. Efallai iddi gael ei theipio'n anghywir, neu ei bod yn perthyn i fap trywydd nad oes gennych chi fynediad ato.",
      },
      unreadable: {
        title: "Doedd dim modd darllen y fersiwn hon a gadwyd",
        description:
          "Mae'r fersiwn hon a gadwyd mewn fformat na all y golygydd hwn ei agor. Dewiswch fersiwn arall neu ewch yn ôl at y drafft a rennir.",
        descriptionDated:
          "Mae'r fersiwn a gadwyd ar {{date}} mewn fformat na all y golygydd hwn ei agor. Dewiswch fersiwn arall neu ewch yn ôl at y drafft a rennir.",
        chooseAnother: "Dewis fersiwn arall",
      },
      history: {
        trigger: "Hanes",
        title: "Hanes fersiynau",
        listLabel: "Fersiynau a gadwyd",
        filterLabel: "Hidlo hanes fersiynau",
        filterAll: "Pob fersiwn",
        filterPublished: "Fersiynau a gyhoeddwyd",
        viewingHeading:
          "Wrthi'n gweld {{date}} — llwythwch fersiynau hŷn i weld y fersiwn hon yn y rhestr.",
        neverPublishedSelection:
          "Dydy'r fersiwn rydych chi'n ei gweld ddim wedi'i chyhoeddi, felly dydy hi ddim yn y rhestr hon.",
        neverPublishedSelectionDated:
          "Dydy'r fersiwn a gadwyd ar {{date}} ddim wedi'i chyhoeddi, felly dydy hi ddim yn y rhestr hon.",
        nonePublished:
          "Does dim fersiwn o'r map trywydd hwn wedi'i chyhoeddi eto.",
        noneSaved: "Does dim fersiynau wedi'u cadw eto.",
        showAll: "Dangos pob fersiwn",
        loadOlder: "Llwytho fersiynau hŷn",
        loading: "Wrthi'n llwytho hanes fersiynau…",
        loadingOlder: "Wrthi'n llwytho fersiynau hŷn…",
        loadedOlder_zero: "Dim fersiynau hŷn wedi'u llwytho.",
        loadedOlder_one: "Wedi llwytho {{count, number}} fersiwn hŷn.",
        loadedOlder_two: "Wedi llwytho {{count, number}} fersiwn hŷn.",
        loadedOlder_few: "Wedi llwytho {{count, number}} fersiwn hŷn.",
        loadedOlder_many: "Wedi llwytho {{count, number}} fersiwn hŷn.",
        loadedOlder_other: "Wedi llwytho {{count, number}} fersiwn hŷn.",
        loadFailed: "Doedd dim modd llwytho hanes fersiynau",
        refreshFailed: "Doedd dim modd adnewyddu hanes fersiynau",
        loadOlderFailed: "Doedd dim modd llwytho fersiynau hŷn",
        expired: "Mewngofnodwch eto i lwytho hanes fersiynau.",
        unavailable:
          "Dydy hanes fersiynau ddim ar gael ar gyfer y map trywydd hwn.",
        openVersionSuffix: "— agor y fersiwn a gadwyd",
        compareVersionSuffix: "— cymharu â'r fersiwn hon",
        chooseToCompare:
          "Dewiswch fersiwn i'w chymharu â'r un a gadwyd ar {{date}}.",
        markers: {
          published: "Cyhoeddwyd",
          latestDraft: "Drafft diweddaraf",
          viewing: "Wrthi'n gweld",
          comparingFrom: "Wrthi'n cymharu o hon",
          comparingTo: "Wrthi'n cymharu â hon",
          kept: "Wedi'i dewis yn barod",
        },
        done: "Wedi gorffen",
      },
    },
    history: {
      title: {
        item: "Hanes yr eitem",
        product: "Hanes manylion y cynnyrch",
      },
      of: { item: "<item />", product: "manylion y cynnyrch" },
      added: "Ychwanegwyd o dan {{placement}}",
      removed: "Tynnwyd, roedd o dan {{placement}}",
      moved: "Symudwyd o {{from}} i {{to}}",
      created: "Crëwyd y map trywydd",
      unchanged: {
        item: "Dim newid i'r eitem hon.",
        product: "Dim newid i fanylion y cynnyrch.",
      },
      loading: "Wrthi'n llwytho'r hanes…",
      loadFailed: "Doedd dim modd llwytho'r hanes hwn",
      refreshFailed: "Doedd dim modd adnewyddu'r hanes hwn",
      expired: "Mewngofnodwch eto i lwytho'r hanes hwn.",
      unavailable: "Dydy'r hanes hwn ddim ar gael.",
      privateEdits: {
        item: "Fydd eich golygiadau preifat i'r eitem hon ddim yn cael eu rhestru nes i chi eu cadw i'r drafft a rennir.",
        product:
          "Fydd eich golygiadau preifat i fanylion y cynnyrch ddim yn cael eu rhestru nes i chi eu cadw i'r drafft a rennir.",
      },
    },
    review: {
      title: "Adolygu'r newidiadau",
      view: "Golwg adolygu",
      changes: "Newidiadau",
      readInFull: "Darllen yn llawn",
      publish: "Cyhoeddi'r drafft hwn…",
      question: "Cyhoeddi'r drafft hwn?",
      confirm: "Cyhoeddi'r drafft",
      changesToPublish: "Newidiadau i'w cyhoeddi",
      removed: "Tynnwyd o {{place}} · <name />",
      private:
        "Nid yw eich golygiadau preifat yn y fersiynau hyn a gadwyd ac ni chânt eu cyhoeddi.",
      updated: "Bydd y dyddiad Diweddarwyd ddiwethaf yn newid i {{date}}.",
      noDate:
        "Ni fydd y safle cyhoeddus yn dangos dyddiad Diweddarwyd ddiwethaf mwyach.",
      identical:
        "Bydd cyhoeddi'n newid pa fersiwn a gadwyd sy'n gyhoeddus. Bydd y cynnwys yn aros yr un fath.",
      newer:
        "Mae drafft mwy newydd wedi'i gadw. Rydych chi'n dal i adolygu'r un ddwy fersiwn.",
      changed:
        "Mae'r fersiwn a gyhoeddwyd wedi newid. Cymharwch y drafft diweddaraf â hi.",
      unpublished: "Nid yw'r map trywydd hwn wedi'i gyhoeddi mwyach.",
      latest: "Adolygu'r drafft diweddaraf",
      earlier: "Agor y drafft a adolygwyd fel fersiwn gynharach",
      already: "Mae'r drafft a ddewiswyd eisoes wedi'i gyhoeddi.",
      original: "Y cyhoeddiad gwreiddiol",
      newPublic: "Mae fersiwn fwy newydd wedi'i chyhoeddi.",
      unreadable:
        "Doedd dim modd darllen y drafft hwn. Rhowch gynnig arall arni neu agorwch y fersiwn arall a gadwyd.",
      copyFailed:
        "Doedd dim modd copïo'r ddolen. Copïwch y cyfeiriad hwn yn lle hynny: {{url}}",
    },
    comparison: {
      title: "Cymharu fersiynau",
      copyLinkName: "Copïo'r ddolen i'r gymhariaeth hon",
      connectPrompt: "Mewngofnodwch i gymharu'r fersiynau hyn.",
      loading: "Wrthi'n llwytho'r ddwy fersiwn…",
      expired: "Mewngofnodwch eto i wirio'r ddwy fersiwn hyn.",
      refreshFailed: "Doedd dim modd adnewyddu'r fersiwn a gadwyd ar {{date}}",
      stop: "Rhoi'r gorau i gymharu",
      compareWith: {
        trigger: "Cymharu â…",
        heading: "Cymharu'r fersiwn a gadwyd ar {{date}} ag un o'r rhain",
        before: "Y fersiwn o'i blaen",
        published: "Beth mae'r cyhoedd yn ei weld nawr",
        latestDraft: "Y drafft diweddaraf",
        savedBy: "{{date}}, {{author}}",
        shown: "Yn y gymhariaeth",
        another: "Fersiwn arall…",
        none: "Does dim fersiwn arall o'r map trywydd hwn wedi'i chadw eto.",
        loading: "Wrthi'n llwytho'r fersiynau…",
        failed: "Doedd dim modd llwytho'r fersiynau i gymharu â nhw.",
      },
      from: "O",
      to: "I",
      savers: "Pwy a'u cadwodd a pham",
      saver: {
        from: "O: {{author}}",
        to: "I: {{author}}",
      },
      noNote: "Dim nodyn",
      // Each phrase starts with its verb, so what follows a number is the same for every
      // number, and "a" or "ac" goes by the verb alone. No place name changes its first
      // letter after "i", "o" or "o dan".
      briefing: {
        title: "Crynodeb",
        show: "Dangos y crynodeb llawn",
        hide: "Cuddio'r crynodeb llawn",
        line: {
          moved_zero: "Symudwyd {{count, number}} eitem",
          moved_one: "Symudwyd {{count, number}} eitem",
          moved_two: "Symudwyd {{count, number}} eitem",
          moved_few: "Symudwyd {{count, number}} eitem",
          moved_many: "Symudwyd {{count, number}} eitem",
          moved_other: "Symudwyd {{count, number}} eitem",
          added: {
            first_zero: "Ychwanegwyd {{count, number}} eitem",
            first_one: "Ychwanegwyd {{count, number}} eitem",
            first_two: "Ychwanegwyd {{count, number}} eitem",
            first_few: "Ychwanegwyd {{count, number}} eitem",
            first_many: "Ychwanegwyd {{count, number}} eitem",
            first_other: "Ychwanegwyd {{count, number}} eitem",
            next: "{{before}}, ychwanegwyd {{count, number}}",
            last: "{{before}} ac ychwanegwyd {{count, number}}",
          },
          removed: {
            first_zero: "Tynnwyd {{count, number}} eitem",
            first_one: "Tynnwyd {{count, number}} eitem",
            first_two: "Tynnwyd {{count, number}} eitem",
            first_few: "Tynnwyd {{count, number}} eitem",
            first_many: "Tynnwyd {{count, number}} eitem",
            first_other: "Tynnwyd {{count, number}} eitem",
            next: "{{before}}, tynnwyd {{count, number}}",
            last: "{{before}} a thynnwyd {{count, number}}",
          },
          edited: {
            first_zero: "Golygwyd {{count, number}} eitem",
            first_one: "Golygwyd {{count, number}} eitem",
            first_two: "Golygwyd {{count, number}} eitem",
            first_few: "Golygwyd {{count, number}} eitem",
            first_many: "Golygwyd {{count, number}} eitem",
            first_other: "Golygwyd {{count, number}} eitem",
            next: "{{before}}, golygwyd {{count, number}}",
            last: "{{before}} a golygwyd {{count, number}}",
          },
          productDetails: {
            first: "Golygwyd manylion y cynnyrch",
            next: "{{before}}, golygwyd manylion y cynnyrch",
            last: "{{before}} a golygwyd manylion y cynnyrch",
          },
          order: {
            first: "Newidiwyd trefn yr eitemau o dan {{places}}",
            last: "{{before}} a newidiwyd trefn yr eitemau o dan {{places}}",
          },
          andPlace: {
            "recently-delivered": "{{places}} ac {{place}}",
            now: "{{places}} a {{place}}",
            next: "{{places}} a {{place}}",
            later: "{{places}} a {{place}}",
            "delivered-this-year": "{{places}} ac {{place}}",
            "not-doing": "{{places}} a {{place}}",
          },
          end: "{{changes}}.",
        },
        crossings: {
          all: "{{changes}} ({{places}})",
          some: "{{count, number}} {{place}}",
          movedTo: "i {{place}}",
          movedFrom: "o {{place}}",
          addedTo: "o dan {{place}}",
        },
        alsoEdited: {
          one: "Cafodd yr eitem a symudwyd ei golygu hefyd.",
          both: "Cafodd y ddwy eitem a symudwyd eu golygu hefyd.",
          all: "Cafodd pob un o'r {{count, number}} eitem a symudwyd ei golygu hefyd.",
          some_zero:
            "Cafodd {{count, number}} o'r eitemau a symudwyd eu golygu hefyd.",
          some_one:
            "Cafodd {{count, number}} o'r eitemau a symudwyd ei golygu hefyd.",
          some_two:
            "Cafodd {{count, number}} o'r eitemau a symudwyd eu golygu hefyd.",
          some_few:
            "Cafodd {{count, number}} o'r eitemau a symudwyd eu golygu hefyd.",
          some_many:
            "Cafodd {{count, number}} o'r eitemau a symudwyd eu golygu hefyd.",
          some_other:
            "Cafodd {{count, number}} o'r eitemau a symudwyd eu golygu hefyd.",
        },
        groups: {
          moved: "Symudwyd",
          addedOrRemoved: "Ychwanegwyd neu tynnwyd",
          edited: "Golygwyd",
        },
        entries: {
          moved: "<name />: <route>o {{from}} i {{to}}</route>",
          order: "<name />: newidiwyd trefn yr eitemau",
          added: "<name />: ychwanegwyd o dan {{place}}",
          removed: "<name />: tynnwyd, roedd o dan {{place}}",
          edited: "<name />: <fields />",
          renamed: "{{field}} (“<title />” gynt)",
        },
        same_zero: "Mae {{count, number}} eitem yr un fath yn y ddwy fersiwn.",
        same_one: "Mae {{count, number}} eitem yr un fath yn y ddwy fersiwn.",
        same_two: "Mae {{count, number}} eitem yr un fath yn y ddwy fersiwn.",
        same_few: "Mae {{count, number}} eitem yr un fath yn y ddwy fersiwn.",
        same_many: "Mae {{count, number}} eitem yr un fath yn y ddwy fersiwn.",
        same_other: "Mae {{count, number}} eitem yr un fath yn y ddwy fersiwn.",
      },
      // "Newid" is the same after every number.
      steps: {
        previous: "Y newid blaenorol",
        next: "Y newid nesaf",
        total_zero: "{{count, number}} newid",
        total_one: "{{count, number}} newid",
        total_two: "{{count, number}} newid",
        total_few: "{{count, number}} newid",
        total_many: "{{count, number}} newid",
        total_other: "{{count, number}} newid",
        at: "Newid {{at, number}} o {{total, number}}",
        gone: "Newid {{at, number}} o {{total, number}}: <name />",
        order: "trefn yr eitemau o dan {{place}}",
      },
      view: {
        label: "Dangos y newidiadau",
        "marked-up": "Wedi'u marcio",
        "before-and-after": "Cyn ac ar ôl",
        menu: "Golwg",
        menuInUse: "Golwg: {{view}}",
      },
      // No place name changes its first letter after "i" or "o dan".
      sides: {
        older: "Fersiwn hŷn",
        newer: "Fersiwn fwy newydd",
        missing: "Ddim yn y fersiwn hon",
        wasIn: "Roedd o dan {{placement}}",
        movedTo: "Symudwyd i {{placement}}",
      },
      turning: {
        show: { older: "Dangos yr un hŷn", newer: "Dangos yr un fwy newydd" },
        of: { item: "o <item />", product: "o fanylion y cynnyrch" },
        onlyHere: "Yn y fersiwn hon yn unig",
        notFilledIn: "Heb ei lenwi",
      },
      showSame: "Dangos beth sydd yr un fath",
      hideSame: "Cuddio beth sydd yr un fath",
      same: {
        items_zero: "{{count, number}} eitem yr un fath",
        items_one: "{{count, number}} eitem yr un fath",
        items_two: "{{count, number}} eitem yr un fath",
        items_few: "{{count, number}} eitem yr un fath",
        items_many: "{{count, number}} eitem yr un fath",
        items_other: "{{count, number}} eitem yr un fath",
        fields_zero: "{{count, number}} maes yr un fath",
        fields_one: "{{count, number}} maes yr un fath",
        fields_two: "{{count, number}} faes yr un fath",
        fields_few: "{{count, number}} maes yr un fath",
        fields_many: "{{count, number}} maes yr un fath",
        fields_other: "{{count, number}} maes yr un fath",
        productDetails: "Manylion y cynnyrch yr un fath",
      },
      added: "Ychwanegwyd",
      edited: "Golygwyd",
      marks: {
        removed: "tynnwyd:",
        added: "ychwanegwyd:",
        end: "diwedd y newid",
        lineBreak: "toriad llinell",
        space: "bwlch",
      },
      fields: {
        title: {
          item: "Teitl",
          product: "Enw'r cynnyrch",
        },
        statusLabel: "Statws",
        in: {
          en: "{{field}} (Saesneg)",
          cy: "{{field}} (Cymraeg)",
        },
      },
      identical: {
        title: "Mae'r ddwy fersiwn hyn yr un fath",
        description:
          "Mae'r un eitemau map trywydd a'r un manylion cynnyrch yn y ddwy.",
      },
      onlyDate: {
        changed:
          "Dim ond y dyddiad y cafodd y map trywydd ei ddiweddaru ddiwethaf sydd wedi newid, o {{from}} i {{to}}.",
        added:
          "Dim ond y dyddiad y cafodd y map trywydd ei ddiweddaru ddiwethaf sydd wedi'i ychwanegu: {{to}}.",
        removed:
          "Dim ond y dyddiad y cafodd y map trywydd ei ddiweddaru ddiwethaf sydd wedi'i dynnu: {{from}}.",
      },
      failure: {
        one: "Doedd dim modd agor un o'r fersiynau hyn, felly does dim modd eu cymharu.",
        both: "Doedd dim modd agor yr un o'r fersiynau hyn, felly does dim modd eu cymharu.",
        dated: "{{name}}, {{date}}",
        place: {
          first: "Y fersiwn gyntaf yn y ddolen hon",
          second: "Yr ail fersiwn yn y ddolen hon",
        },
        open: "Agor y fersiwn a gadwyd ar {{date}}",
        unreadable:
          "Mae'r fersiwn hon a gadwyd mewn fformat na all y golygydd hwn ei agor.",
      },
    },
    readOnly:
      "Dim ond gweinyddwyr ac arweinwyr cynnyrch penodedig sy'n gallu newid y map trywydd hwn.",
    assignedLeads: {
      label: "Arweinwyr penodedig:",
      none: "Dim",
      you: "{{name}} (chi)",
      group: "Arweinwyr penodedig",
      menu: "Arweinwyr penodedig",
      menuCount: "Arweinwyr penodedig ({{total, number}})",
      loadFailed: "Doedd dim modd llwytho'r arweinwyr penodedig",
      viewOnly: {
        none: "<strong>Gweld yn unig</strong> — does dim arweinwyr cynnyrch wedi'u neilltuo eto. Gofynnwch i weinyddwr neilltuo arweinydd.",
        oneLead:
          "<strong>Gweld yn unig</strong> — dan arweiniad {{names}}. Gofynnwch i {{names}} neu weinyddwr os oes angen mynediad golygu arnoch chi.",
        leads:
          "<strong>Gweld yn unig</strong> — dan arweiniad {{names}}. Gofynnwch i arweinydd penodedig neu weinyddwr os oes angen mynediad golygu arnoch chi.",
        viewer:
          "<strong>Gweld yn unig</strong> — dan arweiniad {{names}}. Gofynnwch i weinyddwr os oes angen mynediad golygu arnoch chi.",
      },
      panel: {
        title: "Arweinwyr penodedig",
        heading: "Pwy sy'n gallu golygu'r map trywydd hwn ({{total, number}})",
        headingUncounted: "Pwy sy'n gallu golygu'r map trywydd hwn",
        none: "Does dim arweinwyr cynnyrch wedi'u neilltuo i'r map trywydd hwn eto.",
        adminNote:
          "Fel gweinyddwr, gallwch chi olygu pob map trywydd heb gael eich neilltuo.",
        leadNote:
          "Gall gweinyddwyr hefyd olygu pob map trywydd heb gael eu neilltuo.",
        coLead: "Cyd-arweinydd",
        unassign: "Dad-neilltuo",
        unassignNamed: "Dad-neilltuo {{name}}",
        unassignMyself: "Dad-neilltuo fy hun",
        publishing:
          "Gallwch chi ddad-neilltuo eich hun pan fydd y cyhoeddi wedi gorffen.",
        assignLabel: "Neilltuo arweinydd cynnyrch",
        addCoLeadLabel: "Ychwanegu cyd-arweinydd",
        choose: "Dewiswch arweinydd cynnyrch",
        assign: "Neilltuo",
        addCoLead: "Ychwanegu cyd-arweinydd",
        eligible: "Dim ond arweinwyr cynnyrch sy'n gallu cael eu neilltuo.",
        noCandidates: "Does dim arweinwyr cynnyrch i'w neilltuo eto.",
        allAssigned: "Mae pob arweinydd cynnyrch wedi'i neilltuo'n barod.",
        publicHeading: "Yn cael ei ddangos ar y wefan gyhoeddus",
        publicNote:
          "Dydy newid arweinwyr penodedig ddim yn newid beth sy'n ymddangos ar y wefan gyhoeddus.",
        done: "Wedi gorffen",
        assigned: "Mae {{name}} yn arweinydd penodedig nawr.",
        unassigned: "Dydy {{name}} ddim yn arweinydd penodedig mwyach.",
        notEligible:
          "Does dim modd neilltuo {{name}} mwyach. Mae'r rhestr o arweinwyr cynnyrch yn gyfredol nawr.",
        notFound:
          "Doedd dim modd gwneud y newid hwnnw. Efallai bod y map trywydd neu'r person wedi'u tynnu, felly mae'r arweinwyr wedi'u diweddaru.",
        unconfirmed:
          "Doedd dim modd i ni gadarnhau'r newid. Gwiriwch yr arweinwyr cyn rhoi cynnig arall arni.",
      },
      unassign: {
        title: "Dad-neilltuo {{name}} o <title />?",
        description:
          "Byddan nhw'n colli mynediad golygu i'r map trywydd hwn ar unwaith, a bydd unrhyw olygiadau a gadwon nhw'n breifat arno yn cael eu dileu'n barhaol.",
        again: "Gallwch chi neilltuo {{name}} eto unrhyw bryd.",
        confirm: "Dad-neilltuo {{name}}",
        titleSelf: "Dad-neilltuo eich hun o <title />?",
        descriptionSelf:
          "Byddwch chi'n colli mynediad golygu i'r map trywydd hwn ar unwaith, a bydd unrhyw olygiadau a gadwoch chi'n breifat arno yn cael eu dileu'n barhaol.",
        descriptionSelfAdmin:
          "Byddwch chi'n dal i allu golygu'r map trywydd hwn fel gweinyddwr, a fydd eich golygiadau a gadwyd yn breifat ddim yn cael eu dileu.",
        discards_zero:
          "Byddwch chi'n colli mynediad golygu ar unwaith, a bydd eich {{count, number}} golygiad preifat ar y map trywydd hwn yn cael eu dileu'n barhaol. Mae hyn yn derfynol.",
        discards_one:
          "Byddwch chi'n colli mynediad golygu ar unwaith, a bydd eich {{count, number}} golygiad preifat ar y map trywydd hwn yn cael ei ddileu'n barhaol. Mae hyn yn derfynol.",
        discards_two:
          "Byddwch chi'n colli mynediad golygu ar unwaith, a bydd eich {{count, number}} olygiad preifat ar y map trywydd hwn yn cael eu dileu'n barhaol. Mae hyn yn derfynol.",
        discards_few:
          "Byddwch chi'n colli mynediad golygu ar unwaith, a bydd eich {{count, number}} golygiad preifat ar y map trywydd hwn yn cael eu dileu'n barhaol. Mae hyn yn derfynol.",
        discards_many:
          "Byddwch chi'n colli mynediad golygu ar unwaith, a bydd eich {{count, number}} golygiad preifat ar y map trywydd hwn yn cael eu dileu'n barhaol. Mae hyn yn derfynol.",
        discards_other:
          "Byddwch chi'n colli mynediad golygu ar unwaith, a bydd eich {{count, number}} o olygiadau preifat ar y map trywydd hwn yn cael eu dileu'n barhaol. Mae hyn yn derfynol.",
        confirmSelf: "Dad-neilltuo fy hun",
        confirmSelfDiscarding: "Dileu golygiadau a dad-neilltuo fy hun",
        remains_zero: "Bydd {{names}} yn aros yn arweinwyr penodedig.",
        remains_one: "Bydd {{names}} yn aros yn arweinydd penodedig.",
        remains_two: "Bydd {{names}} yn aros yn arweinwyr penodedig.",
        remains_few: "Bydd {{names}} yn aros yn arweinwyr penodedig.",
        remains_many: "Bydd {{names}} yn aros yn arweinwyr penodedig.",
        remains_other: "Bydd {{names}} yn aros yn arweinwyr penodedig.",
        lastLead:
          "Fydd dim arweinwyr cynnyrch wedi'u neilltuo — dim ond gweinyddwyr fydd yn gallu golygu'r map trywydd hwn nes bydd arweinydd yn cael ei neilltuo.",
      },
      left: {
        title: "Dydych chi ddim wedi'ch neilltuo i <title /> mwyach",
        discarded:
          "Cafodd eich golygiadau preifat eu dileu'n barhaol, a dim ond gweld y dudalen hon y gallwch chi nawr.",
        viewOnly: "Dim ond gweld y dudalen hon y gallwch chi nawr.",
        discardedOnly: "Cafodd eich golygiadau preifat eu dileu'n barhaol.",
      },
    },
    empty: {
      title: "Dim mapiau trywydd eto",
      description: "Bydd mapiau trywydd yn ymddangos yma ar ôl eu hychwanegu.",
    },
    loadFailed: "Doedd dim modd llwytho'r mapiau trywydd",
    refreshFailed: "Doedd dim modd adnewyddu'r mapiau trywydd",
    notAvailableTitle: "Ddim ar gael eto",
    expired: {
      title: "Mae eich sesiwn wedi dod i ben",
      description:
        "Ailgysylltwch â Google i lwytho eich mapiau trywydd diweddaraf.",
      descriptionApi:
        "Mewngofnodwch eto i lwytho eich mapiau trywydd diweddaraf.",
    },
    detail: {
      title: "Map trywydd",
      back: "Yn ôl i'r mapiau trywydd",
      connectPrompt: "Cysylltwch â Google i weld y map trywydd hwn.",
      connectPromptApi: "Mewngofnodwch eto i weld y map trywydd hwn.",
      notFoundTitle: "Heb ddod o hyd i'r map trywydd",
      notFoundDescription:
        "Dydy'r map trywydd hwn ddim yn bodoli, neu dydy e ddim wedi'i restru mwyach.",
      removedDescription:
        "Cafodd y map trywydd hwn ei dynnu o'r rhestr, felly doedd dim modd cadw eich newidiadau iddo.",
    },
    productDetails: {
      title: "Manylion y cynnyrch",
      empty: "Does dim manylion cynnyrch eto.",
      fields: {
        vision: "Gweledigaeth",
        serviceDescription: "Disgrifiad o'r gwasanaeth",
        family: "Teulu",
        category: "Categori",
      },
    },
    jumpTo: {
      menu: "Neidio i",
      current: "Neidio i: {{name}}",
      links: "Gorwelion ac adrannau",
      target_zero: "{{name}}, dim eitemau",
      target_one: "{{name}}, {{count, number}} eitem",
      target_two: "{{name}}, {{count, number}} eitem",
      target_few: "{{name}}, {{count, number}} eitem",
      target_many: "{{name}}, {{count, number}} eitem",
      target_other: "{{name}}, {{count, number}} o eitemau",
      targetPending_zero: "{{name}}, dim eitemau, newidiadau heb eu cyhoeddi",
      targetPending_one:
        "{{name}}, {{count, number}} eitem, newidiadau heb eu cyhoeddi",
      targetPending_two:
        "{{name}}, {{count, number}} eitem, newidiadau heb eu cyhoeddi",
      targetPending_few:
        "{{name}}, {{count, number}} eitem, newidiadau heb eu cyhoeddi",
      targetPending_many:
        "{{name}}, {{count, number}} eitem, newidiadau heb eu cyhoeddi",
      targetPending_other:
        "{{name}}, {{count, number}} o eitemau, newidiadau heb eu cyhoeddi",
    },
    view: {
      label: "Golwg",
      cards: "Cardiau",
      compact: "Cryno",
      compactView: "Golwg gryno",
    },
    items: {
      loading: "Wrthi'n llwytho eitemau'r map trywydd…",
      loadFailed: "Doedd dim modd llwytho eitemau'r map trywydd hwn",
      refreshFailed: "Doedd dim modd adnewyddu eitemau'r map trywydd hwn",
      invalidData:
        "Dydy eitemau'r map trywydd hwn ddim yn y fformat disgwyliedig yn y daenlen. Gofynnwch i berchennog y daenlen eu gwirio.",
      linkedMissing: "Dydy'r eitem hon ddim ar y map trywydd hwn",
      linkedRemoved: {
        by: "Tynnodd <name /> “<title />” ar <time />",
        unnamed: "Tynnwyd “<title />” ar <time />. Tynnwyd gan: <name />",
      },
      empty: {
        title: "Dim eitemau eto",
        description:
          "Ychwanegwch yr hyn mae'r cynnyrch yn ei wneud nawr, nesaf ac yn hwyrach.",
        readOnly:
          "Bydd yr hyn mae'r cynnyrch yn ei wneud nawr, nesaf ac yn hwyrach yn ymddangos yma.",
      },
      noneInPlacement: "Dim eitemau",
      quickAdd: {
        open: "Ychwanegu eitem",
        first: "Ychwanegu'r eitem gyntaf",
        to: "o dan {{placement}}",
        field: "Teitl eitem newydd o dan {{placement}}",
        add: "Ychwanegu",
        more: "Ychwanegu rhagor o fanylion",
        added: "Ychwanegwyd “{{title}}” o dan {{placement}}.",
      },
      // Nawr, Nesaf and Hwyrach are the public site's Welsh headings.
      placements: {
        "recently-delivered": "Wedi'u cyflawni'n ddiweddar",
        now: "Nawr",
        next: "Nesaf",
        later: "Hwyrach",
        "delivered-this-year": "Wedi'u cyflawni eleni",
        "not-doing": "Ddim yn bwrw ymlaen",
      },
      unplaced: {
        title: "Ddim ar y map trywydd cyhoeddus",
        description:
          "Mae angen gorwel ar yr eitemau hyn cyn i'r wefan gyhoeddus eu dangos.",
        unknownHorizon: "Dydy'r gorwel “{{horizon}}” ddim yn cael ei adnabod",
        noHorizon: "Dim gorwel",
      },
      fields: {
        phase: "Cam",
        description: "Disgrifiad",
        expectedOutcome: "Canlyniad disgwyliedig",
        tags: "Tagiau",
        organisations: "Sefydliadau",
        details: "Manylion",
      },
      row: {
        show: "Dangos gweddill {{item}}",
        hide: "Cuddio gweddill {{item}}",
      },
      menu: {
        name: "Rhagor ar gyfer <item />",
        more: "Rhagor",
        back: "Yn ôl",
        linkCopied: "Wedi copïo'r ddolen",
        copyRefused: {
          title: "Doedd dim modd copïo'r ddolen",
          description: "Copïwch y cyfeiriad hwn yn lle hynny.",
          address: "Cyfeiriad yr eitem hon",
        },
      },
      cut: {
        more: "Dangos mwy",
        less: "Dangos llai",
        of: {
          phase: "o'r cam ar gyfer {{item}}",
          description: "o'r disgrifiad ar gyfer {{item}}",
          expectedOutcome: "o'r canlyniad disgwyliedig ar gyfer {{item}}",
          tags: "o'r tagiau ar gyfer {{item}}",
          organisations: "o'r sefydliadau ar gyfer {{item}}",
          details: "o'r manylion ar gyfer {{item}}",
        },
      },
    },
    edit: {
      edit: "Golygu",
      done: "Gorffen",
      undo: "Dadwneud y newidiadau",
      changed: "Wedi newid",
      new: "Newydd",
      remove: "Tynnu",
      removed: "Wedi'i thynnu",
      undoRemoval: "Dadwneud y tynnu",
      removal: {
        title: "Tynnu “<title />”?",
        when: {
          publish:
            "Bydd yn gadael y map trywydd cyhoeddus pan fyddwch chi'n cyhoeddi.",
          save: "Bydd yn gadael y map trywydd pan fyddwch chi'n cadw.",
          draft: "Bydd yn gadael y drafft a rennir pan fyddwch chi'n cadw.",
          new: "Mae'n newydd, felly bydd yn mynd ar unwaith.",
        },
        notDoing: {
          publish:
            "I ddangos i ddarllenwyr bod y gwaith wedi'i ollwng, symudwch hi i Ddim yn bwrw ymlaen yn lle hynny.",
          save: "I ddangos bod y gwaith wedi'i ollwng, symudwch hi i Ddim yn bwrw ymlaen yn lle hynny.",
          draft:
            "I ddangos bod y gwaith wedi'i ollwng, symudwch hi i Ddim yn bwrw ymlaen yn lle hynny.",
        },
        moveToNotDoing: "Symud i Ddim yn bwrw ymlaen",
        confirm: "Tynnu",
      },
      titleRequired: "Rhowch deitl",
      productNameRequired: "Rhowch enw'r cynnyrch",
      placementRequired: "Dewiswch orwel neu adran",
      errorPrefix: "Gwall:",
      itemFields: {
        title: "Teitl (Saesneg)",
        description: "Disgrifiad (Saesneg)",
        expectedOutcome: "Canlyniad disgwyliedig (Saesneg)",
        phase: "Cam (Saesneg)",
        placement: "Gorwel neu adran",
        tags: "Tagiau (Saesneg)",
        organisationIds: "Sefydliadau",
        details: "Manylion (Saesneg)",
      },
      organisationChoice: "<shortName /> (<abbreviation />)",
      unknownOrganisations_zero:
        "Dydy {{entries}} ddim yn cael eu hadnabod. Bydd newid y sefydliadau yn eu tynnu.",
      unknownOrganisations_one:
        "Dydy {{entries}} ddim yn cael ei adnabod. Bydd newid y sefydliadau yn ei dynnu.",
      unknownOrganisations_two:
        "Dydy {{entries}} ddim yn cael eu hadnabod. Bydd newid y sefydliadau yn eu tynnu.",
      unknownOrganisations_few:
        "Dydy {{entries}} ddim yn cael eu hadnabod. Bydd newid y sefydliadau yn eu tynnu.",
      unknownOrganisations_many:
        "Dydy {{entries}} ddim yn cael eu hadnabod. Bydd newid y sefydliadau yn eu tynnu.",
      unknownOrganisations_other:
        "Dydy {{entries}} ddim yn cael eu hadnabod. Bydd newid y sefydliadau yn eu tynnu.",
      organisations: {
        subject: "sefydliadau",
        none: "Dim sefydliadau",
      },
      tags: {
        subject: "tagiau",
        none: "Dim tagiau",
        onItem: "Tagiau ar yr eitem hon",
        rename: "Ailenwi",
        remove: "Tynnu",
        renameField: "Ailenwi {{tag}}",
        update: "Diweddaru",
        cancelRename: "Canslo",
        cancelRenameSubject: "ailenwi {{tag}}",
        add: "Ychwanegu tag",
        addButton: "Ychwanegu",
        addButtonSubject: "tag",
        elsewhere: "Wedi'u defnyddio mewn mannau eraill yn y map trywydd hwn",
        offer_zero: "Ychwanegu {{tag}}, ar {{count, number}} eitem arall",
        offer_one: "Ychwanegu {{tag}}, ar {{count, number}} eitem arall",
        offer_two: "Ychwanegu {{tag}}, ar {{count, number}} eitem arall",
        offer_few: "Ychwanegu {{tag}}, ar {{count, number}} eitem arall",
        offer_many: "Ychwanegu {{tag}}, ar {{count, number}} eitem arall",
        offer_other: "Ychwanegu {{tag}}, ar {{count, number}} eitem arall",
        others: "Tagiau eraill sy'n cael eu defnyddio",
        offerOfTenant: "Ychwanegu {{tag}}",
        moreOthers_zero:
          "{{count, number}} arall. Teipiwch i gyfyngu'r rhestr.",
        moreOthers_one: "{{count, number}} arall. Teipiwch i gyfyngu'r rhestr.",
        moreOthers_two: "{{count, number}} arall. Teipiwch i gyfyngu'r rhestr.",
        moreOthers_few: "{{count, number}} arall. Teipiwch i gyfyngu'r rhestr.",
        moreOthers_many:
          "{{count, number}} arall. Teipiwch i gyfyngu'r rhestr.",
        moreOthers_other:
          "{{count, number}} arall. Teipiwch i gyfyngu'r rhestr.",
        noMatch: "Does dim tag arall yn cyfateb i “{{typed}}”.",
        added: "Ychwanegwyd {{tags}}.",
        removed: "Tynnwyd “{{tag}}”.",
        undoRemove: "Dadwneud",
        undoRemoveSubject: "tynnu {{tag}}",
        putBack: "Rhoddwyd “{{tag}}” yn ôl.",
        notes: {
          repeat: "Mae “{{tag}}” eisoes ar yr eitem hon.",
          respelt:
            "Ychwanegwyd fel “{{tag}}”, fel mae eitemau eraill yn ei sillafu.",
          respeltRename:
            "Ailenwyd yn “{{tag}}”, fel mae eitemau eraill yn ei sillafu.",
          respeltInUse:
            "Ychwanegwyd fel “{{tag}}”, y sillafiad sydd eisoes yn cael ei ddefnyddio.",
          respeltRenameInUse:
            "Gosodwyd fel “{{tag}}”, y sillafiad sydd eisoes yn cael ei ddefnyddio.",
          merged:
            "Mae “{{tag}}” eisoes ar yr eitem hon, felly tynnwyd “{{typed}}”.",
          welsh:
            "“{{typed}}” yw enw Cymraeg y tag “{{tag}}”, felly defnyddiwyd y tag hwnnw.",
        },
        shared:
          "Mae gan fwy nag un tag yr enw Cymraeg “{{typed}}”. Dewiswch yr un rydych chi'n ei olygu.",
        which: "Pa dag rydych chi'n ei olygu wrth “<typed />”?",
        welshLocked:
          "Mae fersiynau Cymraeg o'r tagiau hyn, felly does dim modd eu newid yma eto.",
      },
      details: {
        subject: "manylion",
        none: "Dim manylion",
        hint: "Mae'r wefan gyhoeddus yn rhestru'r rhain o dan “Beth mae hyn yn ei gynnwys”.",
        keys: "Pwyswch Enter am fanylyn newydd. I nythu un, dechreuwch ef â chysylltnod.",
        name: {
          top: "Manylyn {{position, number}} o {{total, number}}, lefel uchaf",
          nested:
            "Manylyn {{position, number}} o {{total, number}}, wedi'i nythu o dan “{{parent}}”",
        },
        selected: "Y manylyn a ddewiswyd",
        actions: {
          moveOut: "Symud allan",
          moveIn: "Symud i mewn",
          moveUp: "Symud i fyny",
          moveDown: "Symud i lawr",
          remove: "Tynnu",
        },
        emptySubject: "y manylyn gwag",
        refused: {
          first: "Does dim byd uwchben y manylyn cyntaf iddo nythu oddi tano.",
          nested: "Mae eisoes wedi'i nythu o dan y manylyn uwchben.",
          deepest:
            "Mae tair lefel i restr, felly all hwn ddim mynd yn ddyfnach.",
          top: "Mae eisoes ar y lefel uchaf.",
          firstAtLevel: "Mae eisoes yn gyntaf ar ei lefel.",
          lastAtLevel: "Mae eisoes yn olaf ar ei lefel.",
          nothing: "Does dim manylyn i'w dynnu.",
        },
        said: {
          movedIn: "Symudwyd i mewn, o dan “{{parent}}”.",
          movedOutTop: "Symudwyd allan, i'r lefel uchaf.",
          movedOutUnder: "Symudwyd allan, o dan “{{parent}}”.",
          newTop: "Manylyn newydd ar y lefel uchaf.",
          newUnder: "Manylyn newydd o dan “{{parent}}”.",
          movedUp: "Symudwyd i fyny.",
          movedDown: "Symudwyd i lawr.",
          joined: "Unwyd â'r manylyn uwchben.",
          removedEmpty: "Tynnwyd y manylyn gwag.",
          added_zero: "Ychwanegwyd {{count, number}} manylyn.",
          added_one: "Ychwanegwyd {{count, number}} manylyn.",
          added_two: "Ychwanegwyd {{count, number}} manylyn.",
          added_few: "Ychwanegwyd {{count, number}} manylyn.",
          added_many: "Ychwanegwyd {{count, number}} manylyn.",
          added_other: "Ychwanegwyd {{count, number}} manylyn.",
          removed: "Tynnwyd “{{detail}}”.",
          nestedMoved_zero: "Symudodd y manylyn oddi tano i fyny un lefel.",
          nestedMoved_one: "Symudodd y manylyn oddi tano i fyny un lefel.",
          nestedMoved_two:
            "Symudodd y {{count, number}} manylyn oddi tano i fyny un lefel.",
          nestedMoved_few:
            "Symudodd y {{count, number}} manylyn oddi tano i fyny un lefel.",
          nestedMoved_many:
            "Symudodd y {{count, number}} manylyn oddi tano i fyny un lefel.",
          nestedMoved_other:
            "Symudodd y {{count, number}} manylyn oddi tano i fyny un lefel.",
          putBack: "Rhoddwyd “{{detail}}” yn ôl.",
        },
        undoRemove: "Dadwneud",
        undoRemoveSubject: "tynnu {{detail}}",
        welshLocked:
          "Mae fersiynau Cymraeg o'r manylion hyn, felly does dim modd eu newid yma eto.",
      },
      openingField: {
        change: "Newid",
        add: "Ychwanegu",
        close: "Cau",
      },
      move: "Symud",
      moveTo: "Symud i",
      movedTo:
        "Symudwyd i {{placement}}. {{position, number}} o {{count, number}}.",
      placedIn:
        "Gosodwyd o dan {{placement}}. {{position, number}} o {{count, number}}.",
      movedMark: {
        top: "Symudwyd i'r brig",
        up: "Symudwyd i fyny",
        down: "Symudwyd i lawr",
        bottom: "Symudwyd i'r gwaelod",
        from: "Symudwyd o {{placement}}",
        placed: "Gosodwyd",
        short: "Symudwyd",
      },
      order: {
        position: "{{placement}}: {{position, number}} o {{count, number}}",
        toTop: "I'r brig",
        upOne: "I fyny un",
        downOne: "I lawr un",
        toBottom: "I'r gwaelod",
        moved: {
          top: "Symudwyd i'r brig. {{position, number}} o {{count, number}}.",
          up: "Symudwyd i fyny. {{position, number}} o {{count, number}}.",
          down: "Symudwyd i lawr. {{position, number}} o {{count, number}}.",
          bottom:
            "Symudwyd i'r gwaelod. {{position, number}} o {{count, number}}.",
        },
        changed: "Trefn wedi'i newid",
        undo: "Dadwneud y drefn",
        undone: "Dadwnaed trefn {{placement}}",
      },
      choosePlacement: "Dewiswch orwel neu adran",
      itemHeading: "Golygu'r eitem hon",
      addItem: {
        title: "Ychwanegu eitem",
        submit: "Ychwanegu'r eitem",
        another: "Ychwanegu a dechrau un arall",
        note: {
          publish:
            "Bydd yn aros heb ei chyhoeddi nes i chi ddewis “Cyhoeddi'r newidiadau”.",
          save: "Fydd hi ddim yn cael ei chadw nes i chi ddewis “Cadw'r newidiadau”.",
          draft: "Bydd yn aros yn breifat nes i chi gadw i'r drafft a rennir.",
        },
        added: "Ychwanegwyd “<title />”.",
      },
      roadmapHeading: "Golygu manylion y cynnyrch",
      roadmapFields: {
        title: "Enw'r cynnyrch (Saesneg)",
        statusLabel: "Statws (Saesneg)",
        productLead: "Arweinydd cynnyrch cyhoeddus",
        vision: "Gweledigaeth (Saesneg)",
        serviceDescription: "Disgrifiad o'r gwasanaeth (Saesneg)",
        familyId: "Teulu",
        categoryId: "Categori",
        lastUpdated: "Diweddarwyd y map trywydd ddiwethaf",
      },
      today: "Heddiw",
      dateInFuture: "Rhowch ddyddiad heddiw neu un cynharach",
      dateInvalid: "Rhowch ddyddiad go iawn, neu cliriwch y maes",
      tooLong: "Defnyddiwch {{max, number}} nod neu lai",
      tagTooLong: "Defnyddiwch {{max, number}} nod neu lai ym mhob tag",
      tagInvisibleCharacter:
        "Mae nod cudd mewn tag rydych chi wedi'i ychwanegu neu ei ailenwi. Tynnwch y tag hwnnw a'i deipio eto.",
      noFamily: "Dim teulu",
      noCategory: "Dim categori",
      familyNotListed: "{{name}} (heb ei restru)",
      retired: "Wedi'i ymddeol",
      categoryRetired: "{{name}} (Wedi'i ymddeol)",
      nameUnavailable: "Dydy'r enw ddim ar gael",
      retiredHint: {
        keepCategory:
          "Mae'r categori hwn wedi'i ymddeol. Gallwch ei gadw, ond ar ôl i chi gadw dewis arall, fyddwch chi ddim yn gallu mynd yn ôl ato.",
        replaceCategory:
          "Mae'r categori hwn wedi'i ymddeol. Dewiswch gategori arall neu “Dim categori” cyn i chi gadw.",
        unavailableCategory:
          "Dydy'r categori hwn ddim ar gael. Dewiswch gategori arall neu “Dim categori” cyn i chi gadw.",
        keepOrganisation:
          "Mae <name /> wedi'i ymddeol. Gallwch ei gadw, ond ar ôl i chi gadw'r eitem hon hebddo, fyddwch chi ddim yn gallu ei ychwanegu eto.",
        removeOrganisation:
          "Mae <name /> wedi'i ymddeol. Dad-diciwch ef cyn i chi gadw.",
        unavailableOrganisation:
          "Dydy un o sefydliadau'r eitem hon ddim ar gael. Dad-diciwch “Dydy'r enw ddim ar gael” cyn i chi gadw.",
      },
      choiceUnavailable: {
        familyId: "Does dim modd newid y teulu ar hyn o bryd.",
        categoryId: "Does dim modd newid y categori ar hyn o bryd.",
      },
    },
    /** Publishing or unpublishing a roadmap from its page, written at once (STY-035). */
    publishRoadmap: {
      action: {
        publish: "Cyhoeddi'r map trywydd",
        unpublish: "Dad-gyhoeddi'r map trywydd",
      },
      confirm: {
        title: {
          publish: "Cyhoeddi <title />?",
          unpublish: "Dad-gyhoeddi <title />?",
        },
        note: {
          publish:
            "Bydd yn ymddangos ar y wefan gyhoeddus ar ôl ei diweddariad nesaf dros nos.",
          publishApi:
            "Bydd yn ymddangos ar y wefan gyhoeddus ar ôl ei diweddariad nesaf.",
          unpublish:
            "Bydd yn diflannu o'r wefan gyhoeddus ar ôl ei diweddariad nesaf dros nos.",
          unpublishApi:
            "Bydd yn diflannu o'r wefan gyhoeddus ar ôl ei diweddariad nesaf.",
        },
        noItems: "Bydd y wefan gyhoeddus yn ei ddangos heb eitemau.",
        withChanges_zero:
          "Bydd eich newidiadau heb eu cadw yn cael eu cyhoeddi gydag ef.",
        withChanges_one:
          "Bydd eich newid heb ei gadw yn cael ei gyhoeddi gydag ef.",
        withChanges_two:
          "Bydd eich {{count, number}} newid heb eu cadw yn cael eu cyhoeddi gydag ef.",
        withChanges_few:
          "Bydd eich {{count, number}} newid heb eu cadw yn cael eu cyhoeddi gydag ef.",
        withChanges_many:
          "Bydd eich {{count, number}} newid heb eu cadw yn cael eu cyhoeddi gydag ef.",
        withChanges_other:
          "Bydd eich {{count, number}} o newidiadau heb eu cadw yn cael eu cyhoeddi gydag ef.",
        keepsChanges_zero:
          "Bydd eich newidiadau heb eu cyhoeddi yn aros, i'w cadw wedyn.",
        keepsChanges_one:
          "Bydd eich newid heb ei gyhoeddi yn aros, i'w gadw wedyn.",
        keepsChanges_two:
          "Bydd eich {{count, number}} newid heb eu cyhoeddi yn aros, i'w cadw wedyn.",
        keepsChanges_few:
          "Bydd eich {{count, number}} newid heb eu cyhoeddi yn aros, i'w cadw wedyn.",
        keepsChanges_many:
          "Bydd eich {{count, number}} newid heb eu cyhoeddi yn aros, i'w cadw wedyn.",
        keepsChanges_other:
          "Bydd eich {{count, number}} o newidiadau heb eu cyhoeddi yn aros, i'w cadw wedyn.",
        saveAndPublish: "Cadw a chyhoeddi",
      },
      notice: {
        published:
          "Mae <title /> wedi'i gyhoeddi. Bydd y wefan gyhoeddus yn ei ddangos ar ôl ei diweddariad nesaf dros nos.",
        publishedApi:
          "Mae <title /> wedi'i gyhoeddi. Bydd y wefan gyhoeddus yn ei ddangos ar ôl ei diweddariad nesaf.",
        savedAndPublished:
          "Newidiadau wedi'u cadw a <title /> wedi'i gyhoeddi. Bydd y wefan gyhoeddus yn ei ddangos ar ôl ei diweddariad nesaf dros nos.",
        savedAndPublishedApi:
          "Newidiadau wedi'u cadw a <title /> wedi'i gyhoeddi. Bydd y wefan gyhoeddus yn ei ddangos ar ôl ei diweddariad nesaf.",
        unpublished:
          "Mae <title /> wedi'i ddad-gyhoeddi. Bydd yn diflannu o'r wefan gyhoeddus ar ôl ei diweddariad nesaf dros nos.",
        unpublishedApi:
          "Mae <title /> wedi'i ddad-gyhoeddi. Bydd yn diflannu o'r wefan gyhoeddus ar ôl ei diweddariad nesaf.",
        changed:
          "Newidiodd y map trywydd hwn tra oeddech chi'n edrych. Chafodd dim byd ei newid.",
        failed: {
          publish: "Doedd dim modd cyhoeddi <title />",
          unpublish: "Doedd dim modd dad-gyhoeddi <title />",
        },
        refused: {
          description:
            "Byddai ei gyhoeddi yn atal y wefan gyhoeddus rhag diweddaru. Cywirwch y daenlen, yna cyhoeddwch eto.",
          problems: {
            itemsMissing:
              "Does dim tab o'r enw “{{location}}”, yr enw yn ei gell Sheet.",
            titleMissing: "Does gan y tab “{{location}}” ddim colofn Title.",
            placementMissing:
              "Does gan y tab “{{location}}” ddim colofn Horizon.",
            shortColour:
              "Mae gan ei liw {{colour}} 3 digid. Ysgrifennwch ef gyda 6, fel {{long}}.",
            idTaken:
              "Mae “<title />” wedi'i gyhoeddi gyda'r un cyfeiriad gwe. Dad-gyhoeddwch ef, neu newidiwch un o'u celloedd Sheet.",
          },
        },
      },
    },
    publish: {
      pending: {
        publish_zero: "Dim newidiadau heb eu cyhoeddi",
        publish_one: "{{count, number}} newid heb ei gyhoeddi",
        publish_two: "{{count, number}} newid heb eu cyhoeddi",
        publish_few: "{{count, number}} newid heb eu cyhoeddi",
        publish_many: "{{count, number}} newid heb eu cyhoeddi",
        publish_other: "{{count, number}} o newidiadau heb eu cyhoeddi",
        save_zero: "Dim newidiadau i'w cadw",
        save_one: "{{count, number}} newid i'w gadw",
        save_two: "{{count, number}} newid i'w cadw",
        save_few: "{{count, number}} newid i'w cadw",
        save_many: "{{count, number}} newid i'w cadw",
        save_other: "{{count, number}} o newidiadau i'w cadw",
      },
      marker: {
        publish: "Newidiadau heb eu cyhoeddi",
        save: "Newidiadau i'w cadw",
      },
      action: {
        publish: "Cyhoeddi'r newidiadau",
        save: "Cadw'r newidiadau",
        draft: "Cadw i'r drafft a rennir",
      },
      discardAll: "Gwaredu pob newid",
      bar: {
        publish: "Cyhoeddi",
        save: "Cadw",
        draft: "Cadw i'r drafft a rennir",
        discard: "Gwaredu",
      },
      discard: {
        title: "Gwaredu pob newid i'r map trywydd hwn?",
        description:
          "Bydd pob newid rydych chi wedi'i wneud yma yn cael ei golli. Does dim modd dadwneud hyn.",
        confirm: "Gwaredu pob newid",
      },
      dialog: {
        title: {
          publish: "Cyhoeddi'r newidiadau hyn?",
          save: "Cadw'r newidiadau hyn?",
        },
        note: {
          publish:
            "Bydd y wefan gyhoeddus yn eu dangos ar ôl ei diweddariad nesaf dros nos.",
          publishApi:
            "Bydd y wefan gyhoeddus yn eu dangos ar ôl ei diweddariad nesaf.",
          save: "Dydy'r map trywydd hwn ddim wedi'i gyhoeddi, felly fydd dim byd yn gyhoeddus.",
        },
        changes: "Beth sy'n newid",
        newItem: "Eitem newydd",
        newItemTitleOnly: "Eitem newydd, teitl yn unig",
        removed: "Wedi'i thynnu",
      },
      markUpdated: "Nodi ei fod wedi'i ddiweddaru heddiw",
      notice: {
        published:
          "Newidiadau wedi'u cyhoeddi. Bydd y wefan gyhoeddus yn eu dangos ar ôl ei diweddariad nesaf dros nos.",
        publishedApi:
          "Newidiadau wedi'u cyhoeddi. Bydd y wefan gyhoeddus yn eu dangos ar ôl ei diweddariad nesaf.",
        saved: "Newidiadau wedi'u cadw",
        failed: {
          publish: "Doedd dim modd cyhoeddi eich newidiadau",
          save: "Doedd dim modd cadw eich newidiadau",
          draft: "Doedd dim modd cadw eich newidiadau i'r drafft a rennir",
        },
        kept: "Mae eich newidiadau wedi'u cadw yn y tab hwn.",
        keptDraft: "Mae eich golygiadau preifat wedi'u cadw.",
        notListed: {
          title: "Dydy rhai dewisiadau ddim wedi'u rhestru mwyach",
          family: "Teulu: <names />",
          category: "Categori: <names />",
          tags_zero: "Tagiau ar “<item />”: <names />",
          tags_one: "Tag ar “<item />”: <names />",
          tags_two: "Tagiau ar “<item />”: <names />",
          tags_few: "Tagiau ar “<item />”: <names />",
          tags_many: "Tagiau ar “<item />”: <names />",
          tags_other: "Tagiau ar “<item />”: <names />",
          organisations_zero: "Sefydliadau ar “<item />”: <names />",
          organisations_one: "Sefydliad ar “<item />”: <names />",
          organisations_two: "Sefydliadau ar “<item />”: <names />",
          organisations_few: "Sefydliadau ar “<item />”: <names />",
          organisations_many: "Sefydliadau ar “<item />”: <names />",
          organisations_other: "Sefydliadau ar “<item />”: <names />",
          change: {
            publish:
              "Chafodd dim byd ei gyhoeddi. Newidiwch y dewisiadau hyn, yna cyhoeddwch eto.",
            save: "Chafodd dim byd ei gadw. Newidiwch y dewisiadau hyn, yna cadwch eto.",
            draft:
              "Chafodd dim byd ei gadw i'r drafft a rennir. Newidiwch y dewisiadau hyn, yna cadwch eto.",
          },
        },
        tagLimit: {
          title: "Mae eich sefydliad wedi cyrraedd ei derfyn tagiau",
          notAdded_zero: "Tagiau newydd nad oedd modd eu hychwanegu: <names />",
          notAdded_one: "Tag newydd nad oedd modd ei ychwanegu: <names />",
          notAdded_two: "Tagiau newydd nad oedd modd eu hychwanegu: <names />",
          notAdded_few: "Tagiau newydd nad oedd modd eu hychwanegu: <names />",
          notAdded_many: "Tagiau newydd nad oedd modd eu hychwanegu: <names />",
          notAdded_other:
            "Tagiau newydd nad oedd modd eu hychwanegu: <names />",
          retired_zero:
            "Tagiau ar “<item />” nad ydyn nhw wedi'u rhestru mwyach: <names />",
          retired_one:
            "Tag ar “<item />” nad yw wedi'i restru mwyach: <names />",
          retired_two:
            "Tagiau ar “<item />” nad ydyn nhw wedi'u rhestru mwyach: <names />",
          retired_few:
            "Tagiau ar “<item />” nad ydyn nhw wedi'u rhestru mwyach: <names />",
          retired_many:
            "Tagiau ar “<item />” nad ydyn nhw wedi'u rhestru mwyach: <names />",
          retired_other:
            "Tagiau ar “<item />” nad ydyn nhw wedi'u rhestru mwyach: <names />",
          change:
            "Chafodd dim byd ei gadw i'r drafft a rennir. Tynnwch y tagiau sydd wedi'u henwi yma neu defnyddiwch rai sy'n bodoli eisoes, yna cadwch eto.",
          support:
            "Os oes angen rhagor o dagiau ar eich sefydliad, cysylltwch â thîm cymorth Iechyd a Gofal Digidol Cymru.",
        },
        refused: {
          title: "Mae rhywun arall wedi newid y map trywydd hwn hefyd",
          titleDraft:
            "Mae rhywun arall wedi cadw newidiadau i'r drafft a rennir",
          partialTitle: "Doedd dim modd cadw rhai newidiadau",
          nothing: {
            publish: "Chafodd dim byd ei gyhoeddi.",
            save: "Chafodd dim byd ei gadw.",
            draft: "Chafodd dim byd ei gadw i'r drafft a rennir.",
          },
          choose: {
            publish:
              "Dewiswch pa un i'w gadw ar gyfer pob un, yna cyhoeddwch eto.",
            save: "Dewiswch pa un i'w gadw ar gyfer pob un, yna cadwch eto.",
            draft:
              "Dewiswch pa un i'w gadw ar gyfer pob un, yna cadwch i'r drafft a rennir eto.",
          },
          targetLead: "<subject />:",
          yours: "Eich newid",
          yoursDraft: "Eich golygiad preifat",
          theirs: "Testun presennol",
          theirsDraft: "Drafft a rennir",
          orderField: "Trefn",
          yourOrder: "Eich trefn chi",
          yourOrderDraft: "Eich trefn breifat",
          currentOrder: "Trefn bresennol",
          currentOrderDraft: "Trefn y drafft a rennir",
          empty: "Dim testun",
          keepMine: "Cadw fy un i",
          useTheirs: "Defnyddio'r un presennol",
          welshTags:
            "Mae fersiynau Cymraeg o'r tagiau hyn erbyn hyn, felly does dim modd eu newid yma eto.",
          welshDetails:
            "Mae fersiynau Cymraeg o'r manylion hyn erbyn hyn, felly does dim modd eu newid yma eto.",
          discardMine: "Gwaredu fy newid",
          removal: {
            yours: "Wedi'i thynnu",
            removeAnyway: "Tynnu beth bynnag",
            keepItem: "Cadw'r eitem",
            welsh: "Yn Gymraeg: <welsh />",
            writtenAs: "Wedi'i ysgrifennu fel “{{horizon}}”",
          },
          removed:
            "Mae rhywun arall wedi tynnu neu newid “<title />”, felly doedd dim modd cadw eich newidiadau iddo.",
          otherKept: "Mae eich newidiadau eraill wedi'u cadw yn y tab hwn.",
          otherKeptDraft: "Mae eich golygiadau preifat eraill wedi'u cadw.",
          review: "Adolygu'r newidiadau",
          decided: {
            publish:
              "Mae pob newid wedi'i benderfynu. Cyhoeddwch pan fyddwch chi'n barod.",
            save: "Mae pob newid wedi'i benderfynu. Cadwch pan fyddwch chi'n barod.",
            draft:
              "Mae pob newid wedi'i benderfynu. Cadwch i'r drafft a rennir pan fyddwch chi'n barod.",
          },
          nothingLeft: {
            publish:
              "Mae pob newid wedi'i benderfynu. Does dim byd ar ôl i'w gyhoeddi.",
            save: "Mae pob newid wedi'i benderfynu. Does dim byd ar ôl i'w gadw.",
            draft:
              "Mae pob newid wedi'i benderfynu. Does dim byd ar ôl i'w gadw i'r drafft a rennir.",
          },
        },
      },
    },
    draftSave: {
      title: "Cadw i'r drafft a rennir?",
      splitButton: {
        group: "Dewisiadau cadw",
        moreOptions: "Rhagor o ddewisiadau cadw",
      },
      descriptionPublished_zero:
        "Bydd eich {{count, number}} golygiad preifat yn cael eu hychwanegu at y drafft a rennir i gydweithwyr eu hadolygu. Bydd y wefan gyhoeddus yn parhau i ddangos y fersiwn a gyhoeddwyd ar {{date}}.",
      descriptionPublished_one:
        "Bydd eich {{count, number}} golygiad preifat yn cael ei ychwanegu at y drafft a rennir i gydweithwyr ei adolygu. Bydd y wefan gyhoeddus yn parhau i ddangos y fersiwn a gyhoeddwyd ar {{date}}.",
      descriptionPublished_two:
        "Bydd eich {{count, number}} olygiad preifat yn cael eu hychwanegu at y drafft a rennir i gydweithwyr eu hadolygu. Bydd y wefan gyhoeddus yn parhau i ddangos y fersiwn a gyhoeddwyd ar {{date}}.",
      descriptionPublished_few:
        "Bydd eich {{count, number}} golygiad preifat yn cael eu hychwanegu at y drafft a rennir i gydweithwyr eu hadolygu. Bydd y wefan gyhoeddus yn parhau i ddangos y fersiwn a gyhoeddwyd ar {{date}}.",
      descriptionPublished_many:
        "Bydd eich {{count, number}} golygiad preifat yn cael eu hychwanegu at y drafft a rennir i gydweithwyr eu hadolygu. Bydd y wefan gyhoeddus yn parhau i ddangos y fersiwn a gyhoeddwyd ar {{date}}.",
      descriptionPublished_other:
        "Bydd eich {{count, number}} o olygiadau preifat yn cael eu hychwanegu at y drafft a rennir i gydweithwyr eu hadolygu. Bydd y wefan gyhoeddus yn parhau i ddangos y fersiwn a gyhoeddwyd ar {{date}}.",
      descriptionPublishedFallback_zero:
        "Bydd eich {{count, number}} golygiad preifat yn cael eu hychwanegu at y drafft a rennir i gydweithwyr eu hadolygu. Bydd y wefan gyhoeddus yn parhau i ddangos y fersiwn sydd wedi'i chyhoeddi ar hyn o bryd.",
      descriptionPublishedFallback_one:
        "Bydd eich {{count, number}} golygiad preifat yn cael ei ychwanegu at y drafft a rennir i gydweithwyr ei adolygu. Bydd y wefan gyhoeddus yn parhau i ddangos y fersiwn sydd wedi'i chyhoeddi ar hyn o bryd.",
      descriptionPublishedFallback_two:
        "Bydd eich {{count, number}} olygiad preifat yn cael eu hychwanegu at y drafft a rennir i gydweithwyr eu hadolygu. Bydd y wefan gyhoeddus yn parhau i ddangos y fersiwn sydd wedi'i chyhoeddi ar hyn o bryd.",
      descriptionPublishedFallback_few:
        "Bydd eich {{count, number}} golygiad preifat yn cael eu hychwanegu at y drafft a rennir i gydweithwyr eu hadolygu. Bydd y wefan gyhoeddus yn parhau i ddangos y fersiwn sydd wedi'i chyhoeddi ar hyn o bryd.",
      descriptionPublishedFallback_many:
        "Bydd eich {{count, number}} golygiad preifat yn cael eu hychwanegu at y drafft a rennir i gydweithwyr eu hadolygu. Bydd y wefan gyhoeddus yn parhau i ddangos y fersiwn sydd wedi'i chyhoeddi ar hyn o bryd.",
      descriptionPublishedFallback_other:
        "Bydd eich {{count, number}} o olygiadau preifat yn cael eu hychwanegu at y drafft a rennir i gydweithwyr eu hadolygu. Bydd y wefan gyhoeddus yn parhau i ddangos y fersiwn sydd wedi'i chyhoeddi ar hyn o bryd.",
      descriptionUnpublished_zero:
        "Bydd eich {{count, number}} golygiad preifat yn cael eu hychwanegu at y drafft a rennir i gydweithwyr eu hadolygu. Dydy'r map trywydd hwn ddim wedi'i gyhoeddi, felly fydd dim byd yn gyhoeddus.",
      descriptionUnpublished_one:
        "Bydd eich {{count, number}} golygiad preifat yn cael ei ychwanegu at y drafft a rennir i gydweithwyr ei adolygu. Dydy'r map trywydd hwn ddim wedi'i gyhoeddi, felly fydd dim byd yn gyhoeddus.",
      descriptionUnpublished_two:
        "Bydd eich {{count, number}} olygiad preifat yn cael eu hychwanegu at y drafft a rennir i gydweithwyr eu hadolygu. Dydy'r map trywydd hwn ddim wedi'i gyhoeddi, felly fydd dim byd yn gyhoeddus.",
      descriptionUnpublished_few:
        "Bydd eich {{count, number}} golygiad preifat yn cael eu hychwanegu at y drafft a rennir i gydweithwyr eu hadolygu. Dydy'r map trywydd hwn ddim wedi'i gyhoeddi, felly fydd dim byd yn gyhoeddus.",
      descriptionUnpublished_many:
        "Bydd eich {{count, number}} golygiad preifat yn cael eu hychwanegu at y drafft a rennir i gydweithwyr eu hadolygu. Dydy'r map trywydd hwn ddim wedi'i gyhoeddi, felly fydd dim byd yn gyhoeddus.",
      descriptionUnpublished_other:
        "Bydd eich {{count, number}} o olygiadau preifat yn cael eu hychwanegu at y drafft a rennir i gydweithwyr eu hadolygu. Dydy'r map trywydd hwn ddim wedi'i gyhoeddi, felly fydd dim byd yn gyhoeddus.",
      note: {
        label: "Nodyn ar gyfer hanes fersiynau (dewisol)",
        counter: "{{count, number}} / {{max, number}} o nodau",
        hint: "Gall pawb yn <organisation />, gan gynnwys Gwylwyr, ddarllen y nodyn hwn.",
        hintGeneric:
          "Gall pawb yn eich sefydliad, gan gynnwys Gwylwyr, ddarllen y nodyn hwn.",
        overLimitAnnouncement:
          "Mae'r nodyn yn rhy hir: {{count, number}} o {{max, number}} o nodau.",
      },
      saveAndPublish: {
        readyPrompt: "Yn barod i ddiweddaru'r wefan gyhoeddus?",
        shortcut: "Cadw a chyhoeddi…",
        title: "Cadw a chyhoeddi <title />?",
        description_zero:
          "Bydd eich {{count, number}} golygiad preifat yn cael eu cadw i'r drafft a rennir a'u cyhoeddi ar unwaith.",
        description_one:
          "Bydd eich {{count, number}} golygiad preifat yn cael ei gadw i'r drafft a rennir a'i gyhoeddi ar unwaith.",
        description_two:
          "Bydd eich {{count, number}} olygiad preifat yn cael eu cadw i'r drafft a rennir a'u cyhoeddi ar unwaith.",
        description_few:
          "Bydd eich {{count, number}} golygiad preifat yn cael eu cadw i'r drafft a rennir a'u cyhoeddi ar unwaith.",
        description_many:
          "Bydd eich {{count, number}} golygiad preifat yn cael eu cadw i'r drafft a rennir a'u cyhoeddi ar unwaith.",
        description_other:
          "Bydd eich {{count, number}} o olygiadau preifat yn cael eu cadw i'r drafft a rennir a'u cyhoeddi ar unwaith.",
        warningTitle:
          "Bydd y fersiwn a gyhoeddir yn cynnwys y drafft a rennir presennol",
        warningBody:
          "Mae hyn yn uno eich golygiadau preifat â'r drafft a rennir presennol, gan gynnwys unrhyw newidiadau nad ydyn nhw'n gorgyffwrdd y mae cyd-arweinwyr wedi'u cadw yn y cyfamser, ac yn cyhoeddi'r fersiwn honno ar y wefan gyhoeddus. Bydd y wefan gyhoeddus yn ei dangos ar ôl ei diweddariad nesaf.",
        confirm: "Cadw a chyhoeddi",
        back: "Yn ôl",
        notice: {
          published:
            "Newidiadau wedi'u cadw a'u cyhoeddi. Bydd y wefan gyhoeddus yn eu dangos ar ôl ei diweddariad nesaf.",
          savedNotPublishedTitle:
            "Wedi'i gadw i'r drafft a rennir eisoes — heb ei gyhoeddi",
          savedNotPublishedBody:
            "Roedd cadwad cynharach eisoes wedi ychwanegu eich golygiadau at y drafft a rennir, felly chafodd dim byd ei gyhoeddi.",
          forbidden:
            "Allwch chi ddim cyhoeddi'r map trywydd hwn. Gofynnwch i weinyddwr os oes angen caniatâd i gyhoeddi arnoch.",
          failed: "Doedd dim modd cadw a chyhoeddi eich newidiadau",
          snapshotUnreadable:
            "Doedd dim modd darllen y map trywydd hwn i'w gyhoeddi. Adnewyddwch y dudalen a rhowch gynnig arall arni.",
        },
      },
      postSave: {
        title: "Wedi'i gadw i'r drafft a rennir",
        published:
          "Gall cydweithwyr adolygu'r newidiadau hyn. Mae'r wefan gyhoeddus yn dal i ddangos y fersiwn a gyhoeddwyd ar {{date}}.",
        publishedFallback:
          "Gall cydweithwyr adolygu'r newidiadau hyn. Mae'r wefan gyhoeddus yn dal i ddangos y fersiwn sydd wedi'i chyhoeddi ar hyn o bryd.",
        unpublished:
          "Gall cydweithwyr adolygu'r newidiadau hyn. Dydy'r map trywydd hwn ddim wedi'i gyhoeddi eto.",
        alreadyPublished:
          "Mae'r drafft a rennir yn cyfateb i'r fersiwn ar y wefan gyhoeddus.",
      },
    },
    publication: {
      savedOnBy: "Cadwyd ar <time /> gan {{author}}",
      savedByOnly: "Cadwyd gan {{author}}",
      checkingCurrent:
        "Wrthi'n gwirio pa fersiwn sydd wedi'i chyhoeddi ar hyn o bryd…",
      expired: {
        title: "Mae eich sesiwn wedi dod i ben",
        description:
          "Mewngofnodwch eto mewn tab newydd, yna dewch yn ôl yma. Byddwn yn ailwirio eich mynediad a beth sydd wedi'i gyhoeddi cyn i chi gadarnhau.",
        rechecking: "Wrthi'n ailwirio eich mynediad a'r statws cyhoeddi…",
        rechecked:
          "Mae eich mynediad a'r statws cyhoeddi wedi'u hailwirio. Adolygwch y manylion cyn cadarnhau.",
        recheckFailed:
          "Doedd dim modd ailwirio'r statws cyhoeddi. Rhowch gynnig arall arni cyn cadarnhau.",
      },
      forbiddenEditLost:
        "Allwch chi ddim golygu na chyhoeddi'r map trywydd hwn mwyach. Cafodd unrhyw olygiadau preifat a gadwoch chi ar y gweinydd eu dileu pan ddaeth eich mynediad golygu i ben.",
    },
    publishVersion: {
      title: {
        latest: "Cyhoeddi'r drafft diweddaraf?",
        earlier: "Cyhoeddi fersiwn gynharach?",
        first: "Cyhoeddi <title />?",
      },
      publicItems_zero: "Dim eitemau cyhoeddus",
      publicItems_one: "{{count, number}} eitem gyhoeddus",
      publicItems_two: "{{count, number}} eitem gyhoeddus",
      publicItems_few: "{{count, number}} eitem gyhoeddus",
      publicItems_many: "{{count, number}} eitem gyhoeddus",
      publicItems_other: "{{count, number}} o eitemau cyhoeddus",
      replaces: {
        dated:
          "Ar ei diweddariad nesaf, bydd y wefan gyhoeddus yn disodli'r fersiwn a gadwyd ar {{date}} â'r fersiwn hon.",
        publishedOn:
          "Ar ei diweddariad nesaf, bydd y wefan gyhoeddus yn disodli'r fersiwn a gyhoeddwyd ar {{date}} â'r fersiwn hon.",
        fallback:
          "Ar ei diweddariad nesaf, bydd y wefan gyhoeddus yn disodli'r fersiwn sydd wedi'i chyhoeddi ar hyn o bryd â'r fersiwn hon.",
        first:
          "Ar ei diweddariad nesaf, bydd y wefan gyhoeddus yn dangos y fersiwn hon.",
      },
      unchangedDraft: {
        dated:
          "Mae'r drafft a rennir yn aros yr un fath (fel y'i cadwyd ar {{date}}).",
        plain: "Mae'r drafft a rennir yn aros yr un fath.",
      },
      newerDraftFound:
        "Cafodd fersiwn fwy diweddar o'r drafft a rennir ei chadw ers i chi agor y dudalen hon. Mae cadarnhau yn dal i gyhoeddi'r fersiwn hon a gadwyd, nid y drafft mwy diweddar.",
      noItems: {
        title: "Dim eitemau cyhoeddus",
        description: "Bydd y wefan gyhoeddus yn ei ddangos heb eitemau.",
      },
      privateEdits: {
        checking: "Wrthi'n gwirio a oes gennych chi olygiadau preifat…",
        syncedTitle_zero: "Mae eich golygiadau preifat yn aros yn breifat",
        syncedTitle_one: "Mae eich golygiad preifat yn aros yn breifat",
        syncedTitle_two:
          "Mae eich {{count, number}} olygiad preifat yn aros yn breifat",
        syncedTitle_few:
          "Mae eich {{count, number}} golygiad preifat yn aros yn breifat",
        syncedTitle_many:
          "Mae eich {{count, number}} golygiad preifat yn aros yn breifat",
        syncedTitle_other:
          "Mae eich {{count, number}} o olygiadau preifat yn aros yn breifat",
        syncedTitleServer: "Mae eich golygiadau preifat yn aros yn breifat",
        syncedBody:
          "Mae cyhoeddi yn defnyddio'r fersiwn hon a gadwyd ac ni fydd yn cynnwys eich golygiadau preifat. Mae cadw yn eu hychwanegu at y drafft a rennir presennol fel fersiwn newydd ac all hynny ddim newid y fersiwn hon a gadwyd.",
        unsyncedTitle_zero:
          "Dim ond yn y tab hwn y mae eich golygiadau preifat",
        unsyncedTitle_one: "Dim ond yn y tab hwn y mae eich golygiad preifat",
        unsyncedTitle_two:
          "Dim ond yn y tab hwn y mae eich {{count, number}} olygiad preifat",
        unsyncedTitle_few:
          "Dim ond yn y tab hwn y mae eich {{count, number}} golygiad preifat",
        unsyncedTitle_many:
          "Dim ond yn y tab hwn y mae eich {{count, number}} golygiad preifat",
        unsyncedTitle_other:
          "Dim ond yn y tab hwn y mae eich {{count, number}} o olygiadau preifat",
        unsyncedBody:
          "Mae cyhoeddi yn defnyddio'r fersiwn hon a gadwyd ac ni fydd yn cynnwys eich golygiadau preifat. Ewch yn ôl at y drafft i roi cynnig arall ar eu cadw'n breifat cyn eu hychwanegu at y drafft a rennir — mae cadw yn creu fersiwn newydd o'r drafft a rennir ac all hynny ddim newid y fersiwn hon a gadwyd.",
        returnToDraftSave: "Yn ôl at y drafft i gadw",
        returnToDraftRetry: "Yn ôl at y drafft i roi cynnig arall arni",
        checkFailedTitle: "Doedd dim modd gwirio eich golygiadau preifat",
        checkFailedBody:
          "Mae cyhoeddi yn defnyddio'r fersiwn hon a gadwyd ac ni fydd yn cynnwys unrhyw olygiadau preifat sydd gennych. Gallwch chi roi cynnig arall ar y gwiriad, neu gyhoeddi'r fersiwn hon a gadwyd beth bynnag.",
      },
      conflict: {
        replacedTitle: "Mae rhywun arall wedi newid y fersiwn a gyhoeddwyd",
        replacedBodyDated:
          "Chafodd dim byd ei gyhoeddi. Mae'r wefan gyhoeddus nawr yn dangos y fersiwn a gadwyd ar {{date}}. Adolygwch y manylion diweddaraf cyn cadarnhau eto.",
        replacedBodyFallback:
          "Chafodd dim byd ei gyhoeddi. Gwiriwch y fersiwn a gyhoeddwyd o'r newydd ac adolygwch y manylion diweddaraf cyn cadarnhau eto.",
        unpublishedTitle:
          "Mae rhywun arall wedi dad-gyhoeddi'r map trywydd hwn",
        unpublishedBody:
          "Chafodd dim byd ei gyhoeddi. Gwiriwch gyda'r arweinwyr eraill neu weinyddwr cyn ei gyhoeddi eto, neu cadarnhewch isod i gyhoeddi'r fersiwn hon.",
        alreadyPublishedTitle: "Mae'r fersiwn hon eisoes wedi'i chyhoeddi",
        alreadyPublishedBody:
          "Cyhoeddodd rhywun arall y fersiwn hon tra oeddech chi'n ei hadolygu. Chafodd dim byd newydd ei gyhoeddi.",
      },
      confirm: {
        latest: "Cyhoeddi'r fersiwn",
        earlier: "Cyhoeddi fersiwn gynharach",
        done: "Wedi gorffen",
      },
      notice: {
        publishedDated:
          "Wedi cyhoeddi'r fersiwn a gadwyd ar {{date}}. Bydd y wefan gyhoeddus yn ei dangos ar ôl ei diweddariad nesaf.",
        publishedFallback:
          "Mae'r fersiwn hon wedi'i chyhoeddi. Bydd y wefan gyhoeddus yn ei dangos ar ôl ei diweddariad nesaf.",
        unreadableTitle: "Does dim modd cyhoeddi'r fersiwn hon a gadwyd",
        unreadableBody:
          "Doedd dim modd darllen y fersiwn hon a gadwyd i'w chyhoeddi. Dewiswch fersiwn arall o Hanes.",
        forbiddenPublishOnly:
          "Allwch chi ddim cyhoeddi'r map trywydd hwn mwyach. Gofynnwch i weinyddwr os oes angen caniatâd i gyhoeddi arnoch.",
        forbiddenEditLostWithLocal:
          "Allwch chi ddim golygu na chyhoeddi'r map trywydd hwn mwyach. Cafodd eich golygiadau preifat a oedd wedi'u cadw eu dileu pan ddaeth eich mynediad golygu i ben. Ewch yn ôl at y drafft a rennir i gopïo neu waredu unrhyw olygiadau sy'n weddill yn y tab hwn.",
        failedTitle: "Doedd dim modd cyhoeddi'r fersiwn hon",
      },
    },
    unpublishRoadmap: {
      currentlyPublished: "Wedi'i chyhoeddi ar hyn o bryd",
      publishedOn: "Cyhoeddwyd ar {{date}}",
      raceWarning:
        "Mae dad-gyhoeddi yn tynnu pa bynnag fersiwn sydd wedi'i chyhoeddi pan gyrhaedda eich cais, hyd yn oed os yw arweinydd arall newydd gyhoeddi fersiwn wahanol.",
      keepsVersions:
        "Bydd yn gadael y wefan gyhoeddus ar ôl diweddariad nesaf y wefan. Mae'r drafft a rennir a phob fersiwn a gadwyd yn aros yn y golygydd — dydy e byth yn mynd yn ôl at fersiwn hŷn.",
      keepsPrivateEdits_zero: "Mae eich golygiadau preifat yn aros yn breifat.",
      keepsPrivateEdits_one: "Mae eich golygiad preifat yn aros yn breifat.",
      keepsPrivateEdits_two:
        "Mae eich {{count, number}} olygiad preifat yn aros yn breifat.",
      keepsPrivateEdits_few:
        "Mae eich {{count, number}} golygiad preifat yn aros yn breifat.",
      keepsPrivateEdits_many:
        "Mae eich {{count, number}} golygiad preifat yn aros yn breifat.",
      keepsPrivateEdits_other:
        "Mae eich {{count, number}} o olygiadau preifat yn aros yn breifat.",
      keepsPrivateEditsServer:
        "Mae eich golygiadau preifat yn aros yn breifat.",
      notice: {
        unpublished:
          "Mae <title /> wedi'i ddad-gyhoeddi. Bydd y wefan gyhoeddus yn ei dynnu ar ôl ei diweddariad nesaf. Mae pob fersiwn a gadwyd yn aros yn y golygydd.",
        alreadyUnpublished: "Mae <title /> eisoes wedi'i ddad-gyhoeddi.",
        refreshFailedTitle: "Doedd dim modd gwirio statws cyhoeddi <title />",
        forbiddenPublishOnly:
          "Allwch chi ddim dad-gyhoeddi'r map trywydd hwn mwyach. Gofynnwch i weinyddwr os oes angen caniatâd i gyhoeddi arnoch.",
      },
    },
    privateEdits: {
      cue: "Eich golygiadau preifat",
      count_zero: "Dim golygiadau preifat",
      count_one: "{{count, number}} golygiad preifat",
      count_two: "{{count, number}} olygiad preifat",
      count_few: "{{count, number}} golygiad preifat",
      count_many: "{{count, number}} golygiad preifat",
      count_other: "{{count, number}} o olygiadau preifat",
      discardAction: "Gwaredu golygiadau preifat",
      status: {
        syncing: "Wrthi'n cysoni…",
        saving: "Wrthi'n cadw…",
        discarding: "Wrthi'n gwaredu…",
        savedAt: "Wedi'u cadw'n breifat · {{time}}",
        saved: "Wedi'u cadw'n breifat",
        notSynced: "Heb eu cysoni",
        outOfDate: "Heb fod yn gyfredol",
        tabOnly: "Yn y tab hwn yn unig",
      },
      loadFailed: {
        title: "Doedd dim modd llwytho eich golygiadau preifat",
        description:
          "Gwiriwch eich cysylltiad a rhowch gynnig arall arni cyn gwneud newidiadau. Mae golygu wedi'i oedi nes bod eich golygiadau preifat wedi'u gwirio.",
      },
      orphans: {
        title_zero: "Cafodd {{count, number}} golygiad preifat eu gollwng",
        title_one: "Cafodd {{count, number}} golygiad preifat ei ollwng",
        title_two: "Cafodd {{count, number}} olygiad preifat eu gollwng",
        title_few: "Cafodd {{count, number}} golygiad preifat eu gollwng",
        title_many: "Cafodd {{count, number}} golygiad preifat eu gollwng",
        title_other: "Cafodd {{count, number}} o olygiadau preifat eu gollwng",
        description_zero:
          "Cafodd eitemau y gwnaethoch chi eu golygu eu tynnu o'r map trywydd hwn tra oeddech chi i ffwrdd, felly doedd dim modd cymhwyso'r golygiadau preifat hynny mwyach.",
        description_one:
          "Cafodd eitem y gwnaethoch chi ei golygu ei thynnu o'r map trywydd hwn tra oeddech chi i ffwrdd, felly doedd dim modd cymhwyso'r golygiad preifat hwnnw mwyach.",
        description_two:
          "Cafodd eitemau y gwnaethoch chi eu golygu eu tynnu o'r map trywydd hwn tra oeddech chi i ffwrdd, felly doedd dim modd cymhwyso'r golygiadau preifat hynny mwyach.",
        description_few:
          "Cafodd eitemau y gwnaethoch chi eu golygu eu tynnu o'r map trywydd hwn tra oeddech chi i ffwrdd, felly doedd dim modd cymhwyso'r golygiadau preifat hynny mwyach.",
        description_many:
          "Cafodd eitemau y gwnaethoch chi eu golygu eu tynnu o'r map trywydd hwn tra oeddech chi i ffwrdd, felly doedd dim modd cymhwyso'r golygiadau preifat hynny mwyach.",
        description_other:
          "Cafodd eitemau y gwnaethoch chi eu golygu eu tynnu o'r map trywydd hwn tra oeddech chi i ffwrdd, felly doedd dim modd cymhwyso'r golygiadau preifat hynny mwyach.",
      },
      syncFailed: {
        title: "Doedd dim modd cysoni eich golygiadau preifat",
        description_zero: "Does dim golygiadau yn y tab hwn heb eu cysoni.",
        description_one:
          "Dydy {{count, number}} golygiad yn y tab hwn ddim wedi'i gysoni eto. Mae eich gwaith yn aros yma nes i chi roi cynnig arall arni.",
        description_two:
          "Dydy {{count, number}} olygiad yn y tab hwn ddim wedi'u cysoni eto. Mae eich gwaith yn aros yma nes i chi roi cynnig arall arni.",
        description_few:
          "Dydy {{count, number}} golygiad yn y tab hwn ddim wedi'u cysoni eto. Mae eich gwaith yn aros yma nes i chi roi cynnig arall arni.",
        description_many:
          "Dydy {{count, number}} golygiad yn y tab hwn ddim wedi'u cysoni eto. Mae eich gwaith yn aros yma nes i chi roi cynnig arall arni.",
        description_other:
          "Dydy {{count, number}} o olygiadau yn y tab hwn ddim wedi'u cysoni eto. Mae eich gwaith yn aros yma nes i chi roi cynnig arall arni.",
        descriptionFallback:
          "Doedd dim modd cysoni eich newid preifat diweddaraf. Rhowch gynnig arall arni pan fydd eich cysylltiad yn ôl.",
      },
      syncInvalid: {
        title: "Doedd dim modd cadw eich golygiad preifat diweddaraf",
        description:
          "Dadwnewch neu byrhewch eich newid diwethaf, neu gwaredwch eich golygiadau preifat i ddechrau eto.",
      },
      staleConflict: {
        title: "Fe wnaethoch chi newid eich golygiadau preifat mewn tab arall",
        newerScratch_zero:
          "Cafodd golygiadau preifat mwy diweddar eu cadw mewn tab neu ddyfais arall. Llwythwch y fersiwn diweddaraf i barhau.",
        newerScratch_one:
          "Cafodd golygiadau preifat mwy diweddar eu cadw mewn tab neu ddyfais arall. Llwythwch y fersiwn diweddaraf i barhau — bydd {{count, number}} golygiad heb ei gysoni yn y tab hwn yn cael ei ddisodli.",
        newerScratch_two:
          "Cafodd golygiadau preifat mwy diweddar eu cadw mewn tab neu ddyfais arall. Llwythwch y fersiwn diweddaraf i barhau — bydd {{count, number}} olygiad heb eu cysoni yn y tab hwn yn cael eu disodli.",
        newerScratch_few:
          "Cafodd golygiadau preifat mwy diweddar eu cadw mewn tab neu ddyfais arall. Llwythwch y fersiwn diweddaraf i barhau — bydd {{count, number}} golygiad heb eu cysoni yn y tab hwn yn cael eu disodli.",
        newerScratch_many:
          "Cafodd golygiadau preifat mwy diweddar eu cadw mewn tab neu ddyfais arall. Llwythwch y fersiwn diweddaraf i barhau — bydd {{count, number}} golygiad heb eu cysoni yn y tab hwn yn cael eu disodli.",
        newerScratch_other:
          "Cafodd golygiadau preifat mwy diweddar eu cadw mewn tab neu ddyfais arall. Llwythwch y fersiwn diweddaraf i barhau — bydd {{count, number}} o olygiadau heb eu cysoni yn y tab hwn yn cael eu disodli.",
        newerScratchNone:
          "Cafodd golygiadau preifat mwy diweddar eu cadw mewn tab neu ddyfais arall. Llwythwch y fersiwn diweddaraf i barhau.",
        absent_zero:
          "Cafodd eich golygiadau preifat eu cadw neu eu gwaredu mewn tab neu ddyfais arall. Llwythwch y fersiwn diweddaraf i barhau.",
        absent_one:
          "Cafodd eich golygiadau preifat eu cadw neu eu gwaredu mewn tab neu ddyfais arall. Llwythwch y fersiwn diweddaraf i barhau — bydd {{count, number}} golygiad heb ei gysoni yn y tab hwn yn cael ei glirio.",
        absent_two:
          "Cafodd eich golygiadau preifat eu cadw neu eu gwaredu mewn tab neu ddyfais arall. Llwythwch y fersiwn diweddaraf i barhau — bydd {{count, number}} olygiad heb eu cysoni yn y tab hwn yn cael eu clirio.",
        absent_few:
          "Cafodd eich golygiadau preifat eu cadw neu eu gwaredu mewn tab neu ddyfais arall. Llwythwch y fersiwn diweddaraf i barhau — bydd {{count, number}} golygiad heb eu cysoni yn y tab hwn yn cael eu clirio.",
        absent_many:
          "Cafodd eich golygiadau preifat eu cadw neu eu gwaredu mewn tab neu ddyfais arall. Llwythwch y fersiwn diweddaraf i barhau — bydd {{count, number}} golygiad heb eu cysoni yn y tab hwn yn cael eu clirio.",
        absent_other:
          "Cafodd eich golygiadau preifat eu cadw neu eu gwaredu mewn tab neu ddyfais arall. Llwythwch y fersiwn diweddaraf i barhau — bydd {{count, number}} o olygiadau heb eu cysoni yn y tab hwn yn cael eu clirio.",
        absentNone:
          "Cafodd eich golygiadau preifat eu cadw neu eu gwaredu mewn tab neu ddyfais arall. Llwythwch y fersiwn diweddaraf i barhau.",
        checkFailed_zero:
          "Newidiodd eich golygiadau preifat mewn tab neu ddyfais arall, a doedd dim modd i ni wirio beth sydd wedi'i gadw nawr. Llwythwch y fersiwn diweddaraf i barhau.",
        checkFailed_one:
          "Newidiodd eich golygiadau preifat mewn tab neu ddyfais arall, a doedd dim modd i ni wirio beth sydd wedi'i gadw nawr. Llwythwch y fersiwn diweddaraf i barhau — gall {{count, number}} golygiad heb ei gysoni yn y tab hwn gael ei ddisodli.",
        checkFailed_two:
          "Newidiodd eich golygiadau preifat mewn tab neu ddyfais arall, a doedd dim modd i ni wirio beth sydd wedi'i gadw nawr. Llwythwch y fersiwn diweddaraf i barhau — gall {{count, number}} olygiad heb eu cysoni yn y tab hwn gael eu disodli.",
        checkFailed_few:
          "Newidiodd eich golygiadau preifat mewn tab neu ddyfais arall, a doedd dim modd i ni wirio beth sydd wedi'i gadw nawr. Llwythwch y fersiwn diweddaraf i barhau — gall {{count, number}} golygiad heb eu cysoni yn y tab hwn gael eu disodli.",
        checkFailed_many:
          "Newidiodd eich golygiadau preifat mewn tab neu ddyfais arall, a doedd dim modd i ni wirio beth sydd wedi'i gadw nawr. Llwythwch y fersiwn diweddaraf i barhau — gall {{count, number}} golygiad heb eu cysoni yn y tab hwn gael eu disodli.",
        checkFailed_other:
          "Newidiodd eich golygiadau preifat mewn tab neu ddyfais arall, a doedd dim modd i ni wirio beth sydd wedi'i gadw nawr. Llwythwch y fersiwn diweddaraf i barhau — gall {{count, number}} o olygiadau heb eu cysoni yn y tab hwn gael eu disodli.",
        checkFailedNone:
          "Newidiodd eich golygiadau preifat mewn tab neu ddyfais arall, a doedd dim modd i ni wirio beth sydd wedi'i gadw nawr. Llwythwch y fersiwn diweddaraf i barhau.",
        loadLatest: "Llwytho'r diweddaraf",
      },
      forbidden: {
        title: "Allwch chi ddim golygu'r map trywydd hwn mwyach",
        description:
          "Cafodd eich golygiadau preifat a oedd wedi'u cadw eu dileu pan ddaeth eich mynediad golygu i ben. Copïwch unrhyw beth sydd ei angen arnoch o'r tab hwn cyn eu gwaredu, a gofynnwch i arweinydd penodedig neu weinyddwr am fynediad.",
        descriptionCleared:
          "Mae eich mynediad golygu i'r map trywydd hwn wedi dod i ben, a chafodd eich golygiadau preifat a oedd wedi'u cadw eu dileu. Gofynnwch i arweinydd penodedig neu weinyddwr am fynediad.",
      },
      unreadable: {
        title:
          "Doedd dim modd i ni ddarllen eich golygiadau preifat a oedd wedi'u cadw",
        description:
          "Mae eich golygiadau preifat a oedd wedi'u cadw ar gyfer y map trywydd hwn mewn fformat na all y golygydd hwn ei ddarllen. Gwaredwch nhw i ddechrau golygu eto, neu adnewyddwch os gwnaethoch eu clirio mewn tab arall.",
        discardFailed:
          "Doedd dim modd i ni waredu'r golygiadau preifat hynny ar hyn o bryd. Gwiriwch eich cysylltiad a rhowch gynnig arall arni.",
        discard: "Gwaredu golygiadau preifat",
      },
      notFound: {
        title: "Dydy'r map trywydd hwn ddim ar gael mwyach",
        description:
          "Efallai ei fod wedi'i ymddeol neu ei dynnu. Does dim modd cadw eich golygiadau preifat yma.",
      },
      discard: {
        title: "Gwaredu eich golygiadau preifat?",
        description:
          "Bydd eich golygiadau preifat i'r map trywydd hwn yn cael eu dileu'n barhaol o'r tab hwn ac o'ch cyfrif. Does dim modd dadwneud hyn.",
        confirm: "Gwaredu golygiadau preifat",
        tabOnlyTitle: "Gwaredu golygiadau o'r tab hwn?",
        tabOnlyDescription:
          "Cafodd eich golygiadau preifat a oedd wedi'u cadw eu dileu eisoes pan ddaeth eich mynediad golygu i ben. Mae gwaredu yn tynnu'r golygiadau sy'n weddill o'r tab hwn. Does dim modd dadwneud hyn.",
        tabOnlyConfirm: "Gwaredu golygiadau",
        unreadableTitle: "Gwaredu golygiadau preifat annarllenadwy?",
        unreadableDescription:
          "Mae hyn yn dileu'n barhaol y golygiadau preifat annarllenadwy a gadwyd ar gyfer y map trywydd hwn fel y gallwch chi ddechrau golygu eto. Does dim modd dadwneud hyn.",
        unreadableConfirm: "Gwaredu golygiadau preifat",
      },
      holdReason: {
        loading:
          "Wrthi'n llwytho eich golygiadau preifat… Gallwch chi gadarnhau unwaith y byddan nhw wedi gorffen llwytho.",
        loadFailed:
          "Doedd dim modd llwytho eich golygiadau preifat. Caewch y deialog hon a rhowch gynnig arall arni cyn gwneud newidiadau.",
        staleConflict:
          "Newidiodd eich golygiadau preifat mewn tab arall. Caewch y deialog hon a dewiswch Llwytho'r diweddaraf i barhau.",
        unreadable:
          "Doedd dim modd darllen eich golygiadau preifat a oedd wedi'u cadw. Caewch y deialog hon a'u gwaredu i barhau i olygu.",
      },
      announcements: {
        discarded: "Golygiadau preifat wedi'u gwaredu.",
        discardedTabOnly: "Golygiadau wedi'u gwaredu o'r tab hwn.",
        alreadySaved: "Roedd eich golygiadau preifat wedi'u cadw eisoes.",
        synced: "Golygiadau preifat wedi'u cysoni.",
        loadedLatest: "Wedi llwytho'r golygiadau preifat diweddaraf.",
      },
    },
    writeFailure: {
      action: {
        lists: "newid mapiau trywydd",
        publish: "newid y map trywydd hwn",
        families: "newid teuluoedd",
        categories: "newid categorïau",
        organisations: "newid sefydliadau",
        add: "ychwanegu mapiau trywydd",
        leads: "newid arweinwyr y map trywydd hwn",
      },
      unauthenticated:
        "Mae eich sesiwn wedi dod i ben. Ailgysylltwch, yna rhowch gynnig arall arni.",
      forbidden:
        "Does gan y cyfrif Google hwn ddim hawl i {{action}}. Gofynnwch i berchennog y daenlen am fynediad golygu.",
      protected:
        "Mae rhan o'r daenlen wedi'i diogelu, felly newidiwyd dim byd. Gofynnwch i'w pherchennog adael i'r cyfrif hwn ei golygu.",
      "not-found":
        "Doedd dim modd dod o hyd i'r daenlen. Gwiriwch ei bod yn dal i fodoli.",
      "rate-limited":
        "Mae gormod o geisiadau ar hyn o bryd. Arhoswch funud a rhowch gynnig arall arni.",
      network:
        "Methu cysylltu. Gwiriwch eich cysylltiad â'r rhyngrwyd a rhowch gynnig arall arni.",
      "invalid-response": "Roedd yr ateb mewn fformat annisgwyl.",
      "invalid-data":
        "Dydy'r rhestr teuluoedd ddim yn y fformat disgwyliedig yn y daenlen. Gofynnwch i berchennog y daenlen ei gwirio.",
      "not-implemented": "Does dim modd newid hyn yma eto.",
      unknown: "Aeth rhywbeth o'i le. Rhowch gynnig arall arni.",
      publish: {
        "not-found": "Dydy'r map trywydd hwn ddim wedi'i restru mwyach.",
        "invalid-data":
          "Dydy'r map trywydd hwn ddim yn y fformat disgwyliedig yn y daenlen. Gofynnwch i berchennog y daenlen ei wirio.",
      },
      add: {
        unauthenticated:
          "Daeth eich sesiwn i ben cyn iddo gael ei ychwanegu. Rhowch gynnig arall arni.",
        "invalid-data":
          "Mae'r templed ar gyfer mapiau trywydd newydd ar goll neu ddim yn y fformat disgwyliedig yn y daenlen. Gofynnwch i berchennog y daenlen ei wirio.",
      },
    },
    writeFailureApi: {
      publishForbidden:
        "Allwch chi ddim newid y map trywydd hwn bellach. Gofynnwch i arweinydd penodedig neu weinyddwr am fynediad.",
      forbidden:
        "Dydy eich rôl ddim yn caniatáu i chi {{action}}. Gofynnwch i weinyddwr am fynediad.",
      protected:
        "Mae rhan o hyn wedi'i diogelu, felly newidiwyd dim byd. Gofynnwch i weinyddwr adael i chi ei newid.",
      "not-found":
        "Efallai fod yr hyn roeddech chi'n gweithio arno wedi'i ddileu, neu fod eich mynediad wedi dod i ben, felly newidiwyd dim byd. Gofynnwch i weinyddwr wirio.",
      "invalid-data":
        "Doedd yr ateb ddim yn y fformat disgwyliedig, felly newidiwyd dim byd. Rhowch gynnig arall arni yn nes ymlaen.",
    },
    families: {
      title: "Teuluoedd, categorïau a sefydliadau",
      description:
        "Y teuluoedd cynnyrch a'r categorïau sy'n grwpio eich mapiau trywydd, a'r sefydliadau y gall eich eitemau fod ar eu cyfer.",
      connectPrompt:
        "Cysylltwch â Google i weld y teuluoedd, y categorïau a'r sefydliadau.",
      connectPromptApi:
        "Mewngofnodwch eto i weld y teuluoedd, y categorïau a'r sefydliadau.",
      loading: "Wrthi'n llwytho teuluoedd, categorïau a sefydliadau…",
      loadFailed:
        "Doedd dim modd llwytho'r teuluoedd, y categorïau a'r sefydliadau",
      refreshFailed:
        "Doedd dim modd adnewyddu'r teuluoedd, y categorïau a'r sefydliadau",
      heading: "Teuluoedd",
      readOnly: "Dim ond gweinyddwyr sy'n gallu ychwanegu neu newid teuluoedd.",
      noRoadmaps: "Dim mapiau trywydd",
      add: "Ychwanegu teulu",
      unavailable: {
        title: "Does dim modd newid teuluoedd ar hyn o bryd",
        description:
          "Mae tab Families y daenlen ar goll neu ddim yn y fformat disgwyliedig. Gofynnwch i berchennog y daenlen ei wirio.",
      },
      form: {
        name: "Enw (Saesneg)",
        colour: "Lliw",
        noColour: "Dim lliw wedi'i ddewis",
        customColour: "Lliw personol {{colour}}",
        colourUse: {
          same: "Defnyddir gan: <names/>",
          similar: "Tebyg i: <names/>",
        },
        palette: {
          dhcw: "Lliwiau IGDC",
          more: "Rhagor o liwiau",
        },
        colours: {
          dhcwNavy: "Glas tywyll IGDC",
          dhcwBlue: "Glas IGDC",
          nhsBlue: "Glas y GIG",
          brightBlue: "Glas llachar",
          slate: "Llechen",
          grey: "Llwyd",
          violet: "Fioled",
          plum: "Eirinen",
          darkRed: "Coch tywyll",
          red: "Coch",
          bronze: "Efydd",
          gold: "Aur",
          amber: "Ambr",
          green: "Gwyrdd",
          darkGreen: "Gwyrdd tywyll",
          darkTeal: "Gwyrddlas tywyll",
          clay: "Clai",
          rust: "Rhwd",
          olive: "Olewydd",
          moss: "Mwsogl",
          teal: "Gwyrddlas",
          petrol: "Glas petrol",
          purple: "Porffor",
          mulberry: "Morwydden",
          coral: "Cwrel",
          orange: "Oren",
          lime: "Leim",
          leafGreen: "Gwyrdd deilen",
          turquoise: "Twrcwois",
          cyan: "Cyan",
          amethyst: "Amethyst",
          pink: "Pinc",
          salmon: "Eog",
          sand: "Tywod",
          straw: "Gwellt",
          paleGreen: "Gwyrdd golau",
          aqua: "Acwa",
          sky: "Glas awyr",
          lilac: "Lelog",
          rose: "Rhosyn",
        },
        dotMeans:
          "Mae teulu arall yn defnyddio'r lliw hwn neu un tebyg. Dewiswch y lliw i weld pa deulu.",
        useCustomColour: "Defnyddio lliw personol",
        hexColour: "Lliw hecs",
        hexColourHint: "Er enghraifft, #00796b",
        add: "Ychwanegu'r teulu",
        errors: {
          taken: "Mae gan deulu arall yr enw hwn",
          "not-chosen": "Dewiswch liw",
          invalid: "Rhowch liw fel #00796b",
        },
      },
      confirm: {
        roadmaps_zero: "Does ganddo ddim mapiau trywydd nawr.",
        roadmaps_one: "Mae hyn yn newid {{count, number}} map trywydd.",
        roadmaps_two: "Mae hyn yn newid y ddau fap trywydd.",
        roadmaps_few: "Mae hyn yn newid y {{count, number}} map trywydd.",
        roadmaps_many: "Mae hyn yn newid y {{count, number}} map trywydd.",
        roadmaps_other:
          "Mae hyn yn newid pob un o'r {{count, number}} map trywydd.",
        notPublic:
          "Does dim un ohonyn nhw wedi'i gyhoeddi, felly fydd dim byd yn gyhoeddus.",
        notPublicApi:
          "Does dim fersiwn a gyhoeddwyd yn defnyddio'r teulu hwn, felly fydd y wefan gyhoeddus ddim yn newid.",
        membersChanged:
          "Mae'r mapiau trywydd yn y teulu hwn wedi newid. Gwiriwch nhw eto.",
        action: "Newid y teulu",
      },
      refused: { title: "Mae rhywun arall wedi newid y teulu hwn" },
      notice: {
        gone: "Dydy'r teulu hwn ddim wedi'i restru mwyach, felly chafodd eich newid mo'i gadw.",
        failed: {
          add: "Doedd dim modd ychwanegu'r teulu",
          change: "Doedd dim modd newid y teulu",
        },
        limitReached: {
          title:
            "Mae eich sefydliad wedi cyrraedd ei derfyn teuluoedd cynnyrch",
          description:
            "Chafodd y teulu mo'i ychwanegu. Os oes angen rhagor o deuluoedd cynnyrch ar eich sefydliad, cysylltwch â thîm cymorth Iechyd a Gofal Digidol Cymru.",
        },
      },
      categories: {
        heading: "Categorïau",
        description: "Does dim modd newid categorïau yma eto.",
        readOnly:
          "Dim ond gweinyddwyr sy'n gallu ychwanegu, newid neu ymddeol categorïau.",
        none: "Does dim categorïau wedi'u rhestru.",
        columns: { category: "Categori" },
        add: "Ychwanegu categori",
        submit: "Ychwanegu'r categori",
        taken: "Mae'r enw hwn eisoes yn cael ei ddefnyddio. Dewiswch un arall.",
        takenByRetired: {
          add: "Mae categori wedi'i ymddeol eisoes yn defnyddio'r enw hwn. Gallwch ei adfer o dan Wedi'u hymddeol, neu ddewis enw arall.",
          change:
            "Mae categori wedi'i ymddeol eisoes yn defnyddio'r enw hwn. Dewiswch enw arall.",
        },
        notPublic:
          "Does dim fersiwn a gyhoeddwyd yn defnyddio'r categori hwn, felly fydd y wefan gyhoeddus ddim yn newid.",
        confirm: "Newid y categori",
        retire: {
          description:
            "Bydd mapiau trywydd sydd eisoes yn defnyddio'r categori hwn yn ei gadw, gan gynnwys ar y wefan gyhoeddus. Fydd dim modd ei ddewis ar gyfer unrhyw rai eraill.",
          unused: "Does dim mapiau trywydd yn defnyddio'r categori hwn.",
          reserved:
            "Bydd ei enw'n dal wedi'i gadw, felly fydd dim categori arall yn gallu ei ddefnyddio. Gallwch ei adfer unrhyw bryd.",
          confirm: "Ymddeol y categori",
        },
        reinstate: {
          description: "Bydd modd ei ddewis ar gyfer mapiau trywydd eto.",
          confirm: "Adfer y categori",
        },
        retiredNote:
          "Mae categorïau wedi'u hymddeol yn aros ar y mapiau trywydd sydd eisoes yn eu defnyddio, ond does dim modd eu dewis ar gyfer unrhyw rai eraill.",
        refused: "Mae rhywun arall wedi newid y categori hwn",
        gone: "Dydy'r categori hwn ddim wedi'i restru mwyach, felly chafodd eich newid mo'i gadw.",
        failed: {
          add: "Doedd dim modd ychwanegu'r categori",
          change: "Doedd dim modd newid y categori",
          retire: "Doedd dim modd ymddeol y categori",
          reinstate: "Doedd dim modd adfer y categori",
          usage: "Doedd dim modd gwirio beth sy'n defnyddio'r categori hwn",
        },
        limitReached: {
          title: "Mae eich sefydliad wedi cyrraedd ei derfyn categorïau",
          description:
            "Chafodd y categori mo'i ychwanegu. Mae categorïau wedi'u hymddeol hefyd yn cyfrif tuag at y terfyn. Os oes angen rhagor o gategorïau ar eich sefydliad, cysylltwch â thîm cymorth Iechyd a Gofal Digidol Cymru.",
        },
      },
      organisations: {
        heading: "Sefydliadau",
        description: "Does dim modd newid sefydliadau yma eto.",
        readOnly:
          "Dim ond gweinyddwyr sy'n gallu ychwanegu, newid neu ymddeol sefydliadau.",
        none: "Does dim sefydliadau wedi'u rhestru.",
        columns: {
          name: "Enw llawn",
          shortName: "Enw byr",
          abbreviation: "Talfyriad",
        },
        national: "Cenedlaethol",
        noAbbreviation: "Dim",
        add: "Ychwanegu sefydliad",
        submit: "Ychwanegu'r sefydliad",
        form: {
          abbreviation: "Talfyriad (dewisol)",
          national: "Sefydliad cenedlaethol",
          nationalHint:
            "Mae'n cael ei restru'n gyntaf yma, ac o dan “Cymru gyfan” yn hidlydd y wefan gyhoeddus oni bai bod y wefan eisoes yn rhoi grŵp arall iddo.",
          shortNameShared:
            "Mae sefydliad arall yn defnyddio'r enw byr hwn. Dim ond yr enw byr sydd ar gardiau eitemau.",
        },
        errors: {
          nameBlank: "Rhowch enw llawn",
          shortNameBlank: "Rhowch enw byr",
          "invisible-character":
            "Mae nod cudd yma. Cliriwch y testun a'i deipio eto.",
          "needs-english":
            "Rhowch dalfyriad Saesneg hefyd, neu cliriwch yr un Cymraeg",
          nameTaken:
            "Mae'r enw hwn eisoes yn cael ei ddefnyddio. Dewiswch un arall.",
          abbreviationTaken:
            "Mae'r talfyriad hwn eisoes yn cael ei ddefnyddio. Dewiswch un arall.",
          nameTakenByRetired: {
            add: "Mae sefydliad wedi'i ymddeol eisoes yn defnyddio'r enw hwn. Gallwch ei adfer o dan Wedi'u hymddeol, neu ddewis enw arall.",
            change:
              "Mae sefydliad wedi'i ymddeol eisoes yn defnyddio'r enw hwn. Dewiswch enw arall.",
          },
          abbreviationTakenByRetired: {
            add: "Mae sefydliad wedi'i ymddeol eisoes yn defnyddio'r talfyriad hwn. Gallwch ei adfer o dan Wedi'u hymddeol, neu ddewis talfyriad arall.",
            change:
              "Mae sefydliad wedi'i ymddeol eisoes yn defnyddio'r talfyriad hwn. Dewiswch dalfyriad arall.",
          },
        },
        preview: {
          title: "Rhagolwg",
          empty: "Rhowch enw byr Saesneg i weld sut y bydd yn ymddangos.",
          fallback: "Yn defnyddio'r Saesneg lle nad oes Cymraeg",
          note: "Fel hyn y bydd yn ymddangos wrth ddewis sefydliadau eitem. Dim ond yr enw byr sydd ar gardiau eitemau.",
        },
        nationalYes: "Ydy",
        nationalNo: "Nac ydy",
        notPublic:
          "Does dim fersiwn a gyhoeddwyd yn defnyddio'r sefydliad hwn, felly fydd y wefan gyhoeddus ddim yn newid.",
        confirm: "Newid y sefydliad",
        retire: {
          description:
            "Bydd eitemau sydd eisoes yn defnyddio'r sefydliad hwn yn ei gadw, gan gynnwys ar y wefan gyhoeddus. Fydd dim modd ei ddewis ar gyfer unrhyw rai eraill.",
          unused: "Does dim eitemau yn defnyddio'r sefydliad hwn.",
          reserved:
            "Bydd ei enw llawn ac unrhyw dalfyriad yn dal wedi'u cadw, felly fydd dim sefydliad arall yn gallu eu defnyddio. Gallwch ei adfer unrhyw bryd.",
          confirm: "Ymddeol y sefydliad",
        },
        reinstate: {
          description: "Bydd modd ei ddewis ar gyfer eitemau eto.",
          confirm: "Adfer y sefydliad",
        },
        retiredNote:
          "Mae sefydliadau wedi'u hymddeol yn aros ar yr eitemau sydd eisoes yn eu defnyddio, ond does dim modd eu dewis ar gyfer unrhyw rai eraill.",
        refused: "Mae rhywun arall wedi newid y sefydliad hwn",
        gone: "Dydy'r sefydliad hwn ddim wedi'i restru mwyach, felly chafodd eich newid mo'i gadw.",
        failed: {
          add: "Doedd dim modd ychwanegu'r sefydliad",
          change: "Doedd dim modd newid y sefydliad",
          retire: "Doedd dim modd ymddeol y sefydliad",
          reinstate: "Doedd dim modd adfer y sefydliad",
          usage: "Doedd dim modd gwirio beth sy'n defnyddio'r sefydliad hwn",
        },
        limitReached: {
          title: "Mae'r rhestr sefydliadau yn llawn",
          description:
            "Chafodd y sefydliad mo'i ychwanegu. Mae sefydliadau wedi'u hymddeol hefyd yn cyfrif tuag at y terfyn. Os oes angen rhagor o sefydliadau yn y rhestr, cysylltwch â thîm cymorth Iechyd a Gofal Digidol Cymru.",
        },
      },
    },
    hold: {
      title: {
        landed: {
          publish: "Cafodd eich newidiadau eu cyhoeddi",
          save: "Cafodd eich newidiadau eu cadw",
          draft: "Cafodd eich newidiadau eu cadw i'r drafft a rennir",
          published: "Cafodd y map trywydd hwn ei gyhoeddi",
          unpublished: "Cafodd y map trywydd hwn ei ddad-gyhoeddi",
          added: "Cafodd y map trywydd ei ychwanegu",
          family: "Cafodd y teulu ei gadw",
          category: "Cafodd y categori ei gadw",
          organisation: "Cafodd y sefydliad ei gadw",
          matched:
            "Mae'r map trywydd bellach yn cyfateb i'w deulu a'i gategori",
        },
        lost: {
          publish: "Efallai bod eich newidiadau wedi'u cyhoeddi",
          save: "Efallai bod eich newidiadau wedi'u cadw",
          draft: "Efallai bod eich newidiadau wedi'u cadw i'r drafft a rennir",
          published: "Efallai bod y map trywydd hwn wedi'i gyhoeddi",
          unpublished: "Efallai bod y map trywydd hwn wedi'i ddad-gyhoeddi",
          added: "Efallai bod y map trywydd wedi'i ychwanegu",
          family: "Efallai bod y teulu wedi'i gadw",
          category: "Efallai bod y categori wedi'i gadw",
          organisation: "Efallai bod y sefydliad wedi'i gadw",
          matched:
            "Efallai bod y map trywydd bellach yn cyfateb i'w deulu a'i gategori",
        },
      },
      description: {
        landed:
          "Doedd dim modd diweddaru'r dudalen hon i ddangos hyn. Adnewyddwch cyn bwrw ymlaen.",
        lost: "Cafodd yr ateb ei golli. Adnewyddwch i wirio cyn bwrw ymlaen.",
      },
      reconnect: "Ailgysylltwch i adnewyddu eich mapiau trywydd.",
      signInAgain: "Mewngofnodwch eto i adnewyddu eich mapiau trywydd.",
    },
    disconnect: {
      title: "Cadw eich newidiadau?",
      description_zero:
        "Rydych chi wedi newid {{count, number}} map trywydd heb eu cyhoeddi na'u cadw. Cadwch y newidiadau yn y tab hwn ar gyfer pan fyddwch chi'n cysylltu eto, neu gwaredwch nhw.",
      description_one:
        "Rydych chi wedi newid {{count, number}} map trywydd heb ei gyhoeddi na'i gadw. Cadwch y newidiadau yn y tab hwn ar gyfer pan fyddwch chi'n cysylltu eto, neu gwaredwch nhw.",
      description_two:
        "Rydych chi wedi newid {{count, number}} fap trywydd heb eu cyhoeddi na'u cadw. Cadwch y newidiadau yn y tab hwn ar gyfer pan fyddwch chi'n cysylltu eto, neu gwaredwch nhw.",
      description_few:
        "Rydych chi wedi newid {{count, number}} map trywydd heb eu cyhoeddi na'u cadw. Cadwch y newidiadau yn y tab hwn ar gyfer pan fyddwch chi'n cysylltu eto, neu gwaredwch nhw.",
      description_many:
        "Rydych chi wedi newid {{count, number}} map trywydd heb eu cyhoeddi na'u cadw. Cadwch y newidiadau yn y tab hwn ar gyfer pan fyddwch chi'n cysylltu eto, neu gwaredwch nhw.",
      description_other:
        "Rydych chi wedi newid {{count, number}} o fapiau trywydd heb eu cyhoeddi na'u cadw. Cadwch y newidiadau yn y tab hwn ar gyfer pan fyddwch chi'n cysylltu eto, neu gwaredwch nhw.",
      keep: "Cadw'r newidiadau a datgysylltu",
      discard: "Gwaredu'r newidiadau a datgysylltu",
    },
    waiting: {
      title_zero: "Dim newidiadau'n aros",
      title_one: "Mae newidiadau i {{count, number}} map trywydd yn aros",
      title_two: "Mae newidiadau i {{count, number}} fap trywydd yn aros",
      title_few: "Mae newidiadau i {{count, number}} map trywydd yn aros",
      title_many: "Mae newidiadau i {{count, number}} map trywydd yn aros",
      title_other:
        "Mae newidiadau i {{count, number}} o fapiau trywydd yn aros",
      description:
        "Cysylltwch â Google i'w cyhoeddi neu eu cadw. Bydd cau neu ail-lwytho'r tab hwn yn eu colli.",
    },
  },
  search: {
    title: "Chwilio",
    label: "Chwilio mapiau trywydd, eitemau a phobl",
    clear: "Clirio'r chwiliad",
    hint: "Dewch o hyd i fapiau trywydd ac eitemau yn ôl y geiriau ynddyn nhw, a phobl yn ôl enw, yn Gymraeg neu'n Saesneg. Gallwch hefyd ddefnyddio'r hidlyddion ar eu pen eu hunain.",
    notKept:
      "Os gwnaethoch chi ddilyn dolen i chwiliad, agorwch hi eto. Doedd eich porwr ddim yn gallu cadw'r chwiliad tra oeddech chi'n mewngofnodi.",
    count_zero: "Dim canlyniadau",
    count_one: "{{count, number}} canlyniad",
    count_two: "{{count, number}} ganlyniad",
    count_few: "{{count, number}} chanlyniad",
    count_many: "{{count, number}} chanlyniad",
    count_other: "{{count, number}} o ganlyniadau",
    found_zero: "Dim canlyniadau ar gyfer “{{query}}”.",
    found_one: "{{count, number}} canlyniad ar gyfer “{{query}}”.",
    found_two: "{{count, number}} ganlyniad ar gyfer “{{query}}”.",
    found_few: "{{count, number}} chanlyniad ar gyfer “{{query}}”.",
    found_many: "{{count, number}} chanlyniad ar gyfer “{{query}}”.",
    found_other: "{{count, number}} o ganlyniadau ar gyfer “{{query}}”.",
    roadmaps: "Mapiau trywydd",
    items: "Eitemau",
    people: "Pobl",
    counted: "{{name}} ({{total, number}})",
    loading: {
      roadmaps: "Wrthi'n llwytho mapiau trywydd…",
      items: "Wrthi'n llwytho eitemau…",
      people: "Wrthi'n llwytho pobl…",
      leads: "Wrthi'n llwytho arweinwyr penodedig…",
      filters: "Wrthi'n llwytho hidlyddion…",
    },
    more: "Dangos {{count, number}} arall",
    missing: {
      title: "Doedd dim modd llwytho popeth",
      description:
        "Efallai bod rhai canlyniadau ar goll neu heb eu diweddaru. Chwiliwch eto i lwytho:",
      said: "Efallai bod rhai canlyniadau ar goll.",
    },
    none: {
      title: "Does dim yn cyfateb i “{{query}}”",
      searched:
        "Fe wnaethon ni chwilio yn enwau a manylion mapiau trywydd, yn nheitlau, testun a thagiau eu heitemau, ac yn enwau pobl.",
      nearest: "Ai <offer>{{word}}</offer> oeddech chi'n ei feddwl?",
    },
    field: "{{name}}:",
    box: {
      list: "Awgrymiadau chwilio",
      shortcut: { apple: "⌘K", other: "Ctrl+K" },
      recent: "Chwiliadau diweddar",
      assigned: "Mapiau trywydd a neilltuwyd i chi",
      pages: "Mynd i",
      seeAll: "Gweld pob canlyniad",
      seeAllCounted: "Gweld pob canlyniad ({{total, number}})",
      missing:
        "Doedd dim modd llwytho: {{names}}. Efallai bod rhai canlyniadau ar goll neu heb eu diweddaru.",
      expired: "Mae eich sesiwn wedi dod i ben. Mewngofnodwch eto i chwilio.",
      offersFound: "Hidlyddion i'w dewis: {{total, number}}.",
      pagesFound: "Tudalennau i fynd iddyn nhw: {{total, number}}.",
    },
    filters: {
      title: "Hidlyddion",
      hint: "Mae'r rhif wrth ymyl dewis yn dangos faint o eitemau sy'n cyfateb iddo ac i weddill eich chwiliad.",
      keys: {
        in: "Gorwel neu adran",
        tag: "Tag",
        for: "Ar gyfer pwy",
        family: "Teulu",
        category: "Categori",
        lead: "Arweinydd penodedig",
        is: "Gwefan gyhoeddus",
        missing: "Ar goll",
        roadmap: "Map trywydd",
        title: "Teitl",
      },
      states: {
        published: "Cyhoeddwyd",
        "not-public": "Ddim yn gyhoeddus eto",
      },
      statesNote:
        "Mae hyn yn dibynnu ar fap trywydd yr eitem, nid ar yr eitem ei hun. Mae map trywydd cyhoeddedig sydd â newidiadau heb eu cyhoeddi yn y ddau.",
      welsh: "Cymraeg",
      items_zero: "{{count, number}} eitem",
      items_one: "{{count, number}} eitem",
      items_two: "{{count, number}} eitem",
      items_few: "{{count, number}} eitem",
      items_many: "{{count, number}} eitem",
      items_other: "{{count, number}} o eitemau",
      found_zero: "Dim canlyniadau.",
      found_one: "{{count, number}} canlyniad.",
      found_two: "{{count, number}} ganlyniad.",
      found_few: "{{count, number}} chanlyniad.",
      found_many: "{{count, number}} chanlyniad.",
      found_other: "{{count, number}} o ganlyniadau.",
      chosen: "Hidlyddion a ddewiswyd",
      choice: "{{filter}}: <name />",
      choiceLeftOut: "{{filter}}: <strong>ac eithrio</strong> <name />",
      apart: "<name /> (<apart />)",
      remove: "Tynnu",
      clearAll: "Clirio'r cyfan",
      retired: "<name /> (Wedi'i ymddeol)",
      unknown: "anhysbys (does dim yn cyfateb nawr)",
      nameLoading: "wrthi'n llwytho'r enw…",
      noneCalled:
        "Does dim “{{value}}” yn yr hidlydd “{{filter}}”, felly fe wnaethon ni chwilio amdano fel geiriau.",
      noneCalledLeftOut:
        "Does dim “{{value}}” yn yr hidlydd “{{filter}}”, felly fe wnaethon ni hepgor canlyniadau sy'n cynnwys y geiriau hynny.",
      offers: "Hidlo yn ôl",
      offer: "{{filter}}: <name /> ({{count, number}})",
      national_zero: "Does dim eitemau eraill ar gyfer <name />.",
      national_one: "Mae {{count, number}} eitem arall ar gyfer <name />.",
      national_two: "Mae {{count, number}} eitem arall ar gyfer <name />.",
      national_few: "Mae {{count, number}} eitem arall ar gyfer <name />.",
      national_many: "Mae {{count, number}} eitem arall ar gyfer <name />.",
      national_other:
        "Mae {{count, number}} o eitemau eraill ar gyfer <name />.",
      include: "Cynnwys <name />",
      show_zero: "Dangos {{count, number}} canlyniad",
      show_one: "Dangos {{count, number}} canlyniad",
      show_two: "Dangos {{count, number}} ganlyniad",
      show_few: "Dangos {{count, number}} chanlyniad",
      show_many: "Dangos {{count, number}} chanlyniad",
      show_other: "Dangos {{count, number}} o ganlyniadau",
      showAny: "Dangos canlyniadau",
      none: {
        title: "Does dim yn cyfateb i'r hidlyddion hyn",
        titleWords: "Does dim yn cyfateb i “{{query}}” gyda'r hidlyddion hyn",
        hint: "Rhowch gynnig ar dynnu hidlydd.",
        remove: "Tynnu <filter /> ({{results}})",
      },
    },
  },
  errors: {
    unauthenticated: "Mae eich sesiwn wedi dod i ben. Ailgysylltwch i barhau.",
    forbidden:
      "Nid oes gennych fynediad at y daenlen hon. Gofynnwch i berchennog y daenlen am fynediad.",
    protected:
      "Mae rhan o'r daenlen wedi'i diogelu, felly newidiwyd dim byd. Gofynnwch i'w pherchennog adael i'r cyfrif hwn ei golygu.",
    "not-found":
      "Doedd dim modd dod o hyd i'r daenlen. Gwiriwch ei bod yn dal i fodoli.",
    "rate-limited":
      "Mae gormod o geisiadau ar hyn o bryd. Arhoswch funud a rhowch gynnig arall arni.",
    network:
      "Methu cysylltu. Gwiriwch eich cysylltiad â'r rhyngrwyd a rhowch gynnig arall arni.",
    "invalid-response": "Roedd data'r mapiau trywydd mewn fformat annisgwyl.",
    "invalid-data":
      "Nid yw'r rhestr o fapiau trywydd yn y daenlen yn y fformat disgwyliedig. Gofynnwch i berchennog y daenlen ei gwirio.",
    "not-implemented": "Dydy'r rhan hon o'r golygydd ddim ar gael eto.",
    unknown: "Aeth rhywbeth o'i le. Rhowch gynnig arall arni.",
  },
  errorsApi: {
    forbidden:
      "Nid oes gennych fynediad at fapiau trywydd y sefydliad hwn. Gofynnwch i weinyddwr am fynediad.",
    protected:
      "Mae rhan o hyn wedi'i diogelu, felly newidiwyd dim byd. Gofynnwch i weinyddwr adael i chi ei newid.",
    "not-found":
      "Efallai fod yr hyn rydych chi'n chwilio amdano wedi'i ddileu, neu fod eich mynediad wedi dod i ben. Gofynnwch i weinyddwr wirio.",
    "invalid-data":
      "Dydy data'r mapiau trywydd ddim yn y fformat disgwyliedig. Rhowch gynnig arall arni yn nes ymlaen.",
  },
  notFound: {
    title: "Heb ddod o hyd i'r dudalen",
    description: "Dydy'r dudalen rydych chi'n chwilio amdani ddim yn bodoli.",
    home: "Mynd i'r hafan",
  },
  theme: {
    switchToDark: "Newid i'r thema dywyll",
    switchToLight: "Newid i'r thema olau",
  },
  language: {
    label: "Iaith",
  },
} as const satisfies Catalogue<typeof en, WelshPluralCategory>

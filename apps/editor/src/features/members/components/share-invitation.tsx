import { CheckIcon, CopyIcon } from "lucide-react"
import { useEffect, useRef, useState, type RefObject } from "react"
import { useTranslation } from "react-i18next"

import {
  Alert,
  AlertContent,
  AlertDescription,
  AlertTitle,
} from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { DialogBody, DialogClose, DialogFooter } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import type { TenantMembership } from "@/domain/auth/api-session"
import type { IssuedInvitation, MemberRole } from "@/domain/members/invitation"
import { localise } from "@/domain/roadmap/localised-text"
import { invitationLink } from "@/features/auth/invitation-token"
import { roleName } from "@/features/auth/role-name"
import { useSessionAction } from "@/features/auth/session-action"
import { FormField } from "@/features/roadmaps/components/form-field"
import { formatDateAndTime } from "@/i18n/format-date-time"

interface ShareProps {
  issued: IssuedInvitation
  tenant: TenantMembership
  sender: string
  role: MemberRole | undefined
  primary: RefObject<HTMLButtonElement | null>
}

export function ShareInvitation(props: ShareProps) {
  const { t } = useTranslation()
  const {
    issued: { token },
    primary,
  } = props
  return (
    <>
      <DialogBody>
        {token === null ? (
          <p role="status">{t("members.invite.recovery")}</p>
        ) : (
          <LinkAndMessage
            {...props}
            link={invitationLink(window.location, token)}
          />
        )}
      </DialogBody>
      <DialogFooter>
        <DialogClose
          ref={token === null ? primary : undefined}
          variant="default"
        >
          {t("members.invite.done")}
        </DialogClose>
      </DialogFooter>
    </>
  )
}

const DIVIDER = "\n\n---\n\n"

function LinkAndMessage({
  issued: {
    invitation: { email, expiresAt },
  },
  tenant,
  role,
  sender,
  primary,
  link,
}: ShareProps & { link: string }) {
  const { t, i18n } = useTranslation()
  const [bilingual, setBilingual] = useState(false)
  const fieldRef = useRef<HTMLInputElement>(null)
  const previewRef = useRef<HTMLDivElement>(null)
  function message(language: "en" | "cy") {
    const translate = i18n.getFixedT(language)
    return translate("members.invite.text", {
      organisation: localise(tenant.name, language),
      role: role
        ? ` ${translate("members.invite.role", { role: roleName(role, translate) })}`
        : "",
      date: formatDateAndTime(expiresAt, translate).date,
      name: sender,
      email,
      invitationUrl: link,
    })
  }
  const english = message("en")
  const welsh = bilingual ? message("cy") : null
  const text = welsh ? welsh + DIVIDER + english : english
  return (
    <>
      <Alert variant="success" role="status">
        <CheckIcon aria-hidden="true" />
        <AlertContent className="wrap-anywhere">
          <AlertTitle>{t("members.invite.once")}</AlertTitle>
          <AlertDescription>
            {t("members.invite.only", {
              date: formatDateAndTime(expiresAt, t).date,
              email,
            })}
          </AlertDescription>
        </AlertContent>
      </Alert>
      <FormField id="invite-link" label={t("members.invite.link")}>
        {(control) => (
          <Input
            {...control}
            ref={fieldRef}
            readOnly
            value={link}
            className="font-mono"
            onFocus={(event) => {
              event.currentTarget.select()
            }}
          />
        )}
      </FormField>
      <CopyButton
        text={link}
        buttonRef={primary}
        variant="default"
        label={t("members.invite.copyLink")}
        select={() => {
          fieldRef.current?.focus()
          fieldRef.current?.select()
        }}
      />
      <div className="flex flex-col gap-2">
        <h3 className="font-bold">{t("members.invite.message")}</h3>
        <label className="flex w-fit cursor-pointer items-center gap-2 text-body-xs">
          <Checkbox
            size="sm"
            checked={bilingual}
            onCheckedChange={setBilingual}
          />
          {t("members.invite.bilingual")}
        </label>
        <div
          ref={previewRef}
          className="border bg-muted p-3 text-body-xs wrap-anywhere whitespace-pre-wrap"
        >
          {welsh && (
            <span lang="cy">
              {welsh}
              {DIVIDER}
            </span>
          )}
          <span lang="en">{english}</span>
        </div>
        <CopyButton
          key={String(bilingual)}
          variant="secondary"
          label={t("members.invite.copyMessage")}
          text={text}
          select={() => {
            if (previewRef.current)
              window.getSelection()?.selectAllChildren(previewRef.current)
          }}
        />
      </div>
    </>
  )
}

function CopyButton({
  text,
  buttonRef,
  label,
  variant,
  select,
}: {
  text: string
  buttonRef?: RefObject<HTMLButtonElement | null>
  label: string
  variant: "default" | "secondary"
  select: () => void
}) {
  const { t } = useTranslation()
  const [feedback, setFeedback] = useState<"copied" | "manual" | null>(null)
  useEffect(() => {
    if (feedback !== "copied") return
    const timer = setTimeout(() => {
      setFeedback(null)
    }, 2500)
    return () => {
      clearTimeout(timer)
    }
  }, [feedback])
  const copy = useSessionAction(() => {
    async function write() {
      try {
        await navigator.clipboard.writeText(text)
        setFeedback("copied")
      } catch {
        select()
        setFeedback("manual")
      }
    }
    void write()
  })
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        ref={buttonRef}
        variant={variant}
        onClick={(event) => {
          copy(event.currentTarget)
        }}
      >
        <CopyIcon data-icon="inline-start" aria-hidden="true" />
        {label}
      </Button>
      <span role="status" className="text-body-xs">
        {feedback && t(`members.invite.${feedback}`)}
      </span>
    </div>
  )
}

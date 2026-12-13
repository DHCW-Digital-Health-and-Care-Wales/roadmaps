import type { UseQueryResult } from "@tanstack/react-query"
import { useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"

import { Alert, AlertContent, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  DialogBody,
  DialogClose,
  DialogFooter,
  DialogForm,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Skeleton } from "@/components/ui/skeleton"
import { invitationEmail, type MemberRole } from "@/domain/members/invitation"
import type { Member } from "@/domain/members/member"
import { useSessionAction } from "@/features/auth/session-action"
import { useApiAuth, useSignInProviders } from "@/features/auth/use-api-auth"
import { FormField } from "@/features/roadmaps/components/form-field"

import type { useInvitationWrite } from "../use-invitation-write"
import { ListLoadError } from "./list-load-error"
import { RolePicker } from "./role-picker"

interface FormProps {
  members: readonly Member[]
  roles: UseQueryResult<MemberRole[]>
  write: ReturnType<typeof useInvitationWrite>
}

export function InvitationForm({ members, roles, write }: FormProps) {
  const { t, i18n } = useTranslation()
  const { refreshProviders } = useApiAuth()
  const providers = useSignInProviders()
  const available = providers.status === "loaded" ? providers.providers : []
  const [chosen, setChosen] = useState<string>()
  const provider =
    available.find((option) => option.id === chosen) ?? available[0]
  const [selected, setSelected] = useState<string>()
  const role = roles.data?.find((option) =>
    selected ? option.id === selected : option.systemKey === "product_lead",
  )
  const [email, setEmail] = useState("")
  const inputRef = useRef<HTMLInputElement>(null)
  const [validate, setValidate] = useState(false)
  const domains = provider?.allowedEmailDomains ?? []
  const address = invitationEmail(email, domains)
  const member =
    "email" in address
      ? members.find(({ management }) =>
          management?.emails.some((value) => {
            const known = invitationEmail(value, [])
            return "email" in known && known.email === address.email
          }),
        )
      : undefined
  const problem = write.problem
  const fieldError =
    problem === "domain" || problem === "alreadyPending"
      ? problem
      : validate && "error" in address
        ? address.error
        : undefined
  useEffect(() => {
    if (problem === "domain" || problem === "alreadyPending")
      inputRef.current?.focus()
  }, [problem])
  const submit = useSessionAction(() => {
    if (!role || !provider || write.busy || roles.isError) return
    setValidate(true)
    if ("error" in address) {
      inputRef.current?.focus()
      return
    }
    write.submit({
      create: { email: address.email, provider: provider.id, roleId: role.id },
    })
  })
  const loading = providers.status === "loading" || roles.isPending
  return (
    <DialogForm
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        submit(event.nativeEvent.submitter)
      }}
    >
      <DialogBody>
        {problem && !fieldError && (
          <Alert variant="warning">
            <AlertContent>
              <AlertDescription>
                {t(`members.invite.${problem}`)}
              </AlertDescription>
            </AlertContent>
          </Alert>
        )}
        {providers.status === "unavailable" && (
          <ListLoadError
            title={t("members.invite.providersFailed")}
            retry={() => void refreshProviders()}
          />
        )}
        {available.length > 1 && (
          <FormField id="invite-provider" label={t("members.invite.provider")}>
            {(control) => (
              <NativeSelect
                {...control}
                value={provider?.id}
                disabled={write.busy}
                onChange={(event) => {
                  setChosen(event.target.value)
                  write.reset()
                }}
              >
                {available.map(({ id }) => (
                  <NativeSelectOption key={id} value={id}>
                    {t(`account.providers.${id}`)}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            )}
          </FormField>
        )}
        <FormField
          id="invite-email"
          errorBelow
          label={t("members.invite.email")}
          hint={
            domains.length > 0
              ? t("members.invite.hint", {
                  domains: new Intl.ListFormat(i18n.language, {
                    type: "disjunction",
                  }).format(
                    domains.map((domain) =>
                      domain.startsWith("*.") ? domain.slice(1) : "@" + domain,
                    ),
                  ),
                })
              : undefined
          }
          error={fieldError ? t(`members.invite.${fieldError}`) : undefined}
        >
          {(control) => (
            <Input
              {...control}
              ref={inputRef}
              type="text"
              inputMode="email"
              autoComplete="off"
              spellCheck={false}
              value={email}
              disabled={write.busy}
              onChange={(event) => {
                setEmail(event.target.value)
                if (problem) write.reset()
              }}
            />
          )}
        </FormField>
        {member && (
          <Alert variant="warning">
            <AlertContent className="wrap-anywhere">
              <AlertDescription>
                {t("members.invite.existing", { name: member.displayName })}
              </AlertDescription>
            </AlertContent>
          </Alert>
        )}
        {loading && (
          <div role="status">
            <span className="sr-only">{t("members.invite.loading")}</span>
            <Skeleton className="h-24 w-full" />
          </div>
        )}
        {roles.isError ? (
          <ListLoadError
            title={t("members.invite.rolesFailed")}
            retry={() => void roles.refetch()}
            busy={roles.isFetching}
          />
        ) : (
          roles.data && (
            <RolePicker
              roles={roles.data}
              selected={role?.id}
              onChange={setSelected}
              disabled={write.busy}
            />
          )
        )}
        {role?.systemKey === "product_lead" && (
          <p className="text-body-xs text-muted-foreground">
            {t("members.invite.assignment")}
          </p>
        )}
      </DialogBody>
      <DialogFooter>
        <Button
          type="submit"
          disabled={!role || roles.isError || !provider || write.busy}
          aria-busy={write.busy}
        >
          {t("members.invite.create")}
        </Button>
        <DialogClose disabled={write.busy}>{t("common.cancel")}</DialogClose>
      </DialogFooter>
    </DialogForm>
  )
}

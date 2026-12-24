# EPC-025 delivery notes

- **Member and invitation writes** settle as every API write does
  ([EPC-027's delivery notes](../EPC-027-editor-roadmap-editing-on-the-api/delivery-notes.md),
  _A write to the API_). A replay can confirm an invitation without returning its link. An
  unconfirmed write refreshes the affected lists and warns inline, without a write hold
  (STY-113 D11). A replay refused as `forbidden` or `not-found` rejects, unlike other
  writes', so `useMemberWrite` and `useInvitationWrite` can check the session, and
  `useMemberWrite` can settle the person's own demotion or removal (STY-113 D8, D20). Bind
  the tenant, keys and `useWriteStart()` when the write begins and check `letGo()` before
  handling its answer.
- **A routine that makes someone a member of a tenant** locks their `people` row
  `FOR NO KEY UPDATE`, after the tenant's `'access'` scope and before it commits, as
  `create_session` does within `redeem_invitation`. Without it `disable-person` can miss the
  new membership (ADR-015 _STY-259 amendments_).

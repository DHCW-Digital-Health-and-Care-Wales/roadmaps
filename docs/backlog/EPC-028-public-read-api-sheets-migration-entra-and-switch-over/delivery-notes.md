# EPC-028 delivery notes

What agents delivering or reviewing this epic's stories need, beside
[EPC-024's](../_archive/EPC-024-tenancy-sign-in-and-optional-api-mode/delivery-notes.md). See
`docs/AGENTS.md`.

- **Removing an identity (`STY-259`)**: `fk_sessions_identity_id_identities` is `ON DELETE SET
NULL`, and `ck_sessions_identity_unless_revoked` refuses to leave an unrevoked session
  without one. Lock the `people` row, as `create_session` does, and revoke the identity's
  sessions before the delete. The platform's `remove_identity` does this; self-service
  unlinking needs a routine of its own, since the app may not call the platform's. The
  session a `link` creates must carry the linked identity's ID. Removing an identity ends
  only the sessions that name it, so any other would stay signed in.
- **`public.create_sign_in_transaction` still refuses `link`**. Migration
  `0019_invitation_redemption` binds `redeem` by token hash. This epic adds database-side
  binding of `initiating_session_id` and `initiating_person_id` for `link`.

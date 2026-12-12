# EPC-025 delivery notes

- **Member and invitation writes** are an exception to the lost-answer rule in
  [EPC-027's delivery notes](../EPC-027-editor-roadmap-editing-on-the-api/delivery-notes.md)
  (STY-113 D11). Use `sendReplayingOnce` inside `ApiMembersRepository` to repeat a
  network failure once with the same idempotency key. A replay can confirm an invitation
  without returning its link. An unconfirmed write refreshes the affected lists and
  warns inline, without a write hold. Bind the tenant, keys and `useWriteStart()` when
  the write begins and check `letGo()` before handling its answer.
  Give each such mutation `networkMode: "always"`, so a send made offline settles
  through that replay instead of waiting in TanStack Query's queue with the dialog
  locked.

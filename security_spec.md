# Security Specification — Sistem Rekapitulasi Blangko KTP-el Disdukcapil Kab. Mempawah

## 1. Data Invariants
1. **Default-Deny Baseline**: Every path defaults to `false`; only explicitly enumerated collections are accessible.
2. **Bootstrapped & Verified Admin**: Only `disdukcapilmempawahkab@gmail.com` (with `email_verified == true`), UID-listed `/admins/{uid}`, or active `staff_invites` entries with `role == 'admin'` and `email_verified == true` hold Admin privileges.
3. **PII Isolation (Split Collection)**: Raw operator emails in Google Form print reports (`print_records_private/{recordId}`) and team Gmail invites (`staff_invites/{emailKey}`) are never publicly readable or listable. Public monitoring (`print_records/{recordId}`) strips raw email PII and exposes only `hasEmail: boolean`.
4. **Immutable Ownership & Timestamps**: `createdByUid` and `createdAt` are enforced to equal `request.auth.uid` and `request.time` on create and remain immutable on update.
5. **Path & Payload Bounding**: All document IDs enforce `^[a-zA-Z0-9_\-]+$` (`<= 128`), and every string/list/integer field enforces strict type, length, and range boundaries matching `firebase-blueprint.json`.
6. **Immutable Audit Trail**: `audit_logs/{logId}` supports authenticated staff `create` and Admin `read`, while `update` and `delete` are permanently denied.

## 2. The "Dirty Dozen" Payloads (Expected: `PERMISSION_DENIED`)
1. **Unverified Admin Email Spoof**: Signed-in user with `email == 'disdukcapilmempawahkab@gmail.com'` and `email_verified == false` tries to update `/app_config/public`.
2. **Ghost Field Shadow Write**: Admin creates `/grants/grant_1` with an extra undeclared field `{ "isVerified": true }`.
3. **ID Poisoning**: Admin creates `/amprah/bad..id/with/slashes` or a 200-char ID.
4. **Public PII Scrape on `print_records_private`**: Unauthenticated or non-Admin user calls `get` or `list` on `/print_records_private`.
5. **Staff Invite Enumeration**: Operator user calls `list` on `/staff_invites` or `get` on another colleague's `emailKey`.
6. **Self-Privilege Escalation**: Operator user creates or updates `/staff_invites/{callerEmailKey}` setting `role: 'admin'`.
7. **Timestamp Forgery**: Staff creates `/amprah/amp_1` with `createdAt` set to a client-chosen past timestamp (`createdAt != request.time`).
8. **Author UID Spoofing**: Staff creates `/amprah/amp_2` with `createdByUid: 'victim_uid'`.
9. **Oversized Logo / String Exhaustion**: Admin writes `/app_config/public` with `kopPemerintah` > 150 chars or `logoDataUrl` > 250,000 chars.
10. **Audit Log Tampering**: Staff or Admin attempts `update` or `delete` on `/audit_logs/{logId}`.
11. **Negative / Out-of-Range Stock**: Petugas creates `/grants/grant_2` with `jumlah: -500` or `jumlah: 999999999`.
12. **Blanket Query on Private Collections**: Unauthenticated client calls `list` on `/app_security` or `/audit_logs`.

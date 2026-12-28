# Security Specification — Iqra School Movement (Firestore)

## 1. Data Invariants
1. **Default Deny**: No path is readable or writable unless explicitly matched.
2. **PII Isolation**:
   - `profiles/{uid}` (contains `email`, `phone`) is readable only by its owner (`uid == auth.uid`) or a verified Super Admin.
   - `bank_accounts/{teacherId}` (contains payout account number) is readable only by that teacher (`teacherId == auth.uid`) or a verified Super Admin.
   - `directory/{uid}` holds only non-PII display fields (`fullName`, `role`, `wing`).
   - `school_settings/principal` holds only public campus display info (principal name and public school hotline).
3. **No Self-Assigned Roles**: Users creating their own `profiles/{uid}` or `directory/{uid}` MUST set `role: "pending"` (except the bootstrapped admin email with `email_verified == true`), and cannot modify `role`.
4. **Master Relationships**:
   - `attendance/{attId}` references an existing `students/{studentId}`; students/parents can only read/create for their own linked student and cannot set `approved: true`.
   - `staff_attendance/{recId}` allows teachers to create their own daily record with `approved: false`; once submitted it is locked and only Super Admin can update/approve.
   - `salaries/{salId}` is writable only by Super Admin and readable only by Super Admin or the owning teacher.
   - `messages/{msgId}` references an existing `students/{studentId}` and requires `senderId == auth.uid`.
5. **Temporal & Structural Integrity**: All `createdAt`/`updatedAt` timestamps must equal `request.time`. All IDs match `^[a-zA-Z0-9_\-]+$` and all strings have explicit `.size()` limits.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Self-Role Escalation (create)**: Non-admin writes `/profiles/u1` with `{ role: "admin" }`.
2. **Self-Role Escalation (update)**: Teacher updates `/profiles/t1` changing `role` to `"admin"`.
3. **PII Blanket Read**: Non-admin student reads `/profiles/otherUid`.
4. **Bank Account Snooping**: Teacher A reads `/bank_accounts/teacherB`.
5. **Ghost/Shadow Field Injection**: Teacher creates `/students/s1` with extra field `isVerified: true`.
6. **Student Self-Approval**: Student creates `/attendance/s1_2026-12-28` with `approved: true`.
7. **Orphaned Attendance**: Student creates `/attendance/missing_2026-12-28` for a non-existent `studentId`.
8. **Spoofed Sender Message**: Parent creates `/messages/m1` with `senderId: "teacherUid"`.
9. **Locked Staff Attendance Tamper**: Teacher updates `/staff_attendance/t1_2026-12-28` after submitting.
10. **Unauthorized Salary Write**: Teacher writes `/salaries/t1_2026-12-01` with `paid: true`.
11. **Email Spoofing Admin**: Unverified user (`email_verified: false`) with admin email attempts to write `/school_settings/principal`.
12. **Resource Poisoning / Fake Timestamp**: User writes `/students/s1` with 2KB string in `roll` or client timestamp `new Date('2020-01-01')`.

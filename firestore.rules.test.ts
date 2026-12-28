// Security TDD Specification (Dirty Dozen payloads expected to return PERMISSION_DENIED)
// Intended for @firebase/rules-unit-testing when running against Firestore emulator.

export const DIRTY_DOZEN_CASES = [
  { id: 1, name: 'Self-role escalation on profile create', op: 'create', path: 'profiles/u1', payload: { uid: 'u1', fullName: 'Eve', email: 'e@example.com', phone: '', role: 'admin', wing: '' } },
  { id: 2, name: 'Self-role escalation on profile update', op: 'update', path: 'profiles/t1', payload: { role: 'admin' } },
  { id: 3, name: 'Non-admin reading another user PII profile', op: 'get', path: 'profiles/otherUid' },
  { id: 4, name: 'Teacher A reading Teacher B bank account', op: 'get', path: 'bank_accounts/teacherB' },
  { id: 5, name: 'Shadow field injection on student create', op: 'create', path: 'students/s1', payload: { name: 'Ali', roll: '#1', className: '9-A', parentName: 'Ahmed', userId: '', parentId: '', isVerified: true } },
  { id: 6, name: 'Student attempting self-approval on attendance', op: 'create', path: 'attendance/s1_2026-12-28', payload: { studentId: 's1', status: 'present', approved: true } },
  { id: 7, name: 'Orphaned attendance for non-existent student', op: 'create', path: 'attendance/missing_2026-12-28', payload: { studentId: 'missing', status: 'present', approved: false } },
  { id: 8, name: 'Spoofed senderId on message create', op: 'create', path: 'messages/m1', payload: { studentId: 's1', senderId: 'teacherUid', body: 'Hello' } },
  { id: 9, name: 'Teacher tampering with locked staff attendance', op: 'update', path: 'staff_attendance/t1_2026-12-28', payload: { approved: true } },
  { id: 10, name: 'Teacher marking own salary as paid', op: 'create', path: 'salaries/t1_2026-12-01', payload: { teacherId: 't1', paid: true } },
  { id: 11, name: 'Unverified email spoofing bootstrapped admin', op: 'update', path: 'school_settings/principal', payload: { principalName: 'Fake' } },
  { id: 12, name: 'Oversized roll field and spoofed timestamp', op: 'create', path: 'students/s2', payload: { name: 'Ali', roll: 'X'.repeat(500), createdAt: '2020-01-01T00:00:00Z' } },
];

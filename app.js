import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.4.0/firebase-app.js';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'https://www.gstatic.com/firebasejs/11.4.0/firebase-auth.js';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'https://www.gstatic.com/firebasejs/11.4.0/firebase-firestore.js';

const BOOTSTRAPPED_ADMIN_EMAIL = 'chaudharykashanmeyo@gmail.com';
const DEFAULT_PRINCIPAL = {
  schoolName: 'Iqra School Movement',
  principalName: 'Farooq Azam',
  principalPhone: '+923095149071',
};

const OperationType = {
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write',
};

const page = location.pathname.split('/').pop() || 'index.html';
const isPublic = /public_website/.test(page);
const isStudentPage = /^student/.test(page);
const isParentsPage = /^parents/.test(page);
const isTeacherPage = /^teacher/.test(page);
const isSuperPage = /^super/.test(page);
const isMobile = () => window.innerWidth < 768;

const portalHref = (key) => {
  const map = {
    home: 'iqra_school_movement_public_website',
    student: 'student_portal',
    parents: 'parents_portal',
    teacher: 'teacher_admin_panel',
    super: 'super_teacher_principal_farooq_azam',
  };
  return `${map[key]}${isMobile() ? '_mobile' : '_desktop'}.html`;
};

const needRoles = isStudentPage
  ? ['student', 'admin']
  : isParentsPage
    ? ['parent', 'admin']
    : isTeacherPage
      ? ['teacher', 'admin']
      : isSuperPage
        ? ['admin']
        : [];

const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' });
const month = `${today.slice(0, 8)}01`;

const $ = (id) => document.getElementById(id);
const val = (id) => ($(id)?.value || '').trim();
const clamp = (str, max) => String(str ?? '').trim().slice(0, max);
const esc = (t) =>
  String(t ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const setText = (id, v) => {
  const el = $(id);
  if (el) el.textContent = v;
};
const setHtml = (id, v) => {
  const el = $(id);
  if (el) el.innerHTML = v;
};
const formatDay = (d) => {
  if (!d) return '';
  const dt = new Date(`${d}T00:00:00`);
  if (Number.isNaN(dt.getTime())) return d;
  return dt.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
};
const formatTime = (ts) => {
  if (!ts) return '';
  const dt = ts.toDate ? ts.toDate() : new Date(ts);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
  });
};

// Lightweight toast notification (replaces window.alert inside iframes)
function toast(message, kind = 'info') {
  let host = $('iqra-toast-host');
  if (!host) {
    host = document.createElement('div');
    host.id = 'iqra-toast-host';
    host.className = 'fixed bottom-4 right-4 z-[1000] flex flex-col gap-2 max-w-sm';
    document.body.appendChild(host);
  }
  const el = document.createElement('div');
  const color =
    kind === 'error'
      ? 'bg-red-700 text-white border-red-800'
      : kind === 'success'
        ? 'bg-emerald-700 text-white border-emerald-800'
        : 'bg-slate-900 text-white border-slate-700';
  el.className = `${color} border rounded-lg px-4 py-2.5 text-sm shadow-lg transition-opacity duration-200`;
  el.textContent = message;
  host.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    setTimeout(() => el.remove(), 250);
  }, 3600);
}

// Portal launcher button delegation (works on public website & everywhere)
document.addEventListener('click', (e) => {
  const btn = e.target.closest('button');
  if (!btn) return;
  const match = btn.textContent.match(/Open (Student|Parents|Teacher|Super)/);
  if (match) {
    const targetKey = {
      Student: 'student',
      Parents: 'parents',
      Teacher: 'teacher',
      Super: 'super',
    }[match[1]];
    location.href = portalHref(targetKey);
  }
});

// Initialize Firebase SDK from /firebase-applet-config.json
const cfg = await fetch('/firebase-applet-config.json').then((r) => {
  if (!r.ok) throw new Error('Unable to load Firebase config');
  return r.json();
});
const app = initializeApp(cfg);
const auth = getAuth(app);
const db = getFirestore(app, cfg.firestoreDatabaseId);
const googleProvider = new GoogleAuthProvider();

function handleFirestoreError(error, operationType, path) {
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
if (typeof window !== 'undefined') {
  testConnection();
}

// Public school settings loader (non-PII campus display info)
let principal = { ...DEFAULT_PRINCIPAL };
async function loadPrincipalSettings() {
  try {
    const snap = await getDoc(doc(db, 'school_settings', 'principal'));
    if (snap.exists()) {
      const data = snap.data();
      principal = {
        schoolName: data.schoolName || DEFAULT_PRINCIPAL.schoolName,
        principalName: data.principalName || DEFAULT_PRINCIPAL.principalName,
        principalPhone: data.principalPhone || DEFAULT_PRINCIPAL.principalPhone,
      };
    }
  } catch (err) {
    // Public fallback stays intact if settings doc is not created yet
    if (err instanceof Error && err.message.includes('offline')) {
      console.warn('Firestore offline while loading principal settings.');
    }
  }
  applyPrincipalToDOM();
}

function applyPrincipalToDOM() {
  document.querySelectorAll('a[href^="tel:"]').forEach((a) => {
    const clean = principal.principalPhone.replace(/[^+\d]/g, '');
    a.href = `tel:${clean}`;
    if (a.textContent.includes('+92') || /\d{7,}/.test(a.textContent)) {
      a.textContent = principal.principalPhone;
    }
  });
  document.querySelectorAll('span, strong').forEach((el) => {
    if (el.children.length > 0) return;
    if (el.textContent.trim() === DEFAULT_PRINCIPAL.principalName) {
      el.textContent = principal.principalName;
    }
    if (el.textContent.trim() === DEFAULT_PRINCIPAL.principalPhone) {
      el.textContent = principal.principalPhone;
    }
  });
  setText('sa-header-name', principal.principalName);
  setText('sa-header-phone', principal.principalPhone);
  setText('m-sa-name', principal.principalName);
  setText('m-sa-phone', principal.principalPhone);
  if ($('sa-name-input')) $('sa-name-input').value = principal.principalName;
  if ($('sa-phone-input')) $('sa-phone-input').value = principal.principalPhone;
  if ($('m-sa-name-in')) $('m-sa-name-in').value = principal.principalName;
  if ($('m-sa-phone-in')) $('m-sa-phone-in').value = principal.principalPhone;
}

// Public website only needs live principal info + working milestone/menu tabs
if (isPublic) {
  await loadPrincipalSettings();
  // Ensure milestone tabs always work cleanly on both desktop & mobile
  const tabs = document.querySelectorAll('.milestone-tab');
  const cards = document.querySelectorAll('.milestone-card');
  if (tabs.length && cards.length) {
    tabs.forEach((tab) => {
      if (tab.dataset.bound === '1') return;
      tab.dataset.bound = '1';
      tab.addEventListener('click', () => {
        const filter = tab.getAttribute('data-year-filter') || 'all';
        tabs.forEach((t) => {
          t.classList.remove('bg-light-primary', 'text-light-on-primary');
          t.classList.add(
            'bg-light-surface-container-lowest',
            'text-light-on-surface-variant',
            'border',
            'border-light-outline-variant'
          );
        });
        tab.classList.add('bg-light-primary', 'text-light-on-primary');
        tab.classList.remove(
          'bg-light-surface-container-lowest',
          'text-light-on-surface-variant',
          'border',
          'border-light-outline-variant'
        );
        cards.forEach((card) => {
          const year = card.getAttribute('data-year');
          if (filter === 'all' || year === filter) card.removeAttribute('hidden');
          else card.setAttribute('hidden', '');
        });
      });
    });
  }
} else {
  // ---------------- Portal Runtime ----------------
  let currentUser = null;
  let me = null;
  let selectedStudentId = null;
  let activeStudentLogFilter = 'all';
  let activeFacultyFilter = 'all';
  let activeSuperTab = 'roles';
  let pendingReceipts = {}; // teacherId -> filename

  let state = {
    students: [],
    attendance: [],
    messages: [],
    directory: [],
    profiles: [],
    staffAttendance: [],
    bankAccounts: [],
    salaries: [],
  };

  // Inject clean top portal switcher bar so ALL tabs/portals are easy to switch
  function injectPortalNavBar() {
    if ($('iqra-portal-bar')) return;
    const bar = document.createElement('div');
    bar.id = 'iqra-portal-bar';
    bar.className =
      'bg-[#003733] text-white text-xs sm:text-sm px-3 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2 border-b border-teal-900';
    const linkCls = (active) =>
      `px-2.5 py-1 rounded transition-colors ${
        active
          ? 'bg-teal-500 text-white font-semibold'
          : 'text-teal-100 hover:bg-teal-800 hover:text-white'
      }`;
    bar.innerHTML = `
      <nav class="flex flex-wrap items-center gap-1" aria-label="Portal Switcher">
        <a href="${portalHref('home')}" class="${linkCls(false)}">← Home</a>
        <a href="${portalHref('student')}" class="${linkCls(isStudentPage)}">Student</a>
        <a href="${portalHref('parents')}" class="${linkCls(isParentsPage)}">Parents</a>
        <a href="${portalHref('teacher')}" class="${linkCls(isTeacherPage)}">Teacher</a>
        <a href="${portalHref('super')}" class="${linkCls(isSuperPage)}">Super Admin</a>
      </nav>
      <div class="flex items-center gap-2">
        <span id="iqra-bar-user" class="text-teal-100 hidden sm:inline"></span>
        <button id="iqra-bar-logout" type="button" class="px-2.5 py-1 rounded bg-white/15 hover:bg-white/25 text-white font-medium">Sign Out</button>
      </div>
    `;
    document.body.insertAdjacentElement('afterbegin', bar);
    $('iqra-bar-logout')?.addEventListener('click', async () => {
      await signOut(auth);
      location.href = portalHref('home');
    });
  }
  injectPortalNavBar();

  // Auth Gate Overlay (Google Sign-In only)
  const veil = document.createElement('div');
  veil.id = 'iqra-auth-veil';
  veil.className =
    'fixed inset-0 z-[990] bg-[#F7FAF8] text-[#181C1C] flex items-center justify-center p-6';
  document.body.appendChild(veil);

  function showLoading(msg = 'لوڈ ہو رہا ہے… / Loading...') {
    veil.hidden = false;
    veil.innerHTML = `
      <div class="bg-white border border-[#BDC9C6] rounded-xl shadow-sm p-8 max-w-md w-full text-center flex flex-col gap-3">
        <div class="w-10 h-10 mx-auto rounded-full border-4 border-[#D9E5E2] border-t-[#005C55] animate-spin"></div>
        <p class="font-semibold text-[#005C55]">${esc(msg)}</p>
      </div>
    `;
  }

  function showLoginScreen(errorMsg = '', pendingMode = false) {
    veil.hidden = false;
    const portalName = isStudentPage
      ? 'Student Portal'
      : isParentsPage
        ? 'Parents Portal'
        : isTeacherPage
          ? 'Teacher Admin Panel'
          : 'Super Admin Control';
    veil.innerHTML = `
      <div class="bg-white border border-[#BDC9C6] rounded-xl shadow-sm p-8 max-w-md w-full flex flex-col gap-4">
        <div class="flex items-center gap-3">
          <div class="w-11 h-11 rounded-lg bg-[#005C55] text-white flex items-center justify-center font-bold text-lg">IQ</div>
          <div>
            <h1 class="font-bold text-lg text-[#181C1C]">Iqra School Movement</h1>
            <p class="text-xs text-[#005C55] font-medium">${esc(portalName)}</p>
          </div>
        </div>
        ${
          errorMsg
            ? `<div class="rounded-lg border border-red-200 bg-red-50 text-red-800 text-sm p-3">${esc(errorMsg)}</div>`
            : ''
        }
        ${
          pendingMode
            ? `
              <div class="rounded-lg border border-amber-200 bg-amber-50 text-amber-900 text-sm p-3 flex flex-col gap-1">
                <strong>آپ کا اکاؤنٹ زیرِ منظوری ہے (Role Pending)</strong>
                <span>Signed in as <b>${esc(currentUser?.email || '')}</b>. Please ask Principal / Super Admin to assign your role (Student, Parent, or Teacher).</span>
              </div>
              <div class="flex gap-2">
                <button id="iqra-refresh-btn" type="button" class="flex-1 py-2.5 px-4 rounded-lg bg-[#005C55] text-white font-semibold hover:bg-[#0F766E]">Refresh Status</button>
                <button id="iqra-signout-btn" type="button" class="py-2.5 px-4 rounded-lg border border-[#BDC9C6] text-[#181C1C] font-medium hover:bg-[#F1F4F3]">Sign Out</button>
              </div>
            `
            : `
              <p class="text-sm text-[#3E4947]">
                Sign in with your Google account to access this portal securely.
                <br><span class="text-xs text-[#6E7977]">پورٹل کھولنے کے لیے گوگل اکاؤنٹ سے سائن ان کریں۔</span>
              </p>
              <button id="iqra-google-btn" type="button" class="w-full py-2.5 px-4 rounded-lg bg-[#005C55] text-white font-semibold hover:bg-[#0F766E] flex items-center justify-center gap-2">
                <span>Sign in with Google</span>
              </button>
            `
        }
        <a href="${portalHref('home')}" class="text-center text-sm text-[#005C55] hover:underline pt-1">← Back to School Website</a>
      </div>
    `;
    $('iqra-google-btn')?.addEventListener('click', async () => {
      try {
        await signInWithPopup(auth, googleProvider);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        showLoginScreen(`Sign-in failed: ${msg}`);
      }
    });
    $('iqra-refresh-btn')?.addEventListener('click', () => bootForUser(currentUser));
    $('iqra-signout-btn')?.addEventListener('click', async () => {
      await signOut(auth);
    });
  }

  showLoading();

  const isBootstrapped = (user) =>
    Boolean(
      user?.emailVerified &&
        user.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL
    );

  async function ensureProfile(user) {
    const profileRef = doc(db, 'profiles', user.uid);
    const dirRef = doc(db, 'directory', user.uid);
    let profileSnap;
    try {
      profileSnap = await getDoc(profileRef);
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `profiles/${user.uid}`);
    }

    const adminFlag = isBootstrapped(user);
    if (!profileSnap.exists()) {
      const fullName = clamp(
        user.displayName || user.email?.split('@')[0] || 'Iqra User',
        100
      );
      const role = adminFlag ? 'admin' : 'pending';
      const wing = adminFlag ? 'Principal Office' : '';
      try {
        await setDoc(profileRef, {
          uid: user.uid,
          fullName,
          email: clamp(user.email || '', 150),
          phone: '',
          role,
          wing,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `profiles/${user.uid}`);
      }
      try {
        await setDoc(dirRef, {
          uid: user.uid,
          fullName,
          role,
          wing,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `directory/${user.uid}`);
      }
      return {
        uid: user.uid,
        fullName,
        email: user.email || '',
        phone: '',
        role,
        wing,
      };
    }

    const data = profileSnap.data();
    // Ensure directory doc exists too (self-healing if previously missing)
    try {
      const dirSnap = await getDoc(dirRef);
      if (!dirSnap.exists()) {
        await setDoc(dirRef, {
          uid: user.uid,
          fullName: clamp(data.fullName || user.displayName || 'Iqra User', 100),
          role: data.role || (adminFlag ? 'admin' : 'pending'),
          wing: clamp(data.wing || '', 60),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      console.warn('Directory sync warning:', err);
    }

    // Bootstrapped admin always keeps admin privilege even if profile doc had pending
    if (adminFlag && data.role !== 'admin') {
      try {
        await updateDoc(profileRef, {
          role: 'admin',
          updatedAt: serverTimestamp(),
        });
        await updateDoc(dirRef, {
          role: 'admin',
          updatedAt: serverTimestamp(),
        });
        data.role = 'admin';
      } catch (err) {
        console.warn('Admin role sync warning:', err);
      }
    }

    return data;
  }

  async function safeList(colName, constraints, label) {
    try {
      const q = query(collection(db, colName), ...constraints);
      const snap = await getDocs(q);
      return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, label || colName);
    }
  }

  async function loadAllData() {
    await loadPrincipalSettings();
    const isAdminUser = me.role === 'admin';
    const isTeacherUser = me.role === 'teacher';
    const isStaffUser = isAdminUser || isTeacherUser;

    if (isAdminUser) {
      const [
        students,
        attendance,
        messages,
        directory,
        profiles,
        staffAttendance,
        bankAccounts,
        salaries,
      ] = await Promise.all([
        safeList('students', [limit(100)]),
        safeList('attendance', [limit(300)]),
        safeList('messages', [limit(200)]),
        safeList('directory', [limit(150)]),
        safeList('profiles', [limit(150)]),
        safeList('staff_attendance', [limit(150)]),
        safeList('bank_accounts', [limit(100)]),
        safeList('salaries', [limit(150)]),
      ]);
      state = {
        students,
        attendance,
        messages,
        directory,
        profiles,
        staffAttendance,
        bankAccounts,
        salaries,
      };
    } else if (isTeacherUser) {
      const [
        students,
        attendance,
        messages,
        directory,
        staffAttendance,
        bankSnap,
        salaries,
      ] = await Promise.all([
        safeList('students', [limit(100)]),
        safeList('attendance', [limit(300)]),
        safeList('messages', [limit(200)]),
        safeList('directory', [limit(150)]),
        safeList('staff_attendance', [where('teacherId', '==', me.uid), limit(50)]),
        getDoc(doc(db, 'bank_accounts', me.uid)).catch((err) =>
          handleFirestoreError(err, OperationType.GET, `bank_accounts/${me.uid}`)
        ),
        safeList('salaries', [where('teacherId', '==', me.uid), limit(24)]),
      ]);
      state = {
        students,
        attendance,
        messages,
        directory,
        profiles: [me],
        staffAttendance,
        bankAccounts: bankSnap && bankSnap.exists() ? [{ id: bankSnap.id, ...bankSnap.data() }] : [],
        salaries,
      };
    } else if (me.role === 'parent') {
      const [students, attendance, messages, directory] = await Promise.all([
        safeList('students', [where('parentId', '==', me.uid), limit(20)]),
        safeList('attendance', [where('studentParentId', '==', me.uid), limit(100)]),
        safeList('messages', [where('studentParentId', '==', me.uid), limit(100)]),
        safeList('directory', [where('role', 'in', ['teacher', 'admin']), limit(50)]),
      ]);
      state = {
        students,
        attendance,
        messages,
        directory,
        profiles: [me],
        staffAttendance: [],
        bankAccounts: [],
        salaries: [],
      };
    } else if (me.role === 'student') {
      const [students, attendance, messages, directory] = await Promise.all([
        safeList('students', [where('userId', '==', me.uid), limit(10)]),
        safeList('attendance', [where('studentUserId', '==', me.uid), limit(100)]),
        safeList('messages', [where('studentUserId', '==', me.uid), limit(100)]),
        safeList('directory', [where('role', 'in', ['teacher', 'admin']), limit(50)]),
      ]);
      state = {
        students,
        attendance,
        messages,
        directory,
        profiles: [me],
        staffAttendance: [],
        bankAccounts: [],
        salaries: [],
      };
    }

    // Keep messages sorted chronologically
    state.messages.sort((a, b) => {
      const ta = a.createdAt?.toMillis ? a.createdAt.toMillis() : 0;
      const tb = b.createdAt?.toMillis ? b.createdAt.toMillis() : 0;
      return ta - tb;
    });

    // Keep students sorted by roll
    state.students.sort((a, b) =>
      String(a.roll || '').localeCompare(String(b.roll || ''), undefined, {
        numeric: true,
      })
    );

    if (!selectedStudentId || !state.students.some((s) => s.id === selectedStudentId)) {
      selectedStudentId = state.students[0]?.id || null;
    }

    renderCurrentPortal();
  }

  const getSelectedStudent = () =>
    state.students.find((s) => s.id === selectedStudentId) || state.students[0] || null;

  const todayOf = (studentId) =>
    state.attendance.find((a) => a.studentId === studentId && a.day === today) || null;

  const attStats = (studentId) => {
    const mine = state.attendance
      .filter((a) => a.studentId === studentId)
      .sort((a, b) => String(b.day).localeCompare(String(a.day)));
    const present = mine.filter((x) => x.status === 'present').length;
    const absent = mine.filter((x) => x.status === 'absent').length;
    const approvedPresent = mine.filter((x) => x.approved && x.status === 'present').length;
    const approvedAbsent = mine.filter((x) => x.approved && x.status === 'absent').length;
    const total = present + absent;
    const rate = total ? `${Math.round((1000 * present) / total) / 10}%` : '—';
    return { mine, present, absent, approvedPresent, approvedAbsent, total, rate };
  };

  const attLabel = (x) => {
    if (!x) return 'Pending Today';
    const base = x.status === 'present' ? 'Present' : 'Absent';
    return x.approved ? `Approved ${base}` : `${base} (Pending)`;
  };

  const pillClasses = (x) => {
    if (!x || !x.approved) {
      return 'bg-warning-container text-on-warning-container';
    }
    return x.status === 'present'
      ? 'bg-success-container text-on-success-container'
      : 'bg-light-error-container text-light-on-error-container';
  };

  function ensureStudentSelector(targetEl) {
    if (!targetEl) return;
    let wrap = $('iqra-student-picker-wrap');
    if (state.students.length <= 1) {
      wrap?.remove();
      return;
    }
    if (!wrap) {
      wrap = document.createElement('div');
      wrap.id = 'iqra-student-picker-wrap';
      wrap.className = 'flex items-center gap-2 text-sm';
      targetEl.insertAdjacentElement('afterbegin', wrap);
    }
    wrap.innerHTML = `
      <label for="iqra-student-picker" class="font-medium text-light-on-surface-variant">Student:</label>
      <select id="iqra-student-picker" class="rounded border border-light-outline-variant bg-white px-3 py-1.5 text-sm text-light-on-surface">
        ${state.students
          .map(
            (s) =>
              `<option value="${esc(s.id)}" ${s.id === selectedStudentId ? 'selected' : ''}>${esc(s.name)} (${esc(s.roll)})</option>`
          )
          .join('')}
      </select>
    `;
  }

  function renderCurrentPortal() {
    setText(
      'iqra-bar-user',
      `${me.fullName} • ${me.role.toUpperCase()}`
    );
    applyPrincipalToDOM();

    if (isStudentPage) renderStudentPortal();
    else if (isParentsPage) renderParentsPortal();
    else if (isTeacherPage) renderTeacherPortal();
    else if (isSuperPage) renderSuperPortal();
  }

  // ---------------- STUDENT PORTAL ----------------
  function renderStudentPortal() {
    const main = document.querySelector('main');
    if (main) ensureStudentSelector(main);

    const s = getSelectedStudent();
    const todayRec = s ? todayOf(s.id) : null;
    const stats = s ? attStats(s.id) : { mine: [], present: 0, absent: 0, rate: '—' };

    // Header name
    const headerSub = document.querySelector('header .font-mono');
    if (headerSub && s) {
      headerSub.previousElementSibling.textContent = s.name;
      headerSub.textContent = `${s.className || 'Class'} • Roll ${s.roll}`;
    } else if (headerSub && !s) {
      headerSub.previousElementSibling.textContent = me.fullName;
      headerSub.textContent = 'No student linked yet';
    }

    // Today status badge
    const badge = $('today-status-badge') || $('m-status-badge');
    if (badge) {
      badge.className = `inline-flex items-center gap-1.5 px-3 py-1 rounded-full font-body text-label-sm shrink-0 ${pillClasses(todayRec)}`;
    }
    setText('today-status-text', s ? attLabel(todayRec) : 'Not Linked');
    setText('m-status-badge', s ? attLabel(todayRec) : 'Not Linked');

    // KPI Cards (Desktop)
    setText('stat-rate', stats.rate);
    setText('stat-present', String(stats.present));
    setText('stat-absent', String(stats.absent));

    // KPI Strip (Mobile)
    const mStrip = document.querySelector('section.grid.grid-cols-3');
    if (mStrip && !isTeacherPage && !isParentsPage) {
      const vals = mStrip.querySelectorAll('.font-headline');
      if (vals.length >= 3) {
        vals[0].textContent = stats.rate;
        vals[1].textContent = String(stats.present);
        vals[2].textContent = String(stats.absent);
      }
    }

    // Desktop attendance log table
    const body = $('attendance-log-body');
    if (body) {
      if (!s) {
        body.innerHTML = `<tr><td colspan="4" class="py-6 px-4 text-center text-light-on-surface-variant">No student record linked yet. Admin can link or add students from the Super Admin dashboard.</td></tr>`;
      } else if (stats.mine.length === 0) {
        body.innerHTML = `<tr><td colspan="4" class="py-6 px-4 text-center text-light-on-surface-variant">No attendance records yet for ${esc(s.name)}. Mark today's attendance above!</td></tr>`;
      } else {
        body.innerHTML = stats.mine
          .map(
            (x) => `
          <tr data-status="${esc(x.status)}" ${activeStudentLogFilter !== 'all' && activeStudentLogFilter !== x.status ? 'hidden' : ''}>
            <td class="py-3.5 px-4 font-mono text-mono-md text-light-on-surface tabular-nums">${esc(formatDay(x.day))}</td>
            <td class="py-3.5 px-4">
              <span class="inline-flex items-center px-2.5 py-0.5 rounded-full font-body text-label-sm ${pillClasses(x)}">${esc(x.status === 'present' ? 'Present' : 'Absent')}</span>
            </td>
            <td class="py-3.5 px-4 font-body text-body-md text-light-on-surface">${esc(x.reason || (x.status === 'present' ? 'Present on time' : '—'))}</td>
            <td class="py-3.5 px-4 font-body text-body-md ${x.approved ? 'text-success' : 'text-warning'}">${x.approved ? 'Approved' : 'Pending Review'}</td>
          </tr>
        `
          )
          .join('');
      }
    }

    // Mobile attendance log cards
    const mList = $('m-log-list');
    if (mList) {
      if (!s || stats.mine.length === 0) {
        mList.innerHTML = `<div class="bg-white border border-light-outline-variant rounded-md p-4 text-sm text-light-on-surface-variant">${s ? 'No attendance records yet.' : 'No student record linked yet.'}</div>`;
      } else {
        mList.innerHTML = stats.mine
          .map(
            (x) => `
          <article class="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-md flex flex-col gap-gutter-xs">
            <div class="flex items-center justify-between">
              <span class="font-mono text-mono-md text-light-on-surface tabular-nums">${esc(formatDay(x.day))}</span>
              <span class="px-2.5 py-0.5 rounded-full font-body text-label-sm ${pillClasses(x)}">${esc(attLabel(x))}</span>
            </div>
            <p class="font-body text-body-md text-light-on-surface-variant">${esc(x.reason || (x.status === 'present' ? 'Present' : 'No reason noted'))}</p>
          </article>
        `
          )
          .join('');
      }
    }

    // Update filter tab styles
    document.querySelectorAll('.log-filter').forEach((btn) => {
      const active = (btn.dataset.filter || 'all').toLowerCase() === activeStudentLogFilter;
      btn.className = active
        ? 'log-filter px-3.5 py-1.5 rounded bg-light-primary text-light-on-primary font-body text-label-lg'
        : 'log-filter px-3.5 py-1.5 rounded bg-light-surface text-light-on-surface-variant border border-light-outline-variant font-body text-label-lg';
    });
  }

  // ---------------- PARENTS PORTAL ----------------
  function renderParentsPortal() {
    const main = document.querySelector('main');
    if (main) ensureStudentSelector(main);

    const s = getSelectedStudent();
    const todayRec = s ? todayOf(s.id) : null;
    const stats = s ? attStats(s.id) : { present: 0, absent: 0, rate: '—' };
    const msgs = s ? state.messages.filter((m) => m.studentId === s.id) : [];
    const teacherRemarks = msgs.filter((m) => m.senderRole === 'teacher' || m.senderRole === 'admin');

    const h1 = document.querySelector('h1');
    if (h1) {
      h1.textContent = s
        ? `${s.name} — ${attLabel(todayRec)}`
        : 'No student linked to this account yet';
    }

    // Desktop parent KPI grid
    const kpiGrid = document.querySelector('main > section:first-of-type div.grid-cols-4');
    if (kpiGrid) {
      const cards = kpiGrid.querySelectorAll('article');
      if (cards[0]) cards[0].querySelector('.font-headline').textContent = stats.rate;
      if (cards[1]) cards[1].querySelector('.font-headline').textContent = String(stats.present);
      if (cards[2]) cards[2].querySelector('.font-headline').textContent = String(stats.absent);
      if (cards[3]) {
        const badge = cards[3].querySelector('.rounded-full');
        if (badge) {
          badge.textContent = teacherRemarks.length
            ? teacherRemarks[teacherRemarks.length - 1].body.slice(0, 32)
            : 'No remarks yet';
        }
      }
    }

    // Mobile parent KPI grid
    const mParentStats = document.querySelector('main article .grid-cols-3');
    if (mParentStats) {
      const nums = mParentStats.querySelectorAll('.font-headline');
      if (nums.length >= 3) {
        nums[0].textContent = stats.rate;
        nums[1].textContent = String(stats.present);
        nums[2].textContent = String(stats.absent);
      }
    }

    // Teacher's Daily Remarks card (desktop)
    const remarkHeading = [...document.querySelectorAll('h2')].find((x) =>
      /Teacher's Daily Remarks/.test(x.textContent)
    );
    if (remarkHeading) {
      const container = remarkHeading.closest('article')?.querySelector('div.flex.flex-col.gap-gutter-sm');
      if (container) {
        if (teacherRemarks.length === 0) {
          container.innerHTML = `<div class="p-gutter-md rounded bg-light-surface border border-light-outline-variant text-sm text-light-on-surface-variant">No remarks sent from teacher yet.</div>`;
        } else {
          container.innerHTML = [...teacherRemarks]
            .reverse()
            .slice(0, 6)
            .map(
              (m) => `
            <div class="p-gutter-md rounded bg-light-surface border border-light-outline-variant flex flex-col gap-gutter-xs">
              <div class="flex items-center justify-between">
                <span class="font-mono text-mono-md text-light-primary">${esc(m.senderName)} • ${esc(formatTime(m.createdAt) || 'Today')}</span>
                <span class="px-2.5 py-0.5 rounded-full bg-success-container text-on-success-container font-body text-label-sm">${esc(m.category || 'Remark')}</span>
              </div>
              <p class="font-body text-body-md text-light-on-surface">${esc(m.body)}</p>
            </div>
          `
            )
            .join('');
        }
      }
    }

    // Chat thread (desktop + mobile)
    const thread = $('p-chat-thread') || $('mp-thread');
    if (thread) {
      if (msgs.length === 0) {
        thread.innerHTML = `<p class="text-sm text-light-on-surface-variant p-2">No messages yet. Start a conversation with the class teacher below.</p>`;
      } else {
        thread.innerHTML = msgs
          .map((m) => {
            const mine = m.senderId === me.uid;
            return `
            <div class="${mine ? 'bg-light-surface-variant self-end' : 'bg-light-surface-container-lowest border border-light-outline-variant self-start'} rounded p-gutter-sm flex flex-col gap-gutter-xs max-w-md w-fit">
              <span class="font-body text-label-sm ${mine ? 'text-light-on-surface-variant' : 'text-light-primary'}">${esc(m.senderName)}${mine ? ' (You)' : ''} • ${esc(formatTime(m.createdAt))}</span>
              <p class="font-body text-body-md text-light-on-surface">${esc(m.body)}</p>
            </div>
          `;
          })
          .join('');
        thread.scrollTop = thread.scrollHeight;
      }
    }
  }

  // ---------------- TEACHER ADMIN PANEL ----------------
  function renderTeacherPortal() {
    setText('header-teacher-name', me.fullName);
    setText('m-teacher-name', me.fullName);
    if ($('teacher-name-input') && document.activeElement !== $('teacher-name-input')) {
      $('teacher-name-input').value = me.fullName;
    }
    if ($('m-name-input') && document.activeElement !== $('m-name-input')) {
      $('m-name-input').value = me.fullName;
    }

    const selfRec = state.staffAttendance.find(
      (x) => x.teacherId === me.uid && x.day === today
    );
    const selfText = selfRec ? `Teacher: ${attLabel(selfRec)}` : 'Teacher: Pending';
    setText('header-self-badge', selfText);
    setText('m-self-badge', selfRec ? attLabel(selfRec) : 'Pending');

    const lockSelf = Boolean(selfRec && me.role !== 'admin');
    ['self-present-btn', 'self-absent-btn', 'm-self-present', 'm-self-absent'].forEach((id) => {
      if ($(id)) $(id).disabled = lockSelf;
    });
    if ($('self-lock-note')) $('self-lock-note').hidden = !selfRec;
    if ($('m-lock-note')) $('m-lock-note').hidden = !selfRec;

    // Bank account
    const bank = state.bankAccounts.find((b) => b.teacherId === me.uid);
    if (bank) {
      setText('bank-saved-badge', `Saved • ${bank.method}`);
      if ($('bank-method')) $('bank-method').value = bank.method;
      if ($('bank-title')) $('bank-title').value = bank.title;
      if ($('bank-number')) $('bank-number').value = bank.number;
      // Mobile bank inputs
      const mBankCard = $('m-save-bank')?.closest('article');
      if (mBankCard) {
        const sel = mBankCard.querySelector('select');
        const inputs = mBankCard.querySelectorAll('input');
        if (sel) sel.value = bank.method;
        if (inputs[0]) inputs[0].value = bank.title;
        if (inputs[1]) inputs[1].value = bank.number;
      }
    } else {
      setText('bank-saved-badge', 'Not saved yet');
    }

    // Class counters
    const totalCount = state.students.length;
    const presentCount = state.students.filter((s) => todayOf(s.id)?.status === 'present').length;
    const absentCount = state.students.filter((s) => todayOf(s.id)?.status === 'absent').length;
    setText('count-total', String(totalCount));
    setText('count-present', String(presentCount));
    setText('count-absent', String(absentCount));
    setText('m-total-students', String(totalCount));
    const mTeacherGrid = $('m-total-students')?.closest('section');
    if (mTeacherGrid) {
      const nums = mTeacherGrid.querySelectorAll('.font-headline');
      if (nums.length >= 3) {
        nums[0].textContent = String(totalCount);
        nums[1].textContent = String(presentCount);
        nums[2].textContent = String(absentCount);
      }
    }

    // Desktop roster table (preserving original clickable row design)
    const tbody = $('student-roster-body');
    if (tbody) {
      if (state.students.length === 0) {
        tbody.innerHTML = `<tr><td colspan="5" class="py-6 px-3 text-center text-light-on-surface-variant">No students yet. Use the "+ Add" form above to add your first student.</td></tr>`;
      } else {
        tbody.innerHTML = state.students
          .map((s) => {
            const t = todayOf(s.id);
            const selected = s.id === selectedStudentId;
            return `
            <tr class="student-row cursor-pointer hover:bg-light-surface-container-low ${selected ? 'bg-light-surface-container-low' : ''}" data-student-id="${esc(s.id)}">
              <td class="py-3.5 px-3 font-mono text-mono-md text-light-on-surface-variant tabular-nums">${esc(s.roll)}</td>
              <td class="py-3.5 px-3 font-body text-title-md text-light-primary underline">${esc(s.name)}</td>
              <td class="py-3.5 px-3"><span class="inline-flex items-center px-2.5 py-0.5 rounded-full font-body text-label-sm ${pillClasses(t)}">${esc(attLabel(t))}</span></td>
              <td class="py-3.5 px-3 font-body text-body-md text-light-on-surface-variant">${esc(t?.reason || s.className || '—')}</td>
              <td class="py-3.5 px-3 flex flex-wrap items-center gap-1.5">
                <button type="button" data-act="att-present" data-id="${esc(s.id)}" class="px-2.5 py-1 rounded bg-light-primary text-light-on-primary font-body text-label-sm">${t && !t.approved && t.status === 'present' ? 'Approve' : 'Present'}</button>
                <button type="button" data-act="att-absent" data-id="${esc(s.id)}" class="px-2.5 py-1 rounded border border-light-outline-variant text-light-secondary font-body text-label-sm">${t && !t.approved && t.status === 'absent' ? 'Approve Absent' : 'Absent'}</button>
              </td>
            </tr>
          `;
          })
          .join('');
      }
    }

    // Mobile roster cards
    const mHeading = [...document.querySelectorAll('h2')].find((x) =>
      /Student Approvals/.test(x.textContent)
    );
    if (mHeading && isTeacherPage) {
      let box = $('iqra-m-roster-list');
      if (!box) {
        const oldList = mHeading.nextElementSibling;
        if (oldList && !oldList.contains($('m-parent-note'))) {
          oldList.id = 'iqra-m-roster-list';
          box = oldList;
        }
      }
      if (box) {
        if (state.students.length === 0) {
          box.innerHTML = `<div class="bg-white border border-light-outline-variant rounded-md p-4 text-sm text-light-on-surface-variant">No students yet. Add students from desktop or Super Admin panel.</div>`;
        } else {
          box.innerHTML = state.students
            .map((s) => {
              const t = todayOf(s.id);
              const st = attStats(s.id);
              return `
              <article class="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-md flex flex-col gap-gutter-sm" data-student-id="${esc(s.id)}">
                <div class="flex items-center justify-between gap-gutter-sm">
                  <div class="flex flex-col">
                    <button type="button" data-act="select-student" data-id="${esc(s.id)}" class="text-left font-body text-title-md text-light-primary underline">${esc(s.name)} (${esc(s.roll)})</button>
                    <span class="font-body text-label-sm text-light-on-surface-variant">${st.present} Present • ${st.absent} Absent • ${st.rate}</span>
                  </div>
                  <span class="px-2.5 py-0.5 rounded-full font-body text-label-sm ${pillClasses(t)}">${esc(attLabel(t))}</span>
                </div>
                <div class="grid grid-cols-2 gap-gutter-sm">
                  <button type="button" data-act="att-present" data-id="${esc(s.id)}" class="py-1.5 rounded bg-light-primary text-light-on-primary font-body text-label-sm">Approve Present</button>
                  <button type="button" data-act="att-absent" data-id="${esc(s.id)}" class="py-1.5 rounded border border-light-outline-variant text-light-secondary font-body text-label-sm">Mark Absent</button>
                </div>
              </article>
            `;
            })
            .join('');
        }
      }
    }

    // Selected student detail panel (desktop) + chat preview
    const sel = getSelectedStudent();
    if (sel) {
      const st = attStats(sel.id);
      setText('detail-student-name', `${sel.name} (${sel.roll})`);
      setText('detail-parent-name', `Parent: ${sel.parentName || 'Not specified'}`);
      setText('detail-present', String(st.present));
      setText('detail-absent', String(st.absent));
      setText('detail-rate', st.rate);

      const mParentTitle = $('m-parent-note')?.closest('article')?.querySelector('span');
      if (mParentTitle) mParentTitle.textContent = `Message Parents (${sel.name})`;

      // Render mini chat thread above parent note input if not present
      const noteInput = $('parent-note-input') || $('m-parent-note');
      if (noteInput) {
        let chatBox = $('iqra-teacher-chat');
        if (!chatBox) {
          chatBox = document.createElement('div');
          chatBox.id = 'iqra-teacher-chat';
          chatBox.className =
            'bg-light-surface border border-light-outline-variant rounded p-2.5 max-h-40 overflow-y-auto flex flex-col gap-1.5 text-xs';
          noteInput.insertAdjacentElement('beforebegin', chatBox);
        }
        const msgs = state.messages.filter((m) => m.studentId === sel.id);
        chatBox.innerHTML = msgs.length
          ? msgs
              .map(
                (m) =>
                  `<p><strong class="text-light-primary">${esc(m.senderName)}:</strong> ${esc(m.body)}</p>`
              )
              .join('')
          : `<p class="text-light-on-surface-variant">No messages yet for ${esc(sel.name)}.</p>`;
        chatBox.scrollTop = chatBox.scrollHeight;
      }
    } else {
      setText('detail-student-name', 'No student selected');
      setText('detail-parent-name', 'Add a student to get started');
      setText('detail-present', '0');
      setText('detail-absent', '0');
      setText('detail-rate', '—');
    }
  }

  // ---------------- SUPER ADMIN / PRINCIPAL PANEL ----------------
  function renderSuperPortal() {
    applyPrincipalToDOM();

    // Live school-wide KPIs
    const studentsPresent = state.students.filter((s) => todayOf(s.id)?.status === 'present').length;
    const studentsAbsent = state.students.filter((s) => todayOf(s.id)?.status === 'absent').length;
    const teachersList = state.directory.filter((u) => u.role === 'teacher' || u.role === 'admin');
    const teachersPresent = teachersList.filter(
      (t) => state.staffAttendance.find((a) => a.teacherId === t.uid && a.day === today)?.status === 'present'
    ).length;
    const teachersAbsent = teachersList.filter(
      (t) => state.staffAttendance.find((a) => a.teacherId === t.uid && a.day === today)?.status === 'absent'
    ).length;

    const deskKpis = document.querySelectorAll('main > section:first-of-type .grid-cols-4 article');
    if (deskKpis.length >= 4) {
      deskKpis[0].querySelector('.font-headline').textContent = String(studentsPresent);
      deskKpis[0].querySelector('span:last-child').textContent = `Out of ${state.students.length} enrolled`;
      deskKpis[1].querySelector('.font-headline').textContent = String(studentsAbsent);
      deskKpis[2].querySelector('.font-headline').textContent = String(teachersPresent);
      deskKpis[2].querySelector('span:last-child').textContent = `Out of ${teachersList.length} staff`;
      deskKpis[3].querySelector('.font-headline').textContent = String(teachersAbsent);
    }

    const mobileKpis = document.querySelectorAll('main > section.grid-cols-2 .font-headline');
    if (mobileKpis.length >= 2) {
      mobileKpis[0].textContent = `${studentsPresent} / ${state.students.length}`;
      mobileKpis[1].textContent = `${teachersPresent} / ${teachersList.length}`;
    }

    // Faculty Attendance filter tab styles
    document.querySelectorAll('.fac-filter').forEach((btn) => {
      const active = (btn.dataset.facultyFilter || 'all') === activeFacultyFilter;
      btn.className = active
        ? 'fac-filter px-3 py-1.5 rounded bg-light-primary text-light-on-primary font-body text-label-sm'
        : 'fac-filter px-3 py-1.5 rounded bg-light-surface text-light-on-surface-variant border border-light-outline-variant font-body text-label-sm';
    });

    // Faculty attendance table (desktop)
    const fBody = $('faculty-body');
    if (fBody) {
      const filtered = teachersList.filter((t) => {
        const rec = state.staffAttendance.find((a) => a.teacherId === t.uid && a.day === today);
        if (activeFacultyFilter === 'all') return true;
        return rec?.status === activeFacultyFilter;
      });
      if (filtered.length === 0) {
        fBody.innerHTML = `<tr><td colspan="4" class="py-5 px-3 text-center text-light-on-surface-variant">No staff entries match this filter.</td></tr>`;
      } else {
        fBody.innerHTML = filtered
          .map((t) => {
            const rec = state.staffAttendance.find((a) => a.teacherId === t.uid && a.day === today);
            return `
            <tr data-status="${esc(rec?.status || 'pending')}">
              <td class="py-3 px-3 font-body text-title-md text-light-on-surface">${esc(t.fullName)}</td>
              <td class="py-3 px-3 font-body text-body-md text-light-on-surface-variant">${esc(t.wing || t.role)}</td>
              <td class="py-3 px-3"><span class="px-2.5 py-0.5 rounded-full font-body text-label-sm ${pillClasses(rec)}">${esc(attLabel(rec))}</span></td>
              <td class="py-3 px-3 flex flex-wrap items-center gap-1.5">
                <button type="button" data-act="staff-present" data-id="${esc(t.uid)}" class="px-2.5 py-1 rounded bg-light-primary text-light-on-primary font-body text-label-sm">Approve Present</button>
                <button type="button" data-act="staff-absent" data-id="${esc(t.uid)}" class="px-2.5 py-1 rounded border border-light-outline-variant text-light-secondary font-body text-label-sm">Mark Absent</button>
              </td>
            </tr>
          `;
          })
          .join('');
      }
    }

    // Teacher Salary & Receipts card (desktop)
    const salaryHeading = [...document.querySelectorAll('h2')].find((h) =>
      /Teacher Salary/.test(h.textContent)
    );
    const salaryContainer = salaryHeading?.closest('article')?.querySelector('div.flex.flex-col.gap-gutter-sm:last-of-type');
    if (salaryContainer && teachersList.length) {
      salaryContainer.innerHTML = teachersList
        .map((t) => {
          const bank = state.bankAccounts.find((b) => b.teacherId === t.uid);
          const sal = state.salaries.find((s) => s.teacherId === t.uid && s.month === month);
          const paid = Boolean(sal?.paid);
          const receiptLabel = pendingReceipts[t.uid] || sal?.receiptName || '';
          return `
          <div class="p-gutter-md rounded bg-light-surface border border-light-outline-variant flex flex-col gap-gutter-sm">
            <div class="flex items-center justify-between">
              <span class="font-headline text-title-md text-light-on-surface">${esc(t.fullName)}</span>
              <span class="px-2.5 py-0.5 rounded-full font-body text-label-sm ${paid ? 'bg-success-container text-on-success-container' : 'bg-warning-container text-on-warning-container'}">${paid ? 'Paid' : 'Salary Due'}</span>
            </div>
            <span class="font-mono text-mono-md text-light-on-surface-variant">${bank ? esc(`${bank.method} • ${bank.title} • ${bank.number}`) : 'No payout account saved yet'}</span>
            ${receiptLabel ? `<span class="text-xs text-success">Receipt: ${esc(receiptLabel)}</span>` : ''}
            <div class="flex flex-wrap items-center justify-between gap-gutter-sm pt-gutter-xs border-t border-light-outline-variant">
              <label class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-primary font-body text-label-sm cursor-pointer">
                <span>Upload Receipt</span>
                <input type="file" accept="image/*" class="sr-only" data-receipt-for="${esc(t.uid)}">
              </label>
              <button type="button" data-act="pay-salary" data-id="${esc(t.uid)}" class="px-3.5 py-1.5 rounded ${paid ? 'border border-light-outline-variant text-light-primary' : 'bg-light-primary text-light-on-primary'} font-body text-label-sm">${paid ? 'Update Receipt' : 'Mark Salary Paid'}</button>
            </div>
          </div>
        `;
        })
        .join('');
    }

    // Mobile faculty & salary cards
    const mFacSec = [...document.querySelectorAll('h2')].find((h) =>
      /Faculty Attendance Requests/.test(h.textContent)
    )?.closest('section');
    if (mFacSec && isSuperPage && !fBody) {
      const listDiv = mFacSec.querySelector('div.flex.flex-col.gap-gutter-sm');
      if (listDiv) {
        listDiv.innerHTML = teachersList
          .map((t) => {
            const rec = state.staffAttendance.find((a) => a.teacherId === t.uid && a.day === today);
            return `
            <article class="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-md flex flex-col gap-gutter-sm">
              <div class="flex items-center justify-between gap-gutter-sm">
                <div class="flex flex-col">
                  <span class="font-body text-title-md text-light-on-surface">${esc(t.fullName)}</span>
                  <span class="font-body text-label-sm text-light-on-surface-variant">${esc(t.wing || t.role)}</span>
                </div>
                <span class="px-2.5 py-0.5 rounded-full font-body text-label-sm ${pillClasses(rec)}">${esc(attLabel(rec))}</span>
              </div>
              <div class="grid grid-cols-2 gap-gutter-sm">
                <button type="button" data-act="staff-present" data-id="${esc(t.uid)}" class="py-1.5 rounded bg-light-primary text-light-on-primary font-body text-label-sm">Approve Present</button>
                <button type="button" data-act="staff-absent" data-id="${esc(t.uid)}" class="py-1.5 rounded border border-light-outline-variant text-light-secondary font-body text-label-sm">Mark Absent</button>
              </div>
            </article>
          `;
          })
          .join('');
      }
    }
    if ($('m-pay-sal') && teachersList.length) {
      const firstT = teachersList[0];
      const sal = state.salaries.find((s) => s.teacherId === firstT.uid && s.month === month);
      setText('m-sal-pill', sal?.paid ? 'Paid' : 'Due');
      $('m-pay-sal').dataset.act = 'pay-salary';
      $('m-pay-sal').dataset.id = firstT.uid;
    }

    // Styled Campus Management Panel (Roles, Student Linking, Quick Setup / Seed)
    let adminPanel = $('iqra-admin-tabs');
    if (!adminPanel) {
      adminPanel = document.createElement('section');
      adminPanel.id = 'iqra-admin-tabs';
      adminPanel.className =
        'bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg shadow-sm flex flex-col gap-gutter-md';
      document.querySelector('main')?.appendChild(adminPanel);
    }

    const tabBtn = (id, label) => `
      <button type="button" data-super-tab="${id}" class="px-3.5 py-2 rounded font-body text-label-sm ${
        activeSuperTab === id
          ? 'bg-light-primary text-light-on-primary'
          : 'bg-light-surface text-light-on-surface-variant border border-light-outline-variant'
      }">${label}</button>
    `;

    const roleOptions = (currentRole) =>
      ['pending', 'student', 'parent', 'teacher', 'admin']
        .map(
          (r) => `<option value="${r}" ${r === currentRole ? 'selected' : ''}>${r}</option>`
        )
        .join('');

    const userOptions = (role, currentUid) =>
      `<option value="">— Unlinked —</option>` +
      state.profiles
        .filter((u) => u.role === role)
        .map(
          (u) =>
            `<option value="${esc(u.uid)}" ${u.uid === currentUid ? 'selected' : ''}>${esc(u.fullName)} (${esc(u.email)})</option>`
        )
        .join('');

    let tabBody = '';
    if (activeSuperTab === 'roles') {
      tabBody = `
        <div class="overflow-x-auto">
          <table class="w-full text-left border-collapse text-sm">
            <thead>
              <tr class="border-b border-light-outline-variant text-light-on-surface-variant uppercase text-xs">
                <th class="py-2.5 px-3">User</th>
                <th class="py-2.5 px-3">Email</th>
                <th class="py-2.5 px-3">Wing / Class</th>
                <th class="py-2.5 px-3">Assigned Role</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-light-outline-variant">
              ${state.profiles
                .map(
                  (u) => `
                <tr>
                  <td class="py-2.5 px-3 font-medium">${esc(u.fullName)}</td>
                  <td class="py-2.5 px-3 font-mono text-xs text-light-on-surface-variant">${esc(u.email)}</td>
                  <td class="py-2.5 px-3 text-light-on-surface-variant">${esc(u.wing || '—')}</td>
                  <td class="py-2.5 px-3">
                    <select data-role-uid="${esc(u.uid)}" ${u.uid === me.uid && isBootstrapped(currentUser) ? 'disabled' : ''} class="rounded border border-light-outline-variant bg-light-surface px-2.5 py-1 text-sm">
                      ${roleOptions(u.role)}
                    </select>
                  </td>
                </tr>
              `
                )
                .join('')}
            </tbody>
          </table>
        </div>
      `;
    } else if (activeSuperTab === 'linking') {
      tabBody = state.students.length
        ? `
        <div class="overflow-x-auto">
          <table class="w-full text-left border-collapse text-sm">
            <thead>
              <tr class="border-b border-light-outline-variant text-light-on-surface-variant uppercase text-xs">
                <th class="py-2.5 px-3">Student</th>
                <th class="py-2.5 px-3">Class</th>
                <th class="py-2.5 px-3">Linked Student Account</th>
                <th class="py-2.5 px-3">Linked Parent Account</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-light-outline-variant">
              ${state.students
                .map(
                  (s) => `
                <tr>
                  <td class="py-2.5 px-3 font-medium">${esc(s.name)} <span class="font-mono text-xs text-light-on-surface-variant">(${esc(s.roll)})</span></td>
                  <td class="py-2.5 px-3">${esc(s.className || '—')}</td>
                  <td class="py-2.5 px-3">
                    <select data-link-field="userId" data-student-id="${esc(s.id)}" class="rounded border border-light-outline-variant bg-light-surface px-2.5 py-1 text-sm max-w-xs">
                      ${userOptions('student', s.userId)}
                    </select>
                  </td>
                  <td class="py-2.5 px-3">
                    <select data-link-field="parentId" data-student-id="${esc(s.id)}" class="rounded border border-light-outline-variant bg-light-surface px-2.5 py-1 text-sm max-w-xs">
                      ${userOptions('parent', s.parentId)}
                    </select>
                  </td>
                </tr>
              `
                )
                .join('')}
            </tbody>
          </table>
        </div>
      `
        : `<p class="text-sm text-light-on-surface-variant">No students added yet. Switch to the <strong>Add Student / Setup</strong> tab to add students or load sample records.</p>`;
    } else {
      tabBody = `
        <div class="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div class="md:col-span-3 flex flex-col gap-1">
            <label for="sa-new-stu-name" class="text-xs text-light-on-surface-variant">Student Name</label>
            <input id="sa-new-stu-name" type="text" placeholder="e.g. Ayesha Khan" class="rounded border border-light-outline-variant bg-light-surface px-3 py-2 text-sm">
          </div>
          <div class="md:col-span-2 flex flex-col gap-1">
            <label for="sa-new-stu-roll" class="text-xs text-light-on-surface-variant">Roll #</label>
            <input id="sa-new-stu-roll" type="text" placeholder="#14" class="rounded border border-light-outline-variant bg-light-surface px-3 py-2 text-sm font-mono">
          </div>
          <div class="md:col-span-2 flex flex-col gap-1">
            <label for="sa-new-stu-class" class="text-xs text-light-on-surface-variant">Class</label>
            <input id="sa-new-stu-class" type="text" value="Class 9-A" class="rounded border border-light-outline-variant bg-light-surface px-3 py-2 text-sm">
          </div>
          <div class="md:col-span-3 flex flex-col gap-1">
            <label for="sa-new-stu-parent" class="text-xs text-light-on-surface-variant">Parent Name</label>
            <input id="sa-new-stu-parent" type="text" placeholder="e.g. Tariq Mahmood" class="rounded border border-light-outline-variant bg-light-surface px-3 py-2 text-sm">
          </div>
          <div class="md:col-span-2">
            <button id="sa-add-student-btn" type="button" class="w-full py-2 px-3 rounded bg-light-primary text-light-on-primary font-body text-label-sm">+ Add Student</button>
          </div>
        </div>
        <div class="pt-3 border-t border-light-outline-variant flex flex-wrap items-center justify-between gap-2">
          <p class="text-xs text-light-on-surface-variant">Need starter records to test Student, Parents, and Teacher portals right away? Load a small one-time sample set (4 students + attendance + welcome remarks).</p>
          <button id="sa-seed-btn" type="button" class="px-4 py-2 rounded border border-light-primary text-light-primary font-body text-label-sm hover:bg-light-surface-container-low">Load Sample School Data</button>
        </div>
      `;
    }

    adminPanel.innerHTML = `
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 class="font-headline text-headline-md text-light-on-surface">Campus Accounts &amp; Setup</h2>
          <p class="font-body text-body-md text-light-on-surface-variant">Assign user roles, link student/parent logins, and manage school records.</p>
        </div>
        <div class="flex flex-wrap gap-2">
          ${tabBtn('roles', 'Role Management')}
          ${tabBtn('linking', 'Student Account Linking')}
          ${tabBtn('setup', 'Add Student / Setup')}
        </div>
      </div>
      <div>${tabBody}</div>
    `;
  }

  // ---------------- MUTATION ACTIONS ----------------
  async function submitStudentAttendance(status, reasonInputId) {
    const s = getSelectedStudent();
    if (!s) return toast('No student record linked yet.', 'error');
    const reason = clamp(val(reasonInputId), 300);
    if (status === 'absent' && !reason) {
      return toast('براہ کرم غیر حاضری کی وجہ لکھیں (Please enter absence reason).', 'error');
    }
    const attId = `${s.id}_${today}`;
    const existing = todayOf(s.id);
    const ref = doc(db, 'attendance', attId);
    const isStaffUser = me.role === 'teacher' || me.role === 'admin';
    try {
      if (existing) {
        if (existing.approved && !isStaffUser) {
          return toast('Today’s attendance is already approved by teacher.', 'info');
        }
        await updateDoc(ref, {
          status,
          reason,
          ...(isStaffUser ? { approved: true, approvedBy: me.uid } : {}),
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          studentId: s.id,
          studentUserId: s.userId || '',
          studentParentId: s.parentId || '',
          day: today,
          status,
          reason,
          approved: isStaffUser,
          markedBy: me.uid,
          approvedBy: isStaffUser ? me.uid : '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      if ($(reasonInputId)) $(reasonInputId).value = '';
      toast(`Marked ${status} for ${s.name}!`, 'success');
      await loadAllData();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `attendance/${attId}`);
    }
  }

  async function teacherApproveAttendance(studentId, status) {
    const s = state.students.find((x) => x.id === studentId);
    if (!s) return;
    const attId = `${studentId}_${today}`;
    const existing = todayOf(studentId);
    const ref = doc(db, 'attendance', attId);
    try {
      if (existing) {
        await updateDoc(ref, {
          status,
          reason: clamp(existing.reason || '', 300),
          approved: true,
          approvedBy: me.uid,
          studentUserId: s.userId || '',
          studentParentId: s.parentId || '',
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          studentId,
          studentUserId: s.userId || '',
          studentParentId: s.parentId || '',
          day: today,
          status,
          reason: status === 'present' ? 'Approved by teacher' : 'Marked absent by teacher',
          approved: true,
          markedBy: me.uid,
          approvedBy: me.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      toast(`${s.name}: ${status === 'present' ? 'Approved Present' : 'Marked Absent'}`, 'success');
      await loadAllData();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `attendance/${attId}`);
    }
  }

  async function submitSelfAttendance(status) {
    const recId = `${me.uid}_${today}`;
    const existing = state.staffAttendance.find(
      (x) => x.teacherId === me.uid && x.day === today
    );
    if (existing && me.role !== 'admin') {
      return toast('Already submitted and locked for Super Admin review.', 'info');
    }
    const ref = doc(db, 'staff_attendance', recId);
    try {
      if (existing && me.role === 'admin') {
        await updateDoc(ref, {
          status,
          approved: true,
          approvedBy: me.uid,
          teacherName: clamp(me.fullName, 100),
          wing: clamp(me.wing || '', 60),
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          teacherId: me.uid,
          teacherName: clamp(me.fullName, 100),
          wing: clamp(me.wing || 'Faculty', 60),
          day: today,
          status,
          approved: me.role === 'admin',
          approvedBy: me.role === 'admin' ? me.uid : '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      toast(`Self-attendance marked ${status}!`, 'success');
      await loadAllData();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `staff_attendance/${recId}`);
    }
  }

  async function approveStaffAttendance(teacherId, status) {
    const teacher = state.directory.find((u) => u.uid === teacherId);
    const recId = `${teacherId}_${today}`;
    const existing = state.staffAttendance.find(
      (x) => x.teacherId === teacherId && x.day === today
    );
    const ref = doc(db, 'staff_attendance', recId);
    try {
      if (existing) {
        await updateDoc(ref, {
          status,
          approved: true,
          approvedBy: me.uid,
          teacherName: clamp(teacher?.fullName || existing.teacherName || 'Teacher', 100),
          wing: clamp(teacher?.wing || existing.wing || '', 60),
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          teacherId,
          teacherName: clamp(teacher?.fullName || 'Teacher', 100),
          wing: clamp(teacher?.wing || 'Faculty', 60),
          day: today,
          status,
          approved: true,
          approvedBy: me.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      toast(`Staff attendance updated: ${status}`, 'success');
      await loadAllData();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `staff_attendance/${recId}`);
    }
  }

  async function sendMessage(inputId, studentId, category = 'Note') {
    const s = state.students.find((x) => x.id === studentId);
    const body = clamp(val(inputId), 1000);
    if (!s || !body) return toast('Please enter a message first.', 'error');
    const senderRole = ['student', 'parent', 'teacher', 'admin'].includes(me.role)
      ? me.role
      : 'parent';
    try {
      await addDoc(collection(db, 'messages'), {
        studentId: s.id,
        studentUserId: s.userId || '',
        studentParentId: s.parentId || '',
        senderId: me.uid,
        senderName: clamp(me.fullName, 100),
        senderRole,
        category: clamp(category, 40),
        body,
        createdAt: serverTimestamp(),
      });
      if ($(inputId)) $(inputId).value = '';
      if ($('parent-note-status')) {
        $('parent-note-status').hidden = false;
        setTimeout(() => {
          if ($('parent-note-status')) $('parent-note-status').hidden = true;
        }, 2500);
      }
      toast('Message sent!', 'success');
      await loadAllData();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'messages');
    }
  }

  async function addStudent(nameId, rollId, parentId, classId) {
    const name = clamp(val(nameId), 100);
    const roll = clamp(val(rollId), 20);
    const parentName = clamp(val(parentId), 100);
    const className = clamp(classId ? val(classId) : 'Class 9-A', 40) || 'Class 9-A';
    if (!name || !roll) return toast('Enter student name and roll number.', 'error');
    try {
      const ref = await addDoc(collection(db, 'students'), {
        name,
        roll,
        className,
        parentName,
        userId: '',
        parentId: '',
        createdBy: me.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      selectedStudentId = ref.id;
      if ($(nameId)) $(nameId).value = '';
      if ($(rollId)) $(rollId).value = '';
      if ($(parentId)) $(parentId).value = '';
      toast(`Added ${name} (${roll})!`, 'success');
      await loadAllData();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'students');
    }
  }

  async function saveBankAccount(method, title, number) {
    const cleanTitle = clamp(title, 100);
    const cleanNum = clamp(number, 40);
    const allowedMethod = ['JazzCash', 'Easypaisa', 'Bank Account'].includes(method)
      ? method
      : 'JazzCash';
    if (!cleanTitle || cleanNum.length < 4) {
      return toast('Enter valid account title and number.', 'error');
    }
    const ref = doc(db, 'bank_accounts', me.uid);
    try {
      await setDoc(ref, {
        teacherId: me.uid,
        method: allowedMethod,
        title: cleanTitle,
        number: cleanNum,
        updatedAt: serverTimestamp(),
      });
      toast('Salary payout account saved!', 'success');
      await loadAllData();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `bank_accounts/${me.uid}`);
    }
  }

  async function updateMyDisplayName(inputId) {
    const name = clamp(val(inputId), 100);
    if (!name) return toast('Display name cannot be empty.', 'error');
    try {
      await updateDoc(doc(db, 'profiles', me.uid), {
        fullName: name,
        updatedAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'directory', me.uid), {
        fullName: name,
        updatedAt: serverTimestamp(),
      });
      me.fullName = name;
      toast('Display name updated!', 'success');
      await loadAllData();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `profiles/${me.uid}`);
    }
  }

  async function savePrincipalInfo(nameId, phoneId) {
    const principalName = clamp(val(nameId), 100);
    const principalPhone = clamp(val(phoneId), 30);
    if (!principalName || principalPhone.length < 5) {
      return toast('Enter valid principal name and phone.', 'error');
    }
    try {
      await setDoc(doc(db, 'school_settings', 'principal'), {
        schoolName: DEFAULT_PRINCIPAL.schoolName,
        principalName,
        principalPhone,
        updatedBy: me.uid,
        updatedAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'profiles', me.uid), {
        fullName: principalName,
        phone: principalPhone,
        updatedAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'directory', me.uid), {
        fullName: principalName,
        updatedAt: serverTimestamp(),
      });
      me.fullName = principalName;
      me.phone = principalPhone;
      toast('Principal info updated across all portals!', 'success');
      await loadAllData();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'school_settings/principal');
    }
  }

  async function markSalaryPaid(teacherId) {
    const t = state.directory.find((u) => u.uid === teacherId);
    const salId = `${teacherId}_${month}`;
    const existing = state.salaries.find(
      (s) => s.teacherId === teacherId && s.month === month
    );
    const receiptName = clamp(pendingReceipts[teacherId] || existing?.receiptName || '', 120);
    try {
      await setDoc(doc(db, 'salaries', salId), {
        teacherId,
        teacherName: clamp(t?.fullName || existing?.teacherName || 'Teacher', 100),
        month,
        paid: true,
        receiptName,
        updatedBy: me.uid,
        updatedAt: serverTimestamp(),
      });
      toast(`Salary marked paid for ${t?.fullName || 'teacher'}!`, 'success');
      await loadAllData();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `salaries/${salId}`);
    }
  }

  async function seedSampleData() {
    const metaRef = doc(db, 'meta', 'sample_seed');
    try {
      const metaSnap = await getDoc(metaRef);
      if (metaSnap.exists() && metaSnap.data().seeded) {
        return toast('Sample school data is already loaded.', 'info');
      }
      const samples = [
        { id: 'stu_ayesha_14', name: 'Ayesha Khan', roll: '#14', className: 'Class 9-A', parentName: 'Tariq Mahmood', status: 'present', reason: 'On time (07:48 AM)', approved: true },
        { id: 'stu_hamza_08', name: 'Hamza Tariq', roll: '#08', className: 'Class 9-A', parentName: 'Tariq Javed', status: 'absent', reason: 'Fever — parent called office', approved: false },
        { id: 'stu_zainab_21', name: 'Zainab Raza', roll: '#21', className: 'Class 9-A', parentName: 'Razaullah Khan', status: 'present', reason: 'On time (07:52 AM)', approved: true },
        { id: 'stu_usman_19', name: 'Usman Siddiqui', roll: '#19', className: 'Class 9-A', parentName: 'Imran Siddiqui', status: 'absent', reason: 'Dental appointment', approved: false },
      ];
      const studentBatch = writeBatch(db);
      for (const s of samples) {
        studentBatch.set(doc(db, 'students', s.id), {
          name: s.name,
          roll: s.roll,
          className: s.className,
          parentName: s.parentName,
          userId: '',
          parentId: '',
          createdBy: me.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await studentBatch.commit();

      const childBatch = writeBatch(db);
      for (const s of samples) {
        childBatch.set(doc(db, 'attendance', `${s.id}_${today}`), {
          studentId: s.id,
          studentUserId: '',
          studentParentId: '',
          day: today,
          status: s.status,
          reason: s.reason,
          approved: s.approved,
          markedBy: me.uid,
          approvedBy: s.approved ? me.uid : '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      childBatch.set(doc(db, 'messages', 'msg_welcome_ayesha'), {
        studentId: 'stu_ayesha_14',
        studentUserId: '',
        studentParentId: '',
        senderId: me.uid,
        senderName: clamp(me.fullName, 100),
        senderRole: 'admin',
        category: 'Uniform Check',
        body: 'Uniform neat and clean. Ayesha completed her morning science quiz on time.',
        createdAt: serverTimestamp(),
      });
      childBatch.set(metaRef, {
        seeded: true,
        seededBy: me.uid,
        createdAt: serverTimestamp(),
      });
      await childBatch.commit();
      toast('Sample school data loaded into Firestore!', 'success');
      await loadAllData();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'meta/sample_seed');
    }
  }

  // ---------------- EVENT LISTENERS ----------------
  document.addEventListener('click', async (e) => {
    const t = e.target;
    const btn = t.closest('button');

    // Click student row in Teacher desktop table
    const row = t.closest('tr.student-row');
    if (row && !btn && row.dataset.studentId) {
      selectedStudentId = row.dataset.studentId;
      renderTeacherPortal();
      return;
    }

    if (!btn) return;

    // Student portal log filter tabs
    if (btn.classList.contains('log-filter')) {
      activeStudentLogFilter = (btn.dataset.filter || 'all').toLowerCase();
      renderStudentPortal();
      return;
    }

    // Super admin faculty filter tabs
    if (btn.classList.contains('fac-filter')) {
      activeFacultyFilter = (btn.dataset.facultyFilter || 'all').toLowerCase();
      renderSuperPortal();
      return;
    }

    // Super admin management tabs
    if (btn.dataset.superTab) {
      activeSuperTab = btn.dataset.superTab;
      renderSuperPortal();
      return;
    }

    // Teacher preset parent note buttons
    if (btn.classList.contains('preset-note-btn')) {
      if ($('parent-note-input')) {
        $('parent-note-input').value = btn.textContent.trim();
        $('parent-note-input').focus();
      }
      return;
    }

    if (!me) return;

    // Data-act handlers
    const act = btn.dataset.act;
    const id = btn.dataset.id;
    try {
      if (act === 'att-present' && id) return await teacherApproveAttendance(id, 'present');
      if (act === 'att-absent' && id) return await teacherApproveAttendance(id, 'absent');
      if (act === 'select-student' && id) {
        selectedStudentId = id;
        return renderTeacherPortal();
      }
      if (act === 'staff-present' && id) return await approveStaffAttendance(id, 'present');
      if (act === 'staff-absent' && id) return await approveStaffAttendance(id, 'absent');
      if (act === 'pay-salary' && id) return await markSalaryPaid(id);

      // ID-based handlers
      switch (btn.id) {
        case 'btn-mark-present':
          return await submitStudentAttendance('present', 'absence-reason-input');
        case 'btn-mark-absent':
          return await submitStudentAttendance('absent', 'absence-reason-input');
        case 'm-btn-present':
          return await submitStudentAttendance('present', 'm-reason-input');
        case 'm-btn-absent':
          return await submitStudentAttendance('absent', 'm-reason-input');
        case 'p-send-btn':
          return await sendMessage('p-msg-input', selectedStudentId, 'Parent Note');
        case 'mp-send':
          return await sendMessage('mp-input', selectedStudentId, 'Parent Note');
        case 'send-parent-note-btn':
          return await sendMessage('parent-note-input', selectedStudentId, 'Teacher Remark');
        case 'm-send-parent':
          return await sendMessage('m-parent-note', selectedStudentId, 'Teacher Remark');
        case 'self-present-btn':
        case 'm-self-present':
          return await submitSelfAttendance('present');
        case 'self-absent-btn':
        case 'm-self-absent':
          return await submitSelfAttendance('absent');
        case 'save-name-btn':
          return await updateMyDisplayName('teacher-name-input');
        case 'm-save-name':
          return await updateMyDisplayName('m-name-input');
        case 'save-bank-btn':
          return await saveBankAccount(val('bank-method'), val('bank-title'), val('bank-number'));
        case 'm-save-bank': {
          const card = btn.closest('article');
          const sel = card?.querySelector('select');
          const inputs = card?.querySelectorAll('input') || [];
          return await saveBankAccount(
            sel?.value || 'JazzCash',
            inputs[0]?.value || '',
            inputs[1]?.value || ''
          );
        }
        case 'add-student-btn':
          return await addStudent('new-student-name', 'new-student-roll', 'new-student-parent');
        case 'sa-add-student-btn':
          return await addStudent(
            'sa-new-stu-name',
            'sa-new-stu-roll',
            'sa-new-stu-parent',
            'sa-new-stu-class'
          );
        case 'sa-save-profile':
          return await savePrincipalInfo('sa-name-input', 'sa-phone-input');
        case 'm-sa-save':
          return await savePrincipalInfo('m-sa-name-in', 'm-sa-phone-in');
        case 'sa-seed-btn':
          return await seedSampleData();
        default:
          break;
      }
    } catch (err) {
      console.error(err);
      toast('Operation failed. Please check permissions or connection.', 'error');
    }
  });

  // Enter-key support on message inputs
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    if (e.target.id === 'p-msg-input') $('p-send-btn')?.click();
    else if (e.target.id === 'mp-input') $('mp-send')?.click();
    else if (e.target.id === 'm-parent-note') $('m-send-parent')?.click();
  });

  // Change listeners (student picker, role dropdown, student linking, receipt file)
  document.addEventListener('change', async (e) => {
    const t = e.target;
    if (t.id === 'iqra-student-picker') {
      selectedStudentId = t.value;
      renderCurrentPortal();
      return;
    }

    if (t.dataset.receiptFor) {
      const file = t.files?.[0];
      if (file) {
        pendingReceipts[t.dataset.receiptFor] = clamp(file.name, 120);
        toast(`Selected receipt: ${file.name}. Click Mark Paid / Update Receipt to save.`, 'info');
        renderSuperPortal();
      }
      return;
    }

    if (t.dataset.roleUid) {
      const uid = t.dataset.roleUid;
      const newRole = t.value;
      if (!['pending', 'student', 'parent', 'teacher', 'admin'].includes(newRole)) return;
      try {
        await updateDoc(doc(db, 'profiles', uid), {
          role: newRole,
          updatedAt: serverTimestamp(),
        });
        await updateDoc(doc(db, 'directory', uid), {
          role: newRole,
          updatedAt: serverTimestamp(),
        });
        const adminRef = doc(db, 'admins', uid);
        if (newRole === 'admin') {
          await setDoc(adminRef, {
            uid,
            grantedBy: me.uid,
            createdAt: serverTimestamp(),
          });
        } else if (uid !== me.uid) {
          await deleteDoc(adminRef).catch(() => {});
        }
        toast(`Role updated to ${newRole}`, 'success');
        await loadAllData();
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `profiles/${uid}`);
      }
      return;
    }

    if (t.dataset.linkField && t.dataset.studentId) {
      const field = t.dataset.linkField;
      const studentId = t.dataset.studentId;
      const linkedUid = t.value || '';
      if (!['userId', 'parentId'].includes(field)) return;
      try {
        await updateDoc(doc(db, 'students', studentId), {
          [field]: linkedUid,
          updatedAt: serverTimestamp(),
        });
        // Sync existing attendance records so linked parent/student immediately sees history
        const attField = field === 'userId' ? 'studentUserId' : 'studentParentId';
        const related = state.attendance.filter((a) => a.studentId === studentId);
        if (related.length) {
          const batch = writeBatch(db);
          related.forEach((a) => {
            batch.update(doc(db, 'attendance', a.id), {
              [attField]: linkedUid,
              updatedAt: serverTimestamp(),
            });
          });
          await batch.commit();
        }
        toast('Account link updated!', 'success');
        await loadAllData();
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `students/${studentId}`);
      }
    }
  });

  async function bootForUser(user) {
    currentUser = user;
    if (!user) {
      me = null;
      return showLoginScreen();
    }
    showLoading('پروفائل اور ڈیٹا لوڈ ہو رہا ہے…');
    try {
      me = await ensureProfile(user);
    } catch (err) {
      console.error(err);
      return showLoginScreen('Unable to load user profile from Firestore.');
    }

    if (me.role === 'pending') {
      return showLoginScreen('', true);
    }
    if (!needRoles.includes(me.role)) {
      return showLoginScreen(
        `آپ کے اکاؤنٹ (${me.role}) کو اس پورٹل کی اجازت نہیں ہے۔ Use the top bar to open your allowed portal.`
      );
    }

    veil.hidden = true;
    try {
      await loadAllData();
    } catch (err) {
      console.error(err);
      toast('Could not load Firestore records. Check console for details.', 'error');
    }
  }

  onAuthStateChanged(auth, (user) => {
    bootForUser(user);
  });
}

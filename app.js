import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.4.0/firebase-app.js';
import {
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  getAuth,
  onAuthStateChanged,
  reauthenticateWithCredential,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  updatePassword,
} from 'https://www.gstatic.com/firebasejs/11.4.0/firebase-auth.js';
import {
  addDoc,
  arrayUnion,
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
const CLASSES = [
  'Nursery',
  'Prep',
  'Class 1',
  'Class 2',
  'Class 3',
  'Class 4',
  'Class 5',
  'Class 6',
  'Class 7',
  'Class 8',
  'Class 9',
  'Class 10',
];

const OperationType = {
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write',
};

const pathClean =
  location.pathname.replace(/\/+$/, '').split('/').pop() || 'index.html';
const isPublic =
  /public_website/.test(pathClean) ||
  pathClean === 'index.html' ||
  pathClean === '';
const isStudentPage = /^student/.test(pathClean);
const isParentsPage = /^parents?/.test(pathClean);
const isTeacherPage = /^teacher/.test(pathClean);
const isSuperPage = /^(super|admin)/.test(pathClean);

const portalHref = (key) =>
  ({
    home: '/',
    student: '/student',
    parents: '/parent',
    teacher: '/teacher',
    super: '/super-admin',
  })[key] || '/';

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

// Normalize Registration Number -> strict uppercase key matching ^[A-Z0-9_-]+$
const normalizeRegKey = (raw) =>
  String(raw ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 40);

// Normalize CNIC -> 13 digits only
const normalizeCnicKey = (raw) =>
  String(raw ?? '')
    .replace(/\D/g, '')
    .slice(0, 13);

const formatCnicDisplay = (raw) => {
  const d = normalizeCnicKey(raw);
  if (d.length === 13) return `${d.slice(0, 5)}-${d.slice(5, 12)}-${d.slice(12)}`;
  return clamp(raw, 20);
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
  }, 3800);
}

const attLabel = (x) => {
  if (!x) return 'Pending Today';
  const base = x.status === 'present' ? 'Present' : 'Absent';
  return x.approved ? `Approved ${base}` : `${base} (Pending)`;
};

const pillClasses = (x) => {
  if (!x || !x.approved) return 'bg-warning-container text-on-warning-container';
  return x.status === 'present'
    ? 'bg-success-container text-on-success-container'
    : 'bg-light-error-container text-light-on-error-container';
};

// Initialize Firebase SDK from /firebase-applet-config.json
const cfg = await fetch('/firebase-applet-config.json').then((r) => {
  if (!r.ok) throw new Error('Unable to load Firebase configuration');
  return r.json();
});
const app = initializeApp(cfg);
const auth = getAuth(app);
const db = getFirestore(app, cfg.firestoreDatabaseId);
let secondaryAuthInstance = null;
function getSecondaryAuth() {
  if (!secondaryAuthInstance) {
    const secondaryApp = initializeApp(cfg, 'teacher-provisioner');
    secondaryAuthInstance = getAuth(secondaryApp);
  }
  return secondaryAuthInstance;
}

function formatAuthError(err) {
  const code = err?.code || '';
  if (code === 'auth/operation-not-allowed') {
    return 'Email/Password sign-in is not enabled yet in Firebase Console. Go to Firebase Console -> Authentication -> Sign-in method -> Email/Password -> Enable -> Save.';
  }
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
    return 'Incorrect email or password. Please check your credentials and try again.';
  }
  if (code === 'auth/email-already-in-use') {
    return 'An account with this email already exists.';
  }
  if (code === 'auth/weak-password') {
    return 'Password must be at least 6 characters long.';
  }
  if (code === 'auth/invalid-email') {
    return 'Please enter a valid email address.';
  }
  if (code === 'auth/too-many-requests') {
    return 'Too many attempts. Please wait a few minutes and try again.';
  }
  if (code === 'auth/requires-recent-login') {
    return 'Please sign out and sign in again before changing your password.';
  }
  return err instanceof Error ? err.message : String(err);
}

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
        auth.currentUser?.providerData?.map((p) => ({
          providerId: p.providerId,
          email: p.email,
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
if (typeof window !== 'undefined') testConnection();

let principal = { ...DEFAULT_PRINCIPAL };
async function loadPrincipalSettings() {
  try {
    const snap = await getDoc(doc(db, 'school_settings', 'principal'));
    if (snap.exists()) {
      const d = snap.data();
      principal = {
        schoolName: d.schoolName || DEFAULT_PRINCIPAL.schoolName,
        principalName: d.principalName || DEFAULT_PRINCIPAL.principalName,
        principalPhone: d.principalPhone || DEFAULT_PRINCIPAL.principalPhone,
      };
    }
  } catch (err) {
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

// =========================================================================
// 1. PUBLIC WEBSITE (No portal links visible; English only)
// =========================================================================
if (isPublic) {
  await loadPrincipalSettings();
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
}

// =========================================================================
// SHARED PORTAL CHROME (Top bar + Overlay)
// =========================================================================
function createPortalBar(logoutLabel, onLogout) {
  if ($('iqra-portal-bar')) return;
  const bar = document.createElement('div');
  bar.id = 'iqra-portal-bar';
  bar.className =
    'bg-[#003733] text-white text-xs sm:text-sm px-3 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2 border-b border-teal-900';
  bar.innerHTML = `
    <nav class="flex flex-wrap items-center gap-1" aria-label="Portal Navigation">
      <a href="${portalHref('home')}" class="px-2.5 py-1 rounded transition-colors text-teal-100 hover:bg-teal-800 hover:text-white">&larr; Home</a>
    </nav>
    <div class="flex items-center gap-2">
      <span id="iqra-bar-user" class="text-teal-100 hidden sm:inline"></span>
      <button id="iqra-bar-logout" type="button" hidden class="px-2.5 py-1 rounded bg-white/15 hover:bg-white/25 text-white font-medium">${esc(logoutLabel)}</button>
    </div>
  `;
  document.body.insertAdjacentElement('afterbegin', bar);
  $('iqra-bar-logout')?.addEventListener('click', onLogout);
}

function getVeil() {
  let veil = $('iqra-auth-veil');
  if (!veil) {
    veil = document.createElement('div');
    veil.id = 'iqra-auth-veil';
    veil.className =
      'fixed inset-0 z-[990] bg-[#F7FAF8] text-[#181C1C] flex items-center justify-center p-6';
    document.body.appendChild(veil);
  }
  return veil;
}

function showLoading(msg = 'Loading...') {
  const veil = getVeil();
  veil.hidden = false;
  veil.innerHTML = `
    <div class="bg-white border border-[#BDC9C6] rounded-xl shadow-sm p-8 max-w-md w-full text-center flex flex-col gap-3">
      <div class="w-10 h-10 mx-auto rounded-full border-4 border-[#D9E5E2] border-t-[#005C55] animate-spin"></div>
      <p class="font-semibold text-[#005C55]">${esc(msg)}</p>
    </div>
  `;
}

// =========================================================================
// 2. STUDENT PORTAL (/student) — Open via Registration Number
// =========================================================================
if (isStudentPage) {
  let activeStudent = null;
  let activeRegKey = '';
  let activeFilter = 'all';
  let localTodayReq = null;

  const SESSION_KEY = 'iqra_student_reg';

  createPortalBar('Switch Student', () => {
    sessionStorage.removeItem(SESSION_KEY);
    activeStudent = null;
    activeRegKey = '';
    localTodayReq = null;
    if ($('iqra-bar-logout')) $('iqra-bar-logout').hidden = true;
    setText('iqra-bar-user', '');
    showRegLogin();
  });

  function showRegLogin(errorMsg = '') {
    const veil = getVeil();
    veil.hidden = false;
    veil.innerHTML = `
      <div class="bg-white border border-[#BDC9C6] rounded-xl shadow-sm p-8 max-w-md w-full flex flex-col gap-4">
        <div class="flex items-center gap-3">
          <div class="w-11 h-11 rounded-lg bg-[#005C55] text-white flex items-center justify-center font-bold text-lg">IQ</div>
          <div>
            <h1 class="font-bold text-lg text-[#181C1C]">Student Portal</h1>
            <p class="text-xs text-[#005C55] font-medium">Iqra School Movement</p>
          </div>
        </div>
        <p class="text-sm text-[#3E4947]">Enter your <strong>Registration Number</strong> (from the school register) to open your attendance portal.</p>
        ${errorMsg ? `<div class="rounded-lg border border-red-200 bg-red-50 text-red-800 text-sm p-3">${esc(errorMsg)}</div>` : ''}
        <form id="iqra-reg-form" class="flex flex-col gap-3">
          <div class="flex flex-col gap-1">
            <label for="iqra-reg-input" class="text-xs font-semibold text-[#3E4947]">Registration Number</label>
            <input id="iqra-reg-input" type="text" required placeholder="e.g. REG-1001" class="w-full rounded-lg border border-[#BDC9C6] bg-[#F7FAF8] px-3.5 py-2.5 font-mono text-sm uppercase focus:border-[#005C55] focus:ring-1 focus:ring-[#005C55]">
          </div>
          <button type="submit" class="w-full py-2.5 px-4 rounded-lg bg-[#005C55] text-white font-semibold hover:bg-[#0F766E]">Continue</button>
        </form>
        <a href="/" class="text-center text-sm text-[#005C55] hover:underline pt-1">&larr; Back to School Website</a>
      </div>
    `;
    $('iqra-reg-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      await openStudentByReg(val('iqra-reg-input'));
    });
  }

  async function openStudentByReg(rawReg) {
    const regKey = normalizeRegKey(rawReg);
    if (!regKey) {
      return showRegLogin('Please enter a valid Registration Number (letters/numbers).');
    }
    showLoading('Checking Registration Number...');
    try {
      const lookupSnap = await getDoc(doc(db, 'student_lookup', regKey));
      if (!lookupSnap.exists()) {
        sessionStorage.removeItem(SESSION_KEY);
        return showRegLogin(`No student found with Registration Number "${rawReg}". Please ask your class teacher to add you first.`);
      }
      const lookup = lookupSnap.data();
      const cardSnap = await getDoc(doc(db, 'portal_cards', lookup.studentId));
      if (!cardSnap.exists()) {
        return showRegLogin('Student record is being initialized. Please ask your teacher to refresh.');
      }
      activeStudent = cardSnap.data();
      activeRegKey = regKey;
      sessionStorage.setItem(SESSION_KEY, regKey);

      // Check if student already submitted a pending request today
      try {
        const reqSnap = await getDoc(doc(db, 'portal_requests', `${lookup.studentId}_${today}`));
        localTodayReq = reqSnap.exists() ? reqSnap.data() : null;
      } catch {
        localTodayReq = null;
      }

      await loadPrincipalSettings();
      getVeil().hidden = true;
      if ($('iqra-bar-logout')) $('iqra-bar-logout').hidden = false;
      setText('iqra-bar-user', `${activeStudent.name} (${activeStudent.regNo})`);
      renderStudentView();
    } catch (err) {
      console.error(err);
      showRegLogin('Could not load student record. Please check your internet connection and try again.');
    }
  }

  function renderStudentView() {
    if (!activeStudent) return;
    const s = activeStudent;

    // Header name
    const headerSub = document.querySelector('header .font-mono');
    if (headerSub) {
      headerSub.previousElementSibling.textContent = s.name;
      headerSub.textContent = `${s.className} • Roll ${s.roll} • Reg ${s.regNo}`;
    }

    // Decide today status (prefer approved card record, else pending student request)
    let todayRec = null;
    if (s.todayDay === today && s.todayStatus) {
      todayRec = {
        status: s.todayStatus,
        reason: s.todayReason,
        approved: Boolean(s.todayApproved),
      };
    }
    if (localTodayReq && localTodayReq.day === today && (!todayRec || !todayRec.approved)) {
      todayRec = {
        status: localTodayReq.status,
        reason: localTodayReq.reason,
        approved: Boolean(localTodayReq.approved),
      };
    }

    const badge = $('today-status-badge') || $('m-status-badge');
    if (badge) {
      badge.className = `inline-flex items-center gap-1.5 px-3 py-1 rounded-full font-body text-label-sm shrink-0 ${pillClasses(todayRec)}`;
    }
    setText('today-status-text', attLabel(todayRec));
    setText('m-status-badge', attLabel(todayRec));

    // Summary counters
    setText('stat-rate', s.rate || '—');
    setText('stat-present', String(s.presentCount ?? 0));
    setText('stat-absent', String(s.absentCount ?? 0));
    const mStrip = document.querySelector('section.grid.grid-cols-3');
    if (mStrip) {
      const vals = mStrip.querySelectorAll('.font-headline');
      if (vals.length >= 3) {
        vals[0].textContent = s.rate || '—';
        vals[1].textContent = String(s.presentCount ?? 0);
        vals[2].textContent = String(s.absentCount ?? 0);
      }
    }

    // History table
    const history = Array.isArray(s.recentHistory) ? s.recentHistory : [];
    const body = $('attendance-log-body');
    if (body) {
      if (history.length === 0) {
        body.innerHTML = `<tr><td colspan="4" class="py-6 px-4 text-center text-light-on-surface-variant">No approved attendance records yet. Mark your attendance for today above.</td></tr>`;
      } else {
        body.innerHTML = history
          .map(
            (x) => `
          <tr data-status="${esc(x.status)}" ${activeFilter !== 'all' && activeFilter !== x.status ? 'hidden' : ''}>
            <td class="py-3.5 px-4 font-mono text-mono-md text-light-on-surface tabular-nums">${esc(formatDay(x.day))}</td>
            <td class="py-3.5 px-4"><span class="inline-flex items-center px-2.5 py-0.5 rounded-full font-body text-label-sm ${pillClasses(x)}">${esc(x.status === 'present' ? 'Present' : 'Absent')}</span></td>
            <td class="py-3.5 px-4 font-body text-body-md text-light-on-surface">${esc(x.reason || (x.status === 'present' ? 'Present on time' : '—'))}</td>
            <td class="py-3.5 px-4 font-body text-body-md ${x.approved ? 'text-success' : 'text-warning'}">${x.approved ? 'Approved' : 'Pending Teacher Approval'}</td>
          </tr>
        `
          )
          .join('');
      }
    }

    const mList = $('m-log-list');
    if (mList) {
      mList.innerHTML = history.length
        ? history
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
            .join('')
        : `<div class="bg-white border border-light-outline-variant rounded-md p-4 text-sm text-light-on-surface-variant">No attendance records yet.</div>`;
    }

    document.querySelectorAll('.log-filter').forEach((btn) => {
      const active = (btn.dataset.filter || 'all').toLowerCase() === activeFilter;
      btn.className = active
        ? 'log-filter px-3.5 py-1.5 rounded bg-light-primary text-light-on-primary font-body text-label-lg'
        : 'log-filter px-3.5 py-1.5 rounded bg-light-surface text-light-on-surface-variant border border-light-outline-variant font-body text-label-lg';
    });
  }

  async function submitPortalAttendance(status, reasonInputId) {
    if (!activeStudent) return;
    const reason = clamp(val(reasonInputId), 300);
    if (status === 'absent' && !reason) {
      return toast('Please enter a reason before marking absent.', 'error');
    }
    if (activeStudent.todayDay === today && activeStudent.todayApproved) {
      return toast('Today’s attendance has already been approved by your teacher.', 'info');
    }
    const reqId = `${activeStudent.studentId}_${today}`;
    const ref = doc(db, 'portal_requests', reqId);
    try {
      if (localTodayReq && !localTodayReq.approved) {
        await updateDoc(ref, {
          status,
          reason,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          studentId: activeStudent.studentId,
          regKey: activeRegKey,
          day: today,
          status,
          reason,
          approved: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      localTodayReq = { status, reason, day: today, approved: false };
      if ($(reasonInputId)) $(reasonInputId).value = '';
      toast(`Submitted ${status} for today. Waiting for teacher approval.`, 'success');
      renderStudentView();
    } catch (err) {
      console.error(err);
      toast('Could not submit attendance. Please try again.', 'error');
    }
  }

  document.addEventListener('click', async (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    if (btn.classList.contains('log-filter')) {
      activeFilter = (btn.dataset.filter || 'all').toLowerCase();
      return renderStudentView();
    }
    if (btn.id === 'btn-mark-present') return submitPortalAttendance('present', 'absence-reason-input');
    if (btn.id === 'btn-mark-absent') return submitPortalAttendance('absent', 'absence-reason-input');
    if (btn.id === 'm-btn-present') return submitPortalAttendance('present', 'm-reason-input');
    if (btn.id === 'm-btn-absent') return submitPortalAttendance('absent', 'm-reason-input');
  });

  const savedReg = sessionStorage.getItem(SESSION_KEY);
  if (savedReg) openStudentByReg(savedReg);
  else showRegLogin();
}

// =========================================================================
// 3. PARENTS PORTAL (/parent) — Open via Parent CNIC
// =========================================================================
if (isParentsPage) {
  let activeCnicKey = '';
  let parentName = '';
  let children = [];
  let selectedStudentId = null;

  const SESSION_KEY = 'iqra_parent_cnic';
  const localMsgKey = (sid) => `iqra_parent_pending_msgs_${sid}`;

  createPortalBar('Switch Parent', () => {
    sessionStorage.removeItem(SESSION_KEY);
    activeCnicKey = '';
    parentName = '';
    children = [];
    selectedStudentId = null;
    if ($('iqra-bar-logout')) $('iqra-bar-logout').hidden = true;
    setText('iqra-bar-user', '');
    showCnicLogin();
  });

  function showCnicLogin(errorMsg = '') {
    const veil = getVeil();
    veil.hidden = false;
    veil.innerHTML = `
      <div class="bg-white border border-[#BDC9C6] rounded-xl shadow-sm p-8 max-w-md w-full flex flex-col gap-4">
        <div class="flex items-center gap-3">
          <div class="w-11 h-11 rounded-lg bg-[#005C55] text-white flex items-center justify-center font-bold text-lg">IQ</div>
          <div>
            <h1 class="font-bold text-lg text-[#181C1C]">Parents Portal</h1>
            <p class="text-xs text-[#005C55] font-medium">Iqra School Movement</p>
          </div>
        </div>
        <p class="text-sm text-[#3E4947]">Enter <strong>Father’s or Mother’s 13-digit CNIC Number</strong> (with or without dashes) to view your child’s attendance, teacher remarks, and send messages.</p>
        ${errorMsg ? `<div class="rounded-lg border border-red-200 bg-red-50 text-red-800 text-sm p-3">${esc(errorMsg)}</div>` : ''}
        <form id="iqra-cnic-form" class="flex flex-col gap-3">
          <div class="flex flex-col gap-1">
            <label for="iqra-cnic-input" class="text-xs font-semibold text-[#3E4947]">Father or Mother CNIC</label>
            <input id="iqra-cnic-input" type="text" required placeholder="e.g. 61101-1234567-1" class="w-full rounded-lg border border-[#BDC9C6] bg-[#F7FAF8] px-3.5 py-2.5 font-mono text-sm focus:border-[#005C55] focus:ring-1 focus:ring-[#005C55]">
          </div>
          <button type="submit" class="w-full py-2.5 px-4 rounded-lg bg-[#005C55] text-white font-semibold hover:bg-[#0F766E]">Continue</button>
        </form>
        <a href="/" class="text-center text-sm text-[#005C55] hover:underline pt-1">&larr; Back to School Website</a>
      </div>
    `;
    $('iqra-cnic-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      await openParentByCnic(val('iqra-cnic-input'));
    });
  }

  async function openParentByCnic(rawCnic) {
    const cnicKey = normalizeCnicKey(rawCnic);
    if (cnicKey.length !== 13) {
      return showCnicLogin('Please enter a valid 13-digit CNIC number (e.g. 61101-1234567-1).');
    }
    showLoading('Verifying CNIC...');
    try {
      const lookupSnap = await getDoc(doc(db, 'parent_lookup', cnicKey));
      if (!lookupSnap.exists()) {
        sessionStorage.removeItem(SESSION_KEY);
        return showCnicLogin('No children found linked to this CNIC. Please ask the class teacher to register your CNIC with your child.');
      }
      const lookup = lookupSnap.data();
      parentName = lookup.parentName || 'Parent';
      const ids = Array.isArray(lookup.studentIds) ? lookup.studentIds.slice(0, 10) : [];
      const cards = await Promise.all(
        ids.map((id) => getDoc(doc(db, 'portal_cards', id)))
      );
      children = cards.filter((c) => c.exists()).map((c) => c.data());
      if (children.length === 0) {
        return showCnicLogin('No active student records found for this CNIC.');
      }
      activeCnicKey = cnicKey;
      selectedStudentId = children[0].studentId;
      sessionStorage.setItem(SESSION_KEY, cnicKey);

      await loadPrincipalSettings();
      getVeil().hidden = true;
      if ($('iqra-bar-logout')) $('iqra-bar-logout').hidden = false;
      setText('iqra-bar-user', `Parent: ${parentName}`);
      renderParentView();
    } catch (err) {
      console.error(err);
      showCnicLogin('Could not verify CNIC right now. Please check your connection and try again.');
    }
  }

  function renderParentView() {
    const s = children.find((c) => c.studentId === selectedStudentId) || children[0];
    if (!s) return;

    // Multi-child selector
    const main = document.querySelector('main');
    if (main) {
      let wrap = $('iqra-child-picker-wrap');
      if (children.length > 1) {
        if (!wrap) {
          wrap = document.createElement('div');
          wrap.id = 'iqra-child-picker-wrap';
          wrap.className = 'flex items-center gap-2 text-sm';
          main.insertAdjacentElement('afterbegin', wrap);
        }
        wrap.innerHTML = `
          <label for="iqra-child-picker" class="font-medium text-light-on-surface-variant">Select Child:</label>
          <select id="iqra-child-picker" class="rounded border border-light-outline-variant bg-white px-3 py-1.5 text-sm">
            ${children.map((c) => `<option value="${esc(c.studentId)}" ${c.studentId === s.studentId ? 'selected' : ''}>${esc(c.name)} (${esc(c.className)} • ${esc(c.roll)})</option>`).join('')}
          </select>
        `;
      } else {
        wrap?.remove();
      }
    }

    const headerMeta = document.querySelector('header .flex.flex-col.items-end');
    if (headerMeta) {
      headerMeta.children[0].textContent = parentName;
      headerMeta.children[1].textContent = `Parent of ${s.name} (${s.className} • ${s.roll})`;
    }

    const todayRec = s.todayDay === today && s.todayStatus
      ? { status: s.todayStatus, reason: s.todayReason, approved: Boolean(s.todayApproved) }
      : null;

    const h1 = document.querySelector('h1');
    if (h1) h1.textContent = `${s.name} — ${attLabel(todayRec)}`;

    // Combine synced messages from card with any just-sent local messages
    const serverMsgs = Array.isArray(s.recentMessages) ? s.recentMessages : [];
    let pendingLocal = [];
    try {
      pendingLocal = JSON.parse(sessionStorage.getItem(localMsgKey(s.studentId)) || '[]');
    } catch {
      pendingLocal = [];
    }
    const mergedMsgs = [...serverMsgs];
    for (const pm of pendingLocal) {
      if (!serverMsgs.some((sm) => sm.body === pm.body && sm.senderName === pm.senderName)) {
        mergedMsgs.push(pm);
      }
    }
    const teacherRemarks = mergedMsgs.filter((m) => m.senderRole === 'teacher' || m.senderRole === 'admin');

    // KPI Grid (Desktop)
    const kpiGrid = document.querySelector('main > section:first-of-type div.grid-cols-4');
    if (kpiGrid) {
      const kpiCards = kpiGrid.querySelectorAll('article');
      if (kpiCards[0]) kpiCards[0].querySelector('.font-headline').textContent = s.rate || '—';
      if (kpiCards[1]) kpiCards[1].querySelector('.font-headline').textContent = String(s.presentCount ?? 0);
      if (kpiCards[2]) kpiCards[2].querySelector('.font-headline').textContent = String(s.absentCount ?? 0);
      if (kpiCards[3]) {
        const badge = kpiCards[3].querySelector('.rounded-full');
        if (badge) {
          badge.textContent = teacherRemarks.length
            ? teacherRemarks[teacherRemarks.length - 1].body.slice(0, 32)
            : 'No remarks yet';
        }
      }
    }

    // Mobile KPI Grid
    const mParentStats = document.querySelector('main article .grid-cols-3');
    if (mParentStats) {
      const nums = mParentStats.querySelectorAll('.font-headline');
      if (nums.length >= 3) {
        nums[0].textContent = s.rate || '—';
        nums[1].textContent = String(s.presentCount ?? 0);
        nums[2].textContent = String(s.absentCount ?? 0);
      }
    }

    // Teacher's Daily Remarks
    const remarkHeading = [...document.querySelectorAll('h2')].find((x) =>
      /Teacher's Daily Remarks/.test(x.textContent)
    );
    if (remarkHeading) {
      const box = remarkHeading.closest('article')?.querySelector('div.flex.flex-col.gap-gutter-sm');
      if (box) {
        box.innerHTML = teacherRemarks.length
          ? [...teacherRemarks]
              .reverse()
              .slice(0, 6)
              .map(
                (m) => `
              <div class="p-gutter-md rounded bg-light-surface border border-light-outline-variant flex flex-col gap-gutter-xs">
                <div class="flex items-center justify-between">
                  <span class="font-mono text-mono-md text-light-primary">${esc(m.senderName)} • ${esc(m.time || 'Recent')}</span>
                  <span class="px-2.5 py-0.5 rounded-full bg-success-container text-on-success-container font-body text-label-sm">${esc(m.category || 'Remark')}</span>
                </div>
                <p class="font-body text-body-md text-light-on-surface">${esc(m.body)}</p>
              </div>
            `
              )
              .join('')
          : `<div class="p-gutter-md rounded bg-light-surface border border-light-outline-variant text-sm text-light-on-surface-variant">No teacher remarks yet.</div>`;
      }
    }

    // Chat thread
    const thread = $('p-chat-thread') || $('mp-thread');
    if (thread) {
      thread.innerHTML = mergedMsgs.length
        ? mergedMsgs
            .map((m) => {
              const isParent = m.senderRole === 'parent';
              return `
              <div class="${isParent ? 'bg-light-surface-variant self-end' : 'bg-light-surface-container-lowest border border-light-outline-variant self-start'} rounded p-gutter-sm flex flex-col gap-gutter-xs max-w-md w-fit">
                <span class="font-body text-label-sm ${isParent ? 'text-light-on-surface-variant' : 'text-light-primary'}">${esc(m.senderName)}${isParent ? ' (You)' : ''} • ${esc(m.time || '')}</span>
                <p class="font-body text-body-md text-light-on-surface">${esc(m.body)}</p>
              </div>
            `;
            })
            .join('')
        : `<p class="text-sm text-light-on-surface-variant p-2">No messages yet. Send a message to the class teacher below.</p>`;
      thread.scrollTop = thread.scrollHeight;
    }
  }

  async function sendParentMessage(inputId) {
    const s = children.find((c) => c.studentId === selectedStudentId) || children[0];
    const body = clamp(val(inputId), 1000);
    if (!s || !body) return toast('Please type a message first.', 'error');
    try {
      await addDoc(collection(db, 'portal_messages'), {
        studentId: s.studentId,
        cnicKey: activeCnicKey,
        senderName: clamp(parentName || 'Parent', 100),
        body,
        synced: false,
        createdAt: serverTimestamp(),
      });
      // Show immediately in parent's thread while teacher syncs it
      let list = [];
      try {
        list = JSON.parse(sessionStorage.getItem(localMsgKey(s.studentId)) || '[]');
      } catch {
        list = [];
      }
      list.push({
        senderName: parentName || 'Parent',
        senderRole: 'parent',
        category: 'Parent Note',
        body,
        time: new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }),
      });
      sessionStorage.setItem(localMsgKey(s.studentId), JSON.stringify(list.slice(-20)));
      if ($(inputId)) $(inputId).value = '';
      toast('Message sent to class teacher!', 'success');
      renderParentView();
    } catch (err) {
      console.error(err);
      toast('Could not send message. Please check your CNIC and try again.', 'error');
    }
  }

  document.addEventListener('change', (e) => {
    if (e.target.id === 'iqra-child-picker') {
      selectedStudentId = e.target.value;
      renderParentView();
    }
  });
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    if (btn.id === 'p-send-btn') sendParentMessage('p-msg-input');
    if (btn.id === 'mp-send') sendParentMessage('mp-input');
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    if (e.target.id === 'p-msg-input') $('p-send-btn')?.click();
    if (e.target.id === 'mp-input') $('mp-send')?.click();
  });

  const savedCnic = sessionStorage.getItem(SESSION_KEY);
  if (savedCnic) openParentByCnic(savedCnic);
  else showCnicLogin();
}

// =========================================================================
// 4. TEACHER & SUPER ADMIN PORTALS (/teacher, /super-admin) — Email & Password
// =========================================================================
if (isTeacherPage || isSuperPage) {
  const needRoles = isSuperPage ? ['admin'] : ['teacher', 'admin'];
  let currentUser = null;
  let me = null;
  let selectedClass = 'ALL';
  let superStudentClassFilter = 'ALL';
  let selectedStudentId = null;
  let activeFacultyFilter = 'all';
  let activeSuperTab = 'teachers';
  let pendingReceipts = {};
  let lastCreatedTeacher = null;
  let authSignupMode = false;

  let state = {
    students: [],
    attendance: [],
    portalRequests: [],
    portalMessages: [],
    messages: [],
    directory: [],
    profiles: [],
    staffAttendance: [],
    bankAccounts: [],
    salaries: [],
  };

  createPortalBar('Sign Out', async () => {
    await signOut(auth);
    location.href = '/';
  });

  function showStaffLogin(errorMsg = '', mode = 'login') {
    const veil = getVeil();
    veil.hidden = false;
    const title = isSuperPage ? 'Super Admin / Principal Control' : 'Teacher Admin Panel';
    let bodyHtml = '';

    if (mode === 'pending') {
      bodyHtml = `
        <div class="rounded-lg border border-amber-200 bg-amber-50 text-amber-900 text-sm p-3 flex flex-col gap-1">
          <strong>Account Pending Approval</strong>
          <span>Signed in as <b>${esc(currentUser?.email || '')}</b>. Please ask the Principal / Super Admin to assign your role as Teacher or Admin.</span>
        </div>
        <div class="flex gap-2">
          <button id="iqra-refresh-btn" type="button" class="flex-1 py-2.5 px-4 rounded-lg bg-[#005C55] text-white font-semibold hover:bg-[#0F766E]">Refresh Status</button>
          <button id="iqra-signout-btn" type="button" class="py-2.5 px-4 rounded-lg border border-[#BDC9C6] text-[#181C1C] font-medium hover:bg-[#F1F4F3]">Sign Out</button>
        </div>
      `;
    } else if (mode === 'verify') {
      bodyHtml = `
        <div class="rounded-lg border border-amber-200 bg-amber-50 text-amber-900 text-sm p-3 flex flex-col gap-1">
          <strong>Email Verification Required</strong>
          <span>Signed in as <b>${esc(currentUser?.email || '')}</b>. Please click the verification link in your email inbox to unlock Super Admin access.</span>
        </div>
        <div class="flex flex-col gap-2">
          <button id="iqra-send-verify-btn" type="button" class="w-full py-2.5 px-4 rounded-lg bg-[#005C55] text-white font-semibold hover:bg-[#0F766E]">Send Verification Email</button>
          <div class="flex gap-2">
            <button id="iqra-recheck-verify-btn" type="button" class="flex-1 py-2.5 px-4 rounded-lg border border-[#005C55] text-[#005C55] font-semibold hover:bg-[#F1F4F3]">I Verified — Refresh</button>
            <button id="iqra-signout-btn" type="button" class="py-2.5 px-4 rounded-lg border border-[#BDC9C6] text-[#181C1C] font-medium hover:bg-[#F1F4F3]">Sign Out</button>
          </div>
        </div>
      `;
    } else {
      const desc = isSuperPage
        ? authSignupMode
          ? `Create your Super Admin password for <strong>${esc(BOOTSTRAPPED_ADMIN_EMAIL)}</strong>, then verify your email once.`
          : 'Enter your Super Admin email and password to sign in.'
        : 'Enter the email and password provided by your Super Admin to sign in.';
      bodyHtml = `
        <p class="text-sm text-[#3E4947]">${desc}</p>
        <form id="iqra-staff-login-form" class="flex flex-col gap-3">
          <div class="flex flex-col gap-1">
            <label for="iqra-staff-email" class="text-xs font-semibold text-[#3E4947]">Email Address</label>
            <input id="iqra-staff-email" type="email" required autocomplete="username" placeholder="${isSuperPage ? esc(BOOTSTRAPPED_ADMIN_EMAIL) : 'teacher@iqraschool.pk'}" value="${isSuperPage && authSignupMode ? esc(BOOTSTRAPPED_ADMIN_EMAIL) : ''}" class="w-full rounded-lg border border-[#BDC9C6] bg-[#F7FAF8] px-3.5 py-2.5 text-sm focus:border-[#005C55] focus:ring-1 focus:ring-[#005C55]">
          </div>
          <div class="flex flex-col gap-1">
            <label for="iqra-staff-password" class="text-xs font-semibold text-[#3E4947]">${authSignupMode ? 'Create Password (min 6 characters)' : 'Password'}</label>
            <input id="iqra-staff-password" type="password" required minlength="6" autocomplete="${authSignupMode ? 'new-password' : 'current-password'}" placeholder="Enter password" class="w-full rounded-lg border border-[#BDC9C6] bg-[#F7FAF8] px-3.5 py-2.5 text-sm focus:border-[#005C55] focus:ring-1 focus:ring-[#005C55]">
          </div>
          <button type="submit" class="w-full py-2.5 px-4 rounded-lg bg-[#005C55] text-white font-semibold hover:bg-[#0F766E]">${authSignupMode ? 'Create Admin Password' : 'Sign In'}</button>
        </form>
        <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
          <button id="iqra-forgot-pass-btn" type="button" class="text-[#005C55] hover:underline">Forgot Password?</button>
          ${
            isSuperPage
              ? `<button id="iqra-toggle-signup-btn" type="button" class="text-[#005C55] hover:underline">${authSignupMode ? 'Already have a password? Sign In' : 'First-time Admin Setup'}</button>`
              : `<span class="text-[#3E4947]">Need a password? Ask Super Admin.</span>`
          }
        </div>
      `;
    }

    veil.innerHTML = `
      <div class="bg-white border border-[#BDC9C6] rounded-xl shadow-sm p-8 max-w-md w-full flex flex-col gap-4">
        <div class="flex items-center gap-3">
          <div class="w-11 h-11 rounded-lg bg-[#005C55] text-white flex items-center justify-center font-bold text-lg">IQ</div>
          <div>
            <h1 class="font-bold text-lg text-[#181C1C]">${esc(title)}</h1>
            <p class="text-xs text-[#005C55] font-medium">Iqra School Movement</p>
          </div>
        </div>
        ${errorMsg ? `<div class="rounded-lg border border-red-200 bg-red-50 text-red-800 text-sm p-3">${esc(errorMsg)}</div>` : ''}
        ${bodyHtml}
        <a href="/" class="text-center text-sm text-[#005C55] hover:underline pt-1">&larr; Back to School Website</a>
      </div>
    `;

    $('iqra-staff-login-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = val('iqra-staff-email');
      const password = $('iqra-staff-password')?.value || '';
      if (!email || !password) return;
      showLoading(authSignupMode ? 'Creating admin account...' : 'Signing in...');
      try {
        if (isSuperPage && authSignupMode) {
          const cred = await createUserWithEmailAndPassword(auth, email, password);
          await sendEmailVerification(cred.user).catch(() => {});
          authSignupMode = false;
          toast('Verification email sent! Check your inbox to unlock Super Admin.', 'success');
        } else {
          await signInWithEmailAndPassword(auth, email, password);
        }
      } catch (err) {
        showStaffLogin(formatAuthError(err), 'login');
      }
    });

    $('iqra-forgot-pass-btn')?.addEventListener('click', async () => {
      const email = val('iqra-staff-email');
      if (!email) {
        return toast('Enter your email address first, then click Forgot Password.', 'error');
      }
      try {
        await sendPasswordResetEmail(auth, email);
        toast(`Password reset link sent to ${email}.`, 'success');
      } catch (err) {
        toast(formatAuthError(err), 'error');
      }
    });

    $('iqra-toggle-signup-btn')?.addEventListener('click', () => {
      authSignupMode = !authSignupMode;
      showStaffLogin('', 'login');
    });

    $('iqra-send-verify-btn')?.addEventListener('click', async () => {
      if (!auth.currentUser) return;
      try {
        await sendEmailVerification(auth.currentUser);
        toast(`Verification email sent to ${auth.currentUser.email}.`, 'success');
      } catch (err) {
        toast(formatAuthError(err), 'error');
      }
    });

    $('iqra-recheck-verify-btn')?.addEventListener('click', async () => {
      if (!auth.currentUser) return;
      try {
        await auth.currentUser.reload();
        bootStaff(auth.currentUser);
      } catch (err) {
        toast(formatAuthError(err), 'error');
      }
    });

    $('iqra-refresh-btn')?.addEventListener('click', () => bootStaff(currentUser));
    $('iqra-signout-btn')?.addEventListener('click', async () => signOut(auth));
  }

  const isBootstrapped = (user) =>
    Boolean(user?.emailVerified && user.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL);

  async function ensureProfile(user) {
    const profileRef = doc(db, 'profiles', user.uid);
    const dirRef = doc(db, 'directory', user.uid);
    let snap;
    try {
      snap = await getDoc(profileRef);
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `profiles/${user.uid}`);
    }
    const adminFlag = isBootstrapped(user);
    if (!snap.exists()) {
      const fullName = clamp(user.displayName || user.email?.split('@')[0] || 'Staff Member', 100);
      const role = adminFlag ? 'admin' : 'pending';
      const wing = adminFlag ? 'Principal Office' : 'Faculty';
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
      await setDoc(dirRef, {
        uid: user.uid,
        fullName,
        role,
        wing,
        updatedAt: serverTimestamp(),
      });
      return { uid: user.uid, fullName, email: user.email || '', phone: '', role, wing };
    }
    const data = snap.data();
    const dirSnap = await getDoc(dirRef).catch(() => null);
    if (!dirSnap || !dirSnap.exists()) {
      await setDoc(dirRef, {
        uid: user.uid,
        fullName: clamp(data.fullName || 'Staff Member', 100),
        role: data.role || (adminFlag ? 'admin' : 'pending'),
        wing: clamp(data.wing || 'Faculty', 60),
        updatedAt: serverTimestamp(),
      }).catch(() => {});
    }
    if (adminFlag && data.role !== 'admin') {
      await updateDoc(profileRef, { role: 'admin', updatedAt: serverTimestamp() });
      await updateDoc(dirRef, { role: 'admin', updatedAt: serverTimestamp() });
      data.role = 'admin';
    }
    return data;
  }

  async function safeList(colName, constraints = []) {
    try {
      const q = query(collection(db, colName), ...constraints);
      const snap = await getDocs(q);
      return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, colName);
    }
  }

  // Helper: sync a student's non-PII summary to portal_cards/{studentId}
  async function syncPortalCard(student) {
    if (!student?.id) return;
    const regKey = student.regKey || normalizeRegKey(student.regNo || student.roll || student.id);
    if (!regKey) return;
    const att = state.attendance
      .filter((a) => a.studentId === student.id)
      .sort((a, b) => String(b.day).localeCompare(String(a.day)));
    const presentCount = att.filter((x) => x.status === 'present').length;
    const absentCount = att.filter((x) => x.status === 'absent').length;
    const total = presentCount + absentCount;
    const rate = total ? `${Math.round((1000 * presentCount) / total) / 10}%` : '—';
    const todayRec = att.find((x) => x.day === today) || null;
    const msgs = state.messages
      .filter((m) => m.studentId === student.id)
      .sort((a, b) => {
        const ta = a.createdAt?.toMillis ? a.createdAt.toMillis() : 0;
        const tb = b.createdAt?.toMillis ? b.createdAt.toMillis() : 0;
        return ta - tb;
      })
      .slice(-25)
      .map((m) => ({
        senderName: clamp(m.senderName || 'Teacher', 100),
        senderRole: m.senderRole || 'teacher',
        category: clamp(m.category || 'Remark', 40),
        body: clamp(m.body || '', 500),
        time: formatTime(m.createdAt) || '',
      }));
    const recentHistory = att.slice(0, 30).map((x) => ({
      day: x.day,
      status: x.status,
      reason: clamp(x.reason || '', 200),
      approved: Boolean(x.approved),
    }));

    await setDoc(doc(db, 'portal_cards', student.id), {
      studentId: student.id,
      regKey,
      regNo: clamp(student.regNo || regKey, 40),
      name: clamp(student.name, 100),
      roll: clamp(student.roll, 20),
      className: clamp(student.className || 'Class 9-A', 40),
      parentName: clamp(student.parentName || '', 100),
      presentCount,
      absentCount,
      rate,
      todayDay: todayRec ? todayRec.day : '',
      todayStatus: todayRec ? todayRec.status : '',
      todayReason: todayRec ? clamp(todayRec.reason || '', 300) : '',
      todayApproved: todayRec ? Boolean(todayRec.approved) : false,
      recentHistory,
      recentMessages: msgs,
      updatedAt: serverTimestamp(),
    });
  }

  // Sync any unsynced parent messages from portal_messages into staff messages & portal_cards
  async function ingestPendingParentMessages() {
    const unsynced = state.portalMessages.filter((pm) => !pm.synced);
    if (!unsynced.length) return;
    const touchedStudentIds = new Set();
    for (const pm of unsynced) {
      const s = state.students.find((x) => x.id === pm.studentId);
      if (!s) continue;
      try {
        await addDoc(collection(db, 'messages'), {
          studentId: s.id,
          studentUserId: s.userId || '',
          studentParentId: s.parentId || '',
          senderId: me.uid,
          senderName: clamp(pm.senderName || s.parentName || 'Parent', 100),
          senderRole: 'parent',
          category: 'Parent Note',
          body: clamp(pm.body, 1000),
          createdAt: serverTimestamp(),
        });
        await updateDoc(doc(db, 'portal_messages', pm.id), { synced: true });
        state.messages.push({
          studentId: s.id,
          senderName: pm.senderName || 'Parent',
          senderRole: 'parent',
          category: 'Parent Note',
          body: pm.body,
          createdAt: { toMillis: () => Date.now() },
        });
        touchedStudentIds.add(s.id);
      } catch (err) {
        console.warn('Could not sync parent message:', err);
      }
    }
    for (const sid of touchedStudentIds) {
      const s = state.students.find((x) => x.id === sid);
      if (s) await syncPortalCard(s).catch(() => {});
    }
  }

  async function loadAllData() {
    await loadPrincipalSettings();
    const isAdminUser = me.role === 'admin';
    const [
      students,
      attendance,
      portalRequests,
      portalMessages,
      messages,
      directory,
      staffAttendance,
      salaries,
    ] = await Promise.all([
      safeList('students', [limit(150)]),
      safeList('attendance', [limit(300)]),
      safeList('portal_requests', [where('day', '==', today), limit(150)]),
      safeList('portal_messages', [where('synced', '==', false), limit(100)]),
      safeList('messages', [limit(250)]),
      safeList('directory', [limit(150)]),
      isAdminUser
        ? safeList('staff_attendance', [limit(150)])
        : safeList('staff_attendance', [where('teacherId', '==', me.uid), limit(50)]),
      isAdminUser
        ? safeList('salaries', [limit(150)])
        : safeList('salaries', [where('teacherId', '==', me.uid), limit(24)]),
    ]);

    let profiles = [me];
    let bankAccounts = [];
    if (isAdminUser) {
      [profiles, bankAccounts] = await Promise.all([
        safeList('profiles', [limit(150)]),
        safeList('bank_accounts', [limit(100)]),
      ]);
    } else {
      const bSnap = await getDoc(doc(db, 'bank_accounts', me.uid)).catch(() => null);
      if (bSnap && bSnap.exists()) bankAccounts = [{ id: bSnap.id, ...bSnap.data() }];
    }

    messages.sort((a, b) => {
      const ta = a.createdAt?.toMillis ? a.createdAt.toMillis() : 0;
      const tb = b.createdAt?.toMillis ? b.createdAt.toMillis() : 0;
      return ta - tb;
    });
    students.sort((a, b) =>
      String(a.roll || '').localeCompare(String(b.roll || ''), undefined, { numeric: true })
    );

    state = {
      students,
      attendance,
      portalRequests,
      portalMessages,
      messages,
      directory,
      profiles,
      staffAttendance,
      bankAccounts,
      salaries,
    };

    // Pull in any new parent messages sent via CNIC portal
    await ingestPendingParentMessages();

    const filtered = getFilteredStudents();
    if (!selectedStudentId || !filtered.some((s) => s.id === selectedStudentId)) {
      selectedStudentId = filtered[0]?.id || state.students[0]?.id || null;
    }

    renderPortal();
  }

  const getFilteredStudents = () =>
    selectedClass === 'ALL'
      ? state.students
      : state.students.filter((s) => s.className === selectedClass);

  // Merge official attendance with student-submitted pending portal_requests for today
  const effectiveTodayOf = (studentId) => {
    const official = state.attendance.find((a) => a.studentId === studentId && a.day === today);
    const req = state.portalRequests.find((r) => r.studentId === studentId && r.day === today);
    if (official && official.approved) return official;
    if (req && !req.approved) return { ...req, fromPortal: true };
    return official || null;
  };

  const attStats = (studentId) => {
    const mine = state.attendance.filter((a) => a.studentId === studentId);
    const present = mine.filter((x) => x.status === 'present').length;
    const absent = mine.filter((x) => x.status === 'absent').length;
    const total = present + absent;
    const rate = total ? `${Math.round((1000 * present) / total) / 10}%` : '—';
    return { present, absent, total, rate };
  };

  function getAllClassOptions() {
    const extras = [...new Set(state.students.map((s) => s.className).filter((c) => c && !CLASSES.includes(c)))];
    return [...CLASSES, ...extras];
  }

  function renderClassSelectOptions(el, selectedVal, includeAll = true) {
    if (!el) return;
    const opts = getAllClassOptions();
    el.innerHTML =
      (includeAll ? `<option value="ALL" ${selectedVal === 'ALL' ? 'selected' : ''}>All Classes</option>` : '') +
      opts.map((c) => `<option value="${esc(c)}" ${c === selectedVal ? 'selected' : ''}>${esc(c)}</option>`).join('');
  }

  function renderPortal() {
    setText('iqra-bar-user', `${me.fullName} • ${me.role.toUpperCase()}`);
    if ($('iqra-bar-logout')) $('iqra-bar-logout').hidden = false;
    applyPrincipalToDOM();

    if (isTeacherPage) renderTeacher();
    else renderSuper();
  }

  function renderTeacher() {
    setText('header-teacher-name', me.fullName);
    setText('m-teacher-name', me.fullName);
    if ($('teacher-name-input') && document.activeElement !== $('teacher-name-input')) {
      $('teacher-name-input').value = me.fullName;
    }
    if ($('m-name-input') && document.activeElement !== $('m-name-input')) {
      $('m-name-input').value = me.fullName;
    }

    renderClassSelectOptions($('teacher-class-select'), selectedClass, true);
    renderClassSelectOptions($('m-teacher-class-select'), selectedClass, true);

    // Self attendance status & lock
    const selfRec = state.staffAttendance.find((x) => x.teacherId === me.uid && x.day === today);
    setText('header-self-badge', selfRec ? `Teacher: ${attLabel(selfRec)}` : 'Teacher: Not Marked');
    setText('m-self-badge', selfRec ? attLabel(selfRec) : 'Not Marked');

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
      const mBank = $('m-save-bank')?.closest('article');
      if (mBank) {
        const sel = mBank.querySelector('select');
        const inputs = mBank.querySelectorAll('input');
        if (sel) sel.value = bank.method;
        if (inputs[0]) inputs[0].value = bank.title;
        if (inputs[1]) inputs[1].value = bank.number;
      }
    } else {
      setText('bank-saved-badge', 'Not saved yet');
    }

    // Class-filtered roster
    const roster = getFilteredStudents();
    const presentCount = roster.filter((s) => effectiveTodayOf(s.id)?.status === 'present').length;
    const absentCount = roster.filter((s) => effectiveTodayOf(s.id)?.status === 'absent').length;
    setText('count-total', String(roster.length));
    setText('count-present', String(presentCount));
    setText('count-absent', String(absentCount));
    setText('m-total-students', String(roster.length));
    const mGrid = $('m-total-students')?.closest('section');
    if (mGrid) {
      const nums = mGrid.querySelectorAll('.font-headline');
      if (nums.length >= 3) {
        nums[0].textContent = String(roster.length);
        nums[1].textContent = String(presentCount);
        nums[2].textContent = String(absentCount);
      }
    }

    // Desktop table
    const tbody = $('student-roster-body');
    if (tbody) {
      tbody.innerHTML = roster.length
        ? roster
            .map((s) => {
              const t = effectiveTodayOf(s.id);
              const isSel = s.id === selectedStudentId;
              return `
              <tr class="student-row cursor-pointer hover:bg-light-surface-container-low ${isSel ? 'bg-light-surface-container-low' : ''}" data-student-id="${esc(s.id)}">
                <td class="py-3 px-3 font-mono text-mono-md text-light-on-surface-variant tabular-nums">
                  ${esc(s.roll)}<br><span class="text-xs text-light-primary">${esc(s.regNo || '')}</span>
                </td>
                <td class="py-3 px-3">
                  <span class="font-body text-title-md text-light-primary underline">${esc(s.name)}</span><br>
                  <span class="text-xs text-light-on-surface-variant">${esc(s.className)}</span>
                </td>
                <td class="py-3 px-3"><span class="inline-flex items-center px-2.5 py-0.5 rounded-full font-body text-label-sm ${pillClasses(t)}">${esc(attLabel(t))}</span></td>
                <td class="py-3 px-3 font-body text-body-md text-light-on-surface-variant">${esc(t?.reason || (t?.fromPortal ? 'Submitted via Student Portal' : '—'))}</td>
                <td class="py-3 px-3 flex flex-wrap items-center gap-1.5">
                  <button type="button" data-act="att-present" data-id="${esc(s.id)}" class="px-2.5 py-1 rounded bg-light-primary text-light-on-primary font-body text-label-sm">${t && !t.approved && t.status === 'present' ? 'Approve' : 'Present'}</button>
                  <button type="button" data-act="att-absent" data-id="${esc(s.id)}" class="px-2.5 py-1 rounded border border-light-outline-variant text-light-secondary font-body text-label-sm">${t && !t.approved && t.status === 'absent' ? 'Approve Absent' : 'Absent'}</button>
                </td>
              </tr>
            `;
            })
            .join('')
        : `<tr><td colspan="5" class="py-6 px-3 text-center text-light-on-surface-variant">No students in ${esc(selectedClass === 'ALL' ? 'the school yet' : selectedClass)}. Add a student using the form above.</td></tr>`;
    }

    // Mobile roster cards
    const mHeading = [...document.querySelectorAll('h2')].find((x) => /Student Approvals/.test(x.textContent));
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
        box.innerHTML = roster.length
          ? roster
              .map((s) => {
                const t = effectiveTodayOf(s.id);
                const st = attStats(s.id);
                return `
                <article class="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-md flex flex-col gap-gutter-sm">
                  <div class="flex items-center justify-between gap-2">
                    <div class="flex flex-col">
                      <button type="button" data-act="select-student" data-id="${esc(s.id)}" class="text-left font-body text-title-md text-light-primary underline">${esc(s.name)} (${esc(s.roll)})</button>
                      <span class="font-body text-label-sm text-light-on-surface-variant">${esc(s.className)} • Reg: ${esc(s.regNo || '—')}</span>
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
              .join('')
          : `<div class="bg-white border border-light-outline-variant rounded-md p-4 text-sm text-light-on-surface-variant">No students in this class yet.</div>`;
      }
    }

    // Selected student detail & chat panel
    const sel = state.students.find((s) => s.id === selectedStudentId) || roster[0] || null;
    if (sel) {
      selectedStudentId = sel.id;
      const st = attStats(sel.id);
      const fatherDisp = sel.fatherName || sel.parentName || '—';
      const motherDisp = sel.motherName || '—';
      const fCnicDisp = sel.fatherCnic || sel.parentCnic || '—';
      const mCnicDisp = sel.motherCnic || '—';
      const phoneDisp = sel.phone || '—';
      setText('detail-student-name', `${sel.name} (${sel.roll})`);
      setText(
        'detail-parent-name',
        `Class: ${sel.className} • Reg: ${sel.regNo || '—'} • Phone: ${phoneDisp} • Father: ${fatherDisp} (${fCnicDisp}) • Mother: ${motherDisp} (${mCnicDisp})`
      );
      setText('detail-present', String(st.present));
      setText('detail-absent', String(st.absent));
      setText('detail-rate', st.rate);

      const mTitle = $('m-parent-note')?.closest('article')?.querySelector('span');
      if (mTitle) mTitle.textContent = `Message Parents (${sel.name})`;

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
                  `<p><strong class="${m.senderRole === 'parent' ? 'text-slate-700' : 'text-light-primary'}">${esc(m.senderName)}:</strong> ${esc(m.body)}</p>`
              )
              .join('')
          : `<p class="text-light-on-surface-variant">No messages yet for ${esc(sel.name)}.</p>`;
        chatBox.scrollTop = chatBox.scrollHeight;
      }
    } else {
      setText('detail-student-name', 'No student selected');
      setText('detail-parent-name', 'Add a student above to get started');
      setText('detail-present', '0');
      setText('detail-absent', '0');
      setText('detail-rate', '—');
    }

    ensureChangePasswordCard();
  }

  function ensureChangePasswordCard() {
    if ($('iqra-change-pass-card')) return;
    const main = document.querySelector('main');
    if (!main) return;
    const card = document.createElement('section');
    card.id = 'iqra-change-pass-card';
    card.className =
      'bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-md shadow-sm flex flex-col gap-gutter-sm';
    card.innerHTML = `
      <div>
        <h2 class="font-headline text-title-md text-light-on-surface">Change My Password</h2>
        <p class="font-body text-body-md text-light-on-surface-variant">Update the password you use to sign in to this portal.</p>
      </div>
      <div class="grid grid-cols-1 md:grid-cols-12 gap-gutter-sm items-end">
        <div class="md:col-span-3 flex flex-col gap-1">
          <label for="iqra-cur-pass" class="text-xs text-light-on-surface-variant">Current Password</label>
          <input id="iqra-cur-pass" type="password" autocomplete="current-password" placeholder="Current password" class="w-full rounded border border-light-outline-variant bg-light-surface px-3 py-2 text-sm">
        </div>
        <div class="md:col-span-3 flex flex-col gap-1">
          <label for="iqra-new-pass" class="text-xs text-light-on-surface-variant">New Password (min 6)</label>
          <input id="iqra-new-pass" type="password" autocomplete="new-password" placeholder="New password" class="w-full rounded border border-light-outline-variant bg-light-surface px-3 py-2 text-sm">
        </div>
        <div class="md:col-span-3 flex flex-col gap-1">
          <label for="iqra-confirm-pass" class="text-xs text-light-on-surface-variant">Confirm New Password</label>
          <input id="iqra-confirm-pass" type="password" autocomplete="new-password" placeholder="Repeat new password" class="w-full rounded border border-light-outline-variant bg-light-surface px-3 py-2 text-sm">
        </div>
        <div class="md:col-span-3">
          <button id="iqra-update-pass-btn" type="button" class="w-full py-2 px-4 rounded bg-light-primary text-light-on-primary font-body text-label-sm hover:bg-light-primary-container">Update Password</button>
        </div>
      </div>
    `;
    main.appendChild(card);
  }

  function renderSuper() {
    applyPrincipalToDOM();

    const studentsPresent = state.students.filter((s) => effectiveTodayOf(s.id)?.status === 'present').length;
    const studentsAbsent = state.students.filter((s) => effectiveTodayOf(s.id)?.status === 'absent').length;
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

    // Faculty filter tabs
    document.querySelectorAll('.fac-filter').forEach((btn) => {
      const active = (btn.dataset.facultyFilter || 'all') === activeFacultyFilter;
      btn.className = active
        ? 'fac-filter px-3 py-1.5 rounded bg-light-primary text-light-on-primary font-body text-label-sm'
        : 'fac-filter px-3 py-1.5 rounded bg-light-surface text-light-on-surface-variant border border-light-outline-variant font-body text-label-sm';
    });

    // Faculty Attendance Requests table (desktop)
    const fBody = $('faculty-body');
    if (fBody) {
      const filtered = teachersList.filter((t) => {
        const rec = state.staffAttendance.find((a) => a.teacherId === t.uid && a.day === today);
        if (activeFacultyFilter === 'all') return true;
        return rec?.status === activeFacultyFilter;
      });
      fBody.innerHTML = filtered.length
        ? filtered
            .map((t) => {
              const rec = state.staffAttendance.find((a) => a.teacherId === t.uid && a.day === today);
              return `
              <tr data-status="${esc(rec?.status || 'pending')}">
                <td class="py-3 px-3 font-body text-title-md text-light-on-surface">${esc(t.fullName)}</td>
                <td class="py-3 px-3 font-body text-body-md text-light-on-surface-variant">${esc(t.wing || t.role)}</td>
                <td class="py-3 px-3"><span class="px-2.5 py-0.5 rounded-full font-body text-label-sm ${pillClasses(rec)}">${esc(rec ? attLabel(rec) : 'Not Marked')}</span></td>
                <td class="py-3 px-3 flex flex-wrap items-center gap-1.5">
                  <button type="button" data-act="staff-present" data-id="${esc(t.uid)}" class="px-2.5 py-1 rounded bg-light-primary text-light-on-primary font-body text-label-sm">Approve Present</button>
                  <button type="button" data-act="staff-absent" data-id="${esc(t.uid)}" class="px-2.5 py-1 rounded border border-light-outline-variant text-light-secondary font-body text-label-sm">Mark Absent</button>
                </td>
              </tr>
            `;
            })
            .join('')
        : `<tr><td colspan="4" class="py-5 px-3 text-center text-light-on-surface-variant">No staff entries match this filter.</td></tr>`;
    }

    // Teacher Salary & Receipts card (desktop)
    const salaryHeading = [...document.querySelectorAll('h2')].find((h) => /Teacher Salary/.test(h.textContent));
    const salaryBox = salaryHeading?.closest('article')?.querySelector('div.flex.flex-col.gap-gutter-sm:last-of-type');
    if (salaryBox && teachersList.length) {
      salaryBox.innerHTML = teachersList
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

    // Mobile faculty cards
    const mFacSec = [...document.querySelectorAll('h2')].find((h) => /Faculty Attendance Requests/.test(h.textContent))?.closest('section');
    if (mFacSec && isSuperPage && !fBody) {
      const listDiv = mFacSec.querySelector('div.flex.flex-col.gap-gutter-sm');
      if (listDiv) {
        listDiv.innerHTML = teachersList
          .map((t) => {
            const rec = state.staffAttendance.find((a) => a.teacherId === t.uid && a.day === today);
            return `
            <article class="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-md flex flex-col gap-gutter-sm">
              <div class="flex items-center justify-between gap-2">
                <div class="flex flex-col">
                  <span class="font-body text-title-md text-light-on-surface">${esc(t.fullName)}</span>
                  <span class="font-body text-label-sm text-light-on-surface-variant">${esc(t.wing || t.role)}</span>
                </div>
                <span class="px-2.5 py-0.5 rounded-full font-body text-label-sm ${pillClasses(rec)}">${esc(rec ? attLabel(rec) : 'Not Marked')}</span>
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

    // Super Admin Management Panel (Staff Roles, Students & Reg#/CNIC Directory, Add Student / Sample Setup)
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

    let tabBody = '';
    if (activeSuperTab === 'teachers') {
      tabBody = `
        <div class="bg-light-surface-container-low border border-light-outline-variant rounded-md p-gutter-md mb-4 flex flex-col gap-gutter-sm">
          <div>
            <h3 class="font-headline text-title-md text-light-on-surface">Create Teacher Account (Email &amp; Password)</h3>
            <p class="text-xs text-light-on-surface-variant">Assign an email and initial password to a teacher. They can log in at /teacher and change their password anytime.</p>
          </div>
          <div class="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            <div class="md:col-span-3 flex flex-col gap-1">
              <label for="sa-new-teacher-name" class="text-xs text-light-on-surface-variant">Teacher Name *</label>
              <input id="sa-new-teacher-name" type="text" placeholder="e.g. Ali Hassan" class="rounded border border-light-outline-variant bg-white px-3 py-2 text-sm">
            </div>
            <div class="md:col-span-2 flex flex-col gap-1">
              <label for="sa-new-teacher-wing" class="text-xs text-light-on-surface-variant">Wing / Subject</label>
              <input id="sa-new-teacher-wing" type="text" placeholder="e.g. Primary Wing" class="rounded border border-light-outline-variant bg-white px-3 py-2 text-sm">
            </div>
            <div class="md:col-span-3 flex flex-col gap-1">
              <label for="sa-new-teacher-email" class="text-xs text-light-on-surface-variant">Teacher Email *</label>
              <input id="sa-new-teacher-email" type="email" placeholder="ali@iqraschool.pk" class="rounded border border-light-outline-variant bg-white px-3 py-2 text-sm">
            </div>
            <div class="md:col-span-2 flex flex-col gap-1">
              <label for="sa-new-teacher-pass" class="text-xs text-light-on-surface-variant">Initial Password *</label>
              <input id="sa-new-teacher-pass" type="text" placeholder="Min 6 chars" class="rounded border border-light-outline-variant bg-white px-3 py-2 text-sm font-mono">
            </div>
            <div class="md:col-span-2">
              <button id="sa-create-teacher-btn" type="button" class="w-full py-2 px-3 rounded bg-light-primary text-light-on-primary font-body text-label-sm hover:bg-light-primary-container">+ Create Teacher</button>
            </div>
          </div>
          ${
            lastCreatedTeacher
              ? `
            <div class="rounded border border-emerald-200 bg-emerald-50 text-emerald-900 text-xs p-3 flex flex-wrap items-center justify-between gap-2">
              <span><strong>Teacher created:</strong> ${esc(lastCreatedTeacher.name)} — Email: <code class="font-mono bg-white px-1 rounded">${esc(lastCreatedTeacher.email)}</code> | Password: <code class="font-mono bg-white px-1 rounded">${esc(lastCreatedTeacher.password)}</code> (Share securely; teacher can change it after login.)</span>
              <button id="sa-dismiss-cred-btn" type="button" class="text-emerald-800 font-semibold hover:underline">Dismiss</button>
            </div>
          `
              : ''
          }
        </div>
        <div class="overflow-x-auto">
          <table class="w-full text-left border-collapse text-sm">
            <thead>
              <tr class="border-b border-light-outline-variant text-light-on-surface-variant uppercase text-xs">
                <th class="py-2.5 px-3">User</th>
                <th class="py-2.5 px-3">Email</th>
                <th class="py-2.5 px-3">Wing</th>
                <th class="py-2.5 px-3">Role</th>
                <th class="py-2.5 px-3">Password</th>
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
                      ${['pending', 'teacher', 'admin']
                        .map((r) => `<option value="${r}" ${r === u.role ? 'selected' : ''}>${r}</option>`)
                        .join('')}
                    </select>
                  </td>
                  <td class="py-2.5 px-3">
                    <button type="button" data-act="reset-staff-pass" data-email="${esc(u.email)}" class="px-2.5 py-1 rounded border border-light-outline-variant text-xs text-light-primary hover:bg-light-surface-container-low">Send Reset Email</button>
                  </td>
                </tr>
              `
                )
                .join('')}
            </tbody>
          </table>
        </div>
      `;
    } else if (activeSuperTab === 'students') {
      const classOpts = getAllClassOptions();
      const filteredStudents =
        superStudentClassFilter === 'ALL'
          ? state.students
          : state.students.filter((s) => s.className === superStudentClassFilter);
      tabBody = `
        <div class="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b border-light-outline-variant">
          <div class="flex items-center gap-2">
            <label for="sa-student-class-filter" class="text-xs font-semibold text-light-on-surface">Filter by Class:</label>
            <select id="sa-student-class-filter" class="rounded border border-light-outline-variant bg-light-surface px-3 py-1.5 text-sm">
              <option value="ALL" ${superStudentClassFilter === 'ALL' ? 'selected' : ''}>All Classes</option>
              ${classOpts.map((c) => `<option value="${esc(c)}" ${c === superStudentClassFilter ? 'selected' : ''}>${esc(c)}</option>`).join('')}
            </select>
          </div>
          <span class="text-xs text-light-on-surface-variant">Showing <strong>${filteredStudents.length}</strong> of <strong>${state.students.length}</strong> students</span>
        </div>
        ${
          filteredStudents.length
            ? `
          <div class="overflow-x-auto">
            <table class="w-full text-left border-collapse text-sm">
              <thead>
                <tr class="border-b border-light-outline-variant text-light-on-surface-variant uppercase text-xs">
                  <th class="py-2.5 px-3">Class</th>
                  <th class="py-2.5 px-3">Student &amp; Roll #</th>
                  <th class="py-2.5 px-3">Registration #</th>
                  <th class="py-2.5 px-3">Father Name &amp; CNIC</th>
                  <th class="py-2.5 px-3">Mother Name &amp; CNIC</th>
                  <th class="py-2.5 px-3">Phone #</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-light-outline-variant">
                ${filteredStudents
                  .map(
                    (s) => `
                  <tr>
                    <td class="py-2.5 px-3 font-medium whitespace-nowrap">${esc(s.className)}</td>
                    <td class="py-2.5 px-3">
                      <span class="font-medium text-light-on-surface">${esc(s.name)}</span><br>
                      <span class="font-mono text-xs text-light-on-surface-variant">${esc(s.roll)}</span>
                    </td>
                    <td class="py-2.5 px-3 font-mono text-xs font-semibold text-light-primary whitespace-nowrap">${esc(s.regNo || '—')}</td>
                    <td class="py-2.5 px-3">
                      <span class="text-light-on-surface">${esc(s.fatherName || s.parentName || '—')}</span><br>
                      <span class="font-mono text-xs text-light-on-surface-variant">${esc(s.fatherCnic || s.parentCnic || '—')}</span>
                    </td>
                    <td class="py-2.5 px-3">
                      <span class="text-light-on-surface">${esc(s.motherName || '—')}</span><br>
                      <span class="font-mono text-xs text-light-on-surface-variant">${esc(s.motherCnic || '—')}</span>
                    </td>
                    <td class="py-2.5 px-3 font-mono text-xs text-light-on-surface-variant whitespace-nowrap">${esc(s.phone || '—')}</td>
                  </tr>
                `
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
        `
            : `<p class="text-sm text-light-on-surface-variant">No students found in <strong>${esc(superStudentClassFilter === 'ALL' ? 'any class' : superStudentClassFilter)}</strong>. Teachers or admins can add students in the <strong>Add Student / Setup</strong> tab.</p>`
        }
      `;
    } else {
      tabBody = `
        <div class="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div class="md:col-span-3 flex flex-col gap-1">
            <label for="sa-new-stu-class" class="text-xs text-light-on-surface-variant">Class *</label>
            <select id="sa-new-stu-class" class="rounded border border-light-outline-variant bg-light-surface px-2.5 py-2 text-sm">
              ${CLASSES.map((c) => `<option value="${c}">${c}</option>`).join('')}
            </select>
          </div>
          <div class="md:col-span-3 flex flex-col gap-1">
            <label for="sa-new-stu-name" class="text-xs text-light-on-surface-variant">Student Name *</label>
            <input id="sa-new-stu-name" type="text" placeholder="Ayesha Khan" class="rounded border border-light-outline-variant bg-light-surface px-3 py-2 text-sm">
          </div>
          <div class="md:col-span-2 flex flex-col gap-1">
            <label for="sa-new-stu-reg" class="text-xs text-light-on-surface-variant">Registration # *</label>
            <input id="sa-new-stu-reg" type="text" placeholder="REG-1005" class="rounded border border-light-outline-variant bg-light-surface px-3 py-2 text-sm font-mono">
          </div>
          <div class="md:col-span-2 flex flex-col gap-1">
            <label for="sa-new-stu-roll" class="text-xs text-light-on-surface-variant">Roll #</label>
            <input id="sa-new-stu-roll" type="text" placeholder="#14" class="rounded border border-light-outline-variant bg-light-surface px-3 py-2 text-sm font-mono">
          </div>
          <div class="md:col-span-2 flex flex-col gap-1">
            <label for="sa-new-stu-phone" class="text-xs text-light-on-surface-variant">Phone Number</label>
            <input id="sa-new-stu-phone" type="tel" placeholder="0300-1234567" class="rounded border border-light-outline-variant bg-light-surface px-3 py-2 text-sm font-mono">
          </div>
          <div class="md:col-span-3 flex flex-col gap-1">
            <label for="sa-new-stu-father" class="text-xs text-light-on-surface-variant">Father Name</label>
            <input id="sa-new-stu-father" type="text" placeholder="Tariq Mahmood" class="rounded border border-light-outline-variant bg-light-surface px-3 py-2 text-sm">
          </div>
          <div class="md:col-span-3 flex flex-col gap-1">
            <label for="sa-new-stu-father-cnic" class="text-xs text-light-on-surface-variant">Father CNIC (ID #)</label>
            <input id="sa-new-stu-father-cnic" type="text" placeholder="61101-1234567-1" class="rounded border border-light-outline-variant bg-light-surface px-3 py-2 text-sm font-mono">
          </div>
          <div class="md:col-span-3 flex flex-col gap-1">
            <label for="sa-new-stu-mother" class="text-xs text-light-on-surface-variant">Mother Name</label>
            <input id="sa-new-stu-mother" type="text" placeholder="Sadia Tariq" class="rounded border border-light-outline-variant bg-light-surface px-3 py-2 text-sm">
          </div>
          <div class="md:col-span-3 flex flex-col gap-1">
            <label for="sa-new-stu-mother-cnic" class="text-xs text-light-on-surface-variant">Mother CNIC (ID #)</label>
            <input id="sa-new-stu-mother-cnic" type="text" placeholder="61101-7654321-2" class="rounded border border-light-outline-variant bg-light-surface px-3 py-2 text-sm font-mono">
          </div>
          <div class="md:col-span-12 flex justify-end">
            <button id="sa-add-student-btn" type="button" class="py-2 px-5 rounded bg-light-primary text-light-on-primary font-body text-label-sm">+ Add Student</button>
          </div>
        </div>
        <div class="pt-3 mt-3 border-t border-light-outline-variant flex flex-wrap items-center justify-between gap-2">
          <p class="text-xs text-light-on-surface-variant">Load starter sample records (4 students across Nursery, Class 1, Class 5, Class 9 with Reg # like <b>REG-1001</b> and Father/Mother CNICs).</p>
          <button id="sa-seed-btn" type="button" class="px-4 py-2 rounded border border-light-primary text-light-primary font-body text-label-sm hover:bg-light-surface-container-low">Load Sample School Data</button>
        </div>
      `;
    }

    adminPanel.innerHTML = `
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 class="font-headline text-headline-md text-light-on-surface">Staff Roles &amp; Student Directory</h2>
          <p class="font-body text-body-md text-light-on-surface-variant">Manage teacher access, filter students by class (Nursery–Class 10), and review Registration Numbers, Father/Mother CNICs, and phone numbers.</p>
        </div>
        <div class="flex flex-wrap gap-2">
          ${tabBtn('teachers', 'Staff Roles')}
          ${tabBtn('students', 'Students Directory')}
          ${tabBtn('setup', 'Add Student / Setup')}
        </div>
      </div>
      <div>${tabBody}</div>
    `;
  }

  // ---------------- STAFF MUTATIONS ----------------
  async function upsertParentLookup(cnicKey, parentName, studentId) {
    if (cnicKey.length !== 13) return;
    const pRef = doc(db, 'parent_lookup', cnicKey);
    const pSnap = await getDoc(pRef);
    if (pSnap.exists()) {
      await updateDoc(pRef, {
        parentName: parentName || pSnap.data().parentName || 'Parent',
        studentIds: arrayUnion(studentId),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(pRef, {
        cnicKey,
        parentName: parentName || 'Parent',
        studentIds: [studentId],
        updatedAt: serverTimestamp(),
      });
    }
  }

  async function addStudentRecord({
    name,
    regNo,
    roll,
    className,
    fatherName,
    motherName,
    fatherCnic,
    motherCnic,
    phone,
  }) {
    const cleanName = clamp(name, 100);
    const cleanRegNo = clamp(regNo, 40).toUpperCase();
    const regKey = normalizeRegKey(cleanRegNo);
    const cleanRoll = clamp(roll || cleanRegNo, 20);
    const cleanClass = clamp(className || 'ALL', 40);
    const cleanFather = clamp(fatherName, 100);
    const cleanMother = clamp(motherName, 100);
    const cleanParent = cleanFather || cleanMother || '';
    const fatherCnicKey = normalizeCnicKey(fatherCnic);
    const motherCnicKey = normalizeCnicKey(motherCnic);
    const displayFatherCnic = fatherCnicKey.length === 13 ? formatCnicDisplay(fatherCnicKey) : '';
    const displayMotherCnic = motherCnicKey.length === 13 ? formatCnicDisplay(motherCnicKey) : '';
    const primaryCnicKey = fatherCnicKey || motherCnicKey || '';
    const primaryCnicDisplay = displayFatherCnic || displayMotherCnic || '';
    const cleanPhone = clamp(phone, 30);

    if (!cleanName || !regKey) {
      toast('Enter Student Name and Registration #.', 'error');
      return false;
    }
    if (fatherCnic && fatherCnicKey.length !== 13) {
      toast('Father CNIC must be 13 digits (e.g. 61101-1234567-1).', 'error');
      return false;
    }
    if (motherCnic && motherCnicKey.length !== 13) {
      toast('Mother CNIC must be 13 digits (e.g. 61101-7654321-2).', 'error');
      return false;
    }
    if (cleanClass === 'ALL') {
      toast('Please choose a specific class (Nursery–Class 10) before adding a student.', 'error');
      return false;
    }

    try {
      // Ensure Registration Number is unique
      const dupSnap = await getDoc(doc(db, 'student_lookup', regKey));
      if (dupSnap.exists()) {
        toast(`Registration # "${cleanRegNo}" is already assigned to another student.`, 'error');
        return false;
      }

      const stuRef = await addDoc(collection(db, 'students'), {
        name: cleanName,
        regNo: cleanRegNo,
        regKey,
        roll: cleanRoll,
        className: cleanClass,
        fatherName: cleanFather,
        motherName: cleanMother,
        parentName: cleanParent,
        fatherCnic: displayFatherCnic,
        fatherCnicKey,
        motherCnic: displayMotherCnic,
        motherCnicKey,
        parentCnic: primaryCnicDisplay,
        cnicKey: primaryCnicKey,
        phone: cleanPhone,
        userId: '',
        parentId: '',
        createdBy: me.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const studentObj = {
        id: stuRef.id,
        name: cleanName,
        regNo: cleanRegNo,
        regKey,
        roll: cleanRoll,
        className: cleanClass,
        fatherName: cleanFather,
        motherName: cleanMother,
        parentName: cleanParent,
        fatherCnic: displayFatherCnic,
        fatherCnicKey,
        motherCnic: displayMotherCnic,
        motherCnicKey,
        parentCnic: primaryCnicDisplay,
        cnicKey: primaryCnicKey,
        phone: cleanPhone,
      };

      // Write student lookup doc (for /student login via Registration #)
      await setDoc(doc(db, 'student_lookup', regKey), {
        studentId: stuRef.id,
        regNo: cleanRegNo,
        name: cleanName,
        roll: cleanRoll,
        className: cleanClass,
        updatedAt: serverTimestamp(),
      });

      // Write / update parent lookup docs for BOTH Father CNIC and Mother CNIC
      if (fatherCnicKey.length === 13) {
        await upsertParentLookup(fatherCnicKey, cleanFather || cleanMother || 'Father', stuRef.id);
      }
      if (motherCnicKey.length === 13 && motherCnicKey !== fatherCnicKey) {
        await upsertParentLookup(motherCnicKey, cleanMother || cleanFather || 'Mother', stuRef.id);
      }

      // Initialize portal card summary
      await syncPortalCard(studentObj);

      selectedStudentId = stuRef.id;
      toast(`Added ${cleanName} (Reg: ${cleanRegNo}) to ${cleanClass}!`, 'success');
      await loadAllData();
      return true;
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'students');
      return false;
    }
  }

  async function approveStudentAttendance(studentId, status) {
    const s = state.students.find((x) => x.id === studentId);
    if (!s) return;
    const attId = `${studentId}_${today}`;
    const existing = state.attendance.find((a) => a.studentId === studentId && a.day === today);
    const req = state.portalRequests.find((r) => r.studentId === studentId && r.day === today);
    const reason = clamp(
      req?.reason || existing?.reason || (status === 'present' ? 'Approved by teacher' : 'Marked absent by teacher'),
      300
    );

    try {
      const ref = doc(db, 'attendance', attId);
      if (existing) {
        await updateDoc(ref, {
          status,
          reason,
          approved: true,
          approvedBy: me.uid,
          updatedAt: serverTimestamp(),
        });
        existing.status = status;
        existing.reason = reason;
        existing.approved = true;
      } else {
        await setDoc(ref, {
          studentId,
          studentUserId: s.userId || '',
          studentParentId: s.parentId || '',
          day: today,
          status,
          reason,
          approved: true,
          markedBy: me.uid,
          approvedBy: me.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        state.attendance.push({ studentId, day: today, status, reason, approved: true });
      }

      // Mark any pending portal_request as approved
      if (req && !req.approved) {
        await updateDoc(doc(db, 'portal_requests', req.id), {
          status,
          reason,
          approved: true,
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }

      // Refresh portal card so /student and /parent immediately reflect the approval
      await syncPortalCard(s);
      toast(`${s.name}: ${status === 'present' ? 'Approved Present' : 'Marked Absent'}`, 'success');
      await loadAllData();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `attendance/${attId}`);
    }
  }

  async function submitSelfAttendance(status) {
    const recId = `${me.uid}_${today}`;
    const existing = state.staffAttendance.find((x) => x.teacherId === me.uid && x.day === today);
    if (existing && me.role !== 'admin') {
      return toast('Already submitted and locked for Super Admin review.', 'info');
    }
    try {
      const ref = doc(db, 'staff_attendance', recId);
      if (existing && me.role === 'admin') {
        await updateDoc(ref, {
          status,
          approved: true,
          approvedBy: me.uid,
          teacherName: clamp(me.fullName, 100),
          wing: clamp(me.wing || 'Faculty', 60),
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
      toast(`Self-attendance marked ${status}! Sent to Super Admin for approval.`, 'success');
      await loadAllData();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `staff_attendance/${recId}`);
    }
  }

  async function approveStaffAttendance(teacherId, status) {
    const t = state.directory.find((u) => u.uid === teacherId);
    const recId = `${teacherId}_${today}`;
    const existing = state.staffAttendance.find((x) => x.teacherId === teacherId && x.day === today);
    try {
      const ref = doc(db, 'staff_attendance', recId);
      if (existing) {
        await updateDoc(ref, {
          status,
          approved: true,
          approvedBy: me.uid,
          teacherName: clamp(t?.fullName || existing.teacherName || 'Teacher', 100),
          wing: clamp(t?.wing || existing.wing || 'Faculty', 60),
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          teacherId,
          teacherName: clamp(t?.fullName || 'Teacher', 100),
          wing: clamp(t?.wing || 'Faculty', 60),
          day: today,
          status,
          approved: true,
          approvedBy: me.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      toast(`${t?.fullName || 'Teacher'}: ${status === 'present' ? 'Approved Present' : 'Marked Absent'}`, 'success');
      await loadAllData();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `staff_attendance/${recId}`);
    }
  }

  async function sendTeacherRemark(inputId) {
    const s = state.students.find((x) => x.id === selectedStudentId);
    const body = clamp(val(inputId), 1000);
    if (!s || !body) return toast('Please select a student and write a note.', 'error');
    const senderRole = me.role === 'admin' ? 'admin' : 'teacher';
    try {
      await addDoc(collection(db, 'messages'), {
        studentId: s.id,
        studentUserId: s.userId || '',
        studentParentId: s.parentId || '',
        senderId: me.uid,
        senderName: clamp(me.fullName, 100),
        senderRole,
        category: 'Teacher Remark',
        body,
        createdAt: serverTimestamp(),
      });
      state.messages.push({
        studentId: s.id,
        senderName: me.fullName,
        senderRole,
        category: 'Teacher Remark',
        body,
        createdAt: { toMillis: () => Date.now() },
      });
      await syncPortalCard(s);
      if ($(inputId)) $(inputId).value = '';
      if ($('parent-note-status')) {
        $('parent-note-status').hidden = false;
        setTimeout(() => {
          if ($('parent-note-status')) $('parent-note-status').hidden = true;
        }, 2500);
      }
      toast(`Remark delivered to ${s.name}'s Parents Portal!`, 'success');
      await loadAllData();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'messages');
    }
  }

  async function saveBankAccount(method, title, number) {
    const cleanTitle = clamp(title, 100);
    const cleanNum = clamp(number, 40);
    const allowedMethod = ['JazzCash', 'Easypaisa', 'Bank Account'].includes(method) ? method : 'JazzCash';
    if (!cleanTitle || cleanNum.length < 4) {
      return toast('Enter a valid account title and number.', 'error');
    }
    try {
      await setDoc(doc(db, 'bank_accounts', me.uid), {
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
      await updateDoc(doc(db, 'profiles', me.uid), { fullName: name, updatedAt: serverTimestamp() });
      await updateDoc(doc(db, 'directory', me.uid), { fullName: name, updatedAt: serverTimestamp() });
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
      return toast('Enter a valid principal name and phone.', 'error');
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
      toast('Principal info updated across the entire website!', 'success');
      await loadAllData();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'school_settings/principal');
    }
  }

  async function markSalaryPaid(teacherId) {
    const t = state.directory.find((u) => u.uid === teacherId);
    const salId = `${teacherId}_${month}`;
    const existing = state.salaries.find((s) => s.teacherId === teacherId && s.month === month);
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
        { id: 'stu_ayesha_14', name: 'Ayesha Khan', regNo: 'REG-1001', regKey: 'REG-1001', roll: '#14', className: 'Class 9', fatherName: 'Tariq Mahmood', motherName: 'Sadia Tariq', fatherCnic: '61101-1234567-1', fatherCnicKey: '6110112345671', motherCnic: '61101-1111111-2', motherCnicKey: '6110111111112', phone: '0300-1122334', status: 'present', reason: 'On time (07:48 AM)', approved: true },
        { id: 'stu_hamza_08', name: 'Hamza Tariq', regNo: 'REG-1002', regKey: 'REG-1002', roll: '#08', className: 'Class 5', fatherName: 'Tariq Javed', motherName: 'Nadia Javed', fatherCnic: '61101-2345678-3', fatherCnicKey: '6110123456783', motherCnic: '61101-2222222-4', motherCnicKey: '6110122222224', phone: '0301-2233445', status: 'absent', reason: 'Fever — parent called office', approved: false },
        { id: 'stu_zainab_21', name: 'Zainab Raza', regNo: 'REG-1003', regKey: 'REG-1003', roll: '#21', className: 'Class 1', fatherName: 'Razaullah Khan', motherName: 'Amina Raza', fatherCnic: '61101-3456789-5', fatherCnicKey: '6110134567895', motherCnic: '61101-3333333-6', motherCnicKey: '6110133333336', phone: '0302-3344556', status: 'present', reason: 'On time (07:52 AM)', approved: true },
        { id: 'stu_usman_19', name: 'Usman Siddiqui', regNo: 'REG-1004', regKey: 'REG-1004', roll: '#19', className: 'Nursery', fatherName: 'Imran Siddiqui', motherName: 'Hina Imran', fatherCnic: '61101-4567890-7', fatherCnicKey: '6110145678907', motherCnic: '61101-4444444-8', motherCnicKey: '6110144444448', phone: '0303-4455667', status: 'absent', reason: 'Dental appointment', approved: false },
      ];

      const batch1 = writeBatch(db);
      for (const s of samples) {
        batch1.set(doc(db, 'students', s.id), {
          name: s.name,
          regNo: s.regNo,
          regKey: s.regKey,
          roll: s.roll,
          className: s.className,
          fatherName: s.fatherName,
          motherName: s.motherName,
          parentName: s.fatherName,
          fatherCnic: s.fatherCnic,
          fatherCnicKey: s.fatherCnicKey,
          motherCnic: s.motherCnic,
          motherCnicKey: s.motherCnicKey,
          parentCnic: s.fatherCnic,
          cnicKey: s.fatherCnicKey,
          phone: s.phone,
          userId: '',
          parentId: '',
          createdBy: me.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        batch1.set(doc(db, 'student_lookup', s.regKey), {
          studentId: s.id,
          regNo: s.regNo,
          name: s.name,
          roll: s.roll,
          className: s.className,
          updatedAt: serverTimestamp(),
        });
        batch1.set(doc(db, 'parent_lookup', s.fatherCnicKey), {
          cnicKey: s.fatherCnicKey,
          parentName: s.fatherName,
          studentIds: [s.id],
          updatedAt: serverTimestamp(),
        });
        batch1.set(doc(db, 'parent_lookup', s.motherCnicKey), {
          cnicKey: s.motherCnicKey,
          parentName: s.motherName,
          studentIds: [s.id],
          updatedAt: serverTimestamp(),
        });
      }
      await batch1.commit();

      const batch2 = writeBatch(db);
      for (const s of samples) {
        batch2.set(doc(db, 'attendance', `${s.id}_${today}`), {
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
        batch2.set(doc(db, 'portal_cards', s.id), {
          studentId: s.id,
          regKey: s.regKey,
          regNo: s.regNo,
          name: s.name,
          roll: s.roll,
          className: s.className,
          parentName: s.fatherName,
          presentCount: s.status === 'present' ? 1 : 0,
          absentCount: s.status === 'absent' ? 1 : 0,
          rate: s.status === 'present' ? '100%' : '0%',
          todayDay: today,
          todayStatus: s.status,
          todayReason: s.reason,
          todayApproved: s.approved,
          recentHistory: [{ day: today, status: s.status, reason: s.reason, approved: s.approved }],
          recentMessages: s.id === 'stu_ayesha_14'
            ? [{ senderName: me.fullName, senderRole: 'admin', category: 'Uniform Check', body: 'Uniform neat and clean. Great class participation today.', time: '08:15 AM' }]
            : [],
          updatedAt: serverTimestamp(),
        });
      }
      batch2.set(doc(db, 'messages', 'msg_welcome_ayesha'), {
        studentId: 'stu_ayesha_14',
        studentUserId: '',
        studentParentId: '',
        senderId: me.uid,
        senderName: clamp(me.fullName, 100),
        senderRole: 'admin',
        category: 'Uniform Check',
        body: 'Uniform neat and clean. Great class participation today.',
        createdAt: serverTimestamp(),
      });
      batch2.set(metaRef, {
        seeded: true,
        seededBy: me.uid,
        createdAt: serverTimestamp(),
      });
      await batch2.commit();
      toast('Sample data loaded! Test /student with REG-1001 and /parent with Father 61101-1234567-1 or Mother 61101-1111111-2.', 'success');
      await loadAllData();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'meta/sample_seed');
    }
  }

  // ---------------- EVENTS ----------------
  document.addEventListener('change', async (e) => {
    const t = e.target;
    if (t.id === 'teacher-class-select' || t.id === 'm-teacher-class-select') {
      selectedClass = t.value;
      const list = getFilteredStudents();
      if (!list.some((s) => s.id === selectedStudentId)) {
        selectedStudentId = list[0]?.id || null;
      }
      renderTeacher();
      return;
    }

    if (t.id === 'sa-student-class-filter') {
      superStudentClassFilter = t.value;
      renderSuper();
      return;
    }

    if (t.dataset.receiptFor) {
      const file = t.files?.[0];
      if (file) {
        pendingReceipts[t.dataset.receiptFor] = clamp(file.name, 120);
        toast(`Selected receipt: ${file.name}. Click Mark Paid / Update Receipt to save.`, 'info');
        renderSuper();
      }
      return;
    }

    if (t.dataset.roleUid) {
      const uid = t.dataset.roleUid;
      const newRole = t.value;
      if (!['pending', 'teacher', 'admin'].includes(newRole)) return;
      try {
        await updateDoc(doc(db, 'profiles', uid), { role: newRole, updatedAt: serverTimestamp() });
        await updateDoc(doc(db, 'directory', uid), { role: newRole, updatedAt: serverTimestamp() });
        const adminRef = doc(db, 'admins', uid);
        if (newRole === 'admin') {
          await setDoc(adminRef, { uid, grantedBy: me.uid, createdAt: serverTimestamp() });
        } else if (uid !== me.uid) {
          await deleteDoc(adminRef).catch(() => {});
        }
        toast(`Role updated to ${newRole}!`, 'success');
        await loadAllData();
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `profiles/${uid}`);
      }
    }
  });

  document.addEventListener('click', async (e) => {
    const t = e.target;
    const btn = t.closest('button');

    const row = t.closest('tr.student-row');
    if (row && !btn && row.dataset.studentId) {
      selectedStudentId = row.dataset.studentId;
      return renderTeacher();
    }

    if (!btn) return;
    if (btn.classList.contains('fac-filter')) {
      activeFacultyFilter = (btn.dataset.facultyFilter || 'all').toLowerCase();
      return renderSuper();
    }
    if (btn.dataset.superTab) {
      activeSuperTab = btn.dataset.superTab;
      return renderSuper();
    }
    if (btn.classList.contains('preset-note-btn')) {
      if ($('parent-note-input')) {
        $('parent-note-input').value = btn.textContent.trim();
        $('parent-note-input').focus();
      }
      return;
    }
    if (!me) return;

    const act = btn.dataset.act;
    const id = btn.dataset.id;
    try {
      if (act === 'att-present' && id) return await approveStudentAttendance(id, 'present');
      if (act === 'att-absent' && id) return await approveStudentAttendance(id, 'absent');
      if (act === 'select-student' && id) {
        selectedStudentId = id;
        return renderTeacher();
      }
      if (act === 'staff-present' && id) return await approveStaffAttendance(id, 'present');
      if (act === 'staff-absent' && id) return await approveStaffAttendance(id, 'absent');
      if (act === 'pay-salary' && id) return await markSalaryPaid(id);

      switch (btn.id) {
        case 'add-student-btn': {
          const ok = await addStudentRecord({
            name: val('new-student-name'),
            regNo: val('new-student-reg'),
            roll: val('new-student-roll'),
            className: val('teacher-class-select'),
            fatherName: val('new-student-father'),
            motherName: val('new-student-mother'),
            fatherCnic: val('new-student-father-cnic'),
            motherCnic: val('new-student-mother-cnic'),
            phone: val('new-student-phone'),
          });
          if (ok) {
            [
              'new-student-name',
              'new-student-reg',
              'new-student-roll',
              'new-student-father',
              'new-student-mother',
              'new-student-father-cnic',
              'new-student-mother-cnic',
              'new-student-phone',
            ].forEach((i) => {
              if ($(i)) $(i).value = '';
            });
          }
          break;
        }
        case 'm-add-student-btn': {
          const ok = await addStudentRecord({
            name: val('m-new-stu-name'),
            regNo: val('m-new-stu-reg'),
            roll: val('m-new-stu-roll'),
            className: val('m-teacher-class-select'),
            fatherName: val('m-new-stu-father'),
            motherName: val('m-new-stu-mother'),
            fatherCnic: val('m-new-stu-father-cnic'),
            motherCnic: val('m-new-stu-mother-cnic'),
            phone: val('m-new-stu-phone'),
          });
          if (ok) {
            [
              'm-new-stu-name',
              'm-new-stu-reg',
              'm-new-stu-roll',
              'm-new-stu-father',
              'm-new-stu-mother',
              'm-new-stu-father-cnic',
              'm-new-stu-mother-cnic',
              'm-new-stu-phone',
            ].forEach((i) => {
              if ($(i)) $(i).value = '';
            });
          }
          break;
        }
        case 'sa-add-student-btn': {
          const ok = await addStudentRecord({
            name: val('sa-new-stu-name'),
            regNo: val('sa-new-stu-reg'),
            roll: val('sa-new-stu-roll'),
            className: val('sa-new-stu-class'),
            fatherName: val('sa-new-stu-father'),
            motherName: val('sa-new-stu-mother'),
            fatherCnic: val('sa-new-stu-father-cnic'),
            motherCnic: val('sa-new-stu-mother-cnic'),
            phone: val('sa-new-stu-phone'),
          });
          if (ok) {
            [
              'sa-new-stu-name',
              'sa-new-stu-reg',
              'sa-new-stu-roll',
              'sa-new-stu-father',
              'sa-new-stu-mother',
              'sa-new-stu-father-cnic',
              'sa-new-stu-mother-cnic',
              'sa-new-stu-phone',
            ].forEach((i) => {
              if ($(i)) $(i).value = '';
            });
          }
          break;
        }
        case 'send-parent-note-btn':
          return await sendTeacherRemark('parent-note-input');
        case 'm-send-parent':
          return await sendTeacherRemark('m-parent-note');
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
          return await saveBankAccount(sel?.value || 'JazzCash', inputs[0]?.value || '', inputs[1]?.value || '');
        }
        case 'sa-save-profile':
          return await savePrincipalInfo('sa-name-input', 'sa-phone-input');
        case 'm-sa-save':
          return await savePrincipalInfo('m-sa-name-in', 'm-sa-phone-in');
        case 'sa-seed-btn':
          return await seedSampleData();
        case 'sa-create-teacher-btn': {
          const name = clamp(val('sa-new-teacher-name'), 100);
          const wing = clamp(val('sa-new-teacher-wing') || 'Faculty', 60);
          const email = clamp(val('sa-new-teacher-email'), 150).toLowerCase();
          const password = $('sa-new-teacher-pass')?.value || '';
          if (!name || !email || password.length < 6) {
            return toast('Enter Teacher Name, valid Email, and a Password (min 6 characters).', 'error');
          }
          try {
            const secAuth = getSecondaryAuth();
            const cred = await createUserWithEmailAndPassword(secAuth, email, password);
            const newUid = cred.user.uid;
            await signOut(secAuth);
            await setDoc(doc(db, 'profiles', newUid), {
              uid: newUid,
              fullName: name,
              email,
              phone: '',
              role: 'teacher',
              wing,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            await setDoc(doc(db, 'directory', newUid), {
              uid: newUid,
              fullName: name,
              role: 'teacher',
              wing,
              updatedAt: serverTimestamp(),
            });
            lastCreatedTeacher = { name, email, password };
            toast(`Teacher account created for ${name}!`, 'success');
            await loadAllData();
          } catch (err) {
            toast(formatAuthError(err), 'error');
          }
          break;
        }
        case 'sa-dismiss-cred-btn':
          lastCreatedTeacher = null;
          renderSuper();
          break;
        case 'iqra-update-pass-btn': {
          const curPass = $('iqra-cur-pass')?.value || '';
          const newPass = $('iqra-new-pass')?.value || '';
          const confirmPass = $('iqra-confirm-pass')?.value || '';
          if (!curPass || newPass.length < 6) {
            return toast('Enter current password and a new password (min 6 characters).', 'error');
          }
          if (newPass !== confirmPass) {
            return toast('New password and confirmation do not match.', 'error');
          }
          if (!currentUser?.email) {
            return toast('No active email account found.', 'error');
          }
          try {
            const cred = EmailAuthProvider.credential(currentUser.email, curPass);
            await reauthenticateWithCredential(currentUser, cred);
            await updatePassword(currentUser, newPass);
            ['iqra-cur-pass', 'iqra-new-pass', 'iqra-confirm-pass'].forEach((i) => {
              if ($(i)) $(i).value = '';
            });
            toast('Your password has been updated!', 'success');
          } catch (err) {
            toast(formatAuthError(err), 'error');
          }
          break;
        }
        default:
          break;
      }
    } catch (err) {
      console.error(err);
      toast('Operation failed. Please check permissions or connection.', 'error');
    }
  });

  // Reset email action for staff rows
  document.addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-act="reset-staff-pass"]');
    if (!btn) return;
    const email = btn.dataset.email;
    if (!email) return;
    try {
      await sendPasswordResetEmail(auth, email);
      toast(`Password reset link sent to ${email}.`, 'success');
    } catch (err) {
      toast(formatAuthError(err), 'error');
    }
  });

  async function bootStaff(user) {
    currentUser = user;
    if (!user) {
      me = null;
      return showStaffLogin('', 'login');
    }
    if (
      isSuperPage &&
      user.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL &&
      !user.emailVerified
    ) {
      return showStaffLogin('', 'verify');
    }
    showLoading('Loading profile and school records...');
    try {
      me = await ensureProfile(user);
    } catch (err) {
      console.error(err);
      return showStaffLogin('Unable to load user profile from Firestore.', 'login');
    }
    if (me.role === 'pending') {
      return showStaffLogin('', 'pending');
    }
    if (!needRoles.includes(me.role)) {
      return showStaffLogin(`Your account (${me.role}) does not have access to this portal.`, 'login');
    }
    getVeil().hidden = true;
    try {
      await loadAllData();
      ensureChangePasswordCard();
    } catch (err) {
      console.error(err);
      toast('Could not load Firestore records. Check console for details.', 'error');
    }
  }

  onAuthStateChanged(auth, (user) => bootStaff(user));
}

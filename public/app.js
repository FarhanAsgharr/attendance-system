'use strict';

// --- tiny API + DOM helpers --------------------------------------------------

async function api(url, opts) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...opts,
  });
  const data = await res.json().catch(() => ({}));
  // Session expired mid-use → drop back to the login screen.
  if (res.status === 401 && !url.startsWith('/api/auth/') && url !== '/api/me') showAuth();
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

const $ = (sel) => document.querySelector(sel);
const el = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props);
  for (const k of kids) n.append(k?.nodeType ? k : document.createTextNode(k ?? ''));
  return n;
};
const esc = (s) => (s ?? '').toString();

let toastTimer;
function toast(msg, isErr = false) {
  const t = $('#toast');
  t.textContent = msg;
  t.className = 'toast show' + (isErr ? ' err' : '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.className = 'toast'), 2800);
}

function todayISO() {
  const d = new Date();
  const off = d.getTimezoneOffset();
  return new Date(d.getTime() - off * 60000).toISOString().slice(0, 10);
}

const STATUSES = ['present', 'absent', 'leave'];
const cap = (s) => s[0].toUpperCase() + s.slice(1);

// Threshold colour for an attendance percentage.
function rateColor(p) {
  if (p == null) return 'var(--muted)';
  if (p >= 75) return 'var(--present)';
  if (p >= 50) return 'var(--leave)';
  return 'var(--absent)';
}

// --- app state ---------------------------------------------------------------

const state = { classes: [], attRows: [] };

async function loadClasses() {
  state.classes = await api('/api/classes');
  const opts = state.classes.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
  for (const id of ['#att-class', '#rep-class', '#student-class']) {
    const sel = $(id);
    const prev = sel.value;
    sel.innerHTML = state.classes.length ? opts : '<option value="">No classes yet</option>';
    if (prev && state.classes.some((c) => String(c.id) === prev)) sel.value = prev;
  }
}

// --- navigation --------------------------------------------------------------

function activateView(view) {
  document.querySelectorAll('.nav-item').forEach((b) => b.classList.toggle('active', b.dataset.view === view));
  document.querySelectorAll('.view').forEach((v) => v.classList.remove('active'));
  $('#view-' + view).classList.add('active');
  if (view === 'attendance') loadAttendance();
  if (view === 'reports') loadReports();
  if (view === 'roster') loadRoster();
  if (view === 'lookup') $('#lookup-reg').focus();
}

document.querySelectorAll('.nav-item').forEach((btn) =>
  btn.addEventListener('click', () => activateView(btn.dataset.view))
);

// --- Take Attendance ---------------------------------------------------------

async function loadAttendance() {
  const classId = $('#att-class').value;
  const date = $('#att-date').value;
  const card = $('#att-card');
  if (!classId) {
    card.innerHTML = '<div class="empty">Create a class and register students first (Roster tab).</div>';
    return;
  }
  state.attRows = await api(`/api/attendance?class_id=${classId}&date=${date}`);
  if (!state.attRows.length) {
    card.innerHTML = '<div class="empty">No students registered in this class yet.</div>';
    return;
  }

  const table = el('table');
  table.append(el('thead', {}, rowOf('th', ['Reg. No.', 'Student', 'Status'], ['num', '', ''])));
  const tbody = el('tbody');
  for (const r of state.attRows) {
    const group = el('div', { className: 'status-group' });
    for (const s of STATUSES) {
      const b = el('button', {
        className: 'status-btn' + (r.status === s ? ' on' : ''),
        textContent: cap(s),
      });
      b.dataset.status = s;
      b.addEventListener('click', () => {
        r.status = r.status === s ? null : s;
        group.querySelectorAll('.status-btn').forEach((x) =>
          x.classList.toggle('on', x.dataset.status === r.status)
        );
      });
      group.append(b);
    }
    const tr = el('tr');
    tr.append(
      el('td', { className: 'num muted' }, r.reg_no || '—'),
      el('td', {}, r.name),
      el('td', {}, group)
    );
    tbody.append(tr);
  }
  table.append(tbody);
  card.innerHTML = '';
  card.append(table);
}

function rowOf(tag, cells, classes = []) {
  const tr = el('tr');
  cells.forEach((c, i) => tr.append(el(tag, { className: classes[i] || '' }, c)));
  return tr;
}

$('#att-class').addEventListener('change', loadAttendance);
$('#att-date').addEventListener('change', loadAttendance);

$('#att-all-present').addEventListener('click', () => {
  state.attRows.forEach((r) => (r.status = 'present'));
  $('#att-card').querySelectorAll('.status-group').forEach((g, i) => {
    g.querySelectorAll('.status-btn').forEach((x) =>
      x.classList.toggle('on', x.dataset.status === state.attRows[i].status)
    );
  });
});

$('#att-save').addEventListener('click', async () => {
  const date = $('#att-date').value;
  if (!$('#att-class').value || !state.attRows.length) return toast('Nothing to save', true);
  try {
    const records = state.attRows.map((r) => ({ student_id: r.student_id, status: r.status || null }));
    await api('/api/attendance', { method: 'POST', body: JSON.stringify({ date, records }) });
    toast('Attendance saved');
  } catch (e) {
    toast(e.message, true);
  }
});

// --- Student Lookup ----------------------------------------------------------

async function doLookup() {
  const reg = $('#lookup-reg').value.trim();
  const box = $('#lookup-result');
  if (!reg) return;
  box.innerHTML = '<div class="empty">Searching…</div>';
  try {
    const { student, totals, history } = await api('/api/lookup?reg=' + encodeURIComponent(reg));
    const initials = student.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
    const rate = totals.percentage == null ? '—' : totals.percentage + '%';

    const stats = [
      ['Total recorded', totals.total],
      ['Present', totals.present],
      ['Absent', totals.absent],
      ['Leave', totals.leave],
    ];
    const statHtml = stats
      .map(([l, n]) => `<div class="stat"><div class="n">${n}</div><div class="l">${l}</div></div>`)
      .join('');

    const rows = history.length
      ? history
          .map((h) => `<tr><td>${h.date}</td><td><span class="pill ${h.status}">${cap(h.status)}</span></td></tr>`)
          .join('')
      : '<tr><td colspan="2" class="muted">No attendance recorded yet.</td></tr>';

    box.innerHTML = `
      <div class="profile">
        <div class="avatar">${esc(initials) || '?'}</div>
        <div class="who">
          <div class="nm">${esc(student.name)}</div>
          <div class="meta">Reg. No. <code>${esc(student.reg_no)}</code> · ${esc(student.class_name)}</div>
        </div>
        <div class="big-rate"><div class="v" style="color:${rateColor(totals.percentage)}">${rate}</div><div class="k">Present %</div></div>
      </div>
      <div class="stats">${statHtml}</div>
      <div class="card">
        <div class="card-pad"><h3>Attendance history</h3></div>
        <table><thead><tr><th>Date</th><th>Status</th></tr></thead><tbody>${rows}</tbody></table>
      </div>`;
  } catch (e) {
    box.innerHTML = `<div class="empty">${esc(e.message)}</div>`;
  }
}

$('#lookup-btn').addEventListener('click', doLookup);
$('#lookup-reg').addEventListener('keydown', (e) => { if (e.key === 'Enter') doLookup(); });

// --- Reports -----------------------------------------------------------------

async function loadReports() {
  const classId = $('#rep-class').value;
  if (!classId) {
    $('#rep-stats').innerHTML = '';
    $('#rep-summary').innerHTML = '<div class="empty">No classes yet.</div>';
    $('#rep-days').innerHTML = '';
    return;
  }
  const from = $('#rep-from').value || '';
  const to = $('#rep-to').value || '';
  const qs = `class_id=${classId}` + (from ? `&from=${from}` : '') + (to ? `&to=${to}` : '');
  const [summary, days] = await Promise.all([
    api('/api/reports/summary?' + qs),
    api('/api/reports/dates?class_id=' + classId),
  ]);
  renderRepStats(summary);
  renderSummary(summary);
  renderDays(days);
}

function renderRepStats(summary) {
  const t = summary.reduce(
    (a, r) => { a.present += r.present; a.absent += r.absent; a.leave += r.leave; return a; },
    { present: 0, absent: 0, leave: 0 }
  );
  const marks = t.present + t.absent + t.leave;
  const rate = marks ? Math.round((t.present / marks) * 100) : 0;
  const stats = [
    ['Students', summary.length],
    ['Present %', marks ? rate + '%' : '—'],
    ['Present', t.present],
    ['Absent', t.absent],
    ['Leave', t.leave],
  ];
  $('#rep-stats').innerHTML = stats
    .map(([l, n]) => `<div class="stat"><div class="n">${n}</div><div class="l">${l}</div></div>`)
    .join('');
}

function renderSummary(summary) {
  const box = $('#rep-summary');
  if (!summary.length) { box.innerHTML = '<div class="empty">No students in this class.</div>'; return; }
  const head = '<tr><th class="num">Reg. No.</th><th>Student</th><th class="num">Present</th>' +
    '<th class="num">Absent</th><th class="num">Leave</th><th class="num">Total</th><th>Present %</th></tr>';
  const body = summary
    .map((r) => {
      const p = r.percentage;
      const col = rateColor(p);
      const pctText = p == null ? '<span class="muted">—</span>'
        : `<strong style="color:${col}">${p}%</strong>`;
      const bar = p == null ? ''
        : `<div class="rate-bar"><span style="width:${p}%;background:${col}"></span></div>`;
      return `<tr>
        <td class="num muted">${esc(r.reg_no)}</td>
        <td>${esc(r.name)}</td>
        <td class="num">${r.present}</td>
        <td class="num">${r.absent}</td>
        <td class="num">${r.leave}</td>
        <td class="num muted">${r.total}</td>
        <td>${pctText} ${bar}</td>
      </tr>`;
    })
    .join('');
  box.innerHTML = `<table><thead>${head}</thead><tbody>${body}</tbody></table>`;
}

function renderDays(days) {
  const box = $('#rep-days');
  if (!days.length) { box.innerHTML = '<div class="empty">No attendance recorded yet.</div>'; return; }
  const head = '<tr><th>Date</th><th class="num">Present</th><th class="num">Absent</th>' +
    '<th class="num">Leave</th><th class="num">Total</th></tr>';
  const body = days
    .map((d) => `<tr>
        <td>${d.date}</td>
        <td class="num">${d.present}</td>
        <td class="num">${d.absent}</td>
        <td class="num">${d.leave}</td>
        <td class="num muted">${d.total}</td>
      </tr>`)
    .join('');
  box.innerHTML = `<table><thead>${head}</thead><tbody>${body}</tbody></table>`;
}

$('#rep-class').addEventListener('change', loadReports);
$('#rep-refresh').addEventListener('click', loadReports);

// Download the stored data as CSV (cookie is sent automatically on same-origin fetch).
async function downloadCsv(url, filename) {
  try {
    const res = await fetch(url);
    if (!res.ok) {
      if (res.status === 401) return showAuth();
      const d = await res.json().catch(() => ({}));
      throw new Error(d.error || 'Download failed');
    }
    const blob = await res.blob();
    const a = el('a', { href: URL.createObjectURL(blob), download: filename });
    document.body.append(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(a.href);
    toast('Download started');
  } catch (e) {
    toast(e.message, true);
  }
}

$('#rep-dl-summary').addEventListener('click', () => {
  const id = $('#rep-class').value;
  if (!id) return toast('Select a class first', true);
  downloadCsv('/api/export/summary.csv?class_id=' + id, 'attendance-summary.csv');
});
$('#rep-dl-records').addEventListener('click', () => {
  const id = $('#rep-class').value;
  downloadCsv('/api/export/records.csv' + (id ? '?class_id=' + id : ''), 'attendance-records.csv');
});

// --- Roster ------------------------------------------------------------------

async function loadRoster() {
  const list = $('#roster-list');
  const students = state.classes.length ? await api('/api/students') : [];
  // First-run guidance: show while no students have been registered yet.
  $('#first-run-banner').style.display = students.length === 0 ? 'block' : 'none';
  if (!state.classes.length) {
    list.innerHTML = '<div class="empty">No classes yet — add one above to begin.</div>';
    return;
  }
  const byClass = new Map(state.classes.map((c) => [c.id, []]));
  students.forEach((s) => byClass.get(s.class_id)?.push(s));

  list.innerHTML = '';
  for (const c of state.classes) {
    const kids = byClass.get(c.id) || [];
    const header = el('div', {
      className: 'card-pad',
      style: 'display:flex;justify-content:space-between;align-items:center;border-top:1px solid var(--border)',
    });
    header.append(
      el('div', {}, el('strong', {}, c.name),
        el('span', { className: 'muted' }, `  ·  ${kids.length} student${kids.length === 1 ? '' : 's'}`))
    );
    const del = el('button', { className: 'btn danger-ghost', textContent: 'Delete class' });
    del.addEventListener('click', async () => {
      if (!confirm(`Delete "${c.name}" and all its students and attendance?`)) return;
      await api('/api/classes/' + c.id, { method: 'DELETE' });
      await loadClasses();
      loadRoster();
      toast('Class deleted');
    });
    header.append(del);
    list.append(header);

    if (kids.length) {
      const rows = kids
        .map((s) => `<tr>
            <td class="num muted">${esc(s.reg_no)}</td>
            <td>${esc(s.name)}</td>
            <td class="row-actions"><button class="btn danger-ghost" data-del="${s.id}">Remove</button></td>
          </tr>`)
        .join('');
      const tbl = el('table');
      tbl.innerHTML = `<thead><tr><th class="num">Reg. No.</th><th>Name</th><th></th></tr></thead><tbody>${rows}</tbody>`;
      tbl.querySelectorAll('[data-del]').forEach((b) =>
        b.addEventListener('click', async () => {
          await api('/api/students/' + b.dataset.del, { method: 'DELETE' });
          await loadClasses();
          loadRoster();
          toast('Student removed');
        })
      );
      list.append(tbl);
    }
  }
}

$('#class-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const name = $('#class-name').value.trim();
  if (!name) return;
  try {
    await api('/api/classes', { method: 'POST', body: JSON.stringify({ name }) });
    $('#class-name').value = '';
    await loadClasses();
    loadRoster();
    toast('Class added');
  } catch (err) {
    toast(err.message, true);
  }
});

$('#student-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const class_id = $('#student-class').value;
  const reg_no = $('#student-reg').value.trim();
  const name = $('#student-name').value.trim();
  if (!class_id) return toast('Add a class first', true);
  if (!reg_no) return toast('Registration number is required', true);
  if (!name) return toast('Name is required', true);
  try {
    await api('/api/students', { method: 'POST', body: JSON.stringify({ name, reg_no, class_id }) });
    $('#student-reg').value = '';
    $('#student-name').value = '';
    await loadClasses();
    loadRoster();
    toast('Student registered');
  } catch (err) {
    toast(err.message, true);
  }
});

// --- authentication ----------------------------------------------------------

// NOTE: per requirement, credentials are cached in Local Storage for
// authentication. Storing a plaintext password client-side is insecure — see
// the README note; a token-only approach is recommended for real deployments.
const CREDS = {
  save(u, p) { localStorage.setItem('att_user', u); localStorage.setItem('att_pass', p); },
  clearPassword() { localStorage.removeItem('att_pass'); },
  get user() { return localStorage.getItem('att_user') || ''; },
  get pass() { return localStorage.getItem('att_pass') || ''; },
};

let authMode = 'login';

function showAuth() {
  $('#auth-screen').classList.remove('hidden');
  $('#auth-username').focus();
}
function hideAuth() {
  $('#auth-screen').classList.add('hidden');
}

function switchAuthMode(mode) {
  authMode = mode;
  document.querySelectorAll('.auth-tab').forEach((t) => t.classList.toggle('active', t.dataset.mode === mode));
  $('#auth-submit').textContent = mode === 'login' ? 'Sign in' : 'Create account';
  $('#auth-hint').textContent = mode === 'login'
    ? 'Enter your teacher credentials to continue.'
    : 'Create a teacher account with a username and password.';
  $('#auth-password').setAttribute('autocomplete', mode === 'login' ? 'current-password' : 'new-password');
  $('#auth-error').textContent = '';
}

document.querySelectorAll('.auth-tab').forEach((tab) =>
  tab.addEventListener('click', () => switchAuthMode(tab.dataset.mode))
);

// Show/hide password toggle (eye icon).
const EYE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>';
const EYE_OFF = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9.9 4.24A9.1 9.1 0 0 1 12 4c6.5 0 10 7 10 7a13.2 13.2 0 0 1-2.16 2.94M6.06 6.06A13.2 13.2 0 0 0 2 11s3.5 7 10 7a9.1 9.1 0 0 0 3.94-.9"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/><line x1="2" y1="2" x2="22" y2="22"/></svg>';
(function () {
  const input = $('#auth-password');
  const btn = $('#auth-password-toggle');
  btn.innerHTML = EYE;
  btn.addEventListener('click', () => {
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    btn.innerHTML = show ? EYE_OFF : EYE;
    btn.setAttribute('aria-pressed', String(show));
    btn.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
    input.focus();
  });
})();

$('#auth-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const username = $('#auth-username').value.trim();
  const password = $('#auth-password').value;
  const errBox = $('#auth-error');
  errBox.textContent = '';
  if (!username || !password) { errBox.textContent = 'Username and password are required.'; return; }
  const btn = $('#auth-submit');
  btn.disabled = true;
  try {
    if (authMode === 'register') {
      // Create the account, then send the teacher to the login page (no auto sign-in).
      await api('/api/auth/register', { method: 'POST', body: JSON.stringify({ username, password }) });
      switchAuthMode('login');
      $('#auth-username').value = username;
      $('#auth-password').value = '';
      $('#auth-hint').textContent = 'Account created successfully. Please sign in to continue.';
      $('#auth-username').focus();
    } else {
      const me = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ username, password }) });
      CREDS.save(username, password);
      $('#auth-password').value = '';
      await startApp(me.username);
    }
  } catch (err) {
    errBox.textContent = err.message;
  } finally {
    btn.disabled = false;
  }
});

$('#logout-btn').addEventListener('click', async () => {
  try { await api('/api/auth/logout', { method: 'POST' }); } catch { /* ignore */ }
  CREDS.clearPassword(); // prevent silent auto-login after an explicit sign-out
  $('#auth-password').value = '';
  showAuth();
});

// --- init --------------------------------------------------------------------

async function startApp(username) {
  hideAuth();
  $('#current-user').textContent = username;
  $('#user-initial').textContent = (username[0] || '?').toUpperCase();
  $('#att-date').value = todayISO();
  await loadClasses();
  // First login (no students yet) → require registering all students first.
  const students = await api('/api/students');
  if (students.length === 0) {
    activateView('roster');
  } else {
    activateView('attendance'); // previously saved students load automatically
  }
}

(async function boot() {
  if (CREDS.user) $('#auth-username').value = CREDS.user;
  // 1) existing session cookie?
  try {
    const me = await api('/api/me');
    return await startApp(me.username);
  } catch { /* not signed in */ }
  // 2) auto-login from stored credentials
  if (CREDS.user && CREDS.pass) {
    try {
      const me = await api('/api/auth/login', {
        method: 'POST', body: JSON.stringify({ username: CREDS.user, password: CREDS.pass }),
      });
      return await startApp(me.username);
    } catch { CREDS.clearPassword(); }
  }
  // 3) show the login page
  showAuth();
})();

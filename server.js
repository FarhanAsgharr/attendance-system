'use strict';

const express = require('express');
const path = require('path');
const db = require('./db');
const auth = require('./auth');

const app = express();
const PORT = process.env.PORT || 3000;
const SECRET = auth.getSecret();
const COOKIE = 'att_sid';
const SESSION_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

app.set('trust proxy', 1); // respect X-Forwarded-Proto behind Render's TLS proxy
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// --- session helpers ---------------------------------------------------------

function parseCookies(req) {
  const out = {};
  (req.headers.cookie || '').split(';').forEach((part) => {
    const i = part.indexOf('=');
    if (i > -1) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  });
  return out;
}

function setSession(req, res, teacher) {
  const token = auth.sign({ tid: teacher.id, u: teacher.username, exp: Date.now() + SESSION_MS }, SECRET);
  const secure = req.secure ? ' Secure;' : '';
  res.setHeader('Set-Cookie',
    `${COOKIE}=${token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${SESSION_MS / 1000};${secure}`);
}

function clearSession(res) {
  res.setHeader('Set-Cookie', `${COOKIE}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0`);
}

function readSession(req) {
  return auth.verify(parseCookies(req)[COOKIE], SECRET);
}

// Gate every /api route except the auth endpoints and the session probe.
app.use((req, res, next) => {
  if (!req.path.startsWith('/api/')) return next();
  if (req.path.startsWith('/api/auth/') || req.path === '/api/me') return next();
  const session = readSession(req);
  if (!session) return res.status(401).json({ error: 'Not authenticated' });
  req.teacher = session;
  next();
});

// --- helpers -----------------------------------------------------------------

const VALID_STATUS = new Set(['present', 'absent', 'leave']);

function route(handler) {
  return (req, res) => {
    try {
      handler(req, res);
    } catch (err) {
      if (err && err.status) {
        res.status(err.status).json({ error: err.message });
      } else {
        console.error(err);
        res.status(500).json({ error: 'Internal server error' });
      }
    }
  };
}

function bad(message) {
  const e = new Error(message);
  e.status = 400;
  return e;
}

function notFound(message) {
  const e = new Error(message);
  e.status = 404;
  return e;
}

// present percentage = days present / days recorded
function pct(present, total) {
  return total > 0 ? Math.round((present / total) * 100) : null;
}

// --- authentication ----------------------------------------------------------

app.post('/api/auth/register', route((req, res) => {
  const username = (req.body.username || '').trim();
  const password = String(req.body.password || '');
  if (username.length < 3) throw bad('Username must be at least 3 characters');
  if (password.length < 6) throw bad('Password must be at least 6 characters');
  const exists = db.prepare('SELECT id FROM teachers WHERE username = ? COLLATE NOCASE').get(username);
  if (exists) throw bad('That username is already taken');
  db.prepare('INSERT INTO teachers (username, password_hash) VALUES (?, ?)')
    .run(username, auth.hashPassword(password));
  // Do NOT sign in on register — the teacher must log in afterwards.
  res.status(201).json({ username, message: 'Account created. Please sign in.' });
}));

app.post('/api/auth/login', route((req, res) => {
  const username = (req.body.username || '').trim();
  const password = String(req.body.password || '');
  const teacher = db.prepare('SELECT * FROM teachers WHERE username = ? COLLATE NOCASE').get(username);
  if (!teacher || !auth.verifyPassword(password, teacher.password_hash)) {
    return res.status(401).json({ error: 'Invalid username or password' });
  }
  setSession(req, res, teacher);
  res.json({ username: teacher.username });
}));

app.post('/api/auth/logout', route((req, res) => {
  clearSession(res);
  res.json({ ok: true });
}));

app.get('/api/me', route((req, res) => {
  const session = readSession(req);
  if (!session) return res.status(401).json({ error: 'Not authenticated' });
  res.json({ username: session.u });
}));

// --- classes -----------------------------------------------------------------

app.get('/api/classes', route((req, res) => {
  res.json(db.prepare(`
    SELECT c.id, c.name,
           (SELECT COUNT(*) FROM students s WHERE s.class_id = c.id) AS student_count
    FROM classes c
    ORDER BY c.name COLLATE NOCASE
  `).all());
}));

app.post('/api/classes', route((req, res) => {
  const name = (req.body.name || '').trim();
  if (!name) throw bad('Class name is required');
  try {
    const info = db.prepare('INSERT INTO classes (name) VALUES (?)').run(name);
    res.status(201).json({ id: Number(info.lastInsertRowid), name, student_count: 0 });
  } catch (err) {
    if (String(err.message).includes('UNIQUE')) throw bad('A class with that name already exists');
    throw err;
  }
}));

app.delete('/api/classes/:id', route((req, res) => {
  db.prepare('DELETE FROM classes WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
}));

// --- students ----------------------------------------------------------------

app.get('/api/students', route((req, res) => {
  const classId = req.query.class_id ? Number(req.query.class_id) : null;
  const rows = classId
    ? db.prepare('SELECT * FROM students WHERE class_id = ? ORDER BY name COLLATE NOCASE').all(classId)
    : db.prepare('SELECT * FROM students ORDER BY name COLLATE NOCASE').all();
  res.json(rows);
}));

app.post('/api/students', route((req, res) => {
  const name = (req.body.name || '').trim();
  const regNo = (req.body.reg_no || '').trim();
  const classId = Number(req.body.class_id);
  if (!name) throw bad('Student name is required');
  if (!regNo) throw bad('Registration number is required');
  if (!classId) throw bad('A class must be selected');
  const cls = db.prepare('SELECT id FROM classes WHERE id = ?').get(classId);
  if (!cls) throw bad('Selected class does not exist');
  try {
    const info = db.prepare('INSERT INTO students (name, reg_no, class_id) VALUES (?, ?, ?)')
      .run(name, regNo, classId);
    res.status(201).json(db.prepare('SELECT * FROM students WHERE id = ?').get(Number(info.lastInsertRowid)));
  } catch (err) {
    if (String(err.message).includes('UNIQUE')) throw bad(`Registration number "${regNo}" is already in use`);
    throw err;
  }
}));

app.delete('/api/students/:id', route((req, res) => {
  db.prepare('DELETE FROM students WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
}));

// --- teacher lookup: search a student by registration number -----------------

app.get('/api/lookup', route((req, res) => {
  const reg = String(req.query.reg || '').trim();
  if (!reg) throw bad('A registration number is required');

  const student = db.prepare(`
    SELECT s.id, s.name, s.reg_no, s.class_id, c.name AS class_name
    FROM students s JOIN classes c ON c.id = s.class_id
    WHERE s.reg_no = ? COLLATE NOCASE
  `).get(reg);
  if (!student) throw notFound(`No student found with registration number "${reg}"`);

  const t = db.prepare(`
    SELECT COUNT(*) AS total,
      SUM(CASE WHEN status = 'present' THEN 1 ELSE 0 END) AS present,
      SUM(CASE WHEN status = 'absent'  THEN 1 ELSE 0 END) AS absent,
      SUM(CASE WHEN status = 'leave'   THEN 1 ELSE 0 END) AS leave_count
    FROM attendance WHERE student_id = ?
  `).get(student.id);

  const totals = {
    total: t.total || 0,
    present: t.present || 0,
    absent: t.absent || 0,
    leave: t.leave_count || 0,
    percentage: pct(t.present || 0, t.total || 0),
  };

  const history = db.prepare(
    'SELECT date, status FROM attendance WHERE student_id = ? ORDER BY date DESC'
  ).all(student.id);

  res.json({ student, totals, history });
}));

// --- attendance --------------------------------------------------------------

app.get('/api/attendance', route((req, res) => {
  const classId = Number(req.query.class_id);
  const date = String(req.query.date || '');
  if (!classId) throw bad('class_id is required');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw bad('date must be YYYY-MM-DD');
  res.json(db.prepare(`
    SELECT s.id AS student_id, s.name, s.reg_no, a.status
    FROM students s
    LEFT JOIN attendance a ON a.student_id = s.id AND a.date = ?
    WHERE s.class_id = ?
    ORDER BY s.name COLLATE NOCASE
  `).all(date, classId));
}));

app.post('/api/attendance', route((req, res) => {
  const date = String(req.body.date || '');
  const records = Array.isArray(req.body.records) ? req.body.records : null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw bad('date must be YYYY-MM-DD');
  if (!records) throw bad('records array is required');

  const upsert = db.prepare(`
    INSERT INTO attendance (student_id, date, status)
    VALUES (?, ?, ?)
    ON CONFLICT (student_id, date) DO UPDATE SET status = excluded.status
  `);
  const clear = db.prepare('DELETE FROM attendance WHERE student_id = ? AND date = ?');

  const applyAll = db.tx((recs) => {
    for (const r of recs) {
      const sid = Number(r.student_id);
      if (!sid) continue;
      if (r.status == null || r.status === '') {
        clear.run(sid, date);
      } else if (VALID_STATUS.has(r.status)) {
        upsert.run(sid, date, r.status);
      } else {
        throw bad(`Invalid status: ${r.status}`);
      }
    }
  });
  applyAll(records);
  res.json({ ok: true, saved: records.length });
}));

// --- reports -----------------------------------------------------------------

app.get('/api/reports/summary', route((req, res) => {
  const classId = Number(req.query.class_id);
  if (!classId) throw bad('class_id is required');
  const from = req.query.from || '0000-01-01';
  const to = req.query.to || '9999-12-31';
  const rows = db.prepare(`
    SELECT s.id AS student_id, s.name, s.reg_no,
      COUNT(a.id) AS total,
      SUM(CASE WHEN a.status = 'present' THEN 1 ELSE 0 END) AS present,
      SUM(CASE WHEN a.status = 'absent'  THEN 1 ELSE 0 END) AS absent,
      SUM(CASE WHEN a.status = 'leave'   THEN 1 ELSE 0 END) AS "leave"
    FROM students s
    LEFT JOIN attendance a
      ON a.student_id = s.id AND a.date BETWEEN ? AND ?
    WHERE s.class_id = ?
    GROUP BY s.id
    ORDER BY s.name COLLATE NOCASE
  `).all(from, to, classId);
  for (const r of rows) r.percentage = pct(r.present, r.total);
  res.json(rows);
}));

app.get('/api/reports/dates', route((req, res) => {
  const classId = Number(req.query.class_id);
  if (!classId) throw bad('class_id is required');
  res.json(db.prepare(`
    SELECT a.date,
      SUM(CASE WHEN a.status = 'present' THEN 1 ELSE 0 END) AS present,
      SUM(CASE WHEN a.status = 'absent'  THEN 1 ELSE 0 END) AS absent,
      SUM(CASE WHEN a.status = 'leave'   THEN 1 ELSE 0 END) AS "leave",
      COUNT(*) AS total
    FROM attendance a
    JOIN students s ON s.id = a.student_id
    WHERE s.class_id = ?
    GROUP BY a.date
    ORDER BY a.date DESC
  `).all(classId));
}));

// --- CSV export --------------------------------------------------------------

function csvCell(v) {
  const s = v == null ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
function csvOf(header, rows) {
  return [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n');
}
function sendCsv(res, filename, csv) {
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send('﻿' + csv); // BOM so Excel reads UTF-8 correctly
}

// Date-wise attendance records (optionally scoped to one class).
app.get('/api/export/records.csv', route((req, res) => {
  const classId = req.query.class_id ? Number(req.query.class_id) : null;
  const sql = `
    SELECT a.date, s.reg_no, s.name, c.name AS class_name, a.status
    FROM attendance a
    JOIN students s ON s.id = a.student_id
    JOIN classes c ON c.id = s.class_id
    ${classId ? 'WHERE s.class_id = ?' : ''}
    ORDER BY a.date DESC, c.name COLLATE NOCASE, s.name COLLATE NOCASE`;
  const rows = classId ? db.prepare(sql).all(classId) : db.prepare(sql).all();
  const csv = csvOf(
    ['Date', 'Registration No', 'Name', 'Class', 'Status'],
    rows.map((r) => [r.date, r.reg_no, r.name, r.class_name, r.status])
  );
  sendCsv(res, 'attendance-records.csv', csv);
}));

// Per-student summary with present percentage for one class.
app.get('/api/export/summary.csv', route((req, res) => {
  const classId = Number(req.query.class_id);
  if (!classId) throw bad('class_id is required');
  const rows = db.prepare(`
    SELECT s.reg_no, s.name,
      COUNT(a.id) AS total,
      SUM(CASE WHEN a.status = 'present' THEN 1 ELSE 0 END) AS present,
      SUM(CASE WHEN a.status = 'absent'  THEN 1 ELSE 0 END) AS absent,
      SUM(CASE WHEN a.status = 'leave'   THEN 1 ELSE 0 END) AS "leave"
    FROM students s
    LEFT JOIN attendance a ON a.student_id = s.id
    WHERE s.class_id = ?
    GROUP BY s.id
    ORDER BY s.name COLLATE NOCASE
  `).all(classId);
  const csv = csvOf(
    ['Registration No', 'Name', 'Present', 'Absent', 'Leave', 'Total', 'Present %'],
    rows.map((r) => [r.reg_no, r.name, r.present, r.absent, r.leave, r.total,
      r.total > 0 ? Math.round((r.present / r.total) * 100) : ''])
  );
  sendCsv(res, 'attendance-summary.csv', csv);
}));

// Start listening. Pass port 0 to get an OS-assigned free port (used by the
// desktop/Electron build); resolves with the http.Server once it's ready.
function start(port = PORT) {
  return new Promise((resolve) => {
    const server = app.listen(port, () => {
      console.log(`Attendance system running at http://localhost:${server.address().port}`);
      resolve(server);
    });
  });
}

module.exports = { app, start };

// Only auto-listen when run directly (node server.js / npm start), not when
// required by the Electron main process.
if (require.main === module) {
  start();
}

'use strict';

const express = require('express');
const path = require('path');
const db = require('./db');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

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

app.listen(PORT, () => {
  console.log(`Attendance system running at http://localhost:${PORT}`);
});

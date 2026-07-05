'use strict';

// Optional demo data:  npm run seed
const db = require('./db');

const classes = ['Grade 7 — Section A', 'Grade 8 — Section B'];
const names = [
  'Aisha Khan', 'Bilal Ahmed', 'Chloe Martin', 'Daniyal Raza', 'Emma Wilson',
  'Farhan Ali', 'Grace Lee', 'Hassan Iqbal', 'Iman Sheikh', 'Jacob Reed',
];

const insClass = db.prepare('INSERT OR IGNORE INTO classes (name) VALUES (?)');
const getClass = db.prepare('SELECT id FROM classes WHERE name = ?');
const insStudent = db.prepare('INSERT INTO students (name, reg_no, class_id) VALUES (?, ?, ?)');
const insAtt = db.prepare(
  `INSERT INTO attendance (student_id, date, status) VALUES (?, ?, ?)
   ON CONFLICT (student_id, date) DO UPDATE SET status = excluded.status`
);

const STATUS = ['present', 'present', 'present', 'present', 'present', 'leave', 'absent'];

function isoDaysAgo(n) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toISOString().slice(0, 10);
}

let seed = 7;
const rand = (max) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % max; };

const seedAll = db.tx(() => {
  classes.forEach((c) => insClass.run(c));
  classes.forEach((cName, ci) => {
    const classId = getClass.get(cName).id;
    const existing = db.prepare('SELECT COUNT(*) n FROM students WHERE class_id = ?').get(classId).n;
    if (existing > 0) return;
    const group = names.slice(ci * 5, ci * 5 + 5);
    group.forEach((n, i) => {
      // registration number like 2026-07-001
      const regNo = `2026-0${ci + 7}-${String(i + 1).padStart(3, '0')}`;
      const sid = Number(insStudent.run(n, regNo, classId).lastInsertRowid);
      for (let d = 0; d < 10; d++) {
        insAtt.run(sid, isoDaysAgo(d), STATUS[rand(STATUS.length)]);
      }
    });
  });
});

seedAll();
console.log('Seeded demo classes, students (with registration numbers), and 10 days of attendance.');

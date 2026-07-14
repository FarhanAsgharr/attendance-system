'use strict';

// Optional demo data:  npm run seed   (needs DATABASE_URL set)
const db = require('./db');

const classes = ['Grade 7 — Section A', 'Grade 8 — Section B'];
const names = [
  'Aisha Khan', 'Bilal Ahmed', 'Chloe Martin', 'Daniyal Raza', 'Emma Wilson',
  'Farhan Ali', 'Grace Lee', 'Hassan Iqbal', 'Iman Sheikh', 'Jacob Reed',
];

const STATUS = ['present', 'present', 'present', 'present', 'present', 'leave', 'absent'];

function isoDaysAgo(n) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toISOString().slice(0, 10);
}

let seed = 7;
const rand = (max) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % max; };

const seedAll = db.tx(async (prepare) => {
  const insClass = prepare('INSERT INTO classes (name) VALUES (?) ON CONFLICT (name) DO NOTHING');
  const getClass = prepare('SELECT id FROM classes WHERE name = ?');
  const insStudent = prepare('INSERT INTO students (name, reg_no, class_id) VALUES (?, ?, ?) RETURNING id');
  const countStudents = prepare('SELECT COUNT(*)::int AS n FROM students WHERE class_id = ?');
  const insAtt = prepare(
    `INSERT INTO attendance (student_id, date, status) VALUES (?, ?, ?)
     ON CONFLICT (student_id, date) DO UPDATE SET status = excluded.status`
  );

  for (const c of classes) await insClass.run(c);
  for (let ci = 0; ci < classes.length; ci++) {
    const classId = (await getClass.get(classes[ci])).id;
    const existing = (await countStudents.get(classId)).n;
    if (existing > 0) continue;
    const group = names.slice(ci * 5, ci * 5 + 5);
    for (let i = 0; i < group.length; i++) {
      // registration number like 2026-07-001
      const regNo = `2026-0${ci + 7}-${String(i + 1).padStart(3, '0')}`;
      const sid = Number((await insStudent.run(group[i], regNo, classId)).lastInsertRowid);
      for (let d = 0; d < 10; d++) {
        await insAtt.run(sid, isoDaysAgo(d), STATUS[rand(STATUS.length)]);
      }
    }
  }
});

seedAll()
  .then(() => {
    console.log('Seeded demo classes, students (with registration numbers), and 10 days of attendance.');
    return db.pool.end();
  })
  .catch((err) => {
    console.error('Seed failed:', err.message);
    process.exit(1);
  });

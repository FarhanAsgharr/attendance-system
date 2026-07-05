# Attendance Manager

A web-based **student/class attendance management system**. Node + Express backend with a built-in SQLite database (`node:sqlite`), and a zero-build vanilla-JS single-page frontend.

## Features

- **Roster & registration** — create classes, register students with a unique **registration number** + name
- **Take attendance** — teacher picks a class and date, marks each student `present / absent / leave`, "mark all present" shortcut, re-editable (upsert per student+date)
- **Student lookup** — search by registration number to see a student's profile, present percentage, totals, and full attendance history
- **Reports** — every student's present percentage and total attendance, class-wide stats, and a day-by-day breakdown, filterable by date range

## Requirements

Node.js **22+** (uses the built-in `node:sqlite` module). This project was tested on Node 24.

## Setup

```bash
cd attendance-system
npm install          # installs express
npm run seed         # optional: load demo classes/students/attendance
npm start            # starts server on http://localhost:3000
```

Then open http://localhost:3000.

The database lives in `attendance.db` (override with `DB_PATH`). Port is `3000` (override with `PORT`).

## API

| Method | Path | Purpose |
|--------|------|---------|
| GET | `/api/classes` | list classes with student counts |
| POST | `/api/classes` | `{ name }` create a class |
| DELETE | `/api/classes/:id` | delete class (cascades to students & attendance) |
| GET | `/api/students?class_id=` | list students |
| POST | `/api/students` | `{ name, reg_no, class_id }` (reg_no unique + required) |
| DELETE | `/api/students/:id` | remove a student |
| GET | `/api/lookup?reg=` | student profile + totals + present % + history |
| GET | `/api/attendance?class_id=&date=` | roster + status for a date |
| POST | `/api/attendance` | `{ date, records:[{student_id,status}] }` upsert |
| GET | `/api/reports/summary?class_id=&from=&to=` | per-student totals + rate |
| GET | `/api/reports/dates?class_id=` | per-day breakdown |

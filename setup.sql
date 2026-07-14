-- Attendance System — Postgres schema for Supabase.
-- Supabase → SQL Editor → New query → paste this → Run.

CREATE TABLE IF NOT EXISTS classes (
  id         SERIAL PRIMARY KEY,
  name       TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS students (
  id         SERIAL PRIMARY KEY,
  name       TEXT NOT NULL,
  reg_no     TEXT NOT NULL UNIQUE,               -- registration number (searchable key)
  class_id   INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS attendance (
  id         SERIAL PRIMARY KEY,
  student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  date       TEXT NOT NULL,
  status     TEXT NOT NULL CHECK (status IN ('present','absent','leave')),
  UNIQUE (student_id, date)
);

CREATE TABLE IF NOT EXISTS teachers (
  id            SERIAL PRIMARY KEY,
  username      TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- case-insensitive unique username (replaces SQLite's COLLATE NOCASE index)
CREATE UNIQUE INDEX IF NOT EXISTS idx_teachers_username ON teachers (LOWER(username));
CREATE INDEX IF NOT EXISTS idx_students_class    ON students (class_id);
CREATE INDEX IF NOT EXISTS idx_students_reg      ON students (reg_no);
CREATE INDEX IF NOT EXISTS idx_attendance_date   ON attendance (date);
CREATE INDEX IF NOT EXISTS idx_attendance_student ON attendance (student_id);

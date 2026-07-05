# Attendance Manager

A web-based **student/class attendance management system**. Node + Express backend with a built-in SQLite database (`node:sqlite`), and a zero-build vanilla-JS single-page frontend.

## Features

- **Teacher login** — the whole app sits behind a login screen. Teachers **create an account** (username + password), are then sent to the **login page** to sign in (no auto sign-in on register); passwords are hashed with scrypt and sessions are stateless signed cookies (all via Node's built-in `crypto`, no extra dependencies). Credentials are also cached in the browser's **Local Storage** so the teacher is auto-signed-in on return (see the security note below)
- **Guided first run** — on the first login (no students yet) the teacher lands on the registration screen and is prompted to enter every student's details. The data is saved and appears automatically on every later login
- **Download** — export the stored data as CSV any time: date-wise attendance **records**, or a per-student **summary** with present percentage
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

Then open http://localhost:3000, click **Create account** to add your first teacher (username + password), and sign in.

The database lives in `attendance.db` (override with `DB_PATH`). Port is `3000` (override with `PORT`). For production, set `SESSION_SECRET` to a fixed random string so sessions survive restarts; otherwise a secret is generated and stored in the database automatically.

### Security note — Local Storage credentials

Per requirement, the teacher's username **and password** are cached in the browser's Local Storage to enable auto sign-in. Storing a plaintext password client-side is **not recommended** for real deployments — any script on the page (or anyone with access to the machine) can read it. The actual server session already uses a secure HttpOnly signed cookie, so a safer alternative is to cache only the username (for convenience) and rely on the cookie for authentication. Sign-out clears the cached password.

## Desktop app (Electron)

The same app can be packaged as a native desktop app for **macOS** and **Windows**. It embeds the Express server on a private port and loads it in a window — no Node install needed by the end user, and the database lives in the OS user-data folder.

```bash
npm install            # includes electron + electron-builder (devDependencies)
npm run app            # run the desktop app locally (dev)
npm run dist           # build an installer for the current platform → dist-app/
```

- **macOS** build produces `dist-app/*.dmg` (built and verified on Apple Silicon).
- **Windows** `.exe` is best built via CI: the included GitHub Actions workflow (`.github/workflows/build-desktop.yml`) builds both platforms. Run it from the **Actions** tab, or push a `v*` tag to attach installers to a GitHub Release.
- Builds are **unsigned** — users click through the first-run Gatekeeper / SmartScreen prompt (right-click → Open on Mac; "More info → Run anyway" on Windows).

See **KAISE-CHALAYEIN.md** for a simple end-user guide (Roman Urdu).

## API

All `/api/*` routes except the auth endpoints require a valid session cookie.

| Method | Path | Purpose |
|--------|------|---------|
| POST | `/api/auth/register` | `{ username, password }` create teacher + sign in |
| POST | `/api/auth/login` | `{ username, password }` sign in |
| POST | `/api/auth/logout` | end session |
| GET | `/api/me` | current signed-in teacher (401 if none) |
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
| GET | `/api/export/records.csv?class_id=` | date-wise attendance records as CSV (class_id optional) |
| GET | `/api/export/summary.csv?class_id=` | per-student summary + present % as CSV |

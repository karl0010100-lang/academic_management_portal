# Academic Management Portal

React + NestJS + SQLite database course project (Track 1). This local revision adds Staff student-profile editing and fixes registration, time tickets, role checks, published-grade protection and degree-credit calculation.

## Requirements

- Node.js 24 LTS, version 24.15 or newer within major 24. Verified on 24.21.0 with SQLite 3.53.2 through better-sqlite3.
- npm and a modern browser. Python is optional, only for the archived index benchmark.
- Windows native-module installations may need the C++ Build Tools if a compatible prebuilt better-sqlite3 binary is unavailable. After changing Node versions, run npm rebuild better-sqlite3 inside backend.

## Start locally (two terminals, from this repository)

Backend:

```powershell
cd backend
npm ci
Copy-Item .env.example .env
npm run build
npm run start:prod
```

Frontend:

```powershell
cd frontend
npm ci
Copy-Item .env.example .env
npm run dev
```

Open http://localhost:5173 (use localhost consistently for cookies). Backend API: http://localhost:3000/api. Production requires a strong JWT_SECRET and HTTPS because cookies become Secure when NODE_ENV=production. The .env.example secret is a placeholder. Development creates a temporary secret when none is supplied, invalidating sessions on restart.

## Database options

The supplied pjDB.db is the team's original sample database. At first startup migrations 002-integrity and 003-audit run before HTTP handlers become available. Take a snapshot before using a database containing work you want to preserve:

```powershell
cd backend
npm run db:backup
```

Snapshots land in backups/ and are written with VACUUM INTO, so they are consistent single files rather than a copy of a live write-ahead log. `npm run db:check -- <file>` reports integrity, foreign-key and row counts for any database, and `npm run db:restore -- <backup> [target]` validates a snapshot before swapping it in and keeps the replaced file beside it. The initializer never overwrites an existing file.

For a clean, repeatable demonstration, from backend run:

```powershell
npm run db:init -- ../demo.db
```

Then set DB_PATH=../demo.db in backend/.env and restart with npm run start:prod. The fresh demo includes the original seeded accounts, courses and qualifications plus a DEMO-CS programme, an assigned lecturer and a current 14-day registration window for tmchan. Issue new tickets through the Staff UI when the window expires. Use --schema-only to create an empty database. DB_PATH and UPLOAD_DIR may also be absolute paths.

Demo accounts: Staff alexwong / alexwong123!; Student tmchan / tmchan123!. These are demonstration credentials, not deployment accounts.

## Verification

```powershell
cd backend
npm test
cd ../frontend
npm run build
```

npm test compiles the backend and runs 37 real SQLite/API tests using Node's test runner. It uses disposable databases in the operating-system temp directory; it never writes the supplied pjDB.db. Tests cover role denials, profile updates, invalid data, UTC ticket boundaries, 18/21-credit limits, injected rollback failures, concurrent registration, grade/CGPA rules, request history, protected documents, seeding and migration, plus audit attribution, stale-version rejection, history access control and backup/restore round-trips. The immutable backend/test/fixtures/legacy.db is the migration fixture.

Browser evidence for this delivery is provided beside the report. A manual repeat: login as Staff, open Student Profiles, search tmchan, change a phone number, save and reload; login as Student and register CS101; login as Staff and publish F for CS101; verify Student DegreeWorks shows zero earned credits and that registration locks the graded course. Use a new demo database for a clean repeat.

## Layout

| Path | Purpose |
|---|---|
| create.sql | Current schema and six original indexes plus pending-request uniqueness |
| database/migrations/002-integrity.sql | One-time legacy migration, request history and rule triggers |
| database/migrations/003-audit.sql | Append-only audit trail, audit context row and profile version column |
| database/integrity.sql | Standalone equivalent rule-trigger definitions |
| database/demo-workflows.sql | Synthetic workflow data for fresh demonstrations |
| scripts/init-db.mjs | Safe fresh database initializer |
| scripts/backup.mjs | VACUUM INTO snapshot with integrity verification |
| scripts/restore.mjs | Verified restore that keeps the previous database file |
| scripts/check-integrity.mjs | Integrity, foreign-key and row-count report for any database file |
| backend/src | Controllers, services, guards, SQLite connection and serialized handlers |
| backend/test | Executable integration tests and immutable migration fixture |
| frontend/src | React views including StudentProfileManagement |
| scripts/benchmark.py | Historical six-index benchmark, using archived baseline schema |
| reports | Original performance evidence; read REVISION-NOTE.md |

## Business rules and scope

- Student registration requires an active UTC ticket [start,end), an active course in an active enrolled major/minor, unique course codes, and final load at most 18 credits (21 after approved overload). Drops and additions commit together.
- One database connection is shared. A global interceptor queues all HTTP handlers, including reads, so handlers cannot interleave transactions. This deliberately trades throughput for simple correctness in a single-process course prototype. Do not run multiple backend workers against this design without redesigning transaction/concurrency handling.
- Only assigned teaching Staff can publish/correct course grades. Valid grades are A+, A, A-, B+, B, B-, C+, C, C-, D and F. Saving publishes immediately; there is no draft/release stage. Published grades cannot be cleared or dropped; graded-course credit values are locked. F contributes zero grade points but contributes attempted credits to CGPA, and earns no graduation credits.
- Staff student editing uses a field whitelist and parameterized SQL. IDs, roles, account fields and CGPA cannot be changed through that endpoint. Staff is one broad management role; departmental subroles are not modeled.
- Request decisions only transition PENDING to APPROVED or REJECTED. Several rejected requests can be retained, with at most one pending overload per student.
- Attachments are owner/Staff-only downloads; uploads have a 5 MB limit and extension/MIME checks. This is not antivirus scanning. Department images have a separate authenticated allowlist path.
- The existing schema has no semester, course section, retake attempt, timetable, capacity or prerequisite model. Credit load and overload approval apply to the single enrollment set. Degree audit is a syllabus-credit progress indicator, not a complete institutional graduation decision.
- Students can update their own profile through the pre-existing flow. Both self-service and Staff edits advance Students.Version: a save that supplies a stale version is rejected with 409 instead of overwriting a newer one. Every changed column is written to Audit_Log with the acting user; a NULL actor marks a write that bypassed the API. A request without a version still saves, which keeps older clients working.

## Performance evidence and deliverables

reports/benchmark-results.json and the optimization reports are the group's 2026-11-21 experiment (SQLite 3.51.0), not new measurements of this revised application. Five affected queries had a median p50 improvement of 14.6x; staff-wide mitigation regressed; storage and writes increased. See reports/REVISION-NOTE.md for reproduction and limits.

Original online repository: https://github.com/ivanchantf/academic_management_portal

This local revision has not been pushed there. The final report and submission metadata are supplied separately. Group number, majors, individual contributions and final repository/video revision links must be confirmed by the group. The original video does not demonstrate the new Staff editor and should be updated to fit the required 5–8 minutes.

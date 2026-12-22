# Advanced Library Management System Using Oracle Database

Year 3 Semester 2 continuation of the existing Library Management System. The project keeps its Oracle, Express, and vanilla JavaScript/Bootstrap stack and extends the Semester 1 catalog and circulation workflows.

## Project overview

- **Backend:** Node.js, Express, `oracledb`, JWT, bcrypt, Multer, Sharp
- **Frontend:** HTML, CSS, vanilla JavaScript, Bootstrap 5, Chart.js, JsBarcode
- **Database:** Oracle XE (`xe`, SID); SQL schema and PL/SQL package in `database/Library_System.sql`
- **Architecture:** Express REST API, Oracle connection pool, database views/package, static frontend

## Semester 2 functionality

- Dashboard metrics and charts backed by Oracle queries, recent transactions, and a shared Admin/Staff Notification Center with a viewport-aware overlay.
- Staff reservation management, including pending/approved/rejected/cancelled/completed/expired states and copy assignment.
- Physical copy inventory in `BOOK_ITEMS`, member profiles, barcode lookup, circulation workflows, fine settlement, reports, staff permissions, settings, and activity logs.
- Configurable borrowing and reservation policies stored in `LIBRARY_SETTINGS`.
- Permission-aware Staff operations dashboard (`getStaffOperations`) with Oracle-derived circulation counts and due/overdue/reservation queues; Staff sign-in redirects to the dashboard or the first permitted operational page when Dashboard access is not granted.
- Staff book/member actions, physical copy inventory controls (`MANAGE_INVENTORY`), report export buttons (`EXPORT_REPORTS`), member financial/reservation details, reservation contact details, and barcode borrower details are filtered by the current staff permissions.
- Return and borrow workflows require verified barcode/member previews, block duplicate active loans on the same book title, show a confirmation step plus printable Borrowing Confirmation slip, and use authenticated staff identity; the return desk supports New, Good, Fair, Damaged, and Lost conditions.

The system has three components: the public homepage/catalog, the Admin Account, and the Staff/Librarian Account. Existing library member records are managed by authorized Admin or Staff users; there is no member login, sign-up, or patron portal.

## Public visitor experience

- The homepage, public catalog, and book-details page read live book, category, author, availability, and borrowing-history data from Oracle.
- Catalog search supports title, author, ISBN, and category, with category/author/availability filters, sorting, and 12-title pagination.
- Homepage statistics, categories, new arrivals, and popular books are queried dynamically. The catalog uses verified local covers when present, otherwise the Oracle-backed image reference, and shows a consistent fallback if neither is available.
- Library branding and configured contact details are read from public Library Settings. Unconfigured contact fields are omitted and shown as an empty state; Admins can manage opening hours and an optional map link in System Settings.
- The supplied navy open-book logo is shared by the public pages, Admin/Staff interface, sign-in page, and browser favicon from `frontend/library-logo.png`.
- Public read-only API endpoints are mounted before JWT middleware under `/api/catalog`: `/stats`, `/categories`, `/authors`, `/new-arrivals`, `/popular`, `/library-info`, `/books`, and `/books/:id`.
- No table-structure migration was needed. Public visitors can browse availability but cannot submit reservations; book details direct them to contact the library desk. Reservations are created by authorized Admin or Staff users on behalf of registered members.

## Prerequisites

- Node.js 18 or later
- Oracle Database XE/PDB reachable from the backend
- SQL*Plus, SQLcl, or Oracle SQL Developer for database setup

## Installation and startup

1. Configure the backend environment file:

   ```bash
   cp backend/.env.example backend/.env
   ```

   Set `DB_USER`, `DB_PASSWORD`, `DB_CONNECTION_STRING`, and a strong `JWT_SECRET` in `backend/.env`. The configured local database uses schema `Advanced_Library_Management` at `localhost:1521` with SID `xe`; `backend/.env.example` contains the exact Oracle descriptor. Reuse the local password privately; never place it in source control or documentation. Configure SMTP values only if using email-based OTP. Do not commit `.env`.

2. Install backend dependencies from the project root:

   ```bash
   npm run backend-install
   ```

3. Apply the single database script to either a fresh schema or the existing Semester 1 schema:

   ```sql
   @database/Library_System.sql
   ```

   Connect as the schema owner using SQL*Plus, SQLcl, or SQL Developer. Back up an existing database before applying schema changes. The script guards table/sequence creation, adds missing columns, seeds only missing starter records, aligns sequences, and reports invalid schema objects at the end. It permits shared member email addresses by removing only a single-column `MEMBERS.EMAIL` unique constraint; the current member-registration API still performs its existing duplicate contact validation. The verified XE schema has all 19 declared tables and expected objects.

4. Start the server from the project root:

   ```bash
   npm start
   ```

   The frontend is served at `http://localhost:4000`; use this URL rather than opening `frontend/index.html` directly. Public pages are `/`, `/catalog.html`, and `/book-details.html?id=<book-id>`. The single Admin/Staff sign-in page is `/login.html`; successful sign-in opens the shared role-aware dashboard.

## Useful commands

```bash
npm run backend-install
npm start
npm run dev
npm test
```

`npm test` runs isolated Node tests, including a PDF pagination check. Two pre-existing test files are empty and provide no assertions. `npm run test:e2e --prefix backend` runs the Oracle-dependent end-to-end script. It now requires `ALLOW_MUTATING_E2E=true`, `TEST_ADMIN_USERNAME`, and `TEST_ADMIN_PASSWORD`, and writes reservation data; run it only against a disposable test database. It was not run during this task.

## Configuration and security notes

- Use `backend/.env.example` as a template and supply credentials locally. No credentials should be committed or documented.
- `DB_USER`, `DB_PASSWORD`, `DB_CONNECTION_STRING`, and `JWT_SECRET` are required; the server will fail startup with a clear configuration error rather than use built-in credentials.
- OTP delivery requires configured SMTP credentials and a recovery address. A linked account email is used for username or account-email requests; the configured `PASSWORD_RESET_EMAIL` (or SMTP sender account) can be used as a shared recovery address, with Admin/Staff selection and a limit of three successful OTP sends per account in 24 hours.
- In this local checkout, the previously exposed SMTP app-password values have been cleared from `backend/.env`. Revoke the old Google app password, create a replacement, then set `EMAIL_PASSWORD` and `SMTP_PASS` locally before expecting real OTP email delivery. The local JWT signing secret was also rotated, which invalidates tokens created with the prior secret.
- The built-in login/OTP limiter stores counters in process memory. This is suitable only for the current single-instance academic deployment; a multi-instance public deployment must also enforce limits at a trusted edge or use a shared rate-limit store. Set `CORS_ORIGINS` to the exact public frontend origins; the fallback only allows localhost origins.
- The default session lifetime is eight hours. Use a unique, high-entropy `JWT_SECRET` outside local development.
- Staff access is enforced by backend permission middleware; administrator-only routes use role checks.
- The application has not been security-reviewed or production-hardened. Use it as an academic project, not as a public production service.

## Latest maintenance notes

- Added an operations-focused Staff dashboard with six live metrics, permission-controlled queues/quick actions, and a quick barcode lookup; Admin analytics remain separate.
- Restricted member financial/reservation histories, reservation contact details, barcode loan details, and mixed payment transactions to the relevant permission or Admin role.
- Added a compact aggregate member-statistics endpoint, hid unauthorized member/book/reservation controls, and aligned reservation creation options with the reservation-management permission.
- No database objects or migrations were added specifically for the Staff Account changes. Live Oracle XE connectivity, schema metadata, health, and public catalog endpoints were verified; authenticated circulation workflows still need account-level testing.
- Fixed dashboard API route registration so the dashboard controller loads with the installed Oracle driver.
- Reservation/payment activity now requires the authenticated user's ID and username rather than substituting a fixed account ID.
- Backend startup verifies the configured Oracle session/schema and does not apply schema changes or reconcile inventory; `Library_System.sql` is the single schema deployment source.
- Public pages use same-origin API paths. The verified database had seeded example contact values rather than configured library contact details; only those exact placeholder email, phone, and address values were cleared. Two optional empty settings (opening hours and location URL) were added without changing the table structure or library records.
- Backend unit tests passed (16/16). The Oracle data recovery migration is documented below; authenticated workflows were not exercised.

## Public homepage and catalog verification

The original "Failed to fetch" behavior came from opening the homepage through `file://`, where its relative `/api/catalog` requests cannot reach Express. The shared API client also used an absolute localhost base URL. Express already served the frontend on port 4000, and Oracle was online; no database reconstruction or CORS change was needed. The shared API client now uses same-origin URLs, and the public pages should be opened through the backend.

The homepage and catalog were tested at `http://localhost:4000` against the live Oracle schema: health returned HTTP 200 for `ADVANCED_LIBRARY_MANAGEMENT` / `XE` with 19 tables; statistics returned 24 titles, 68 available copies, and 5 categories; categories/authors returned 5/21 rows; new arrivals returned 8 books; search and availability filtering returned matching Oracle records; and book details displayed real availability. The catalog search, details page, public contact empty state, one Admin/Staff Sign In link, and absence of member-account links were checked in a browser. At 390px mobile width, the homepage and book-details page had no horizontal overflow.

All 21 existing local covers for book IDs 1001–1021 decoded as valid JPEGs. A browser test with external cover requests blocked successfully used the matching local cover; books without an available local cover use the existing fallback. The Admin/Staff login and authenticated CRUD workflows were not exercised because no test credentials were supplied. `npm test` passed 16/16, and the modified JavaScript passed `node --check`.

## Oracle data recovery

The configured website target (`ADVANCED_LIBRARY_MANAGEMENT` on `XE`) was a different, valid Oracle database from the former website source (`LIBRARY_SYSTEM` on `XEPDB1`). The target schema was healthy but its operational tables were empty; the historical records were still present in the former service. Verified source records were copied into XE with a transaction, preserving target accounts by username and leaving existing target passwords, settings, and staff permissions unchanged.

Recovered counts in `ADVANCED_LIBRARY_MANAGEMENT`:

| Table | Rows |
|---|---:|
| `BOOKS` / `BOOK_ITEMS` | 24 / 69 |
| `MEMBERS` | 2 |
| `BORROW_RECORDS` / `RETURN_RECORDS` | 6 / 4 |
| `FINES` / `RESERVATIONS` | 2 / 1 |
| `NOTIFICATIONS` / `BOOK_IMAGES` | 11 / 21 |
| `BARCODE_LOGS` / `SYSTEM_ACTIVITY_LOGS` | 1,160 / 1 |
| `AUTHORS` / `CATEGORIES` | 21 / 5 |
| `LOGIN_USERS` / `LIBRARIANS` | 4 / 3 |

No member login was created. Short-lived OTP codes and member-account password hashes were not imported. The XE schema's 21 staff-permission rows and existing policy settings were retained. Two optional blank public-contact settings were added, for 11 settings total. One imported legacy Staff login has no corresponding active `LIBRARIANS` profile, so operations requiring a librarian profile are unavailable to that account until an administrator links or provisions a profile.

The source contains two member records sharing an email address. To preserve both unchanged, the XE `MEMBERS.EMAIL` unique constraint was removed and the same safe, repeatable migration was added to `database/Library_System.sql`; the registration API's existing duplicate-contact validation remains in place. On backend startup, the existing notification synchronizer added three current low-stock alerts; the live notification count is 14 (11 recovered plus 3 generated). Re-running the synchronizer left the count unchanged. Some of the 11 historical source notifications were already repeated for the same overdue loan or low-stock title; they were retained rather than deleting history. Database validation found no orphaned relationships or inventory mismatches, and the post-import sequences are ahead of the inserted IDs. The reservation view was recompiled after the table DDL and all Oracle objects now validate.

The live database health endpoint returned HTTP 200 for `ADVANCED_LIBRARY_MANAGEMENT` / `XE` with 19 tables. Public catalog statistics returned 24 titles, 68 available copies, and 5 categories; public book details returned a real book record. Unauthenticated reservation submission still returns HTTP 401. No mock-data fallback was found; the barcode-page examples submit lookup requests to the Oracle-backed API and do not populate records. The 21 recovered cover-image references are absolute URLs; external image availability was not tested.

## Main project files

- `backend/server.js` — Express app and route mounting
- `backend/db.js` — Oracle pool and startup schema checks
- `backend/controllers/` and `backend/routes/` — API modules
- `backend/middleware/` — JWT authentication, roles, and staff permissions
- `frontend/` and `frontend/js/` — Admin pages and browser-side API clients
- `database/Library_System.sql` — single guarded schema, PL/SQL objects, Semester 1/2 functionality, and seed-if-missing declarations
- `SEMESTER_2_UPGRADE.md` — architecture, workflows, migration, test status, and limitations
- `CHANGELOG.md` — project change history

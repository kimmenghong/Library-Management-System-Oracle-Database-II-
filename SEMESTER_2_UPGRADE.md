# Semester 2 Upgrade Report

**Project:** Advanced Library Management System Using Oracle Database  
**Course milestone:** Year 3, Semester 2, Week 11  
**Report date:** 2026-12-02

## Public visitor experience

The public visitor layer now includes a responsive homepage, database-backed catalog, and book-details page without changing the existing Oracle/Express/vanilla JavaScript/Bootstrap stack.

- Homepage sections include title/copy/category statistics, database categories with title counts, up to eight recent additions, and up to five popular books based on borrowing history.
- The catalog supports parameterized search (title, author, ISBN, category), category/author/availability filters, title/newest sorting, and 12-row pagination.
- Book details show available and total copies, publisher, ISBN, year, configured shelf location, related books, and an explicit empty state when description data is absent.
- Public read-only routes under `/api/catalog` expose only book/catalog information and configured public library contact settings; they are mounted before JWT middleware.
- Cover URLs use existing book-image records and a local CSS fallback. No new external notification or reservation service was added.
- Configured library branding is displayed across the homepage, catalog, and book-details pages.
- The supplied navy open-book logo is used consistently in public headers/footers, Admin/Staff sidebars, sign-in, and the browser favicon.
- Public navigation has one Sign In link for the existing Admin/Staff authentication. After sign-in, the shared dashboard renders according to the authenticated role.
- Book details display live availability and direct visitors to contact the library desk for borrowing or reservations; public pages do not submit reservation requests.
- No schema changes or migration were needed for this visitor experience.

**Account scope:** the project contains only the public homepage/catalog, Admin Account, and Staff/Librarian Account. Member records are managed by authorized Admin/Staff users; no member sign-in, sign-up, patron portal, or public reservation submission is provided. Authorized staff/admin create and manage reservations for registered members through the existing protected workflow.

## Staff account operations and permission controls

The Staff dashboard now focuses on daily circulation rather than administrative analytics. It loads six Oracle-derived counts (available copies, active loans, overdue loans, loans and returns today, and pending reservations), plus up to five due-today, overdue, pending-reservation, recent-borrow, and recent-return records. Queue data and quick actions are returned/rendered only when the staff account has the corresponding permission. The dashboard also includes a quick barcode lookup.

- Borrowing now starts with the copy barcode and requires verified book/member previews and a confirmation step. The authenticated staff identity remains resolved by the backend; staff do not enter a librarian ID.
- The return desk shows a cover, dates, overdue calculation and condition, supports New/Good/Fair/Damaged/Lost where the existing backend permits, confirms the return, and prevents duplicate submissions in both UI and backend transaction logic.
- Member page headings, registration/edit/delete controls, reservation history, and fine history follow staff permissions. Member summary counts are served by a small aggregate endpoint instead of downloading every member row.
- Reservation creation options and action controls require reservation-management permission. Reservation contact details, active borrower details from barcode search, payment details, and mixed payment activity are permission/role filtered at the API boundary.
- Existing shared profile/change-password and notification components remain in use. No new Oracle tables, views, packages, or migrations were added for this pass.

**Verification limitation:** the configured Oracle XE connection and read-only schema/public catalog checks were verified on 2026-12-02. Authenticated Staff/Admin circulation, payment, reservation, and permission-changing workflows were not exercised.

## Project overview

This project continues the existing Semester 1 Oracle library system. It retains the Node.js/Express backend, static HTML/CSS/JavaScript frontend, Oracle database, and navy-blue admin navigation. Semester 2 work adds operational reservations, copy-level inventory, expanded admin analytics, notification handling, member profiles, payment tracking, reports, audit logging, and configurable policies.

The features below describe what is present in the source tree. The configured Oracle target was verified, verified legacy records were recovered, and post-import database integrity checks were run. The complete SQL deployment script and authenticated end-to-end workflows were not run against this database.

## Architecture

1. The browser loads pages from `frontend/`; page scripts call the JSON API through `frontend/js/api.js`.
2. `backend/server.js` serves the frontend and mounts Express route modules.
3. JWT middleware authenticates protected API requests. Permission middleware resolves Staff access from `STAFF_PERMISSIONS`; admin routes apply an Administrator role guard.
4. Controllers use bound Oracle parameters and the connection pool in `backend/db.js`. Circulation and reservation operations use `PKG_LIBRARY_SYSTEM` where implemented, and commit/rollback transaction work.
5. Oracle tables preserve the catalog, member, circulation, payment, and audit history. Views provide dashboard/reporting projections.

## Semester 1 foundation

The existing system provides Oracle-backed books/authors/categories, member records, staff/admin login, barcode search, borrowing, returns, and fine records. Existing account and history tables remain the source of truth; the Semester 2 SQL does not drop tables or truncate data.

## Semester 2 capabilities in source

- **Admin dashboard:** eight Oracle-derived summary measures, monthly borrowing/returning chart, category chart, most-borrowed list, recent transaction feed, and notification list.
- **Notification Center:** the shared Admin/Staff dropdown renders in a body-level overlay above dashboard content, stays within the viewport, scrolls long lists while keeping its header/actions visible, and closes on outside click or Escape.
- **Reservations:** staff-facing list, search/status filter, pagination, metrics, request creation on behalf of a member, approval/rejection/cancellation, expiration, and conversion to a loan. Approval assigns an available `BOOK_ITEMS` copy.
- **Notifications:** Oracle-backed in-app notices, unread state, individual/all read actions, and automated overdue, due-today, low-stock, pending-reservation, and expiring-reservation checks.
- **Books and copies:** paginated/searchable catalog, image upload and fallback cover rendering, individual copy barcode, shelf, status, and condition fields.
- **Members:** search/status filtering, profile and borrowing/reservation/fine history, edit, and safe deactivation when deletion would damage historical data.
- **Borrow and return:** session-linked librarian resolution, configurable limit/duration, barcode lookup, transaction updates, return condition, and overdue fine calculation.
- **Fines/payments:** paid/unpaid summaries, filters, payment method and cashier fields, and a payment history view.
- **Reporting and administration:** book, member, borrowing, return, overdue, fine, payment, reservation, and monthly reports; PDF and Excel-compatible CSV output; staff permissions; activity logs; system settings.

## Unified database script

The canonical schema and object definitions are in `database/Library_System.sql`. It includes or extends:

- Core tables: `BOOKS`, `BOOK_ITEMS`, `AUTHORS`, `CATEGORIES`, `MEMBERS`, `BORROW_RECORDS`, `RETURN_RECORDS`, `FINES`, `LOGIN_USERS`, and supporting staff/settings tables.
- Semester 2 tables: `RESERVATIONS`, `NOTIFICATIONS`, and `SYSTEM_ACTIVITY_LOGS`.
- Views including `VW_DASHBOARD_SUMMARY`, `VW_MONTHLY_BORROW_REPORT`, `VW_RESERVATIONS`, `VW_TOP_BORROWED_BOOKS`, `VW_FINE_PAYMENT_SUMMARY`, and `VW_ACTIVITY_LOGS`.
- `PKG_LIBRARY_SYSTEM` procedures for reservation lifecycle, borrowing/returning, fines, and activity logging.
- Sequences, triggers, constraints, indexes, and default settings/permissions inserted only when missing.
- Member email addresses are not database-unique, allowing existing households/shared contacts to be preserved. The upgrade removes only a single-column unique constraint on `MEMBERS.EMAIL`; the current registration API retains its duplicate-contact check.

This is the only project SQL file and is used for both fresh installations and upgrades of an existing Semester 1 schema. Back up the database first, connect as the schema owner, and run:

```sql
@database/Library_System.sql
```

The SQL file adds missing objects/columns, preserves records and passwords, inserts only missing seed rows, aligns sequences, and reports invalid schema objects after compilation. Its member-email compatibility migration is idempotent and removes only a single-column unique constraint on `MEMBERS.EMAIL`.

## API areas

API routes are grouped in `backend/routes/` and guarded on the backend:

- `/api/auth` — login, staff OTP/password reset, profile, and password change.
- `/api/dashboard` — summary, monthly-borrow, category-chart, top-books, and recent-transactions.
- `/api/books`, `/api/members`, `/api/borrow`, `/api/return`, and `/api/barcode` — catalog, profiles, circulation, and scanner lookup.
- `/api/reservations` — list/stats/details/options, create, approve, reject, cancel, and `POST /:id/borrow`.
- `/api/notifications` — list, read individual/all, and administrator deletion.
- `/api/payments`, `/api/reports`, `/api/users`, and `/api/admin` — fines, exports, accounts, settings, permissions, status, and activity.
- `/api/catalog` — public read-only statistics, categories, authors, new arrivals, popular titles, public library information, filtered catalog, and book details. These routes intentionally precede JWT middleware.

Consult the corresponding route files for current permission names and request shapes.

## Installation and startup

1. Install Node.js 18+ and make the Oracle service reachable.
2. Copy `backend/.env.example` to `backend/.env`; configure the existing schema, private database password, and a strong unique `JWT_SECRET`. The verified target is `Advanced_Library_Management` on `localhost:1521`, SID `xe`. Keep `.env` local and private.
3. If schema inspection identifies missing objects on another installation, back it up and run the canonical `database/Library_System.sql` script. Do not run it against the verified target without first comparing its state.
4. From the project root:

   ```bash
   npm run backend-install
   npm start
   ```

5. Browse to `http://localhost:4000/` or open `http://localhost:4000/login.html`.

At startup the server verifies an actual pooled Oracle session and confirms the connected schema matches `DB_USER`; startup no longer performs DDL, seeds permissions, or adjusts inventory. The database health endpoint reports the responding schema, database name, and table count.

## Administrator and staff use

- Sign in with an existing active account; no password is specified in this report.
- Administrators have access to the settings, account, permission, and administrative routes.
- Staff access is controlled by the permission rows in `STAFF_PERMISSIONS`; enable only the operational abilities required for each staff account.
- Reservation actions are available to staff/admin users with the corresponding reservation permissions.

## Verification status

| Check | Result |
|---|---|
| `npm test` | Passed (16/16), including public catalog query/validation, unauthenticated reservation rejection, PDF pagination, authenticated-actor validation, and dashboard route registration. |
| Oracle connection / pool | Passed against `ADVANCED_LIBRARY_MANAGEMENT` on database `XE`; pooled backend connection initialized. |
| Oracle schema comparison | 19 tables; canonical columns, sequences, indexes, constraints, and expected objects present. The `MEMBERS.EMAIL` unique constraint was safely removed to preserve source member rows that share an email. |
| Oracle data recovery | Passed; migrated verified catalog, member, circulation, payment, reservation, notification, image, barcode, and activity records from the former `LIBRARY_SYSTEM` / `XEPDB1` database. Target Admin/Staff credentials, settings, and permission rows were preserved. |
| Post-import integrity | Passed; 24 books, 69 copies, 2 members, 6 loans, 4 returns, 2 fines, 1 reservation, 11 imported notifications (14 after startup alerts), 21 images, 1,160 barcode logs, and 1 activity log. Repeated historical source alerts were retained; a repeated sync created no additional duplicates. No inventory mismatches or orphaned records; sequences are ahead of inserted IDs; all Oracle objects valid after recompiling `VW_RESERVATIONS`. |
| Database health endpoint | Passed over HTTP 200; reported connected schema `ADVANCED_LIBRARY_MANAGEMENT`, database `XE`, and 19 tables. |
| Public Oracle APIs | Passed over HTTP 200; statistics returned 24 titles, 68 available copies, and 5 categories; public book listing/details returned live records. |
| Unauthenticated reservation API | Passed over HTTP; reservation submission without authentication returned 401. |
| Oracle migration / SQL compilation | Data import and the targeted email-constraint migration ran successfully in Oracle. The entire schema deployment script was not run; its full PL/SQL deployment output still needs review in SQL*Plus/SQLcl. |
| Oracle-backed end-to-end suite | Not run; it requires a live DB/server and its script writes test reservations. |
| Authenticated workflows (login, CRUD, borrow/return, payment, reservations, permissions) | Not run; test credentials were not supplied. Existing target Admin/Staff credentials were preserved. |
| Automated notification synchronization | Passed; startup generated three current low-stock alerts from Oracle rows, and a repeated sync kept the count at 14 without creating duplicates. |
| Public homepage and catalog | Passed in browser through `http://localhost:4000`: live statistics (24 titles / 68 available copies / 5 categories), 5 categories, 21 authors, 8 arrivals, search/availability filters, and book details returned real Oracle data. Contact fields with known seeded examples were cleared and now render an empty state. |
| Public responsive and image fallback checks | Passed at 390px with no horizontal overflow. All 21 existing local cover JPEGs for IDs 1001–1021 decode and are advertised only when present; browser verified local cover rendering and the designed fallback for a book with no image. |
| Public error/retry behavior | Passed a browser fault-injection check: an initial category API 503 displayed an Oracle-service message and Retry; retry loaded all 5 live categories. |
| Public API/DB connection root cause | Fixed: the homepage had been opened through `file://`, so its relative API requests could not reach Express; the shared API client also used a hard-coded localhost URL. Use the Express-served page at `http://localhost:4000/`. |

The E2E runner is not suitable for production data and currently needs maintenance before it can serve as a reliable automated test suite.

## Known limitations

- Members are records, not authenticated users. Public visitors can browse the catalog and availability but cannot submit reservations; authorized Admin/Staff users create and manage reservations on behalf of members.
- Authenticated workflows and full SQL deployment-script compilation remain unverified. Database integrity checks do not prove every role-gated CRUD or circulation action end to end.
- One imported legacy Staff login has no matching `LIBRARIANS` profile; circulation operations that require an active librarian profile cannot be used with that account until an administrator links or provisions a profile.
- The member-registration API still rejects duplicate email or phone values even though the schema now permits shared email addresses for existing member records.
- The 21 recovered book-image references use absolute URLs; external image availability was not checked.
- The E2E script is database-mutating, requires explicit opt-in and environment-supplied test credentials, and remains stale relative to some API response names. Use only a disposable test database after updating its fixtures and assertions.
- Excel export is CSV formatted for spreadsheet compatibility, not a native `.xlsx` workbook.
- SMTP OTP depends on local SMTP configuration; no external email service was tested.
- The application is an academic project and has not been assessed as production-ready.

## Changes made during this continuation

- Removed Member Login and public reservation handoff links/actions. Public book details show availability and direct visitors to the library desk; Admin/Staff reservations remain protected and staff-mediated.
- Fixed Notification Center dropdown layering and small-screen positioning without changing notification APIs or database objects.
- Simplified public navigation to one Sign In link for existing Admin/Staff authentication and retained the shared role-aware dashboard destination.
- Load configured library branding on the public catalog and book-details pages as well as the homepage.
- Fixed a dashboard module-load error and removed its route to a nonexistent handler so the dashboard routes can register.
- Removed code-level database/JWT credential defaults and require local environment configuration; OTP delivery no longer falls back to a hard-coded recipient.
- Require authenticated actor identity for reservation/payment mutations and removed the frontend's fabricated librarian ID fallback.
- Reconciled `BOOKS.available_qty` against copies actually marked `Available`, so Reserved, Borrowed, Damaged, and Lost copies are not counted as borrowable.
- Prevented automated alerts from being re-created immediately after a user reads them; low-stock reminders are rate-limited to one per book per 24 hours.
- Locked borrowing records during return processing and rejected unsupported return conditions to prevent duplicate returns and silent condition coercion.
- Locked fine records during payment updates and disallowed reversing a paid fine through the payment endpoint.
- Aligned existing Oracle sequences above their tables' current maximum IDs.
- Consolidated database deployment and invalid-object reporting into the single canonical SQL file.
- Replaced sample environment-template credentials with placeholders, and separated isolated tests from the mutating Oracle E2E command.
- Added an explicit opt-in and environment-based credentials guard to the database-mutating E2E runner.
- Replaced the always-online dashboard badge and hard-coded database identity/version values with live health and version-visibility status.
- Replaced fabricated Settings database identity/connection details and the fixed healthy indicator with API-derived status.
- Updated the catalog navigation group label to `CATALOG MANAGEMENT`.

## Files changed in this continuation

- `backend/db.js`
- `backend/middleware/auth.middleware.js`
- `backend/controllers/auth.controller.js`
- `backend/controllers/dashboard.controller.js`
- `backend/routes/dashboard.routes.js`
- `backend/controllers/reservations.controller.js`
- `backend/utils/authenticatedActor.js`
- `backend/test_authenticated_actor.test.js`
- `backend/test_dashboard_routes.test.js`
- `backend/utils/mailer.js`
- `backend/utils/notificationService.js`
- `backend/controllers/return.controller.js`
- `backend/controllers/payments.controller.js`
- `backend/controllers/admin.controller.js`
- `database/Library_System.sql`
- `frontend/dashboard.html`
- `frontend/js/dashboard.js`
- `frontend/settings.html`
- `frontend/js/settings.js`
- `frontend/books.html`
- `frontend/js/books.js`
- `frontend/borrow.html`
- `frontend/js/borrow.js`
- `frontend/js/barcode.js`
- `frontend/members.html`
- `frontend/reservations.html`
- `frontend/js/reservations.js`
- `frontend/fines.html`
- `frontend/reports.html`
- `frontend/js/fines.js`
- `frontend/js/api.js`
- `frontend/js/public-catalog.js`
- `frontend/js/auth.js`
- `frontend/login.html`
- `frontend/catalog.html`
- `frontend/book-details.html`
- `backend/controllers/borrow.controller.js`
- `README.md`
- `CHANGELOG.md`
- `SEMESTER_2_UPGRADE.md`
- `backend/.env.example`
- `backend/package.json`
- `backend/test_pdf_report.test.js`
- `backend/test_staff_workflows.test.js`
- `backend/test_semester2_e2e.js`


# Changelog: Library Management System

All notable changes from **Year 3 Semester 1** to **Year 3 Semester 2** ("Advanced Library Management System Using Oracle Database") are documented here.

---

## [Unified Logo Branding - 2026-12-02]

### Changed
- Added the supplied navy open-book mark as `frontend/library-logo.png` and reused it across public branding, Admin/Staff sidebars, sign-in, and all page favicons.
- Replaced only logo-position book icons; functional book icons and the existing navy theme remain unchanged.

### Verification
- Verified all 18 HTML pages reference the logo asset for their favicon and relevant branding; browser rendering and asset requests were checked through the Express-served site.

## [Public Homepage and Catalog Connection Fix - 2026-12-02]

### Fixed / improved
- Replaced the shared API client's hard-coded localhost origin with same-origin requests. The public homepage and catalog must be served by Express at `http://localhost:4000`, not opened with `file://`.
- Added distinct backend-connection and Oracle-service error messages with Retry actions for homepage statistics, categories, arrivals, contact details, catalog filters, catalog results, and book details.
- Reused verified local book-ID covers when available and retained the designed fallback for books without either a local or Oracle-provided cover.
- Removed seeded example email, telephone, and address values from the live `LIBRARY_SETTINGS` rows, and added optional blank opening-hours and location-link settings. The canonical SQL seed is idempotent and only clears those exact known placeholder values.
- Added Admin System Settings fields to maintain the opening hours and optional location URL; the public page renders a location link only when a configured HTTP(S) URL exists.

### Verification
- Oracle health returned HTTP 200 for `ADVANCED_LIBRARY_MANAGEMENT` / `XE` with 19 tables. Live public API checks returned 24 books, 68 available copies, 5 categories, 21 authors, and 8 new arrivals.
- Browser-tested homepage statistics/categories/new arrivals/contact state, catalog search and availability filtering, book details and desk guidance, and 390px responsive layout. No horizontal overflow; local covers render from the backend and books without a cover show the designed fallback.
- All 21 existing local covers for IDs 1001–1021 decode as valid JPEGs and are exposed by the catalog API only when the corresponding file exists. The live contact API now returns empty contact fields rather than example details. Admin/Staff login and authenticated CRUD were not tested because no test credentials were supplied.
- `npm test` passed (16/16); modified JavaScript syntax checks passed.

## [Oracle Data Recovery - 2026-12-02]

### Fixed
- Identified the root cause of the empty website data: the configured XE target was a separate, valid Oracle database from the former populated `LIBRARY_SYSTEM` / `XEPDB1` source.
- Recovered the verified operational records into `ADVANCED_LIBRARY_MANAGEMENT` in one DML transaction, preserving target Admin/Staff credentials and mapping existing catalog/staff identities without overwriting them.
- Removed the target's single-column unique constraint on `MEMBERS.EMAIL` so both source member records with a shared email could be retained; updated the canonical SQL script with the same idempotent compatibility migration.
- Recompiled `VW_RESERVATIONS` after the table DDL invalidated it.

### Verification
- Oracle XE now contains 24 books, 69 copies, 2 members, 6 loans, 4 returns, 2 fines, 1 reservation, 11 recovered notifications (14 after startup generated 3 live low-stock alerts), 21 book images, 1,160 barcode logs, and 1 activity log; author/category/account counts are 21/5/4 login users/3 librarian profiles. Repeated historical source notifications were retained rather than deleted.
- Inventory counts and foreign-key relationships validate; sequences are ahead of inserted IDs; all schema objects are valid.
- `npm test` passed (16/16). Authenticated CRUD/circulation workflows were not exercised.
- No OTP codes, member-account password hashes, settings, or target staff permissions were imported or overwritten.
- Live health/catalog endpoints returned HTTP 200; unauthenticated reservation submission returned HTTP 401. Re-running automated notification synchronization did not add duplicate alerts.

## [Oracle XE Connection Verification - 2026-12-02]

### Changed
- Configured the backend for the existing `ADVANCED_LIBRARY_MANAGEMENT` schema using the provided localhost XE SID descriptor and the existing private environment password.
- Changed backend startup to verify its pooled Oracle session/schema without attempting DDL, seeding, or inventory reconciliation; the canonical `Library_System.sql` remains the only database setup script.
- Extended the database health endpoint with the live schema, database name, and table count.

### Verification
- Connected successfully to Oracle XE as `ADVANCED_LIBRARY_MANAGEMENT`; verified 19 tables, all canonical columns, sequences, named indexes/constraints, and 38 expected objects, with no invalid schema objects.
- Live health and public catalog endpoints responded; unauthenticated reservation requests returned HTTP 401. No schema migration was applied.
- Authenticated borrowing, returns, reservations, payments, and staff account workflows were not exercised.

## [Staff Workflows, Permission Enforcement & Scope Alignment - 2026-12-02]

### Improved
- Updated `backend/controllers/auth.controller.js` (`login`) and `frontend/js/auth.js` / `frontend/js/api.js` (`getFirstPermittedPage`, `enforcePagePermission`) so authenticated Admin users open `dashboard.html`, already-authenticated users visiting `login.html` redirect automatically, and Staff users redirect to the dashboard or their first permitted operational page.
- Updated `frontend/login.html` with explicit Admin & Staff sign-in wording and a return link to the public homepage (`index.html`), while maintaining a single Sign In link and no member login or public reservation submission.
- Added duplicate active book-title borrow prevention and returned loan confirmation receipt metadata (`borrow_date`, `due_date`, `book_title`, `item_barcode`, `member_name`, `member_code`, `librarian_name`) in `backend/controllers/borrow.controller.js`; added a printable Borrowing Confirmation slip modal and initial policy loading in `frontend/borrow.html` and `frontend/js/borrow.js`.
- Enforced `MANAGE_INVENTORY` on copy condition/status/add/delete controls in `frontend/books.html` and `frontend/js/books.js`, `EXPORT_REPORTS` on PDF/Excel buttons in `frontend/reports.html`, and `MANAGE_RESERVATIONS` on the reservation creation modal in `frontend/reservations.html`.
- Improved `frontend/js/barcode.js` with a rapid duplicate-scan guard, permission-gated `View Book Details` shortcut, and consistent `Member` terminology across Staff/Admin templates (`dashboard.html`, `members.html`, `reservations.html`, `reservations.js`, `fines.html`, `reports.html`).
- Guarded `frontend/js/api.js` navigation/notification initialization on pages without a sidebar and awaited `enforcePagePermission()` at the start of `frontend/js/dashboard.js`.

### Verification
- `node --check` passed across all `.js` files in `backend/` and `frontend/js/`.
- Isolated `node --test` unit checks passed (18/19 total in `npm test`: all 18 logic/controller/permission/UI/PDF/public-catalog unit checks passed including 3 new Staff workflow tests in `backend/test_staff_workflows.test.js`; `test_public_reservation_auth.test.js` could not bind a loopback socket inside the sandboxed runner (`EPERM`)). Live Oracle XE container/browser workflows require running against Oracle outside the sandbox.

---

## [Unified Oracle SQL File - 2026-12-02]

### Changed
- Consolidated the existing Semester 1 and Semester 2 database objects and deployment checks in `database/Library_System.sql`; the separate migration wrapper contained no additional schema objects and was retired after external backups were saved.
- Added SQL*Plus error handling and an invalid-object report to the canonical script.
- Replaced the reservation copy-selection row-limit clause with Oracle-compatible `ROWNUM = 1` before `FOR UPDATE`.

### Verification
- Static SQL structure checks and application tests passed. No Oracle client was available, and no database was modified.

## [Notification Center Dropdown Fix - 2026-12-02]

### Fixed
- Render the shared Admin/Staff Notification Center at the document body level so dashboard animations and content stacking contexts cannot cover it.
- Anchor the dropdown to the notification bell, constrain it to the viewport, and keep its heading and Mark All as Read control visible while notifications scroll.
- Close the dropdown on outside click or Escape and reposition it on viewport resize or scrolling.

### Verification
- Browser checks with sample notification rows confirmed body-level overlay rendering, a scrollable 400px desktop panel, mobile viewport containment, and both dismissal behaviors.

## [Public Account Scope Correction - 2026-12-02]

### Changed
- Clarified the system's three components: public homepage/catalog, Admin Account, and Staff/Librarian Account. Library members remain database records managed by authorized staff, not login accounts.
- Removed Member Login choices and public reservation submission/handoff from public pages. Book details show live availability and direct visitors to contact the library desk.
- Kept reservations within the existing authenticated Admin/Staff workflow; the shared dashboard remains role-aware after sign-in.

### Verification
- Public pages and authentication scripts pass JavaScript/markup source checks; public API behavior remains read-only. Oracle-backed workflows require a configured test database.

## [Staff Operations & Permission Enforcement - 2026-12-02]

### Improved
- Added a Staff-specific dashboard with six database-derived circulation metrics, due-today and overdue queues, reservation requests, recent borrowing/return activity, permission-controlled quick actions, and barcode lookup.
- Reordered borrowing around the physical-copy barcode first; require verified member and copy previews and explicit confirmation before issuing a loan.
- Improved the return desk with a cover preview, return-date display, supported copy conditions, full-width responsive transaction tables, and confirmation/duplicate-submit guards.
- Changed the Members page title and actions according to staff permissions; exposed reservation and fine histories only to staff with the relevant permissions.
- Reused the reservation options API and hid creation controls unless reservation management is granted.
- Reused the shared header profile/notification components and restricted inventory actions, recent mixed payment transactions, member financial details, reservation contacts, and active borrower details by permission.
- Replaced the unbounded member-statistics fetch with a compact aggregate endpoint.

### Verification
- Backend unit tests pass (11/11); modified JavaScript passes `node --check`.
- No Oracle schema changes were required. Live Staff login and Oracle workflows were not available for verification in this workspace.

---

## [Public Visitor Experience Polish - 2026-12-02]

### Improved
- Show configured library branding consistently on the homepage, public catalog, and book-details page.
- Public visitors are directed to the library desk for borrowing or reservations; staff-mediated reservation processing remains available in the authenticated system.

### Notes
- No database objects or migrations were added. Public pages do not create reservations; authorized staff/admin continue to manage them for existing member records.
- A static browser smoke test checked responsive navigation. Oracle-backed API calls were not available from the `file://` preview.

---

## [Runtime and Configuration Corrections - 2026-12-02]

### Fixed
- Corrected the dashboard controller's Oracle driver import and removed an unimplemented dashboard route that prevented dashboard route registration.
- Replaced built-in database and JWT credential fallbacks with explicit required environment configuration.
- Prevented reservation and payment actions from attributing transactions to a fabricated fallback user ID.
- Removed recipient-address fallbacks from OTP email handling; OTP delivery now requires the account's own email address.

### Verification
- Backend unit tests and route-module loading pass.
- Live Oracle migration and database-backed workflows remain unverified in this workspace.

---

## [Public Visitor Experience - 2026-12-01]

### Added
- Reworked the public homepage with responsive navigation, catalog search, live library statistics, dynamic categories, new arrivals, and borrowing-history-based popular books.
- Added public catalog filtering by title/author/ISBN/category, category and author selectors, availability filters, title/newest sorting, and 12-book pagination.
- Added public book details with live copy counts, availability, shelf location, related titles, and a consistent missing-cover fallback.
- Mounted read-only `/api/catalog` endpoints before authentication middleware; all public catalog data continues to come from Oracle.
- Kept reservation processing within authenticated Admin/Staff workflows; public pages direct visitors to contact the library desk.

### Notes
- No database objects or migrations were added for the public experience.
- Members have no login or self-service portal. Reservations remain an authorized Admin/Staff workflow for existing member records, and public visitors are directed to contact the library desk.
- Oracle and live browser/database workflows were not available for verification in this workspace.

## [Verified Maintenance - 2026-12-01]

### Fixed
- Reconcile title-level availability from `BOOK_ITEMS.item_status = 'Available'`; reserved, damaged, lost, and borrowed copies are excluded.
- Keep automated overdue and reservation notifications from reappearing solely because a user marked them read. Limit repeated low-stock alerts to one per book per 24 hours.
- Lock the selected loan during return processing and validate return-condition values instead of silently coercing invalid values.
- Lock fine rows while recording payment and reject payment-status reversal through the collection endpoint.
- Advance existing Oracle sequences past their tables' current maximum IDs during schema deployment.
- Replace the dashboard's fixed Oracle-online label and the admin status API's fabricated version/user/service fields with live connection status and best-effort version visibility.
- Replace hard-coded connection details and the always-healthy badge on Settings with a status derived from the admin status API response.
- Match the requested `CATALOG MANAGEMENT` sidebar section label.

### Added / corrected
- Consolidated deployment into the single guarded `database/Library_System.sql` script.
- Added an isolated PDF pagination regression test; separated `npm test` from the database-mutating E2E script.
- Require explicit opt-in and environment-supplied test credentials before the mutating Oracle E2E runner can start.
- Replaced committed environment-template credentials with local placeholders and clarified unverified/live-database limitations in project documentation.

## [Semester 2 Upgrade - Week 11] - 2026-11-30

### 🚀 Added
- **Book Reservation Management (`RESERVATIONS`)**:
  - Full lifecycle support: `Pending`, `Approved`, `Rejected`, `Cancelled`, `Completed`, `Expired`.
  - Stored procedures: `P_CREATE_RESERVATION`, `P_APPROVE_RESERVATION`, `P_REJECT_RESERVATION`, `P_CANCEL_RESERVATION`, `P_CONVERT_RESERVATION_TO_BORROW`, `P_EXPIRE_RESERVATIONS`.
  - Dedicated frontend module `reservations.html` and `js/reservations.js` with 4 metric cards, status filters, search, and action modals.
  - Configurable expiration threshold stored in `LIBRARY_SETTINGS` (`RESERVATION_EXPIRATION_DAYS`).
- **In-App Notification Center (`NOTIFICATIONS`)**:
  - Unread count badge and dropdown bell on all admin pages.
  - Automated background sync for overdue books, low inventory stock, and expiring reservations.
  - Endpoints to mark individual notifications or all notifications as read.
- **Physical Copy Inventory Tracking (`BOOK_ITEMS`)**:
  - Columns added: `shelf_location`, `book_condition` (`New`, `Good`, `Fair`, `Damaged`), `created_at`.
  - Item statuses supported: `Available`, `Borrowed`, `Reserved`, `Damaged`, `Lost`.
  - Copy inventory modal in `books.html` to add, edit condition/shelf, or safely delete individual copies.
- **Comprehensive Member Details (`/api/members/:id/details`)**:
  - Member profile modal displaying active loans, loan history, reservation history, and unpaid fines.
  - Edit member modal with input validation.
  - Safe deactivation mechanism when deleting members who possess historical transaction records.
- **Enhanced Circulation Workflows**:
  - Auto-identified authenticated librarian session on `/api/borrow`.
  - Live borrow preview endpoint `/api/borrow/preview` checking member quota and copy status.
  - Live return lookup endpoint `/api/return/lookup` computing overdue days and fine estimation.
  - Return condition tracking and automatic availability updates.
- **Fine Settlement Ledger & Payment Auditing**:
  - Payment tracking columns added to `FINES`: `paid_by`, `paid_at`, `payment_method`, `notes`.
  - Duplicate payment prevention logic in `payments.controller.js`.
  - Payment collection modal with confirmation and official printable receipt modal in `fines.html`.
- **Barcode Tools**:
  - SVG barcode generation via JsBarcode.
  - Barcode label printing and PNG image download in `barcode.html`.
  - Circulation notice display if scanned copy is currently borrowed or reserved.
- **9 Oracle Business Intelligence Reports**:
  - Report types: Book Stock, Members, Borrowing, Returns, Overdue Books, Unpaid Fines, Payment Collection, Reservations, Monthly Activity.
  - Multi-attribute filtering (date range, category, status).
  - Server-side PDF export with institutional headers and page numbers.
  - Excel-compatible CSV export with UTF-8 BOM encoding.
- **System Administration & Security**:
  - 21-permission Staff access matrix (`STAFF_PERMISSIONS`).
  - System status telemetry reporting Oracle Database 21c version, active pool health, and table counts.
  - Unified audit log view `VW_ACTIVITY_LOGS` displayed in `activity.html` with `YYYY-MM-DD HH:MM:SS` timestamps and pagination.
  - Full JSON database snapshot download endpoint `/api/admin/backup`.
- **Automated Verification Suite**:
  - `backend/test_semester2_e2e.js` testing 12 distinct subsystems against Oracle XE.

### 🔄 Changed & Improved
- **Admin Dashboard**:
  - Displays 8 balanced statistics: Total Books, Available Copies, Borrowed Books, Returned Books, Total Members, Overdue Books, Unpaid Fines, Pending Reservations.
  - Replaced mock charts with dynamic Chart.js queries against Oracle Database views.
  - Added recent activity feed unifying circulation events.
- **Navigation Sidebar**:
  - Reorganized into 4 logical groupings: `OVERVIEW`, `CATALOG MANAGEMENT`, `LIBRARY OPERATIONS`, `ADMINISTRATION`.
  - Added modern hover animations, active indicators, and role-based visibility.
- **Book Cover Display**:
  - Implemented client-side dynamic SVG fallback generator in `js/api.js` to eliminate broken image icons for books without covers.
- **Database Synchronization**:
  - Server startup routine reconciles `BOOKS.available_qty` with physical copies marked `Available` in `BOOK_ITEMS`.

### 🛡️ Security & Integrity
- All borrowing, returning, reservation conversion, and stock adjustments wrapped in safe Oracle transactions (`COMMIT` / `ROLLBACK`).
- Non-destructive unified database deployment (`database/Library_System.sql`) preserving existing records and account passwords.
- Protected `Admin` account from unauthorized deletion or role modifications.

---

## [Semester 1 Foundation] - 2026-05-26
- Initial release with basic books catalog, member registration, borrow, return, and basic barcode lookup.

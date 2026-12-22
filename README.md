# Library Management System – Oracle Database II

<p align="center">
  <strong>An Advanced Web-Based Library Management System</strong>
</p>

<p align="center">
  A centralized digital platform designed to streamline library catalog management, physical inventory, borrowing, returns, reservations, barcode operations, and administrative reporting.
</p>

<p align="center">
  Node.js · Express.js · Oracle Database · SQL · PL/SQL · JavaScript · Bootstrap 5
</p>

---

## Overview

The Library Management System is a full-stack web application developed for Oracle Database II as a Year 3, Semester 2 software engineering academic project.

The system extends the existing Semester 1 library management application by introducing advanced database functionality, centralized administrative operations, improved library circulation workflows, staff permissions, reporting, barcode identification, and dynamic public catalog services.

Public visitors can explore the library collection, search for books, view book details, and check availability.

Administrators and authorized staff can manage catalog records, physical book copies, library members, borrowing and returns, reservations, fines, reports, notifications, and operational activities.

The platform combines a Node.js and Express backend, a responsive JavaScript frontend, and an Oracle relational database using SQL and PL/SQL.

## Project Information

| Item | Description |
|---|---|
| Project Name | Library Management System |
| Subject | Oracle Database II |
| Academic Year | Year 3 – Semester 2 |
| Project Type | Full-Stack Library Management Web Application |
| Architecture | Client–Server Architecture |
| Frontend | HTML, CSS, JavaScript, Bootstrap 5 |
| Backend | Node.js and Express.js |
| Database | Oracle Database XE |
| Database Programming | SQL and PL/SQL |
| Database Driver | Node-oracledb |
| Authentication | JSON Web Token (JWT) |
| Data Visualization | Chart.js |
| Barcode Integration | JsBarcode |
| API Style | REST API |
| Version Control | Git and GitHub |
| Developer | KIM MENG HONG |

## Project Objectives

The main objectives of the Library Management System are:

- Digitalize traditional library management processes.
- Centralize library books, members, and circulation records.
- Improve the accuracy of book inventory management.
- Simplify borrowing, return, and reservation operations.
- Reduce repetitive administrative tasks.
- Provide a public book discovery and catalog experience.
- Implement secure administrator and staff access.
- Integrate barcode identification into library operations.
- Automate overdue loan and fine calculation workflows.
- Generate structured library reports.
- Demonstrate advanced Oracle SQL and PL/SQL concepts.
- Apply relational database design and full-stack development principles.

## Key Features

### Public Website

- Responsive library homepage.
- Dynamic library statistics.
- Public book catalog.
- Search by book title, author, ISBN, and category.
- Category and author filtering.
- Availability filtering and sorting.
- Paginated book listings.
- Individual book information.
- Real-time book availability.
- New arrivals and popular books.
- Library information and opening hours.
- Configurable contact and location details.

### Administrator Features

- Secure administrator authentication.
- Administrative dashboard and library analytics.
- Book catalog management.
- Author and category management.
- Physical book inventory management.
- Library member management.
- Borrowing and return management.
- Reservation management.
- Fine and payment record management.
- Barcode generation and lookup.
- Staff account administration.
- Staff permission management.
- Notifications and activity logs.
- Library reports and PDF exports.
- Library policy and system settings management.

### Staff / Librarian Features

- Secure staff authentication.
- Personalized operations dashboard.
- Permission-based access to library functions.
- Book and member lookup.
- Barcode scanning and identification.
- Borrowing and return processing.
- Physical copy inventory management.
- Reservation processing and copy assignment.
- Overdue loan monitoring.
- Fine settlement.
- Report generation where authorized.
- Operational notifications and activity tracking.

### System Features

- JWT-based authentication.
- BCrypt password hashing.
- Role-based access control.
- Granular staff permissions.
- Oracle database connection pooling.
- Relational database constraints.
- SQL queries and PL/SQL database packages.
- Dynamic dashboard statistics.
- Barcode generation and lookup.
- Image upload and book cover management.
- Printable borrowing confirmations.
- PDF library reports and receipts.
- Configurable borrowing and reservation policies.
- Email-based password recovery when configured.
- Database initialization and migration scripts.
- Automated backend testing.

## Feature Breakdown

### Authentication and User Management

- Administrator and staff login.
- JWT-based session authentication.
- Secure password hashing.
- Role-based access control.
- Permission-based staff operations.
- Password recovery through email OTP when SMTP is configured.
- Authentication rate limiting.
- Account selection during password recovery.

### Book Catalog Management

- Add and manage book information.
- Maintain book titles, authors, categories, and ISBN information.
- Manage book descriptions and cover images.
- Search and filter library resources.
- Track book availability.
- Display new arrivals and popular books.
- Maintain catalog information through the administrative interface.

### Physical Inventory Management

- Manage individual physical book copies.
- Assign unique identifiers to copies.
- Generate and look up book barcodes.
- Monitor available and borrowed copies.
- Track physical book conditions.
- Support inventory reconciliation through structured library records.

### Author and Category Management

- Maintain author information.
- Organize books into categories.
- Associate books with authors and categories.
- Filter catalog records using related information.
- Provide dynamic public author and category directories.

### Member Management

- Register and manage library member records.
- Search member information.
- Review borrowing and reservation history.
- Monitor current loans and overdue records.
- Review member fine and payment information according to permissions.

Library members are managed by authorized staff. This version does not provide a separate member login or self-service patron portal.

### Borrowing Management

- Identify members and books through verified lookup.
- Select available physical book copies.
- Process library borrowing transactions.
- Calculate borrowing and due dates according to configured policies.
- Prevent duplicate active loans for the same book title.
- Record the authenticated staff member responsible for each transaction.
- Generate printable borrowing confirmation slips.

### Return Management

- Identify active borrowing records.
- Verify returned book copies.
- Record return dates and physical condition.
- Update copy availability.
- Record overdue or damage-related fines where applicable.
- Support the following book conditions:

  - New
  - Good
  - Fair
  - Damaged
  - Lost

### Reservation Management

- Create reservations for registered library members.
- Approve or reject reservation requests.
- Assign available book copies.
- Manage reservation expiration.
- Cancel and complete reservations.
- Monitor reservation queues.

Reservations support the following states:

- Pending
- Approved
- Rejected
- Cancelled
- Completed
- Expired

Public visitors can browse book availability and contact the library desk. Reservation creation is restricted to authorized administrators and staff.

### Fine and Payment Management

- Monitor overdue borrowing records.
- Review member fines.
- Record fine settlements and payment information.
- Generate supported payment receipts.
- Review financial records according to user permissions.

### Barcode Management

- Generate physical book identifiers.
- Display and print book barcodes.
- Search for books using barcode values.
- Review associated book and borrowing information.
- Maintain barcode activity records.
- Support barcode-based circulation operations.

### Dashboard and Analytics

- Total book and physical copy statistics.
- Book availability and inventory information.
- Active borrowing and overdue loan counts.
- Member and reservation statistics.
- Recent circulation transactions.
- Chart-based library reports.
- Permission-aware staff operations dashboard.

### Reports and Documentation

- Library catalog reports.
- Inventory records.
- Member reports.
- Borrowing and return records.
- Reservation and overdue loan reports.
- Fine and payment records.
- PDF report generation.

### Notifications and Activity Logs

- Low-stock notifications.
- Overdue loan alerts.
- Reservation-related notifications.
- Administrative notification center.
- System activity monitoring.
- Authenticated user activity records.

### Library Settings

- Library name and branding.
- Contact information.
- Opening hours.
- Optional location link.
- Borrowing policies.
- Reservation policies.
- Operational preferences.

## System Architecture

The Library Management System follows a client–server architecture.

The frontend communicates with the Express backend through REST APIs. The backend processes application requests, validates permissions, executes business logic, and communicates with Oracle Database through a connection pool.

```text
+--------------------------------------+
|             User Browser             |
|                                      |
|   Public / Administrator / Staff     |
+------------------+-------------------+
                   |
                   | HTTP / REST API
                   v
+--------------------------------------+
|          Frontend Interface          |
|                                      |
| HTML                                 |
| CSS                                  |
| JavaScript                           |
| Bootstrap 5                          |
| Chart.js / JsBarcode                 |
+------------------+-------------------+
                   |
                   v
+--------------------------------------+
|        Node.js / Express.js          |
|                                      |
| API Routes                           |
| Controllers                          |
| JWT Authentication                   |
| Role and Permission Middleware       |
| Library Business Logic               |
+------------------+-------------------+
                   |
                   | Node-oracledb / SQL
                   v
+--------------------------------------+
|          Oracle Database XE          |
|                                      |
| Relational Tables                    |
| Constraints and Relationships        |
| Sequences                            |
| Views                                |
| PL/SQL Packages                      |
| Academic and Operational Records     |
+--------------------------------------+
```

### Local Deployment Architecture

```text
+-------------------------------+
|         User Browser          |
+---------------+---------------+
                |
                | HTTP
                v
+-------------------------------+
|     Node.js / Express Server  |
|                               |
|       Frontend + REST API     |
|       Local Port: 4000        |
+---------------+---------------+
                |
                | Oracle Database Driver
                v
+-------------------------------+
|      Oracle Database XE       |
|                               |
|  ADVANCED_LIBRARY_MANAGEMENT  |
|       Listener Port: 1521     |
+-------------------------------+
```

The Express server serves both the frontend and backend API. Oracle Database runs as a separate database service.

## Project Structure

The repository organizes frontend components, backend operations, database scripts, automated tests, and academic documentation into separate directories.

```text
Library-Management-System-Oracle-Database-II-/
|
|-- backend/
|   |
|   |-- controllers/             # Application business logic
|   |-- routes/                  # REST API endpoints
|   |-- middleware/              # Authentication and permissions
|   |-- utils/                   # Shared services and helpers
|   |-- scripts/                 # Catalog maintenance scripts
|   |-- uploads/                # Book cover assets
|   |-- db.js                    # Oracle connection pool
|   |-- server.js                # Express application
|   |-- .env.example             # Configuration template
|   |-- package.json             # Backend dependencies
|   `-- test_*.js                # Backend tests
|
|-- frontend/
|   |
|   |-- assets/                  # Interface assets
|   |-- css/                     # Stylesheets
|   |-- js/                      # JavaScript and API clients
|   |-- index.html               # Public library homepage
|   |-- catalog.html             # Public book catalog
|   |-- book-details.html        # Individual book details
|   |-- login.html               # Admin and staff login
|   |-- dashboard.html           # Role-aware dashboard
|   |-- books.html               # Book management
|   |-- authors.html             # Author management
|   |-- categories.html          # Category management
|   |-- members.html             # Member management
|   |-- borrow.html              # Borrowing management
|   |-- return.html              # Return management
|   |-- reservations.html        # Reservation management
|   |-- fines.html               # Fine management
|   |-- barcode.html             # Barcode operations
|   |-- reports.html             # Library reporting
|   |-- users.html               # User management
|   |-- activity.html            # Activity logs
|   `-- settings.html            # Library settings
|
|-- database/
|   |-- Library_System.sql
|   |-- Advanced_Library_Management.sql
|   `-- BACKUP_RESTORE.md
|
|-- archive/
|   `-- coursework/             # Historical coursework materials
|
|-- .gitignore
|-- package.json
|-- package-lock.json
|-- CHANGELOG.md
|-- SEMESTER_2_UPGRADE.md
`-- README.md
```

## User Roles and Permissions

The system provides separate interfaces for public visitors and authorized library personnel.

| Role | Main Responsibilities |
|---|---|
| Public Visitor | Browse the catalog, search books, view details, and check availability |
| Administrator | Manage library records, staff, inventory, circulation, policies, and reporting |
| Staff / Librarian | Perform authorized circulation, member, inventory, reservation, and reporting operations |

### Public Visitor Workflow

1. Open the library website.
2. Browse library information and new arrivals.
3. Explore the public book catalog.
4. Search or filter available books.
5. View book details and copy availability.
6. Contact the library desk for borrowing or reservation assistance.

### Administrator Workflow

1. Log in to the administrative portal.
2. Review library statistics.
3. Maintain books, authors, and categories.
4. Manage physical inventory and member records.
5. Oversee borrowing, returns, reservations, and fines.
6. Configure library policies.
7. Manage staff accounts and permissions.
8. Generate library reports.
9. Review notifications and activity logs.

### Staff Workflow

1. Log in using an authorized staff account.
2. Review the operations dashboard.
3. Identify a book or member.
4. Verify barcode and borrowing information.
5. Process borrowing or return transactions.
6. Manage authorized reservations and fines.
7. Generate permitted reports.
8. Monitor operational notifications.

## Database Architecture

Oracle Database XE is used as the primary relational database management system.

The application uses advanced Oracle database functionality to manage structured relationships, maintain data integrity, execute database operations, and implement library workflows.

### Main Database Entities

| Database Entity | Purpose |
|---|---|
| BOOKS | Book title and catalog information |
| BOOK_ITEMS | Individual physical book copies |
| AUTHORS | Author records |
| CATEGORIES | Library categories |
| MEMBERS | Registered library members |
| LOGIN_USERS | Authenticated application users |
| LIBRARIANS | Librarian and staff records |
| BORROW_RECORDS | Book borrowing transactions |
| RETURN_RECORDS | Book return transactions |
| RESERVATIONS | Book reservation records |
| FINES | Library fine information |
| BOOK_IMAGES | Book cover references |
| NOTIFICATIONS | Application notifications |
| BARCODE_LOGS | Barcode activity history |
| SYSTEM_ACTIVITY_LOGS | System operation history |
| LIBRARY_SETTINGS | Library policies and configuration |

These entities are part of the application's broader relational schema.

### Database Relationships

```text
AUTHORS -------- BOOKS -------- CATEGORIES
                   |
                   |
              BOOK_ITEMS
                   |
                   |
              BORROW_RECORDS -------- MEMBERS
                   |                     |
                   |                     |
              RETURN_RECORDS        RESERVATIONS
                   |
                   |
                 FINES
```

### Oracle Database Concepts

The project demonstrates:

- Relational database design.
- Primary and foreign keys.
- Database constraints.
- SQL joins and subqueries.
- Aggregate functions.
- Views and sequences.
- PL/SQL packages and procedures.
- Transaction management.
- Data validation.
- Database initialization and migration.
- Database backup and recovery documentation.

### Database Initialization

The primary schema and PL/SQL deployment script is located at:

```text
database/Library_System.sql
```

Use this script as the primary database setup source. Historical coursework and other SQL files should not be applied independently without reviewing their purpose.

## API Architecture

The backend provides REST API endpoints for the browser-based frontend.

The API is organized into functional route groups for public catalog access, authentication, books, authors, categories, members, borrowing, returns, reservations, payments, reports, notifications, and administration.

### Confirmed Public API Examples

| Method | Endpoint | Purpose |
|---|---|---|
| GET | /api/catalog/stats | Public library statistics |
| GET | /api/catalog/categories | Library categories |
| GET | /api/catalog/authors | Book authors |
| GET | /api/catalog/new-arrivals | Recently added books |
| GET | /api/catalog/popular | Popular library books |
| GET | /api/catalog/library-info | Public library information |
| GET | /api/catalog/books | Search and browse the catalog |
| GET | /api/catalog/books/:id | Individual book details |

Protected operations require authentication and the appropriate role or staff permission.

Refer to `backend/routes/` and `backend/controllers/` for implementation details.

## Security and Authentication

Security is an important part of library management because the system handles member records, account information, and operational transactions.

The application includes:

- JWT-based authentication.
- BCrypt password hashing.
- Role-based authorization.
- Staff permission checks.
- Server-side validation.
- Authentication rate limiting.
- Protected REST API operations.
- Password recovery controls.
- Configurable CORS restrictions.
- Authenticated activity tracking.
- Environment-based database credentials.

Actual passwords, JWT secrets, SMTP credentials, private member records, and database backups should not be committed to GitHub.

## Screenshots

Screenshots can be added to demonstrate the system's major interfaces and operational workflows.

### Public Website

- Library homepage.
- Book catalog.
- Search and filtering.
- Book details and availability.

### Administrator Portal

- Administrative dashboard.
- Book management.
- Members.
- Borrowing and returns.
- Reservations.
- Fines.
- Barcode management.
- Library reports.
- Staff permissions.
- Activity logs and settings.

### Staff Portal

- Staff dashboard.
- Borrowing confirmation.
- Return processing.
- Barcode lookup.
- Reservation queue.
- Overdue records.

Use synthetic or anonymized information in public screenshots.

## Technology Stack

### Frontend

| Technology | Purpose |
|---|---|
| HTML | Web page structure |
| CSS | Interface design and styling |
| JavaScript | Client-side logic |
| Bootstrap 5 | Responsive UI components |
| Chart.js | Dashboard data visualization |
| JsBarcode | Barcode generation |

### Backend

| Technology | Purpose |
|---|---|
| Node.js | Backend runtime |
| Express.js | REST API and web server |
| Node-oracledb | Oracle database connectivity |
| JWT | Authentication |
| BCrypt | Password hashing |
| Multer | File upload handling |
| Sharp | Image processing |

### Database

| Technology | Purpose |
|---|---|
| Oracle Database XE | Relational database management |
| SQL | Database queries and operations |
| PL/SQL | Database programming |
| Oracle SQL Developer | Database administration |
| SQL*Plus / SQLcl | Database command-line tools |

### Development Tools

| Tool | Purpose |
|---|---|
| Visual Studio Code | Development environment |
| Git | Version control |
| GitHub | Source code hosting |
| npm | JavaScript dependency management |
| Postman | API testing |
| Browser Developer Tools | Frontend testing and debugging |

## Getting Started

### Prerequisites

Install the following tools before starting:

- Git
- Node.js 18 or later
- npm
- Oracle Database XE or a compatible Oracle database
- Oracle SQL Developer, SQL*Plus, or SQLcl
- Visual Studio Code

Verify the installations:

```bash
git --version
node --version
npm --version
```

### Clone the Repository

```bash
git clone https://github.com/kimmenghong/Library-Management-System-Oracle-Database-II-.git
```

Navigate to the project directory:

```bash
cd Library-Management-System-Oracle-Database-II-
```

## Environment Configuration

The backend requires an environment configuration file for Oracle connectivity and application security.

Create a local environment file:

```bash
cp backend/.env.example backend/.env
```

Configure the following required variables:

| Variable | Purpose |
|---|---|
| DB_USER | Oracle schema username |
| DB_PASSWORD | Oracle database password |
| DB_CONNECTION_STRING | Oracle database connection descriptor |
| JWT_SECRET | Secret used to sign authentication tokens |

Email recovery requires additional SMTP configuration documented in the environment template.

Keep the actual environment file private.

## Database Setup

The default local academic environment uses:

| Setting | Value |
|---|---|
| Database | Oracle Database XE |
| Schema | ADVANCED_LIBRARY_MANAGEMENT |
| Host | localhost |
| Listener Port | 1521 |
| SID | xe |

Your own Oracle installation may use a different service or connection descriptor.

### Option 1: Oracle SQL Developer

1. Open Oracle SQL Developer.
2. Connect to the intended Oracle schema.
3. Open the primary database script:

```text
database/Library_System.sql
```

4. Run the script in an appropriately configured development schema.
5. Confirm that the required database objects are valid.

### Option 2: SQL*Plus or SQLcl

Connect as the Oracle schema owner, then execute:

```sql
@database/Library_System.sql
```

Back up existing academic data before applying schema changes.

See [Database Backup and Restore](database/BACKUP_RESTORE.md) for additional guidance.

## Running the Application

### 1. Install Backend Dependencies

From the project root:

```bash
npm run backend-install
```

### 2. Start the Application

```bash
npm start
```

### 3. Open the Library Website

```text
http://localhost:4000/
```

### 4. Open the Public Catalog

```text
http://localhost:4000/catalog.html
```

### 5. Open the Administrator / Staff Login

```text
http://localhost:4000/login.html
```

The frontend must be served through the Express server. Opening HTML files directly through a file URL may prevent API requests from working correctly.

### Development Mode

```bash
npm run dev
```

## Testing

### Automated Backend Testing

```bash
npm test
```

Tests cover application behavior including authentication, permission handling, catalog functionality, reporting, and library workflows.

### Manual Testing

Important workflows to verify include:

- Administrator login.
- Staff login and permission restrictions.
- Public catalog search and filtering.
- Book cover display.
- Book and member management.
- Barcode lookup.
- Borrowing and return transactions.
- Reservation processing.
- Fine management.
- PDF reports.
- Dashboard statistics.
- Notifications and activity history.
- Oracle database connectivity.

Oracle-dependent end-to-end tests require a disposable test database and explicit configuration because they may create operational records.

## Advantages of the Project

- Combines public library discovery and administrative workflows.
- Uses a centralized Oracle relational database.
- Demonstrates SQL and PL/SQL programming.
- Supports physical book copy and barcode management.
- Includes borrowing, return, and reservation operations.
- Provides permission-aware staff functionality.
- Includes library reports and dashboard analytics.
- Separates frontend and backend responsibilities.
- Demonstrates practical full-stack software development.
- Extends Semester 1 functionality into an advanced Semester 2 academic project.

## Current Limitations

- The system is an academic application and has not been certified for production use.
- Public visitors cannot directly register, borrow, or reserve books online.
- Email-based password recovery requires valid SMTP configuration.
- Multi-instance deployment requires additional security and shared rate-limiting configuration.
- Authenticated circulation workflows require further end-to-end acceptance testing.
- Some library information must be configured by an administrator before public display.

## Future Improvements

- Introduce a dedicated member portal.
- Add online borrowing and reservation requests.
- Introduce mobile library applications.
- Integrate advanced inventory tracking.
- Expand library recommendation features.
- Support additional report export formats.
- Introduce real-time notifications.
- Improve accessibility and multilingual support.
- Expand automated integration testing.
- Implement secure cloud deployment and monitoring.

## Documentation

| Document | Description |
|---|---|
| [Semester 2 Upgrade](SEMESTER_2_UPGRADE.md) | Semester 2 architecture and feature enhancements |
| [Changelog](CHANGELOG.md) | Development history |
| [Database Setup](database/Library_System.sql) | Oracle schema and PL/SQL objects |
| [Database Backup and Restore](database/BACKUP_RESTORE.md) | Database maintenance guidance |

## Project Status

The Library Management System is an academic full-stack project developed for Oracle Database II.

The project demonstrates advanced Oracle database design, SQL and PL/SQL development, REST API integration, frontend development, library circulation management, and secure role-based application workflows.

It represents the Semester 2 continuation and enhancement of the original Semester 1 library management project.

## License

This project is developed for academic and educational purposes.

If the repository includes a LICENSE file, refer to that file for the applicable license terms.

## Author

Developed by **KIM MENG HONG** as a Software Engineering academic project.

**Subject:** Oracle Database II

GitHub Repository:

https://github.com/kimmenghong/Library-Management-System-Oracle-Database-II-

---

<p align="center">
  <strong>Library Management System – Connecting Knowledge Through Technology.</strong>
</p>

<p align="center">
  © 2026 Library Management System
</p>

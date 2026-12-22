-- ====================================================================
-- ADVANCED LIBRARY MANAGEMENT SYSTEM USING ORACLE DATABASE
-- Single Unified Database Schema, Objects, Package, and Master Data
-- File: database/Library_System.sql
-- Deployment: connect as the existing application schema and run this file.
-- This is the only SQL deployment file required by the library application.
-- Holiday publication: HOLIDAY_STATUS Active = Published, Inactive = Unpublished.
-- Unrelated coursework scripts are archived under archive/coursework/.
-- Year 3 Semester 2 Project
-- Target Database: Oracle Database 18c / 19c / 21c Express Edition
-- Features:
--   - Non-destructive idempotent deployment for both fresh setup and upgrades
--   - Sequences, Tables, Constraints, Indexes, Views, Triggers
--   - PL/SQL Package PKG_LIBRARY_SYSTEM (Circulation, Holds, Fines, Auditing)
--   - Physical Copy Inventory (BOOK_ITEMS with shelf & condition tracking)
--   - Book Reservations (RESERVATIONS with automatic expiration)
--   - Notification Center (NOTIFICATIONS for alerts and overdue warnings)
--   - 20-Permission Staff RBAC Matrix (STAFF_PERMISSIONS)
--   - Comprehensive Reporting & BI Views
--   - Master Catalog Data with Cover Image References
-- ====================================================================

SET SERVEROUTPUT ON
SET DEFINE OFF
WHENEVER SQLERROR EXIT SQL.SQLCODE ROLLBACK

-- ====================================================================
-- SECTION 1: CREATE SEQUENCES (IF NOT EXISTS)
-- ====================================================================
DECLARE
  PROCEDURE create_seq_if_needed(p_seq_name VARCHAR2, p_start NUMBER DEFAULT 1001) IS
    v_count NUMBER;
  BEGIN
    SELECT count(*) INTO v_count FROM user_sequences WHERE upper(sequence_name) = upper(p_seq_name);
    IF v_count = 0 THEN
      EXECUTE IMMEDIATE 'CREATE SEQUENCE ' || p_seq_name || ' START WITH ' || p_start || ' INCREMENT BY 1 NOCACHE';
      DBMS_OUTPUT.PUT_LINE('Created sequence: ' || p_seq_name);
    END IF;
  END;
BEGIN
  create_seq_if_needed('seq_members', 1001);
  create_seq_if_needed('seq_authors', 1001);
  create_seq_if_needed('seq_categories', 1001);
  create_seq_if_needed('seq_books', 1001);
  create_seq_if_needed('seq_book_items', 1001);
  create_seq_if_needed('seq_librarians', 1001);
  create_seq_if_needed('seq_borrow_records', 1001);
  create_seq_if_needed('seq_return_records', 1001);
  create_seq_if_needed('seq_fines', 1001);
  create_seq_if_needed('seq_book_images', 1001);
  create_seq_if_needed('seq_login_users', 1001);
  create_seq_if_needed('seq_password_reset_requests', 1001);
  create_seq_if_needed('seq_barcode_logs', 1001);
  create_seq_if_needed('seq_staff_otp_codes', 1001);
  create_seq_if_needed('seq_reservations', 1001);
  create_seq_if_needed('seq_notifications', 1001);
  create_seq_if_needed('seq_system_activity_logs', 1001);
  create_seq_if_needed('seq_library_holidays', 1001);
END;
/

-- ====================================================================
-- SECTION 2: CREATE BASE TABLES (IF NOT EXISTS)
-- ====================================================================

-- 1. MEMBERS TABLE
DECLARE
  v_count NUMBER;
BEGIN
  SELECT count(*) INTO v_count FROM user_tables WHERE table_name = 'MEMBERS';
  IF v_count = 0 THEN
    EXECUTE IMMEDIATE q'[
      CREATE TABLE MEMBERS (
        member_id   NUMBER PRIMARY KEY,
        member_code VARCHAR2(20) UNIQUE NOT NULL,
        full_name   VARCHAR2(200) NOT NULL,
        gender      VARCHAR2(10) CHECK (gender IN ('Male', 'Female', 'Other')) NOT NULL,
        dob         DATE NOT NULL,
        phone       VARCHAR2(20) UNIQUE NOT NULL,
        email       VARCHAR2(200) NOT NULL,
        address     VARCHAR2(400),
        photo       VARCHAR2(400),
        status      VARCHAR2(10) DEFAULT 'Active' CHECK (status IN ('Active', 'Inactive')) NOT NULL,
        created_at  DATE DEFAULT SYSDATE NOT NULL
      )
    ]';
    DBMS_OUTPUT.PUT_LINE('Created table MEMBERS.');
  END IF;
END;
/

-- Library holidays are separate dated closures; weekly hours remain in LIBRARY_SETTINGS.
DECLARE
  v_count NUMBER;
BEGIN
  SELECT count(*) INTO v_count FROM user_tables WHERE table_name = 'LIBRARY_HOLIDAYS';
  IF v_count = 0 THEN
    EXECUTE IMMEDIATE q'[
      CREATE TABLE LIBRARY_HOLIDAYS (
        holiday_id NUMBER PRIMARY KEY,
        holiday_name VARCHAR2(200) NOT NULL,
        holiday_date DATE NOT NULL,
        description VARCHAR2(1000),
        created_at DATE DEFAULT SYSDATE NOT NULL,
        updated_at DATE DEFAULT SYSDATE NOT NULL,
        CONSTRAINT uq_library_holidays_date UNIQUE (holiday_date)
      )
    ]';
    DBMS_OUTPUT.PUT_LINE('Created table LIBRARY_HOLIDAYS.');
  END IF;
END;
/ 

-- Add an explicit public-closure status to existing holiday rows without
-- replacing the table or changing existing records. Inactive rows remain in
-- Admin history but do not close the library or appear in the public feed.
DECLARE
  v_count NUMBER;
BEGIN
  SELECT count(*) INTO v_count
    FROM user_tab_columns
   WHERE table_name = 'LIBRARY_HOLIDAYS' AND column_name = 'HOLIDAY_STATUS';
  IF v_count = 0 THEN
    EXECUTE IMMEDIATE q'[ALTER TABLE LIBRARY_HOLIDAYS ADD (holiday_status VARCHAR2(10) DEFAULT 'Active' NOT NULL)]';
  END IF;
  SELECT count(*) INTO v_count
    FROM user_constraints
   WHERE table_name = 'LIBRARY_HOLIDAYS' AND constraint_name = 'CK_LIBRARY_HOLIDAY_STATUS';
  IF v_count = 0 THEN
    EXECUTE IMMEDIATE q'[ALTER TABLE LIBRARY_HOLIDAYS ADD CONSTRAINT ck_library_holiday_status CHECK (holiday_status IN ('Active', 'Inactive'))]';
  END IF;
END;
/

-- 2. AUTHORS TABLE
DECLARE
  v_count NUMBER;
BEGIN
  SELECT count(*) INTO v_count FROM user_tables WHERE table_name = 'AUTHORS';
  IF v_count = 0 THEN
    EXECUTE IMMEDIATE q'[
      CREATE TABLE AUTHORS (
        author_id   NUMBER PRIMARY KEY,
        author_name VARCHAR2(200) UNIQUE NOT NULL,
        nationality VARCHAR2(100),
        description VARCHAR2(500)
      )
    ]';
    DBMS_OUTPUT.PUT_LINE('Created table AUTHORS.');
  END IF;
END;
/

-- 3. CATEGORIES TABLE
DECLARE
  v_count NUMBER;
BEGIN
  SELECT count(*) INTO v_count FROM user_tables WHERE table_name = 'CATEGORIES';
  IF v_count = 0 THEN
    EXECUTE IMMEDIATE q'[
      CREATE TABLE CATEGORIES (
        category_id   NUMBER PRIMARY KEY,
        category_name VARCHAR2(200) UNIQUE NOT NULL,
        description   VARCHAR2(500)
      )
    ]';
    DBMS_OUTPUT.PUT_LINE('Created table CATEGORIES.');
  END IF;
END;
/

-- 4. BOOKS TABLE
DECLARE
  v_count NUMBER;
BEGIN
  SELECT count(*) INTO v_count FROM user_tables WHERE table_name = 'BOOKS';
  IF v_count = 0 THEN
    EXECUTE IMMEDIATE q'[
      CREATE TABLE BOOKS (
        book_id        NUMBER PRIMARY KEY,
        isbn           VARCHAR2(20) UNIQUE NOT NULL,
        barcode        VARCHAR2(20) UNIQUE NOT NULL,
        title          VARCHAR2(300) NOT NULL,
        author_id      NUMBER NOT NULL REFERENCES AUTHORS(author_id),
        category_id    NUMBER NOT NULL REFERENCES CATEGORIES(category_id),
        publisher      VARCHAR2(200),
        publish_year   NUMBER(4),
        price          NUMBER(10, 2) DEFAULT 0,
        total_qty      NUMBER DEFAULT 0 NOT NULL,
        available_qty  NUMBER DEFAULT 0 NOT NULL,
        shelf_location VARCHAR2(100),
        status         VARCHAR2(15) DEFAULT 'Available' CHECK (status IN ('Available', 'Unavailable', 'Archived')) NOT NULL,
        created_at     DATE DEFAULT SYSDATE NOT NULL
      )
    ]';
    DBMS_OUTPUT.PUT_LINE('Created table BOOKS.');
  END IF;
END;
/

-- 5. BOOK_ITEMS (PHYSICAL BARCODE COPIES)
DECLARE
  v_count NUMBER;
BEGIN
  SELECT count(*) INTO v_count FROM user_tables WHERE table_name = 'BOOK_ITEMS';
  IF v_count = 0 THEN
    EXECUTE IMMEDIATE q'[
      CREATE TABLE BOOK_ITEMS (
        item_id        NUMBER PRIMARY KEY,
        book_id        NUMBER NOT NULL REFERENCES BOOKS(book_id),
        item_barcode   VARCHAR2(20) UNIQUE NOT NULL,
        item_status    VARCHAR2(15) DEFAULT 'Available' NOT NULL,
        shelf_location VARCHAR2(100),
        book_condition VARCHAR2(20) DEFAULT 'Good' NOT NULL,
        created_at     DATE DEFAULT SYSDATE NOT NULL,
        CONSTRAINT chk_item_status CHECK (item_status IN ('Available', 'Borrowed', 'Reserved', 'Damaged', 'Lost')),
        CONSTRAINT chk_item_condition CHECK (book_condition IN ('New', 'Good', 'Fair', 'Damaged'))
      )
    ]';
    DBMS_OUTPUT.PUT_LINE('Created table BOOK_ITEMS.');
  END IF;
END;
/

-- 6. LIBRARIANS TABLE
DECLARE
  v_count NUMBER;
BEGIN
  SELECT count(*) INTO v_count FROM user_tables WHERE table_name = 'LIBRARIANS';
  IF v_count = 0 THEN
    EXECUTE IMMEDIATE q'[
      CREATE TABLE LIBRARIANS (
        librarian_id NUMBER PRIMARY KEY,
        full_name    VARCHAR2(200) NOT NULL,
        gender       VARCHAR2(10) CHECK (gender IN ('Male', 'Female', 'Other')) NOT NULL,
        phone        VARCHAR2(20) UNIQUE NOT NULL,
        email        VARCHAR2(200) UNIQUE NOT NULL,
        username     VARCHAR2(100) UNIQUE NOT NULL,
        password     VARCHAR2(400) NOT NULL,
        role         VARCHAR2(10) DEFAULT 'Staff' CHECK (role IN ('Admin', 'Staff')) NOT NULL,
        status       VARCHAR2(10) DEFAULT 'Active' CHECK (status IN ('Active', 'Inactive')) NOT NULL
      )
    ]';
    DBMS_OUTPUT.PUT_LINE('Created table LIBRARIANS.');
  END IF;
END;
/

-- 7. BORROW_RECORDS TABLE
DECLARE
  v_count NUMBER;
BEGIN
  SELECT count(*) INTO v_count FROM user_tables WHERE table_name = 'BORROW_RECORDS';
  IF v_count = 0 THEN
    EXECUTE IMMEDIATE q'[
      CREATE TABLE BORROW_RECORDS (
        borrow_id    NUMBER PRIMARY KEY,
        member_id    NUMBER NOT NULL REFERENCES MEMBERS(member_id),
        item_id      NUMBER NOT NULL REFERENCES BOOK_ITEMS(item_id),
        librarian_id NUMBER NOT NULL REFERENCES LIBRARIANS(librarian_id),
        borrow_date  DATE DEFAULT SYSDATE NOT NULL,
        due_date     DATE DEFAULT (SYSDATE + 7) NOT NULL,
        status       VARCHAR2(15) DEFAULT 'Borrowed' CHECK (status IN ('Borrowed', 'Returned', 'Overdue')) NOT NULL
      )
    ]';
    DBMS_OUTPUT.PUT_LINE('Created table BORROW_RECORDS.');
  END IF;
END;
/

-- 8. RETURN_RECORDS TABLE
DECLARE
  v_count NUMBER;
BEGIN
  SELECT count(*) INTO v_count FROM user_tables WHERE table_name = 'RETURN_RECORDS';
  IF v_count = 0 THEN
    EXECUTE IMMEDIATE q'[
      CREATE TABLE RETURN_RECORDS (
        return_id        NUMBER PRIMARY KEY,
        borrow_id        NUMBER UNIQUE NOT NULL REFERENCES BORROW_RECORDS(borrow_id),
        return_date      DATE DEFAULT SYSDATE NOT NULL,
        condition_status VARCHAR2(20) DEFAULT 'Good' NOT NULL,
        note             VARCHAR2(500)
      )
    ]';
    DBMS_OUTPUT.PUT_LINE('Created table RETURN_RECORDS.');
  END IF;
END;
/

-- 9. LOGIN_USERS TABLE
DECLARE
  v_count NUMBER;
BEGIN
  SELECT count(*) INTO v_count FROM user_tables WHERE table_name = 'LOGIN_USERS';
  IF v_count = 0 THEN
    EXECUTE IMMEDIATE q'[
      CREATE TABLE LOGIN_USERS (
        user_id  NUMBER PRIMARY KEY,
        username VARCHAR2(100) UNIQUE NOT NULL,
        password VARCHAR2(400) NOT NULL,
        role     VARCHAR2(10) DEFAULT 'Staff' CHECK (role IN ('Admin', 'Staff')) NOT NULL,
        status   VARCHAR2(10) DEFAULT 'Active' CHECK (status IN ('Active', 'Inactive')) NOT NULL
      )
    ]';
    DBMS_OUTPUT.PUT_LINE('Created table LOGIN_USERS.');
  END IF;
END;
/

-- 10. FINES TABLE
DECLARE
  v_count NUMBER;
BEGIN
  SELECT count(*) INTO v_count FROM user_tables WHERE table_name = 'FINES';
  IF v_count = 0 THEN
    EXECUTE IMMEDIATE q'[
      CREATE TABLE FINES (
        fine_id        NUMBER PRIMARY KEY,
        borrow_id      NUMBER UNIQUE NOT NULL REFERENCES BORROW_RECORDS(borrow_id),
        fine_amount    NUMBER(10, 2) DEFAULT 0 NOT NULL,
        fine_status    VARCHAR2(10) DEFAULT 'Unpaid' CHECK (fine_status IN ('Paid', 'Unpaid')) NOT NULL,
        created_at     DATE DEFAULT SYSDATE NOT NULL,
        paid_by        NUMBER REFERENCES LOGIN_USERS(user_id),
        paid_at        DATE,
        payment_method VARCHAR2(50) DEFAULT 'Cash',
        notes          VARCHAR2(500)
      )
    ]';
    DBMS_OUTPUT.PUT_LINE('Created table FINES.');
  END IF;
END;
/

-- 11. BOOK_IMAGES TABLE
DECLARE
  v_count NUMBER;
BEGIN
  SELECT count(*) INTO v_count FROM user_tables WHERE table_name = 'BOOK_IMAGES';
  IF v_count = 0 THEN
    EXECUTE IMMEDIATE q'[
      CREATE TABLE BOOK_IMAGES (
        image_id    NUMBER PRIMARY KEY,
        book_id     NUMBER NOT NULL REFERENCES BOOKS(book_id),
        image_url   VARCHAR2(400) NOT NULL,
        uploaded_at DATE DEFAULT SYSDATE NOT NULL
      )
    ]';
    DBMS_OUTPUT.PUT_LINE('Created table BOOK_IMAGES.');
  END IF;
END;
/

-- 12. PASSWORD_RESET_REQUESTS TABLE
DECLARE
  v_count NUMBER;
BEGIN
  SELECT count(*) INTO v_count FROM user_tables WHERE table_name = 'PASSWORD_RESET_REQUESTS';
  IF v_count = 0 THEN
    EXECUTE IMMEDIATE q'[
      CREATE TABLE PASSWORD_RESET_REQUESTS (
        request_id        NUMBER PRIMARY KEY,
        staff_id          NUMBER NOT NULL REFERENCES LOGIN_USERS(user_id),
        username          VARCHAR2(100) NOT NULL,
        email             VARCHAR2(200),
        request_message   VARCHAR2(500),
        status            VARCHAR2(10) DEFAULT 'Pending' CHECK (status IN ('Pending', 'Approved', 'Rejected')) NOT NULL,
        requested_at      DATE DEFAULT SYSDATE NOT NULL,
        reviewed_by_admin NUMBER REFERENCES LOGIN_USERS(user_id),
        reviewed_at       DATE
      )
    ]';
    DBMS_OUTPUT.PUT_LINE('Created table PASSWORD_RESET_REQUESTS.');
  END IF;
END;
/

-- 13. STAFF_OTP_CODES TABLE
DECLARE
  v_count NUMBER;
BEGIN
  SELECT count(*) INTO v_count FROM user_tables WHERE table_name = 'STAFF_OTP_CODES';
  IF v_count = 0 THEN
    EXECUTE IMMEDIATE q'[
      CREATE TABLE STAFF_OTP_CODES (
        otp_id      NUMBER PRIMARY KEY,
        identifier  VARCHAR2(200) NOT NULL,
        otp_code    VARCHAR2(100) NOT NULL,
        expires_at  DATE NOT NULL,
        is_used     NUMBER(1) DEFAULT 0 NOT NULL,
        created_at  DATE DEFAULT SYSDATE NOT NULL
      )
    ]';
    DBMS_OUTPUT.PUT_LINE('Created table STAFF_OTP_CODES.');
  END IF;
END;
/

-- 14. LIBRARY_SETTINGS TABLE
DECLARE
  v_count NUMBER;
BEGIN
  SELECT count(*) INTO v_count FROM user_tables WHERE table_name = 'LIBRARY_SETTINGS';
  IF v_count = 0 THEN
    EXECUTE IMMEDIATE q'[
      CREATE TABLE LIBRARY_SETTINGS (
        setting_key   VARCHAR2(50) PRIMARY KEY,
        setting_value NUMBER(10, 2) NOT NULL,
        setting_label VARCHAR2(100) NOT NULL,
        description   VARCHAR2(250),
        setting_text  VARCHAR2(500),
        updated_at    DATE DEFAULT SYSDATE NOT NULL
      )
    ]';
    DBMS_OUTPUT.PUT_LINE('Created table LIBRARY_SETTINGS.');
  END IF;
END;
/

-- 15. BARCODE_LOGS TABLE
DECLARE
  v_count NUMBER;
BEGIN
  SELECT count(*) INTO v_count FROM user_tables WHERE table_name = 'BARCODE_LOGS';
  IF v_count = 0 THEN
    EXECUTE IMMEDIATE q'[
      CREATE TABLE BARCODE_LOGS (
        log_id        NUMBER PRIMARY KEY,
        barcode_value VARCHAR2(50) NOT NULL,
        action_type   VARCHAR2(50) NOT NULL,
        action_date   DATE DEFAULT SYSDATE NOT NULL,
        note          VARCHAR2(500)
      )
    ]';
    DBMS_OUTPUT.PUT_LINE('Created table BARCODE_LOGS.');
  END IF;
END;
/

-- 16. STAFF_PERMISSIONS TABLE
DECLARE
  v_count NUMBER;
BEGIN
  SELECT count(*) INTO v_count FROM user_tables WHERE table_name = 'STAFF_PERMISSIONS';
  IF v_count = 0 THEN
    EXECUTE IMMEDIATE q'[
      CREATE TABLE STAFF_PERMISSIONS (
        role           VARCHAR2(20) DEFAULT 'Staff' NOT NULL,
        permission_key VARCHAR2(50) NOT NULL,
        is_allowed     NUMBER(1) DEFAULT 1 NOT NULL,
        CONSTRAINT pk_staff_permissions PRIMARY KEY (role, permission_key)
      )
    ]';
    DBMS_OUTPUT.PUT_LINE('Created table STAFF_PERMISSIONS.');
  END IF;
END;
/

-- 17. RESERVATIONS TABLE
DECLARE
  v_count NUMBER;
BEGIN
  SELECT count(*) INTO v_count FROM user_tables WHERE table_name = 'RESERVATIONS';
  IF v_count = 0 THEN
    EXECUTE IMMEDIATE q'[
      CREATE TABLE RESERVATIONS (
        reservation_id   NUMBER PRIMARY KEY,
        member_id        NUMBER NOT NULL REFERENCES MEMBERS(member_id),
        book_id          NUMBER NOT NULL REFERENCES BOOKS(book_id),
        item_id          NUMBER REFERENCES BOOK_ITEMS(item_id),
        reservation_date DATE DEFAULT SYSDATE NOT NULL,
        expiration_date  DATE NOT NULL,
        status           VARCHAR2(20) DEFAULT 'Pending' NOT NULL,
        notes            VARCHAR2(500),
        created_by       NUMBER REFERENCES LOGIN_USERS(user_id),
        created_at       DATE DEFAULT SYSDATE NOT NULL,
        updated_at       DATE DEFAULT SYSDATE NOT NULL,
        CONSTRAINT chk_reservation_status CHECK (
          status IN ('Pending', 'Approved', 'Rejected', 'Cancelled', 'Completed', 'Expired')
        )
      )
    ]';
    DBMS_OUTPUT.PUT_LINE('Created table RESERVATIONS.');
  END IF;
END;
/

-- 18. NOTIFICATIONS TABLE
DECLARE
  v_count NUMBER;
BEGIN
  SELECT count(*) INTO v_count FROM user_tables WHERE table_name = 'NOTIFICATIONS';
  IF v_count = 0 THEN
    EXECUTE IMMEDIATE q'[
      CREATE TABLE NOTIFICATIONS (
        notification_id   NUMBER PRIMARY KEY,
        notification_type VARCHAR2(50) NOT NULL,
        title             VARCHAR2(150) NOT NULL,
        message           VARCHAR2(500) NOT NULL,
        link_url          VARCHAR2(255),
        related_id        NUMBER,
        is_read           NUMBER(1) DEFAULT 0 NOT NULL,
        created_at        DATE DEFAULT SYSDATE NOT NULL
      )
    ]';
    DBMS_OUTPUT.PUT_LINE('Created table NOTIFICATIONS.');
  END IF;
END;
/

-- 19. SYSTEM_ACTIVITY_LOGS TABLE
DECLARE
  v_count NUMBER;
BEGIN
  SELECT count(*) INTO v_count FROM user_tables WHERE table_name = 'SYSTEM_ACTIVITY_LOGS';
  IF v_count = 0 THEN
    EXECUTE IMMEDIATE q'[
      CREATE TABLE SYSTEM_ACTIVITY_LOGS (
        log_id        NUMBER PRIMARY KEY,
        user_id       NUMBER REFERENCES LOGIN_USERS(user_id),
        username      VARCHAR2(100),
        action_type   VARCHAR2(50) NOT NULL,
        target_entity VARCHAR2(50),
        target_id     NUMBER,
        details       VARCHAR2(1000),
        ip_address    VARCHAR2(50),
        created_at    DATE DEFAULT SYSDATE NOT NULL
      )
    ]';
    DBMS_OUTPUT.PUT_LINE('Created table SYSTEM_ACTIVITY_LOGS.');
  END IF;
END;
/

-- ====================================================================
-- SECTION 3: NON-DESTRUCTIVE COLUMN & CONSTRAINT ASSURANCES
-- (Ensures upgrade parity if tables pre-existed from Semester 1)
-- ====================================================================

-- A. Member email addresses may be shared by multiple registered members.
DECLARE
BEGIN
  FOR c IN (
    SELECT uc.constraint_name
    FROM user_constraints uc
    WHERE uc.table_name = 'MEMBERS'
      AND uc.constraint_type = 'U'
      AND (SELECT count(*)
           FROM user_cons_columns ucc
           WHERE ucc.constraint_name = uc.constraint_name
             AND ucc.table_name = uc.table_name) = 1
      AND EXISTS (
        SELECT 1
        FROM user_cons_columns ucc
        WHERE ucc.constraint_name = uc.constraint_name
          AND ucc.table_name = uc.table_name
          AND ucc.column_name = 'EMAIL'
      )
  ) LOOP
    EXECUTE IMMEDIATE 'ALTER TABLE MEMBERS DROP CONSTRAINT ' ||
      DBMS_ASSERT.SIMPLE_SQL_NAME(c.constraint_name);
    DBMS_OUTPUT.PUT_LINE('Removed unique member email constraint: ' || c.constraint_name);
  END LOOP;
END;
/

-- B. BOOK_ITEMS column additions
DECLARE
  v_count NUMBER;
BEGIN
  SELECT count(*) INTO v_count FROM user_tab_columns WHERE table_name = 'BOOK_ITEMS' AND column_name = 'SHELF_LOCATION';
  IF v_count = 0 THEN
    EXECUTE IMMEDIATE 'ALTER TABLE BOOK_ITEMS ADD shelf_location VARCHAR2(100)';
  END IF;

  SELECT count(*) INTO v_count FROM user_tab_columns WHERE table_name = 'BOOK_ITEMS' AND column_name = 'BOOK_CONDITION';
  IF v_count = 0 THEN
    EXECUTE IMMEDIATE q'[ALTER TABLE BOOK_ITEMS ADD (book_condition VARCHAR2(20) DEFAULT 'Good' NOT NULL)]';
    EXECUTE IMMEDIATE q'[ALTER TABLE BOOK_ITEMS ADD CONSTRAINT chk_item_condition CHECK (book_condition IN ('New', 'Good', 'Fair', 'Damaged'))]';
  END IF;

  SELECT count(*) INTO v_count FROM user_tab_columns WHERE table_name = 'BOOK_ITEMS' AND column_name = 'CREATED_AT';
  IF v_count = 0 THEN
    EXECUTE IMMEDIATE 'ALTER TABLE BOOK_ITEMS ADD created_at DATE DEFAULT SYSDATE NOT NULL';
  END IF;

  -- Ensure chk_item_status includes 'Reserved'
  SELECT count(*) INTO v_count FROM user_constraints
  WHERE table_name = 'BOOK_ITEMS' AND constraint_name = 'CHK_ITEM_STATUS'
    AND search_condition_vc LIKE '%Reserved%';
  IF v_count = 0 THEN
    FOR c IN (SELECT constraint_name FROM user_constraints WHERE table_name = 'BOOK_ITEMS' AND constraint_type = 'C' AND search_condition_vc LIKE '%item_status%') LOOP
      EXECUTE IMMEDIATE 'ALTER TABLE BOOK_ITEMS DROP CONSTRAINT ' || c.constraint_name;
    END LOOP;
    EXECUTE IMMEDIATE q'[ALTER TABLE BOOK_ITEMS ADD CONSTRAINT chk_item_status CHECK (item_status IN ('Available', 'Borrowed', 'Reserved', 'Damaged', 'Lost'))]';
  END IF;
END;
/

-- C. FINES column additions
DECLARE
  v_count NUMBER;
BEGIN
  SELECT count(*) INTO v_count FROM user_tab_columns WHERE table_name = 'FINES' AND column_name = 'PAID_BY';
  IF v_count = 0 THEN
    EXECUTE IMMEDIATE 'ALTER TABLE FINES ADD paid_by NUMBER';
    EXECUTE IMMEDIATE 'ALTER TABLE FINES ADD CONSTRAINT fk_fines_paid_by FOREIGN KEY (paid_by) REFERENCES LOGIN_USERS(user_id)';
  END IF;

  SELECT count(*) INTO v_count FROM user_tab_columns WHERE table_name = 'FINES' AND column_name = 'PAID_AT';
  IF v_count = 0 THEN
    EXECUTE IMMEDIATE 'ALTER TABLE FINES ADD paid_at DATE';
  END IF;

  SELECT count(*) INTO v_count FROM user_tab_columns WHERE table_name = 'FINES' AND column_name = 'PAYMENT_METHOD';
  IF v_count = 0 THEN
    EXECUTE IMMEDIATE q'[ALTER TABLE FINES ADD payment_method VARCHAR2(50) DEFAULT 'Cash']';
  END IF;

  SELECT count(*) INTO v_count FROM user_tab_columns WHERE table_name = 'FINES' AND column_name = 'NOTES';
  IF v_count = 0 THEN
    EXECUTE IMMEDIATE 'ALTER TABLE FINES ADD notes VARCHAR2(500)';
  END IF;
END;
/

-- D. LIBRARY_SETTINGS & LOGIN_USERS non-destructive column additions
DECLARE
  v_count NUMBER;
BEGIN
  SELECT count(*) INTO v_count FROM user_tab_columns WHERE table_name = 'LIBRARY_SETTINGS' AND column_name = 'SETTING_TEXT';
  IF v_count = 0 THEN
    EXECUTE IMMEDIATE 'ALTER TABLE LIBRARY_SETTINGS ADD setting_text VARCHAR2(500)';
  END IF;

  SELECT count(*) INTO v_count FROM user_tab_columns WHERE table_name = 'LOGIN_USERS' AND column_name = 'LAST_LOGIN';
  IF v_count = 0 THEN
    EXECUTE IMMEDIATE 'ALTER TABLE LOGIN_USERS ADD last_login DATE';
  END IF;
END;
/

-- ====================================================================
-- SECTION 4: CREATE INDEXES FOR FAST PERFORMANCE
-- ====================================================================
DECLARE
  PROCEDURE create_idx_if_needed(p_idx_name VARCHAR2, p_table_name VARCHAR2, p_cols VARCHAR2) IS
    v_count NUMBER;
  BEGIN
    SELECT count(*) INTO v_count FROM user_indexes WHERE upper(index_name) = upper(p_idx_name);
    IF v_count = 0 THEN
      BEGIN
        EXECUTE IMMEDIATE 'CREATE INDEX ' || p_idx_name || ' ON ' || p_table_name || '(' || p_cols || ')';
      EXCEPTION
        WHEN OTHERS THEN
          -- Ignore ORA-01408: such column list already indexed, or ORA-00955: name already used
          IF SQLCODE IN (-1408, -955) THEN
            NULL;
          ELSE
            RAISE;
          END IF;
      END;
    END IF;
  END;
BEGIN
  create_idx_if_needed('idx_books_author', 'BOOKS', 'author_id');
  create_idx_if_needed('idx_books_category', 'BOOKS', 'category_id');
  create_idx_if_needed('idx_books_status', 'BOOKS', 'status');
  create_idx_if_needed('idx_book_items_book', 'BOOK_ITEMS', 'book_id');
  create_idx_if_needed('idx_book_items_status', 'BOOK_ITEMS', 'item_status');
  create_idx_if_needed('idx_borrow_member', 'BORROW_RECORDS', 'member_id');
  create_idx_if_needed('idx_borrow_item', 'BORROW_RECORDS', 'item_id');
  create_idx_if_needed('idx_borrow_status_due', 'BORROW_RECORDS', 'status, due_date');
  create_idx_if_needed('idx_return_date', 'RETURN_RECORDS', 'return_date');
  create_idx_if_needed('idx_fines_status', 'FINES', 'fine_status');
  create_idx_if_needed('idx_staff_permissions_role', 'STAFF_PERMISSIONS', 'role');
  create_idx_if_needed('idx_book_images_book', 'BOOK_IMAGES', 'book_id');
  create_idx_if_needed('idx_barcode_logs_date', 'BARCODE_LOGS', 'action_date');
  create_idx_if_needed('idx_reset_status_date', 'PASSWORD_RESET_REQUESTS', 'status, requested_at');
  create_idx_if_needed('idx_reset_staff_status', 'PASSWORD_RESET_REQUESTS', 'staff_id, status');
  create_idx_if_needed('idx_reservations_member', 'RESERVATIONS', 'member_id');
  create_idx_if_needed('idx_reservations_book', 'RESERVATIONS', 'book_id');
  create_idx_if_needed('idx_reservations_status', 'RESERVATIONS', 'status');
  create_idx_if_needed('idx_reservations_exp', 'RESERVATIONS', 'expiration_date');
  create_idx_if_needed('idx_notifications_read', 'NOTIFICATIONS', 'is_read, created_at');
  create_idx_if_needed('idx_sys_activity_user', 'SYSTEM_ACTIVITY_LOGS', 'user_id');
  create_idx_if_needed('idx_sys_activity_type', 'SYSTEM_ACTIVITY_LOGS', 'action_type');
  create_idx_if_needed('idx_sys_activity_date', 'SYSTEM_ACTIVITY_LOGS', 'created_at');
  create_idx_if_needed('idx_library_holidays_date', 'LIBRARY_HOLIDAYS', 'holiday_date');
END;
/

-- ====================================================================
-- SECTION 5: PL/SQL PACKAGE SPECIFICATION & BODY (PKG_LIBRARY_SYSTEM)
-- ====================================================================

CREATE OR REPLACE PACKAGE PKG_LIBRARY_SYSTEM AS
  -- Settings & Calculation
  FUNCTION FN_GET_LIBRARY_SETTING(p_key VARCHAR2, p_default NUMBER) RETURN NUMBER;
  FUNCTION FN_CALCULATE_FINE(p_due_date DATE, p_return_date DATE) RETURN NUMBER;

  -- Master Entities Creation
  PROCEDURE P_ADD_MEMBER(
    p_full_name VARCHAR2, p_gender VARCHAR2, p_dob DATE,
    p_phone VARCHAR2, p_email VARCHAR2, p_address VARCHAR2, p_photo VARCHAR2
  );

  PROCEDURE P_ADD_BOOK(
    p_isbn VARCHAR2, p_title VARCHAR2, p_author_id NUMBER,
    p_category_id NUMBER, p_publisher VARCHAR2, p_publish_year NUMBER,
    p_price NUMBER, p_total_qty NUMBER, p_shelf_location VARCHAR2
  );

  -- Circulation Operations
  PROCEDURE P_BORROW_BY_BARCODE(p_item_barcode VARCHAR2, p_member_id NUMBER, p_librarian_id NUMBER);
  PROCEDURE P_RETURN_BY_BARCODE(p_item_barcode VARCHAR2, p_borrow_id NUMBER, p_condition_status VARCHAR2, p_note VARCHAR2);
  PROCEDURE P_LOG_BARCODE(p_barcode VARCHAR2, p_action VARCHAR2, p_note VARCHAR2);

  -- Book Reservations
  PROCEDURE P_CREATE_RESERVATION(
    p_member_id NUMBER, p_book_id NUMBER, p_notes VARCHAR2,
    p_created_by NUMBER, o_reservation_id OUT NUMBER
  );

  PROCEDURE P_APPROVE_RESERVATION(p_reservation_id NUMBER, p_admin_id NUMBER);
  PROCEDURE P_REJECT_RESERVATION(p_reservation_id NUMBER, p_notes VARCHAR2, p_admin_id NUMBER);
  PROCEDURE P_CANCEL_RESERVATION(p_reservation_id NUMBER, p_user_id NUMBER);
  PROCEDURE P_CONVERT_RESERVATION_TO_BORROW(p_reservation_id NUMBER, p_librarian_id NUMBER, o_borrow_id OUT NUMBER);
  PROCEDURE P_EXPIRE_RESERVATIONS;

  -- Auditing & Financials
  PROCEDURE P_LOG_ACTIVITY(
    p_user_id NUMBER, p_username VARCHAR2, p_action_type VARCHAR2,
    p_target_entity VARCHAR2, p_target_id NUMBER, p_details VARCHAR2,
    p_ip_address VARCHAR2 DEFAULT NULL
  );

  PROCEDURE P_PAY_FINE(
    p_fine_id NUMBER, p_staff_id NUMBER, p_payment_method VARCHAR2,
    p_notes VARCHAR2 DEFAULT NULL
  );
END PKG_LIBRARY_SYSTEM;
/

CREATE OR REPLACE PACKAGE BODY PKG_LIBRARY_SYSTEM AS

  FUNCTION FN_GET_LIBRARY_SETTING(p_key VARCHAR2, p_default NUMBER) RETURN NUMBER IS
    v_value NUMBER;
  BEGIN
    SELECT setting_value INTO v_value FROM LIBRARY_SETTINGS WHERE setting_key = p_key;
    RETURN NVL(v_value, p_default);
  EXCEPTION
    WHEN NO_DATA_FOUND THEN
      RETURN p_default;
  END FN_GET_LIBRARY_SETTING;

  FUNCTION FN_CALCULATE_FINE(p_due_date DATE, p_return_date DATE) RETURN NUMBER IS
    v_days NUMBER;
    v_rate NUMBER := FN_GET_LIBRARY_SETTING('FINE_PER_LATE_DAY', 1);
  BEGIN
    IF p_return_date > p_due_date THEN
      v_days := GREATEST(TRUNC(p_return_date) - TRUNC(p_due_date), 0);
      RETURN v_days * v_rate;
    ELSE
      RETURN 0;
    END IF;
  END FN_CALCULATE_FINE;

  PROCEDURE P_ADD_MEMBER(
    p_full_name VARCHAR2, p_gender VARCHAR2, p_dob DATE,
    p_phone VARCHAR2, p_email VARCHAR2, p_address VARCHAR2, p_photo VARCHAR2
  ) IS
    v_id NUMBER;
    v_code VARCHAR2(20);
  BEGIN
    SELECT seq_members.NEXTVAL INTO v_id FROM dual;
    v_code := 'MBR-' || LPAD(v_id, 6, '0');
    INSERT INTO MEMBERS(member_id, member_code, full_name, gender, dob, phone, email, address, photo, status, created_at)
    VALUES(v_id, v_code, p_full_name, p_gender, p_dob, p_phone, p_email, p_address, p_photo, 'Active', SYSDATE);
  END P_ADD_MEMBER;

  PROCEDURE P_ADD_BOOK(
    p_isbn VARCHAR2, p_title VARCHAR2, p_author_id NUMBER,
    p_category_id NUMBER, p_publisher VARCHAR2, p_publish_year NUMBER,
    p_price NUMBER, p_total_qty NUMBER, p_shelf_location VARCHAR2
  ) IS
    v_id NUMBER;
    v_barcode VARCHAR2(20);
  BEGIN
    SELECT seq_books.NEXTVAL INTO v_id FROM dual;
    v_barcode := LPAD(v_id, 6, '0');
    INSERT INTO BOOKS(
      book_id, isbn, barcode, title, author_id, category_id,
      publisher, publish_year, price, total_qty, available_qty,
      shelf_location, status, created_at
    ) VALUES (
      v_id, p_isbn, v_barcode, p_title, p_author_id, p_category_id,
      p_publisher, p_publish_year, p_price, p_total_qty, p_total_qty,
      p_shelf_location, 'Available', SYSDATE
    );
    FOR i IN 1..p_total_qty LOOP
      INSERT INTO BOOK_ITEMS(item_id, book_id, item_barcode, item_status, shelf_location, book_condition, created_at)
      VALUES(seq_book_items.NEXTVAL, v_id, LPAD(seq_book_items.CURRVAL, 6, '0'), 'Available', p_shelf_location, 'Good', SYSDATE);
    END LOOP;
  END P_ADD_BOOK;

  PROCEDURE P_BORROW_BY_BARCODE(
    p_item_barcode VARCHAR2, p_member_id NUMBER, p_librarian_id NUMBER
  ) IS
    v_item_id NUMBER;
    v_book_id NUMBER;
    v_available_qty NUMBER;
    v_duration_days NUMBER := FN_GET_LIBRARY_SETTING('BORROW_DURATION_DAYS', 7);
    v_borrow_limit NUMBER := FN_GET_LIBRARY_SETTING('MAX_BORROW_LIMIT', 3);
    v_active_count NUMBER;
    v_due_date DATE;
    v_borrow_id NUMBER;
  BEGIN
    SELECT count(*) INTO v_active_count
    FROM BORROW_RECORDS
    WHERE member_id = p_member_id AND status IN ('Borrowed', 'Overdue');

    IF v_active_count >= v_borrow_limit THEN
      RAISE_APPLICATION_ERROR(-20003, 'Member has reached maximum borrow limit of ' || v_borrow_limit || ' books.');
    END IF;

    SELECT bc.item_id, bc.book_id, b.available_qty
      INTO v_item_id, v_book_id, v_available_qty
    FROM BOOK_ITEMS bc
    JOIN BOOKS b ON bc.book_id = b.book_id
    WHERE bc.item_barcode = p_item_barcode AND bc.item_status = 'Available';

    IF v_available_qty <= 0 THEN
      RAISE_APPLICATION_ERROR(-20004, 'This book title is currently out of available stock.');
    END IF;

    v_due_date := SYSDATE + v_duration_days;
    SELECT seq_borrow_records.NEXTVAL INTO v_borrow_id FROM dual;

    INSERT INTO BORROW_RECORDS(borrow_id, member_id, item_id, librarian_id, borrow_date, due_date, status)
    VALUES(v_borrow_id, p_member_id, v_item_id, p_librarian_id, SYSDATE, v_due_date, 'Borrowed');

    UPDATE BOOK_ITEMS SET item_status = 'Borrowed' WHERE item_id = v_item_id AND item_status = 'Available';
    IF SQL%ROWCOUNT = 0 THEN
      RAISE_APPLICATION_ERROR(-20001, 'Barcode not found or not available for borrowing.');
    END IF;

    UPDATE BOOKS SET available_qty = available_qty - 1 WHERE book_id = v_book_id AND available_qty > 0;
  EXCEPTION
    WHEN NO_DATA_FOUND THEN
      RAISE_APPLICATION_ERROR(-20001, 'Barcode not found or copy is not currently available for borrowing.');
  END P_BORROW_BY_BARCODE;

  PROCEDURE P_RETURN_BY_BARCODE(
    p_item_barcode VARCHAR2, p_borrow_id NUMBER, p_condition_status VARCHAR2, p_note VARCHAR2
  ) IS
    v_borrow BORROW_RECORDS%ROWTYPE;
    v_book_id NUMBER;
    v_fine NUMBER;
  BEGIN
    IF p_borrow_id IS NULL THEN
      SELECT * INTO v_borrow FROM BORROW_RECORDS
      WHERE item_id = (SELECT item_id FROM BOOK_ITEMS WHERE item_barcode = p_item_barcode)
        AND status IN ('Borrowed', 'Overdue');
    ELSE
      SELECT * INTO v_borrow FROM BORROW_RECORDS
      WHERE borrow_id = p_borrow_id AND status IN ('Borrowed', 'Overdue');
    END IF;

    INSERT INTO RETURN_RECORDS(return_id, borrow_id, return_date, condition_status, note)
    VALUES(seq_return_records.NEXTVAL, v_borrow.borrow_id, SYSDATE, NVL(p_condition_status, 'Good'), p_note);

    UPDATE BORROW_RECORDS SET status = 'Returned' WHERE borrow_id = v_borrow.borrow_id;

    UPDATE BOOK_ITEMS
    SET item_status = CASE WHEN p_condition_status = 'Lost' THEN 'Lost'
                           WHEN p_condition_status = 'Damaged' THEN 'Damaged'
                           ELSE 'Available'
                      END,
        book_condition = NVL(p_condition_status, 'Good')
    WHERE item_id = v_borrow.item_id;

    SELECT book_id INTO v_book_id FROM BOOK_ITEMS WHERE item_id = v_borrow.item_id;

    IF NVL(p_condition_status, 'Good') NOT IN ('Lost', 'Damaged') THEN
      UPDATE BOOKS SET available_qty = LEAST(available_qty + 1, total_qty) WHERE book_id = v_book_id;
    END IF;

    v_fine := FN_CALCULATE_FINE(v_borrow.due_date, SYSDATE);
    IF v_fine > 0 THEN
      MERGE INTO FINES f
      USING (SELECT v_borrow.borrow_id borrow_id, v_fine fine_amount FROM dual) src
      ON (f.borrow_id = src.borrow_id)
      WHEN MATCHED THEN
        UPDATE SET f.fine_amount = src.fine_amount, f.fine_status = 'Unpaid', f.created_at = SYSDATE
      WHEN NOT MATCHED THEN
        INSERT (fine_id, borrow_id, fine_amount, fine_status, created_at)
        VALUES (seq_fines.NEXTVAL, src.borrow_id, src.fine_amount, 'Unpaid', SYSDATE);
    END IF;
  EXCEPTION
    WHEN NO_DATA_FOUND THEN
      RAISE_APPLICATION_ERROR(-20002, 'Borrow record not found or already returned.');
  END P_RETURN_BY_BARCODE;

  PROCEDURE P_LOG_BARCODE(
    p_barcode VARCHAR2, p_action VARCHAR2, p_note VARCHAR2
  ) IS
  BEGIN
    INSERT INTO BARCODE_LOGS(log_id, barcode_value, action_type, note, action_date)
    VALUES(seq_barcode_logs.NEXTVAL, p_barcode, p_action, p_note, SYSDATE);
  END P_LOG_BARCODE;

  PROCEDURE P_CREATE_RESERVATION(
    p_member_id NUMBER, p_book_id NUMBER, p_notes VARCHAR2,
    p_created_by NUMBER, o_reservation_id OUT NUMBER
  ) IS
    v_active_res NUMBER;
    v_member_status VARCHAR2(10);
    v_available_qty NUMBER;
    v_exp_days NUMBER := FN_GET_LIBRARY_SETTING('RESERVATION_EXPIRATION_DAYS', 3);
  BEGIN
    SELECT status INTO v_member_status FROM MEMBERS WHERE member_id = p_member_id;
    IF v_member_status <> 'Active' THEN
      RAISE_APPLICATION_ERROR(-20010, 'Inactive members cannot reserve books.');
    END IF;

    SELECT count(*) INTO v_active_res
    FROM RESERVATIONS
    WHERE member_id = p_member_id AND book_id = p_book_id AND status IN ('Pending', 'Approved');

    IF v_active_res > 0 THEN
      RAISE_APPLICATION_ERROR(-20011, 'Member already has an active reservation for this book.');
    END IF;

    SELECT available_qty INTO v_available_qty FROM BOOKS WHERE book_id = p_book_id;
    IF v_available_qty <= 0 THEN
      RAISE_APPLICATION_ERROR(-20012, 'No copies currently available in stock to reserve.');
    END IF;

    SELECT seq_reservations.NEXTVAL INTO o_reservation_id FROM dual;

    INSERT INTO RESERVATIONS(
      reservation_id, member_id, book_id, item_id,
      reservation_date, expiration_date, status, notes,
      created_by, created_at, updated_at
    ) VALUES (
      o_reservation_id, p_member_id, p_book_id, NULL,
      SYSDATE, SYSDATE + v_exp_days, 'Pending', p_notes,
      p_created_by, SYSDATE, SYSDATE
    );

    INSERT INTO NOTIFICATIONS(notification_id, notification_type, title, message, link_url, related_id, is_read, created_at)
    VALUES(seq_notifications.NEXTVAL, 'NEW_RESERVATION', 'New Book Reservation Request',
           'Member #' || p_member_id || ' requested reservation #' || o_reservation_id || ' for book #' || p_book_id,
           'reservations.html', o_reservation_id, 0, SYSDATE);
  END P_CREATE_RESERVATION;

  PROCEDURE P_APPROVE_RESERVATION(
    p_reservation_id NUMBER, p_admin_id NUMBER
  ) IS
    v_res RESERVATIONS%ROWTYPE;
    v_item_id NUMBER;
    v_exp_days NUMBER := FN_GET_LIBRARY_SETTING('RESERVATION_EXPIRATION_DAYS', 3);
  BEGIN
    SELECT * INTO v_res FROM RESERVATIONS WHERE reservation_id = p_reservation_id FOR UPDATE;

    IF v_res.status <> 'Pending' THEN
      RAISE_APPLICATION_ERROR(-20013, 'Only Pending reservations can be approved.');
    END IF;

    BEGIN
      SELECT item_id INTO v_item_id
      FROM BOOK_ITEMS
      WHERE book_id = v_res.book_id
        AND item_status = 'Available'
        AND ROWNUM = 1
      FOR UPDATE;
    EXCEPTION
      WHEN NO_DATA_FOUND THEN
        RAISE_APPLICATION_ERROR(-20014, 'No available physical copy found to assign for this reservation.');
    END;

    UPDATE BOOK_ITEMS SET item_status = 'Reserved' WHERE item_id = v_item_id;
    UPDATE BOOKS SET available_qty = available_qty - 1 WHERE book_id = v_res.book_id AND available_qty > 0;

    UPDATE RESERVATIONS
    SET status = 'Approved',
        item_id = v_item_id,
        expiration_date = SYSDATE + v_exp_days,
        updated_at = SYSDATE
    WHERE reservation_id = p_reservation_id;

    P_LOG_ACTIVITY(p_admin_id, 'Admin', 'RESERVATION_APPROVE', 'Reservation', p_reservation_id,
                   'Approved reservation #' || p_reservation_id || ' and assigned item copy #' || v_item_id);
  END P_APPROVE_RESERVATION;

  PROCEDURE P_REJECT_RESERVATION(
    p_reservation_id NUMBER, p_notes VARCHAR2, p_admin_id NUMBER
  ) IS
    v_res RESERVATIONS%ROWTYPE;
  BEGIN
    SELECT * INTO v_res FROM RESERVATIONS WHERE reservation_id = p_reservation_id FOR UPDATE;

    IF v_res.status NOT IN ('Pending', 'Approved') THEN
      RAISE_APPLICATION_ERROR(-20015, 'Only Pending or Approved reservations can be rejected.');
    END IF;

    IF v_res.status = 'Approved' AND v_res.item_id IS NOT NULL THEN
      UPDATE BOOK_ITEMS SET item_status = 'Available' WHERE item_id = v_res.item_id;
      UPDATE BOOKS SET available_qty = LEAST(available_qty + 1, total_qty) WHERE book_id = v_res.book_id;
    END IF;

    UPDATE RESERVATIONS
    SET status = 'Rejected',
        notes = NVL(p_notes, notes),
        updated_at = SYSDATE
    WHERE reservation_id = p_reservation_id;

    P_LOG_ACTIVITY(p_admin_id, 'Admin', 'RESERVATION_REJECT', 'Reservation', p_reservation_id,
                   'Rejected reservation #' || p_reservation_id);
  END P_REJECT_RESERVATION;

  PROCEDURE P_CANCEL_RESERVATION(
    p_reservation_id NUMBER, p_user_id NUMBER
  ) IS
    v_res RESERVATIONS%ROWTYPE;
  BEGIN
    SELECT * INTO v_res FROM RESERVATIONS WHERE reservation_id = p_reservation_id FOR UPDATE;

    IF v_res.status NOT IN ('Pending', 'Approved') THEN
      RAISE_APPLICATION_ERROR(-20016, 'Only active Pending or Approved reservations can be cancelled.');
    END IF;

    IF v_res.status = 'Approved' AND v_res.item_id IS NOT NULL THEN
      UPDATE BOOK_ITEMS SET item_status = 'Available' WHERE item_id = v_res.item_id;
      UPDATE BOOKS SET available_qty = LEAST(available_qty + 1, total_qty) WHERE book_id = v_res.book_id;
    END IF;

    UPDATE RESERVATIONS
    SET status = 'Cancelled',
        updated_at = SYSDATE
    WHERE reservation_id = p_reservation_id;

    P_LOG_ACTIVITY(p_user_id, 'User', 'RESERVATION_CANCEL', 'Reservation', p_reservation_id,
                   'Cancelled reservation #' || p_reservation_id);
  END P_CANCEL_RESERVATION;

  PROCEDURE P_CONVERT_RESERVATION_TO_BORROW(
    p_reservation_id NUMBER, p_librarian_id NUMBER, o_borrow_id OUT NUMBER
  ) IS
    v_res RESERVATIONS%ROWTYPE;
    v_duration_days NUMBER := FN_GET_LIBRARY_SETTING('BORROW_DURATION_DAYS', 7);
  BEGIN
    SELECT * INTO v_res FROM RESERVATIONS WHERE reservation_id = p_reservation_id FOR UPDATE;

    IF v_res.status <> 'Approved' THEN
      RAISE_APPLICATION_ERROR(-20017, 'Only Approved reservations can be converted to borrowing.');
    END IF;

    IF v_res.expiration_date < SYSDATE THEN
      RAISE_APPLICATION_ERROR(-20018, 'This reservation has expired and cannot be borrowed.');
    END IF;

    SELECT seq_borrow_records.NEXTVAL INTO o_borrow_id FROM dual;

    INSERT INTO BORROW_RECORDS(borrow_id, member_id, item_id, librarian_id, borrow_date, due_date, status)
    VALUES(o_borrow_id, v_res.member_id, v_res.item_id, p_librarian_id, SYSDATE, SYSDATE + v_duration_days, 'Borrowed');

    UPDATE BOOK_ITEMS SET item_status = 'Borrowed' WHERE item_id = v_res.item_id;

    UPDATE RESERVATIONS
    SET status = 'Completed',
        updated_at = SYSDATE
    WHERE reservation_id = p_reservation_id;

    P_LOG_ACTIVITY(p_librarian_id, 'Staff', 'RESERVATION_CONVERT', 'Reservation', p_reservation_id,
                   'Converted approved reservation #' || p_reservation_id || ' to loan #' || o_borrow_id);
  END P_CONVERT_RESERVATION_TO_BORROW;

  PROCEDURE P_EXPIRE_RESERVATIONS IS
  BEGIN
    FOR r IN (
      SELECT reservation_id, book_id, item_id
      FROM RESERVATIONS
      WHERE status = 'Approved' AND expiration_date < SYSDATE
    ) LOOP
      IF r.item_id IS NOT NULL THEN
        UPDATE BOOK_ITEMS SET item_status = 'Available' WHERE item_id = r.item_id;
        UPDATE BOOKS SET available_qty = LEAST(available_qty + 1, total_qty) WHERE book_id = r.book_id;
      END IF;
      UPDATE RESERVATIONS SET status = 'Expired', updated_at = SYSDATE WHERE reservation_id = r.reservation_id;
    END LOOP;

    UPDATE RESERVATIONS
    SET status = 'Expired', updated_at = SYSDATE
    WHERE status = 'Pending' AND expiration_date < SYSDATE;
  END P_EXPIRE_RESERVATIONS;

  PROCEDURE P_LOG_ACTIVITY(
    p_user_id NUMBER, p_username VARCHAR2, p_action_type VARCHAR2,
    p_target_entity VARCHAR2, p_target_id NUMBER, p_details VARCHAR2,
    p_ip_address VARCHAR2 DEFAULT NULL
  ) IS
  BEGIN
    INSERT INTO SYSTEM_ACTIVITY_LOGS(
      log_id, user_id, username, action_type,
      target_entity, target_id, details, ip_address, created_at
    ) VALUES (
      seq_system_activity_logs.NEXTVAL, p_user_id, p_username, p_action_type,
      p_target_entity, p_target_id, p_details, p_ip_address, SYSDATE
    );
  END P_LOG_ACTIVITY;

  PROCEDURE P_PAY_FINE(
    p_fine_id NUMBER, p_staff_id NUMBER, p_payment_method VARCHAR2,
    p_notes VARCHAR2 DEFAULT NULL
  ) IS
  BEGIN
    UPDATE FINES
    SET fine_status = 'Paid',
        paid_by = p_staff_id,
        paid_at = SYSDATE,
        payment_method = NVL(p_payment_method, 'Cash'),
        notes = NVL(p_notes, notes)
    WHERE fine_id = p_fine_id AND fine_status = 'Unpaid';
    
    IF SQL%ROWCOUNT = 0 THEN
      RAISE_APPLICATION_ERROR(-20020, 'Fine not found or already paid.');
    END IF;
  END P_PAY_FINE;

END PKG_LIBRARY_SYSTEM;
/

-- ====================================================================
-- SECTION 6: CREATE TRIGGERS FOR AUTO-POPULATION
-- ====================================================================

CREATE OR REPLACE TRIGGER trg_members_id
BEFORE INSERT ON MEMBERS FOR EACH ROW
BEGIN
  IF :new.member_id IS NULL THEN :new.member_id := seq_members.NEXTVAL; END IF;
  IF :new.member_code IS NULL THEN :new.member_code := 'MBR-' || LPAD(:new.member_id, 6, '0'); END IF;
END;
/

CREATE OR REPLACE TRIGGER trg_authors_id
BEFORE INSERT ON AUTHORS FOR EACH ROW
BEGIN
  IF :new.author_id IS NULL THEN :new.author_id := seq_authors.NEXTVAL; END IF;
END;
/

CREATE OR REPLACE TRIGGER trg_categories_id
BEFORE INSERT ON CATEGORIES FOR EACH ROW
BEGIN
  IF :new.category_id IS NULL THEN :new.category_id := seq_categories.NEXTVAL; END IF;
END;
/

CREATE OR REPLACE TRIGGER trg_books_id
BEFORE INSERT ON BOOKS FOR EACH ROW
BEGIN
  IF :new.book_id IS NULL THEN :new.book_id := seq_books.NEXTVAL; END IF;
  IF :new.barcode IS NULL THEN :new.barcode := LPAD(:new.book_id, 6, '0'); END IF;
  IF :new.available_qty IS NULL THEN :new.available_qty := NVL(:new.total_qty, 0); END IF;
END;
/

CREATE OR REPLACE TRIGGER trg_book_items_id
BEFORE INSERT ON BOOK_ITEMS FOR EACH ROW
BEGIN
  IF :new.item_id IS NULL THEN :new.item_id := seq_book_items.NEXTVAL; END IF;
  IF :new.item_barcode IS NULL THEN :new.item_barcode := LPAD(:new.item_id, 6, '0'); END IF;
END;
/

CREATE OR REPLACE TRIGGER trg_librarians_id
BEFORE INSERT ON LIBRARIANS FOR EACH ROW
BEGIN
  IF :new.librarian_id IS NULL THEN :new.librarian_id := seq_librarians.NEXTVAL; END IF;
END;
/

CREATE OR REPLACE TRIGGER trg_borrow_id
BEFORE INSERT ON BORROW_RECORDS FOR EACH ROW
BEGIN
  IF :new.borrow_id IS NULL THEN :new.borrow_id := seq_borrow_records.NEXTVAL; END IF;
END;
/

CREATE OR REPLACE TRIGGER trg_return_id
BEFORE INSERT ON RETURN_RECORDS FOR EACH ROW
BEGIN
  IF :new.return_id IS NULL THEN :new.return_id := seq_return_records.NEXTVAL; END IF;
END;
/

CREATE OR REPLACE TRIGGER trg_fines_id
BEFORE INSERT ON FINES FOR EACH ROW
BEGIN
  IF :new.fine_id IS NULL THEN :new.fine_id := seq_fines.NEXTVAL; END IF;
END;
/

CREATE OR REPLACE TRIGGER trg_book_images_id
BEFORE INSERT ON BOOK_IMAGES FOR EACH ROW
BEGIN
  IF :new.image_id IS NULL THEN :new.image_id := seq_book_images.NEXTVAL; END IF;
END;
/

CREATE OR REPLACE TRIGGER trg_login_users_id
BEFORE INSERT ON LOGIN_USERS FOR EACH ROW
BEGIN
  IF :new.user_id IS NULL THEN :new.user_id := seq_login_users.NEXTVAL; END IF;
END;
/

CREATE OR REPLACE TRIGGER trg_password_reset_id
BEFORE INSERT ON PASSWORD_RESET_REQUESTS FOR EACH ROW
BEGIN
  IF :new.request_id IS NULL THEN :new.request_id := seq_password_reset_requests.NEXTVAL; END IF;
END;
/

CREATE OR REPLACE TRIGGER trg_barcode_logs_id
BEFORE INSERT ON BARCODE_LOGS FOR EACH ROW
BEGIN
  IF :new.log_id IS NULL THEN :new.log_id := seq_barcode_logs.NEXTVAL; END IF;
END;
/

CREATE OR REPLACE TRIGGER trg_staff_otp_codes_id
BEFORE INSERT ON STAFF_OTP_CODES FOR EACH ROW
BEGIN
  IF :new.otp_id IS NULL THEN :new.otp_id := seq_staff_otp_codes.NEXTVAL; END IF;
END;
/

CREATE OR REPLACE TRIGGER trg_reservations_id
BEFORE INSERT ON RESERVATIONS FOR EACH ROW
BEGIN
  IF :new.reservation_id IS NULL THEN :new.reservation_id := seq_reservations.NEXTVAL; END IF;
  IF :new.created_at IS NULL THEN :new.created_at := SYSDATE; END IF;
  IF :new.updated_at IS NULL THEN :new.updated_at := SYSDATE; END IF;
END;
/

CREATE OR REPLACE TRIGGER trg_notifications_id
BEFORE INSERT ON NOTIFICATIONS FOR EACH ROW
BEGIN
  IF :new.notification_id IS NULL THEN :new.notification_id := seq_notifications.NEXTVAL; END IF;
  IF :new.created_at IS NULL THEN :new.created_at := SYSDATE; END IF;
END;
/

CREATE OR REPLACE TRIGGER trg_sys_activity_logs_id
BEFORE INSERT ON SYSTEM_ACTIVITY_LOGS FOR EACH ROW
BEGIN
  IF :new.log_id IS NULL THEN :new.log_id := seq_system_activity_logs.NEXTVAL; END IF;
  IF :new.created_at IS NULL THEN :new.created_at := SYSDATE; END IF;
END;
/

-- ====================================================================
-- SECTION 7: CREATE OR REPLACE VIEWS (REPORTING & DASHBOARD)
-- ====================================================================

-- Non-destructive public description upgrade for existing schemas.
DECLARE
  column_count NUMBER;
BEGIN
  SELECT COUNT(*) INTO column_count FROM user_tab_columns
  WHERE table_name = 'BOOKS' AND column_name = 'DESCRIPTION';
  IF column_count = 0 THEN
    EXECUTE IMMEDIATE 'ALTER TABLE BOOKS ADD description VARCHAR2(4000)';
  END IF;
END;
/

CREATE OR REPLACE VIEW VW_BOOK_LIST AS
SELECT b.book_id, b.isbn, b.barcode, b.title, b.author_id, a.author_name,
       b.category_id, c.category_name, b.publisher, b.publish_year, b.price,
       b.total_qty, b.available_qty, b.shelf_location, b.status, b.description
FROM BOOKS b
JOIN AUTHORS a ON b.author_id = a.author_id
JOIN CATEGORIES c ON b.category_id = c.category_id;

CREATE OR REPLACE VIEW VW_AVAILABLE_BOOKS AS
SELECT book_id, isbn, barcode, title, author_id, author_name,
       category_id, category_name, publisher, publish_year, price,
       total_qty, available_qty, shelf_location, status, description
FROM VW_BOOK_LIST
WHERE available_qty > 0 AND status = 'Available';

CREATE OR REPLACE VIEW VW_BORROWED_BOOKS AS
SELECT br.borrow_id,
       m.member_id,
       m.member_code,
       m.full_name AS member_name,
       bc.item_barcode,
       b.title,
       br.borrow_date,
       br.due_date,
       CASE WHEN br.status = 'Borrowed' AND SYSDATE > br.due_date THEN 'Overdue' ELSE br.status END AS status
FROM BORROW_RECORDS br
JOIN MEMBERS m ON br.member_id = m.member_id
JOIN BOOK_ITEMS bc ON br.item_id = bc.item_id
JOIN BOOKS b ON bc.book_id = b.book_id
WHERE br.status IN ('Borrowed', 'Overdue');

CREATE OR REPLACE VIEW VW_MEMBER_BORROW_DASHBOARD AS
SELECT m.member_id,
       m.full_name AS member_name,
       count(*) OVER (PARTITION BY br.member_id) AS total_borrowed_books,
       br.borrow_date,
       br.due_date,
       CASE WHEN br.status = 'Borrowed' AND SYSDATE > br.due_date THEN 'Overdue' ELSE br.status END AS return_status
FROM BORROW_RECORDS br
JOIN MEMBERS m ON br.member_id = m.member_id
WHERE br.status IN ('Borrowed', 'Overdue');

CREATE OR REPLACE VIEW VW_OVERDUE_BOOKS AS
SELECT br.borrow_id, m.member_code, m.full_name AS member_name, bc.item_barcode, b.title, br.borrow_date, br.due_date,
       TRUNC(SYSDATE - br.due_date) AS late_days
FROM BORROW_RECORDS br
JOIN MEMBERS m ON br.member_id = m.member_id
JOIN BOOK_ITEMS bc ON br.item_id = bc.item_id
JOIN BOOKS b ON bc.book_id = b.book_id
WHERE br.status IN ('Borrowed', 'Overdue') AND SYSDATE > br.due_date;

CREATE OR REPLACE VIEW VW_FINE_REPORT AS
SELECT f.fine_id, br.borrow_id, m.member_code, m.full_name AS member_name, b.title, f.fine_amount, f.fine_status, f.created_at
FROM FINES f
JOIN BORROW_RECORDS br ON f.borrow_id = br.borrow_id
JOIN MEMBERS m ON br.member_id = m.member_id
JOIN BOOK_ITEMS bc ON br.item_id = bc.item_id
JOIN BOOKS b ON bc.book_id = b.book_id;

CREATE OR REPLACE VIEW VW_BOOK_CATEGORY_REPORT AS
SELECT c.category_id,
       c.category_name,
       count(b.book_id) AS total_books,
       NVL(sum(b.total_qty), 0) AS total_items,
       NVL(sum(b.available_qty), 0) AS available_items
FROM CATEGORIES c
LEFT JOIN BOOKS b ON b.category_id = c.category_id
GROUP BY c.category_id, c.category_name;

CREATE OR REPLACE VIEW VW_RECENT_BORROW_ACTIVITY AS
SELECT br.borrow_id,
       m.member_code,
       m.full_name AS member_name,
       b.title,
       bc.item_barcode,
       br.borrow_date,
       br.due_date,
       br.status
FROM BORROW_RECORDS br
JOIN MEMBERS m ON br.member_id = m.member_id
JOIN BOOK_ITEMS bc ON br.item_id = bc.item_id
JOIN BOOKS b ON bc.book_id = b.book_id;

CREATE OR REPLACE VIEW VW_RECENT_RETURN_ACTIVITY AS
SELECT rr.return_id,
       rr.borrow_id,
       m.member_code,
       m.full_name AS member_name,
       b.title,
       bc.item_barcode,
       rr.return_date,
       rr.condition_status,
       rr.note
FROM RETURN_RECORDS rr
JOIN BORROW_RECORDS br ON rr.borrow_id = br.borrow_id
JOIN MEMBERS m ON br.member_id = m.member_id
JOIN BOOK_ITEMS bc ON br.item_id = bc.item_id
JOIN BOOKS b ON bc.book_id = b.book_id;

CREATE OR REPLACE VIEW VW_BARCODE_LOOKUP AS
SELECT bc.item_id,
       bc.item_barcode,
       bc.item_status,
       b.book_id,
       b.title,
       b.isbn,
       b.barcode AS book_barcode,
       a.author_name,
       c.category_name,
       b.available_qty,
       b.total_qty,
       NVL(bc.shelf_location, b.shelf_location) AS shelf_location,
       NVL(bc.book_condition, 'Good') AS book_condition,
       b.status,
       (
         SELECT max(bi.image_url) KEEP (DENSE_RANK LAST ORDER BY bi.image_id)
         FROM BOOK_IMAGES bi
         WHERE bi.book_id = b.book_id
       ) AS image_url
FROM BOOK_ITEMS bc
JOIN BOOKS b ON bc.book_id = b.book_id
JOIN AUTHORS a ON b.author_id = a.author_id
JOIN CATEGORIES c ON b.category_id = c.category_id;

CREATE OR REPLACE VIEW VW_PASSWORD_RESET_NOTIFICATIONS AS
SELECT pr.request_id,
       pr.staff_id,
       NVL(l.full_name, pr.username) AS staff_name,
       pr.username,
       NVL(pr.email, l.email) AS email,
       pr.request_message,
       pr.status,
       pr.requested_at,
       pr.reviewed_by_admin,
       au.username AS reviewed_by_username,
       pr.reviewed_at
FROM PASSWORD_RESET_REQUESTS pr
LEFT JOIN LIBRARIANS l ON lower(l.username) = lower(pr.username)
LEFT JOIN LOGIN_USERS au ON au.user_id = pr.reviewed_by_admin;

CREATE OR REPLACE VIEW VW_DASHBOARD_SUMMARY AS
SELECT
  (SELECT count(*) FROM BOOKS) AS total_books,
  (SELECT NVL(sum(available_qty), 0) FROM BOOKS) AS total_available_books,
  (SELECT count(*) FROM BORROW_RECORDS WHERE status IN ('Borrowed', 'Overdue')) AS total_borrowed_books,
  (SELECT count(*) FROM RETURN_RECORDS) AS total_returned_books,
  (SELECT count(*) FROM MEMBERS WHERE status = 'Active') AS total_members,
  (SELECT count(*) FROM BORROW_RECORDS WHERE status IN ('Borrowed', 'Overdue') AND due_date < SYSDATE) AS overdue_books,
  (SELECT count(*) FROM FINES WHERE fine_status = 'Unpaid') AS unpaid_fines,
  (SELECT count(*) FROM RESERVATIONS WHERE status = 'Pending') AS pending_reservations,
  (SELECT count(*) FROM RESERVATIONS WHERE status = 'Approved') AS approved_reservations,
  (SELECT count(*) FROM RESERVATIONS WHERE status = 'Completed') AS completed_reservations,
  (SELECT count(*) FROM RESERVATIONS) AS total_reservations,
  (SELECT NVL(sum(fine_amount), 0) FROM FINES WHERE fine_status = 'Unpaid') AS unpaid_fine_amount,
  (SELECT NVL(sum(fine_amount), 0) FROM FINES WHERE fine_status = 'Paid') AS paid_fine_amount,
  (SELECT NVL(sum(fine_amount), 0) FROM FINES) AS total_fine_amount
FROM dual;

CREATE OR REPLACE VIEW VW_MONTHLY_BORROW_REPORT AS
WITH month_range AS (
  SELECT add_months(TRUNC(SYSDATE, 'MM'), 1 - LEVEL) month_start
  FROM dual
  CONNECT BY LEVEL <= 6
),
borrow_counts AS (
  SELECT TRUNC(borrow_date, 'MM') month_start, count(*) total_borrowed
  FROM BORROW_RECORDS
  WHERE borrow_date >= add_months(TRUNC(SYSDATE, 'MM'), -5)
  GROUP BY TRUNC(borrow_date, 'MM')
),
return_counts AS (
  SELECT TRUNC(return_date, 'MM') month_start, count(*) total_returned
  FROM RETURN_RECORDS
  WHERE return_date >= add_months(TRUNC(SYSDATE, 'MM'), -5)
  GROUP BY TRUNC(return_date, 'MM')
)
SELECT to_char(m.month_start, 'YYYY-MM') AS month_label,
       NVL(b.total_borrowed, 0) AS total_borrowed,
       NVL(r.total_returned, 0) AS total_returned
FROM month_range m
LEFT JOIN borrow_counts b ON b.month_start = m.month_start
LEFT JOIN return_counts r ON r.month_start = m.month_start
ORDER BY m.month_start;

CREATE OR REPLACE VIEW VW_RESERVATIONS AS
SELECT r.reservation_id,
       r.member_id,
       m.member_code,
       m.full_name AS member_name,
       m.phone AS member_phone,
       m.email AS member_email,
       r.book_id,
       b.title AS book_title,
       b.isbn,
       r.item_id,
       bc.item_barcode,
       NVL(bc.shelf_location, b.shelf_location) AS shelf_location,
       r.reservation_date,
       r.expiration_date,
       r.status,
       r.notes,
       r.created_by,
       u.username AS created_by_username,
       r.created_at,
       r.updated_at,
       CASE WHEN r.status = 'Approved' AND SYSDATE > r.expiration_date THEN 1 ELSE 0 END AS is_expired
FROM RESERVATIONS r
JOIN MEMBERS m ON r.member_id = m.member_id
JOIN BOOKS b ON r.book_id = b.book_id
LEFT JOIN BOOK_ITEMS bc ON r.item_id = bc.item_id
LEFT JOIN LOGIN_USERS u ON r.created_by = u.user_id;

CREATE OR REPLACE VIEW VW_TOP_BORROWED_BOOKS AS
SELECT b.book_id,
       b.title,
       b.isbn,
       a.author_name,
       c.category_name,
       count(br.borrow_id) AS borrow_count,
       b.total_qty,
       b.available_qty
FROM BOOKS b
JOIN AUTHORS a ON b.author_id = a.author_id
JOIN CATEGORIES c ON b.category_id = c.category_id
LEFT JOIN BOOK_ITEMS bc ON b.book_id = bc.book_id
LEFT JOIN BORROW_RECORDS br ON bc.item_id = br.item_id
GROUP BY b.book_id, b.title, b.isbn, a.author_name, c.category_name, b.total_qty, b.available_qty
ORDER BY borrow_count DESC;

CREATE OR REPLACE VIEW VW_ACTIVITY_LOGS AS
SELECT l.log_id,
       NVL(l.username, 'System') AS username,
       l.action_type,
       l.target_entity,
       l.target_id,
       l.details,
       l.created_at,
       'SYSTEM' AS source_type
FROM SYSTEM_ACTIVITY_LOGS l
UNION ALL
SELECT bl.log_id,
       'Circulation Desk' AS username,
       bl.action_type,
       'Barcode' AS target_entity,
       NULL AS target_id,
       'Scanned barcode: ' || bl.barcode_value || CASE WHEN bl.note IS NOT NULL THEN ' (' || bl.note || ')' ELSE '' END AS details,
       bl.action_date AS created_at,
       'BARCODE' AS source_type
FROM BARCODE_LOGS bl;

CREATE OR REPLACE VIEW VW_FINE_PAYMENT_SUMMARY AS
SELECT f.fine_id,
       f.borrow_id,
       br.member_id,
       m.member_code,
       m.full_name AS member_name,
       m.phone AS member_phone,
       b.book_id,
       b.title AS book_title,
       bc.item_barcode,
       br.borrow_date,
       br.due_date,
       rr.return_date,
       f.fine_amount,
       f.fine_status,
       f.created_at AS fine_created_at,
       f.paid_at,
       f.payment_method,
       f.paid_by,
       u.username AS paid_by_user,
       f.notes
FROM FINES f
JOIN BORROW_RECORDS br ON f.borrow_id = br.borrow_id
JOIN MEMBERS m ON br.member_id = m.member_id
JOIN BOOK_ITEMS bc ON br.item_id = bc.item_id
JOIN BOOKS b ON bc.book_id = b.book_id
LEFT JOIN RETURN_RECORDS rr ON br.borrow_id = rr.borrow_id
LEFT JOIN LOGIN_USERS u ON f.paid_by = u.user_id;

CREATE OR REPLACE VIEW PAYMENTS AS
SELECT f.fine_id AS payment_id,
       br.member_id,
       f.borrow_id,
       f.fine_amount AS amount,
       f.fine_status AS payment_status,
       f.created_at AS payment_date
FROM FINES f
JOIN BORROW_RECORDS br ON f.borrow_id = br.borrow_id;

-- ====================================================================
-- SECTION 8: STANDALONE PROCEDURES
-- ====================================================================

CREATE OR REPLACE PROCEDURE P_BORROW_HISTORY(p_cursor OUT SYS_REFCURSOR) AS
BEGIN
  OPEN p_cursor FOR
    SELECT br.borrow_id, m.member_code, m.full_name AS member_name, b.title, bc.item_barcode, br.borrow_date, br.due_date, br.status
    FROM BORROW_RECORDS br
    JOIN MEMBERS m ON br.member_id = m.member_id
    JOIN BOOK_ITEMS bc ON br.item_id = bc.item_id
    JOIN BOOKS b ON bc.book_id = b.book_id
    ORDER BY br.borrow_date DESC;
END P_BORROW_HISTORY;
/

-- ====================================================================
-- SECTION 9: SEED / MASTER DATA (IDEMPOTENT MERGES & CHECKS)
-- ====================================================================

-- 1. Seed Library Settings
MERGE INTO LIBRARY_SETTINGS s
USING (
  SELECT 'MAX_BORROW_LIMIT' setting_key, 3 setting_value, 'Maximum Borrow Limit' setting_label, 'Maximum books one member can borrow at one time' description, NULL setting_text FROM dual UNION ALL
  SELECT 'BORROW_DURATION_DAYS', 7, 'Borrow Duration (Days)', 'Standard number of days a member can borrow a book', NULL FROM dual UNION ALL
  SELECT 'FINE_PER_LATE_DAY', 1, 'Daily Overdue Fine ($)', 'Fine charged for each late day after due date', NULL FROM dual UNION ALL
  SELECT 'RESERVATION_EXPIRATION_DAYS', 3, 'Reservation Expiration (Days)', 'Days before an approved reservation expires', NULL FROM dual UNION ALL
  SELECT 'LOW_STOCK_THRESHOLD', 2, 'Low Stock Alert Threshold', 'Available copies count that triggers a low stock warning', NULL FROM dual UNION ALL
  SELECT 'LIBRARY_NAME', 0, 'Library Institution Name', 'Official name of the university library', NULL FROM dual UNION ALL
  SELECT 'LIBRARY_EMAIL', 0, 'Official Contact Email', 'Support and notification email address', NULL FROM dual UNION ALL
  SELECT 'LIBRARY_PHONE', 0, 'Official Contact Phone', 'Direct phone line for circulation desk', NULL FROM dual UNION ALL
  SELECT 'LIBRARY_ADDRESS', 0, 'Physical Campus Location', 'Building and room location on campus', NULL FROM dual UNION ALL
  SELECT 'LIBRARY_OPENING_HOURS', 0, 'Opening Hours', 'Public library opening hours', NULL FROM dual UNION ALL
  SELECT 'LIBRARY_LOCATION_URL', 0, 'Location Link', 'Optional map or location link for visitors', NULL FROM dual
  UNION ALL
  SELECT 'LIBRARY_WEEKLY_HOURS', 0, 'Weekly Opening Hours', 'Weekly opening schedule in Cambodia local time', '{"Monday":{"is_open":true,"open_time":"08:00","close_time":"20:00"},"Tuesday":{"is_open":true,"open_time":"08:00","close_time":"20:00"},"Wednesday":{"is_open":true,"open_time":"08:00","close_time":"20:00"},"Thursday":{"is_open":true,"open_time":"08:00","close_time":"20:00"},"Friday":{"is_open":true,"open_time":"08:00","close_time":"20:00"},"Saturday":{"is_open":false,"open_time":"08:00","close_time":"20:00"},"Sunday":{"is_open":false,"open_time":"08:00","close_time":"20:00"}}' FROM dual
) src
ON (s.setting_key = src.setting_key)
WHEN MATCHED THEN
  UPDATE SET s.setting_label = src.setting_label, s.description = src.description, s.setting_text = NVL(s.setting_text, src.setting_text)
WHEN NOT MATCHED THEN
  INSERT (setting_key, setting_value, setting_label, description, setting_text, updated_at)
  VALUES (src.setting_key, src.setting_value, src.setting_label, src.description, src.setting_text, SYSDATE);

UPDATE LIBRARY_SETTINGS
SET setting_text = NULL,
    updated_at = SYSDATE
WHERE (setting_key = 'LIBRARY_EMAIL' AND setting_text = 'library@university.edu')
   OR (setting_key = 'LIBRARY_PHONE' AND setting_text = '+855 23 999 888')
   OR (setting_key = 'LIBRARY_ADDRESS' AND setting_text = 'Building B, Campus Main Library');

-- 2. Seed Default Staff Permissions (All 21 Granular Permissions)
MERGE INTO STAFF_PERMISSIONS p
USING (
  SELECT 'Staff' role, 'DASHBOARD' permission_key, 1 is_allowed FROM dual UNION ALL
  SELECT 'Staff', 'VIEW_NOTIFICATIONS', 1 FROM dual UNION ALL
  SELECT 'Staff', 'VIEW_BOOKS', 1 FROM dual UNION ALL
  SELECT 'Staff', 'ADD_BOOK', 0 FROM dual UNION ALL
  SELECT 'Staff', 'EDIT_BOOK', 0 FROM dual UNION ALL
  SELECT 'Staff', 'DELETE_BOOK', 0 FROM dual UNION ALL
  SELECT 'Staff', 'MANAGE_INVENTORY', 0 FROM dual UNION ALL
  SELECT 'Staff', 'VIEW_MEMBERS', 1 FROM dual UNION ALL
  SELECT 'Staff', 'ADD_MEMBER', 0 FROM dual UNION ALL
  SELECT 'Staff', 'EDIT_MEMBER', 0 FROM dual UNION ALL
  SELECT 'Staff', 'DELETE_MEMBER', 0 FROM dual UNION ALL
  SELECT 'Staff', 'BORROW_BOOK', 1 FROM dual UNION ALL
  SELECT 'Staff', 'RETURN_BOOK', 1 FROM dual UNION ALL
  SELECT 'Staff', 'VIEW_RESERVATIONS', 1 FROM dual UNION ALL
  SELECT 'Staff', 'MANAGE_RESERVATIONS', 0 FROM dual UNION ALL
  SELECT 'Staff', 'MANAGE_PAYMENTS', 0 FROM dual UNION ALL
  SELECT 'Staff', 'BARCODE_SEARCH', 1 FROM dual UNION ALL
  SELECT 'Staff', 'VIEW_REPORTS', 0 FROM dual UNION ALL
  SELECT 'Staff', 'EXPORT_REPORTS', 0 FROM dual UNION ALL
  SELECT 'Staff', 'MANAGE_STAFF', 0 FROM dual UNION ALL
  SELECT 'Staff', 'SETTINGS', 0 FROM dual
) src
ON (p.role = src.role AND p.permission_key = src.permission_key)
WHEN NOT MATCHED THEN
  INSERT (role, permission_key, is_allowed)
  VALUES (src.role, src.permission_key, src.is_allowed);

-- 3. Seed Default Accounts (Admin: admin/admin123, Staff: staff/staff123)
-- Existing rows are preserved; reset their documented default hashes only when the broken legacy seed is present.
DECLARE
  v_count NUMBER;
BEGIN
  SELECT count(*) INTO v_count FROM LOGIN_USERS WHERE username = 'admin';
  IF v_count > 0 THEN
    UPDATE LOGIN_USERS SET password = '$2b$10$myHZoNDON6Q0CjTe8lH3ievE1PltkmzDTrwH37/mfl1lhdBB4543G'
     WHERE username = 'admin'
       AND role = 'Admin'
       AND status = 'Active'
       AND password = '$2b$10$7R9rT6e8vBf4u5QZ7E3KgeX8mF7yR3p4Z8bN5v6x9Y1w2e3r4t5u';
  END IF;
  IF v_count = 0 THEN
    INSERT INTO LOGIN_USERS (user_id, username, password, role, status)
    VALUES (seq_login_users.NEXTVAL, 'admin', '$2b$10$myHZoNDON6Q0CjTe8lH3ievE1PltkmzDTrwH37/mfl1lhdBB4543G', 'Admin', 'Active');
    DBMS_OUTPUT.PUT_LINE('Seeded default admin user account.');
  END IF;

  SELECT count(*) INTO v_count FROM LOGIN_USERS WHERE username = 'staff';
  IF v_count > 0 THEN
    UPDATE LOGIN_USERS SET password = '$2b$10$/Zqcb3UdMZwKNrAZ84UNKOK0XxUk2xPi82mM5zCcQs7mWScmgi2wu'
     WHERE username = 'staff'
       AND role = 'Staff'
       AND status = 'Active'
       AND password = '$2b$10$7R9rT6e8vBf4u5QZ7E3KgeX8mF7yR3p4Z8bN5v6x9Y1w2e3r4t5u';
  END IF;
  IF v_count = 0 THEN
    INSERT INTO LOGIN_USERS (user_id, username, password, role, status)
    VALUES (seq_login_users.NEXTVAL, 'staff', '$2b$10$/Zqcb3UdMZwKNrAZ84UNKOK0XxUk2xPi82mM5zCcQs7mWScmgi2wu', 'Staff', 'Active');
    DBMS_OUTPUT.PUT_LINE('Seeded default staff user account.');
  END IF;

  SELECT count(*) INTO v_count FROM LIBRARIANS WHERE username = 'admin';
  IF v_count = 0 THEN
    INSERT INTO LIBRARIANS (librarian_id, full_name, gender, phone, email, username, password, role, status)
    VALUES (seq_librarians.NEXTVAL, 'Administrator', 'Other', '012000001', 'admin@library.edu', 'admin', '$2b$10$myHZoNDON6Q0CjTe8lH3ievE1PltkmzDTrwH37/mfl1lhdBB4543G', 'Admin', 'Active');
  END IF;

  SELECT count(*) INTO v_count FROM LIBRARIANS WHERE username = 'staff';
  IF v_count = 0 THEN
    INSERT INTO LIBRARIANS (librarian_id, full_name, gender, phone, email, username, password, role, status)
    VALUES (seq_librarians.NEXTVAL, 'Librarian Staff', 'Other', '012000002', 'staff@library.edu', 'staff', '$2b$10$/Zqcb3UdMZwKNrAZ84UNKOK0XxUk2xPi82mM5zCcQs7mWScmgi2wu', 'Staff', 'Active');
  END IF;
END;
/

-- 4. Seed Authors (Only if not already present)
MERGE INTO AUTHORS a
USING (
  SELECT 1001 author_id, 'J.K. Rowling' author_name, 'British' nationality, 'Fantasy author of Harry Potter' description FROM dual UNION ALL
  SELECT 1002, 'George Orwell', 'British', 'Author of 1984' FROM dual UNION ALL
  SELECT 1003, 'Yuval Noah Harari', 'Israeli', 'Historian and author of modern history' FROM dual UNION ALL
  SELECT 1004, 'Frank Herbert', 'American', 'Science Fiction author' FROM dual UNION ALL
  SELECT 1005, 'Isaac Asimov', 'American', 'Science Fiction author' FROM dual UNION ALL
  SELECT 1006, 'Andy Weir', 'American', 'Science Fiction author' FROM dual UNION ALL
  SELECT 1007, 'William Gibson', 'Canadian-American', 'Science Fiction author' FROM dual UNION ALL
  SELECT 1008, 'Aldous Huxley', 'British', 'Science Fiction author' FROM dual UNION ALL
  SELECT 1009, 'Ray Bradbury', 'American', 'Science Fiction author' FROM dual UNION ALL
  SELECT 1010, 'J.R.R. Tolkien', 'British', 'Fantasy author' FROM dual UNION ALL
  SELECT 1011, 'C.S. Lewis', 'British', 'Fantasy author' FROM dual UNION ALL
  SELECT 1012, 'Patrick Rothfuss', 'American', 'Fantasy author' FROM dual UNION ALL
  SELECT 1013, 'Ursula K. Le Guin', 'American', 'Fantasy author' FROM dual UNION ALL
  SELECT 1014, 'Brandon Sanderson', 'American', 'Fantasy author' FROM dual UNION ALL
  SELECT 1015, 'Anne Frank', 'German-Dutch', 'History author' FROM dual UNION ALL
  SELECT 1016, 'Doris Kearns Goodwin', 'American', 'History author' FROM dual UNION ALL
  SELECT 1017, 'Stephen E. Ambrose', 'American', 'History author' FROM dual UNION ALL
  SELECT 1018, 'Barbara W. Tuchman', 'American', 'History author' FROM dual UNION ALL
  SELECT 1019, 'David McCullough', 'American', 'History author' FROM dual
) src
ON (a.author_id = src.author_id)
WHEN NOT MATCHED THEN
  INSERT (author_id, author_name, nationality, description)
  VALUES (src.author_id, src.author_name, src.nationality, src.description);

-- 5. Seed Categories (Only if not already present)
MERGE INTO CATEGORIES c
USING (
  SELECT 1001 category_id, 'Fantasy' category_name, 'Fantasy and magic books' description FROM dual UNION ALL
  SELECT 1002, 'Science Fiction', 'Science and futuristic fiction' FROM dual UNION ALL
  SELECT 1003, 'History', 'Historical reference and non-fiction' FROM dual
) src
ON (c.category_id = src.category_id)
WHEN NOT MATCHED THEN
  INSERT (category_id, category_name, description)
  VALUES (src.category_id, src.category_name, src.description);

-- ====================================================================
-- SECTION 10: SEQUENCE SYNCHRONIZATION
-- ====================================================================
DECLARE
  PROCEDURE align_seq(p_seq_name VARCHAR2, p_table_name VARCHAR2, p_col_name VARCHAR2) IS
    v_max_id NUMBER;
    v_next_id NUMBER;
    v_increment NUMBER;
  BEGIN
    EXECUTE IMMEDIATE 'SELECT NVL(MAX(' || p_col_name || '), 1000) FROM ' || p_table_name INTO v_max_id;
    EXECUTE IMMEDIATE 'SELECT ' || p_seq_name || '.NEXTVAL FROM dual' INTO v_next_id;

    IF v_next_id <= v_max_id THEN
      v_increment := v_max_id - v_next_id + 1;
      EXECUTE IMMEDIATE 'ALTER SEQUENCE ' || p_seq_name || ' INCREMENT BY ' || TO_CHAR(v_increment, 'FM99999999999999999999999999999999999999');
      EXECUTE IMMEDIATE 'SELECT ' || p_seq_name || '.NEXTVAL FROM dual' INTO v_next_id;
      EXECUTE IMMEDIATE 'ALTER SEQUENCE ' || p_seq_name || ' INCREMENT BY 1';
    END IF;
  EXCEPTION
    WHEN OTHERS THEN
      BEGIN
        EXECUTE IMMEDIATE 'ALTER SEQUENCE ' || p_seq_name || ' INCREMENT BY 1';
      EXCEPTION
        WHEN OTHERS THEN NULL;
      END;
      RAISE;
  END;
BEGIN
  align_seq('seq_members', 'MEMBERS', 'member_id');
  align_seq('seq_authors', 'AUTHORS', 'author_id');
  align_seq('seq_categories', 'CATEGORIES', 'category_id');
  align_seq('seq_books', 'BOOKS', 'book_id');
  align_seq('seq_book_items', 'BOOK_ITEMS', 'item_id');
  align_seq('seq_librarians', 'LIBRARIANS', 'librarian_id');
  align_seq('seq_borrow_records', 'BORROW_RECORDS', 'borrow_id');
  align_seq('seq_return_records', 'RETURN_RECORDS', 'return_id');
  align_seq('seq_fines', 'FINES', 'fine_id');
  align_seq('seq_book_images', 'BOOK_IMAGES', 'image_id');
  align_seq('seq_login_users', 'LOGIN_USERS', 'user_id');
  align_seq('seq_password_reset_requests', 'PASSWORD_RESET_REQUESTS', 'request_id');
  align_seq('seq_barcode_logs', 'BARCODE_LOGS', 'log_id');
  align_seq('seq_staff_otp_codes', 'STAFF_OTP_CODES', 'otp_id');
  align_seq('seq_reservations', 'RESERVATIONS', 'reservation_id');
  align_seq('seq_notifications', 'NOTIFICATIONS', 'notification_id');
  align_seq('seq_system_activity_logs', 'SYSTEM_ACTIVITY_LOGS', 'log_id');
  align_seq('seq_library_holidays', 'LIBRARY_HOLIDAYS', 'holiday_id');
END;
/

-- ====================================================================
-- SECTION 11: RECOMPILE ANY INVALID SCHEMA OBJECTS
-- ====================================================================
BEGIN
  FOR cur IN (
    SELECT object_name, object_type 
    FROM user_objects 
    WHERE status != 'VALID' 
      AND object_type IN ('VIEW', 'PROCEDURE', 'FUNCTION', 'PACKAGE BODY', 'TRIGGER')
  ) LOOP
    BEGIN
      EXECUTE IMMEDIATE 'ALTER ' || cur.object_type || ' "' || cur.object_name || '" COMPILE';
    EXCEPTION
      WHEN OTHERS THEN NULL;
    END;
  END LOOP;
END;
/

COMMIT;
PROMPT Invalid schema objects after compilation (review any returned rows):
SELECT object_name, object_type, status
FROM user_objects
WHERE status <> 'VALID'
  AND object_type IN ('VIEW', 'PROCEDURE', 'FUNCTION', 'PACKAGE', 'PACKAGE BODY', 'TRIGGER')
ORDER BY object_type, object_name;

BEGIN
  DBMS_OUTPUT.PUT_LINE('====================================================================');
  DBMS_OUTPUT.PUT_LINE('   Library_System.sql unified deployment script finished.          ');
  DBMS_OUTPUT.PUT_LINE('   Review invalid object results above before using the system.     ');
  DBMS_OUTPUT.PUT_LINE('====================================================================');
END;
/

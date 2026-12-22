const db = require('../db');
const oracledb = require('oracledb');
const { getLibrarySettings } = require('./librarySettings');

/**
 * Synchronize and generate automated system notifications in Oracle Database.
 * Prevents duplicates by verifying existing active unread notifications.
 */
async function syncAutomatedNotifications() {
  let connection;
  try {
    connection = await db.getConnection();
    const settings = await getLibrarySettings(connection);
    const lowStockThreshold = Number(settings.LOW_STOCK_THRESHOLD?.value || 2);

    // 1. Check Overdue Books
    const overdueResult = await connection.execute(
      `select br.borrow_id, m.full_name member_name, b.title book_title, br.due_date,
              greatest(trunc(sysdate) - trunc(br.due_date), 1) late_days
       from BORROW_RECORDS br
       join MEMBERS m on br.member_id = m.member_id
       join BOOK_ITEMS bi on br.item_id = bi.item_id
       join BOOKS b on bi.book_id = b.book_id
       where br.status in ('Borrowed', 'Overdue')
         and trunc(br.due_date) < trunc(sysdate)
         and not exists (
           select 1 from NOTIFICATIONS n
           where n.notification_type = 'OVERDUE'
             and n.related_id = br.borrow_id
         )
       fetch first 10 rows only`,
      [],
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );

    for (const row of overdueResult.rows) {
      await connection.execute(
        `insert into NOTIFICATIONS
           (notification_id, notification_type, title, message, link_url, related_id, is_read, created_at)
         values
           (seq_notifications.nextval, 'OVERDUE', :title, :message, 'return.html', :borrowId, 0, sysdate)`,
        {
          title: `Overdue Loan: ${row.BOOK_TITLE}`,
          message: `Loan #${row.BORROW_ID} by ${row.MEMBER_NAME} is ${row.LATE_DAYS} day(s) overdue.`,
          borrowId: row.BORROW_ID,
        }
      );
    }

    // 2. Check Books Due Today
    const dueTodayResult = await connection.execute(
      `select br.borrow_id, m.full_name member_name, b.title book_title, br.due_date
       from BORROW_RECORDS br
       join MEMBERS m on br.member_id = m.member_id
       join BOOK_ITEMS bi on br.item_id = bi.item_id
       join BOOKS b on bi.book_id = b.book_id
       where br.status in ('Borrowed', 'Overdue')
         and trunc(br.due_date) = trunc(sysdate)
         and not exists (
           select 1 from NOTIFICATIONS n
           where n.notification_type = 'DUE_TODAY'
             and n.related_id = br.borrow_id
             and trunc(n.created_at) = trunc(sysdate)
         )
       fetch first 10 rows only`,
      [],
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );

    for (const row of dueTodayResult.rows) {
      await connection.execute(
        `insert into NOTIFICATIONS
           (notification_id, notification_type, title, message, link_url, related_id, is_read, created_at)
         values
           (seq_notifications.nextval, 'DUE_TODAY', :title, :message, 'return.html', :borrowId, 0, sysdate)`,
        {
          title: `Book Due Today: ${row.BOOK_TITLE}`,
          message: `Loan #${row.BORROW_ID} borrowed by ${row.MEMBER_NAME} is due for return today.`,
          borrowId: row.BORROW_ID,
        }
      );
    }

    // 3. Check Low Book Stock
    const lowStockResult = await connection.execute(
      `select book_id, title, available_qty, total_qty
       from BOOKS
       where available_qty <= :threshold
         and status = 'Available'
         and not exists (
           select 1 from NOTIFICATIONS n
           where n.notification_type = 'LOW_STOCK'
             and n.related_id = book_id
             and n.created_at >= sysdate - 1
         )
       fetch first 5 rows only`,
      { threshold: lowStockThreshold },
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );

    for (const row of lowStockResult.rows) {
      await connection.execute(
        `insert into NOTIFICATIONS
           (notification_id, notification_type, title, message, link_url, related_id, is_read, created_at)
         values
           (seq_notifications.nextval, 'LOW_STOCK', :title, :message, 'books.html', :bookId, 0, sysdate)`,
        {
          title: `Low Stock Alert: ${row.TITLE}`,
          message: `Only ${row.AVAILABLE_QTY} cop${Number(row.AVAILABLE_QTY) === 1 ? 'y' : 'ies'} left available (out of ${row.TOTAL_QTY} total copies).`,
          bookId: row.BOOK_ID,
        }
      );
    }

    // 4. Check Pending Reservations without unread notifications
    const pendingResResult = await connection.execute(
      `select r.reservation_id, m.full_name member_name, b.title book_title
       from RESERVATIONS r
       join MEMBERS m on r.member_id = m.member_id
       join BOOKS b on r.book_id = b.book_id
       where r.status = 'Pending'
         and not exists (
           select 1 from NOTIFICATIONS n
           where n.notification_type = 'NEW_RESERVATION'
             and n.related_id = r.reservation_id
         )
       fetch first 5 rows only`,
      [],
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );

    for (const row of pendingResResult.rows) {
      await connection.execute(
        `insert into NOTIFICATIONS
           (notification_id, notification_type, title, message, link_url, related_id, is_read, created_at)
         values
           (seq_notifications.nextval, 'NEW_RESERVATION', :title, :message, 'reservations.html', :resId, 0, sysdate)`,
        {
          title: `Pending Reservation: ${row.BOOK_TITLE}`,
          message: `Reservation #${row.RESERVATION_ID} requested by ${row.MEMBER_NAME} is awaiting approval.`,
          resId: row.RESERVATION_ID,
        }
      );
    }

    // 5. Check Expiring Reservations (expiring within 24 hours)
    const expiringReservations = await connection.execute(
      `select r.reservation_id, m.full_name member_name, b.title book_title, r.expiration_date
       from RESERVATIONS r
       join MEMBERS m on r.member_id = m.member_id
       join BOOKS b on r.book_id = b.book_id
       where r.status = 'Approved'
         and r.expiration_date >= sysdate
         and r.expiration_date <= sysdate + 1
         and not exists (
           select 1 from NOTIFICATIONS n
           where n.notification_type = 'RESERVATION_EXPIRING'
             and n.related_id = r.reservation_id
         )
       fetch first 5 rows only`,
      [],
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );

    for (const row of expiringReservations.rows) {
      await connection.execute(
        `insert into NOTIFICATIONS
           (notification_id, notification_type, title, message, link_url, related_id, is_read, created_at)
         values
           (seq_notifications.nextval, 'RESERVATION_EXPIRING', :title, :message, 'reservations.html', :resId, 0, sysdate)`,
        {
          title: `Reservation Expiring Soon: ${row.BOOK_TITLE}`,
          message: `Reservation #${row.RESERVATION_ID} for ${row.MEMBER_NAME} will expire within 24 hours.`,
          resId: row.RESERVATION_ID,
        }
      );
    }

    // 6. Auto-expire old reservations via package procedure
    try {
      await connection.execute(`begin PKG_LIBRARY_SYSTEM.P_EXPIRE_RESERVATIONS; end;`);
    } catch (e) {
      console.warn('Expire reservations procedure notice:', e.message);
    }

    await connection.commit();
  } catch (err) {
    console.error('Notification sync error:', err.message);
  } finally {
    if (connection) {
      try { await connection.close(); } catch (e) {}
    }
  }
}

module.exports = { syncAutomatedNotifications };

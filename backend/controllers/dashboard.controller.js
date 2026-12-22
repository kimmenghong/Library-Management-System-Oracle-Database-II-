const db = require('../db');
const oracledb = require('oracledb');
const { addLocalCovers } = require('../utils/bookCovers');

exports.getSummary = async (req, res) => {
  let connection;
  try {
    const isAdmin = String(req.user?.role || '').trim().toLowerCase() === 'admin';
    const canViewFinancials = isAdmin
      || Number(req.userPermissions?.MANAGE_PAYMENTS) === 1;
    const canViewReservations = isAdmin
      || Number(req.userPermissions?.VIEW_RESERVATIONS) === 1;
    const columns = [
      'total_books', 'total_available_books', 'total_borrowed_books', 'total_returned_books',
      'total_members', 'overdue_books',
    ];
    if (canViewReservations) {
      columns.push('pending_reservations', 'approved_reservations', 'completed_reservations', 'total_reservations');
    }
    if (canViewFinancials) {
      columns.push('unpaid_fines', 'unpaid_fine_amount', 'paid_fine_amount', 'total_fine_amount');
    }

    connection = await db.getConnection();
    const result = await connection.execute(
      `select ${columns.join(', ')} from VW_DASHBOARD_SUMMARY`,
      [],
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    const row = result.rows[0] || {};

    res.json({
      ...row,
      total_books: Number(row.TOTAL_BOOKS || 0),
      available_copies: Number(row.TOTAL_AVAILABLE_BOOKS || 0),
      borrowed_books: Number(row.TOTAL_BORROWED_BOOKS || 0),
      returned_books: Number(row.TOTAL_RETURNED_BOOKS || 0),
      total_members: Number(row.TOTAL_MEMBERS || 0),
      overdue_books: Number(row.OVERDUE_BOOKS || 0),
      ...(canViewReservations ? { pending_reservations: Number(row.PENDING_RESERVATIONS || 0) } : {}),
      ...(canViewFinancials ? { unpaid_fines: Number(row.UNPAID_FINES || 0) } : {}),
    });
  } catch (err) {
    console.error('Error fetching dashboard summary:', err);
    res.status(500).json({ message: 'Failed to load dashboard summary' });
  } finally {
    if (connection) {
      try { await connection.close(); } catch (e) {}
    }
  }
};

function staffHasPermission(req, permission) {
  return String(req.user?.role || '').trim().toLowerCase() === 'admin'
    || Number(req.userPermissions?.[permission]) === 1;
}

exports.getStaffOperations = async (req, res) => {
  let connection;
  try {
    connection = await db.getConnection();
    const summaryResult = await connection.execute(
      `select
         (select count(*) from BOOK_ITEMS where item_status = 'Available') as available_copies,
         (select count(*) from BORROW_RECORDS where status in ('Borrowed', 'Overdue')) as currently_borrowed,
         (select count(*) from BORROW_RECORDS
          where status in ('Borrowed', 'Overdue') and trunc(due_date) < trunc(sysdate)) as overdue_books,
         (select count(*) from BORROW_RECORDS
          where borrow_date >= trunc(sysdate) and borrow_date < trunc(sysdate) + 1) as borrowed_today,
         (select count(*) from RETURN_RECORDS
          where return_date >= trunc(sysdate) and return_date < trunc(sysdate) + 1) as returned_today,
         (select count(*) from RESERVATIONS where status = 'Pending') as pending_reservations
       from dual`,
      [],
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    const summary = summaryResult.rows[0] || {};
    if (!staffHasPermission(req, 'VIEW_RESERVATIONS')) {
      summary.PENDING_RESERVATIONS = null;
    }

    const result = {
      summary,
      due_today: [],
      overdue_books: [],
      pending_reservations: [],
      recent_borrows: [],
      recent_returns: [],
    };

    if (staffHasPermission(req, 'RETURN_BOOK')) {
      const dueToday = await connection.execute(
        `select br.borrow_id, m.member_code, m.full_name as member_name,
                b.title as book_title, bi.item_barcode, br.due_date
         from BORROW_RECORDS br
         join MEMBERS m on m.member_id = br.member_id
         join BOOK_ITEMS bi on bi.item_id = br.item_id
         join BOOKS b on b.book_id = bi.book_id
         where br.status in ('Borrowed', 'Overdue')
           and trunc(br.due_date) = trunc(sysdate)
         order by br.due_date, br.borrow_id
         fetch first 5 rows only`,
        [],
        { outFormat: oracledb.OUT_FORMAT_OBJECT }
      );
      const overdue = await connection.execute(
        `select br.borrow_id, m.member_code, m.full_name as member_name,
                b.title as book_title, bi.item_barcode, br.due_date,
                trunc(sysdate) - trunc(br.due_date) as overdue_days
         from BORROW_RECORDS br
         join MEMBERS m on m.member_id = br.member_id
         join BOOK_ITEMS bi on bi.item_id = br.item_id
         join BOOKS b on b.book_id = bi.book_id
         where br.status in ('Borrowed', 'Overdue')
           and trunc(br.due_date) < trunc(sysdate)
         order by br.due_date, br.borrow_id
         fetch first 5 rows only`,
        [],
        { outFormat: oracledb.OUT_FORMAT_OBJECT }
      );
      result.due_today = dueToday.rows;
      result.overdue_books = overdue.rows;

      const returns = await connection.execute(
        `select return_id, borrow_id, member_code, member_name, title as book_title,
                item_barcode, return_date, condition_status
         from VW_RECENT_RETURN_ACTIVITY
         order by return_date desc, return_id desc
         fetch first 5 rows only`,
        [],
        { outFormat: oracledb.OUT_FORMAT_OBJECT }
      );
      result.recent_returns = returns.rows;
    }

    if (staffHasPermission(req, 'BORROW_BOOK')) {
      const borrows = await connection.execute(
        `select borrow_id, member_code, member_name, title as book_title,
                item_barcode, borrow_date, due_date, status
         from VW_RECENT_BORROW_ACTIVITY
         order by borrow_date desc, borrow_id desc
         fetch first 5 rows only`,
        [],
        { outFormat: oracledb.OUT_FORMAT_OBJECT }
      );
      result.recent_borrows = borrows.rows;
    }

    if (staffHasPermission(req, 'VIEW_RESERVATIONS')) {
      const reservations = await connection.execute(
        `select reservation_id, member_code, member_name, book_title,
                reservation_date, expiration_date, status
         from VW_RESERVATIONS
         where status = 'Pending'
         order by reservation_date, reservation_id
         fetch first 5 rows only`,
        [],
        { outFormat: oracledb.OUT_FORMAT_OBJECT }
      );
      result.pending_reservations = reservations.rows;
    }

    res.json(result);
  } catch (err) {
    console.error('Error fetching staff dashboard operations:', err);
    res.status(500).json({ message: 'Failed to load staff operations dashboard' });
  } finally {
    if (connection) {
      try { await connection.close(); } catch (e) {}
    }
  }
};

exports.getMonthlyBorrow = async (req, res) => {
  let connection;
  try {
    connection = await db.getConnection();
    const result = await connection.execute(
      `with month_range as (
         select add_months(trunc(sysdate, 'MM'), 1 - level) month_start
         from dual
         connect by level <= 6
       ),
       borrow_counts as (
         select trunc(borrow_date, 'MM') month_start, count(*) total_borrowed
         from BORROW_RECORDS
         where borrow_date >= add_months(trunc(sysdate, 'MM'), -5)
         group by trunc(borrow_date, 'MM')
       ),
       return_counts as (
         select trunc(return_date, 'MM') month_start, count(*) total_returned
         from RETURN_RECORDS
         where return_date >= add_months(trunc(sysdate, 'MM'), -5)
         group by trunc(return_date, 'MM')
       )
       select to_char(m.month_start, 'YYYY-MM') month_label,
              nvl(b.total_borrowed, 0) total_borrowed,
              nvl(r.total_returned, 0) total_returned
       from month_range m
       left join borrow_counts b on b.month_start = m.month_start
       left join return_counts r on r.month_start = m.month_start
       order by m.month_start`,
      [],
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    res.json(result.rows);
  } catch (err) {
    console.error('Error fetching monthly borrow trends:', err);
    res.status(500).json({ message: 'Failed to load monthly borrow chart' });
  } finally {
    if (connection) {
      try { await connection.close(); } catch (e) {}
    }
  }
};

exports.getCategoryChart = async (req, res) => {
  let connection;
  try {
    connection = await db.getConnection();
    const result = await connection.execute(
      `select category_name, total_books, total_items, available_items
       from VW_BOOK_CATEGORY_REPORT
       order by total_books desc, category_name`,
      [],
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    res.json(result.rows);
  } catch (err) {
    console.error('Error fetching category chart:', err);
    res.status(500).json({ message: 'Failed to load category chart' });
  } finally {
    if (connection) {
      try { await connection.close(); } catch (e) {}
    }
  }
};

exports.getTopBooks = async (req, res) => {
  let connection;
  try {
    connection = await db.getConnection();
    const result = await connection.execute(
      `select v.book_id, v.title, v.author_name, v.category_name,
              v.available_qty, v.total_qty,
              (select image_url
               from (select bi.image_url
                     from BOOK_IMAGES bi
                     where bi.book_id = v.book_id
                     order by bi.image_id desc)
               where rownum = 1) as image_url,
              v.borrow_count
       from VW_TOP_BORROWED_BOOKS v
       order by borrow_count desc, title asc
       fetch first 5 rows only`,
      [],
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    res.json(addLocalCovers(result.rows));
  } catch (err) {
    console.error('Error fetching top books:', err);
    res.status(500).json({ message: 'Failed to load top books' });
  } finally {
    if (connection) {
      try { await connection.close(); } catch (e) {}
    }
  }
};

exports.getRecentTransactions = async (req, res) => {
  let connection;
  try {
    connection = await db.getConnection();
    const result = await connection.execute(
      `select * from (
         select 'BORROW' as tx_type,
                br.borrow_id as tx_id,
                m.full_name as member_name,
                b.title as book_title,
                bc.item_barcode as barcode,
                br.status as tx_status,
                br.borrow_date as tx_date,
                'Due: ' || to_char(br.due_date, 'YYYY-MM-DD') as details
         from BORROW_RECORDS br
         join MEMBERS m on br.member_id = m.member_id
         join BOOK_ITEMS bc on br.item_id = bc.item_id
         join BOOKS b on bc.book_id = b.book_id
         union all
         select 'RETURN' as tx_type,
                rr.return_id as tx_id,
                m.full_name as member_name,
                b.title as book_title,
                bc.item_barcode as barcode,
                rr.condition_status as tx_status,
                rr.return_date as tx_date,
                nvl(rr.note, 'Returned in ' || rr.condition_status || ' condition') as details
         from RETURN_RECORDS rr
         join BORROW_RECORDS br on rr.borrow_id = br.borrow_id
         join MEMBERS m on br.member_id = m.member_id
         join BOOK_ITEMS bc on br.item_id = bc.item_id
         join BOOKS b on bc.book_id = b.book_id
         union all
         select 'RESERVATION' as tx_type,
                r.reservation_id as tx_id,
                m.full_name as member_name,
                b.title as book_title,
                nvl(bi.item_barcode, '-') as barcode,
                r.status as tx_status,
                r.reservation_date as tx_date,
                'Expires: ' || to_char(r.expiration_date, 'YYYY-MM-DD') as details
         from RESERVATIONS r
         join MEMBERS m on r.member_id = m.member_id
         join BOOKS b on r.book_id = b.book_id
         left join BOOK_ITEMS bi on r.item_id = bi.item_id
         union all
         select 'PAYMENT' as tx_type,
                f.fine_id as tx_id,
                m.full_name as member_name,
                b.title as book_title,
                '-' as barcode,
                f.fine_status as tx_status,
                nvl(f.paid_at, f.created_at) as tx_date,
                'Amount: $' || to_char(f.fine_amount, 'FM9990.00') || ' (' || nvl(f.payment_method, 'Cash') || ')' as details
         from FINES f
         join BORROW_RECORDS br on f.borrow_id = br.borrow_id
         join MEMBERS m on br.member_id = m.member_id
         join BOOK_ITEMS bc on br.item_id = bc.item_id
         join BOOKS b on bc.book_id = b.book_id
         where f.fine_status = 'Paid'
       )
       order by tx_date desc
       fetch first 10 rows only`,
      [],
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    res.json(result.rows);
  } catch (err) {
    console.error('Error fetching recent transactions:', err);
    res.status(500).json({ message: 'Failed to load recent transactions' });
  } finally {
    if (connection) {
      try { await connection.close(); } catch (e) {}
    }
  }
};

exports.getRecentBorrow = async (req, res) => {
  let connection;
  try {
    connection = await db.getConnection();
    const result = await connection.execute(
      `select borrow_id, member_name, title, item_barcode, borrow_date, due_date, status
       from VW_RECENT_BORROW_ACTIVITY
       order by borrow_date desc fetch first 10 rows only`,
      [],
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Failed to load recent borrow list' });
  } finally {
    if (connection) {
      try { await connection.close(); } catch (e) {}
    }
  }
};

exports.getRecentReturns = async (req, res) => {
  let connection;
  try {
    connection = await db.getConnection();
    const canViewFinancials = staffHasPermission(req, 'MANAGE_PAYMENTS');
    const fineProjection = canViewFinancials
      ? 'nvl(f.fine_amount, 0) as fine_amount, f.fine_status'
      : 'cast(null as number) as fine_amount, cast(null as varchar2(20)) as fine_status';
    const fineJoin = canViewFinancials ? 'left join FINES f on f.borrow_id = rr.borrow_id' : '';
    const result = await connection.execute(
      `select rr.return_id,
              rr.borrow_id,
              rr.member_name,
              rr.title,
              rr.item_barcode,
              rr.return_date,
              rr.condition_status,
              rr.note,
              ${fineProjection}
       from VW_RECENT_RETURN_ACTIVITY rr
       ${fineJoin}
       order by rr.return_date desc fetch first 10 rows only`,
      [],
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Failed to load recent returns' });
  } finally {
    if (connection) {
      try { await connection.close(); } catch (e) {}
    }
  }
};

exports.getRecentBarcodeLogs = async (req, res) => {
  let connection;
  try {
    connection = await db.getConnection();
    const result = await connection.execute(
      `select log_id, barcode_value, action_type, action_date, note
       from BARCODE_LOGS
       order by action_date desc fetch first 10 rows only`,
      [],
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Failed to load barcode activity' });
  } finally {
    if (connection) {
      try { await connection.close(); } catch (e) {}
    }
  }
};

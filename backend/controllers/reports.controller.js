const db = require('../db');
const oracledb = require('oracledb');
const { createPdfReport } = require('../utils/pdfReport');
const { createLibraryPdfReport } = require('../utils/libraryPdfReport');
const { getLibrarySettings } = require('../utils/librarySettings');

async function executeQuery(query, binds = {}) {
  const connection = await db.getConnection();
  try {
    return await connection.execute(query, binds, { outFormat: oracledb.OUT_FORMAT_OBJECT });
  } finally {
    if (connection) {
      try { await connection.close(); } catch (e) {}
    }
  }
}

async function executeRows(query, binds = {}) {
  const result = await executeQuery(query, binds);
  return result.rows;
}

const REPORT_DEFINITIONS = {
  'category-report': {
    title: 'Category Count Report',
    fileName: 'category-count-report',
    getQuery: () => ({
      sql: `select c.category_id,
                   c.category_name,
                   nvl(c.description, '') as description,
                   count(distinct b.book_id) as total_book_titles,
                   count(bc.item_id) as total_physical_copies,
                   sum(case when bc.item_status = 'Available' then 1 else 0 end) as available_copies,
                   sum(case when bc.item_status = 'Borrowed' then 1 else 0 end) as borrowed_copies
            from CATEGORIES c
            left join BOOKS b on b.category_id = c.category_id
            left join BOOK_ITEMS bc on bc.book_id = b.book_id
            group by c.category_id, c.category_name, c.description
            order by c.category_name, c.category_id`, binds: {},
    }),
    getSummary: async rows => ({
      'Total categories': rows.length,
      'Total book titles': rows.reduce((sum, row) => sum + Number(row.TOTAL_BOOK_TITLES || 0), 0),
      'Total physical copies': rows.reduce((sum, row) => sum + Number(row.TOTAL_PHYSICAL_COPIES || 0), 0),
      'Available copies': rows.reduce((sum, row) => sum + Number(row.AVAILABLE_COPIES || 0), 0),
      'Borrowed copies': rows.reduce((sum, row) => sum + Number(row.BORROWED_COPIES || 0), 0),
    }),
    columns: [
      { key: 'CATEGORY_ID', label: 'Category ID', width: 0.9 },
      { key: 'CATEGORY_NAME', label: 'Category Name', width: 1.5 },
      { key: 'DESCRIPTION', label: 'Description', width: 3.6 },
      { key: 'TOTAL_BOOK_TITLES', label: 'Book Titles', width: 1.0 },
      { key: 'TOTAL_PHYSICAL_COPIES', label: 'Physical Copies', width: 1.1 },
      { key: 'AVAILABLE_COPIES', label: 'Available', width: 0.9 },
      { key: 'BORROWED_COPIES', label: 'Borrowed', width: 0.9 },
    ],
  },
  'inventory-report': {
    title: 'Complete Book Inventory Report',
    fileName: 'complete-book-inventory-report',
    getQuery: () => ({
      sql: `select b.book_id,
                   b.title,
                   a.author_name,
                   c.category_name,
                   b.isbn,
                   nvl(b.publisher, '') as publisher,
                   b.publish_year,
                   count(bc.item_id) as total_copies,
                   sum(case when bc.item_status = 'Available' then 1 else 0 end) as available_copies,
                   sum(case when bc.item_status = 'Borrowed' then 1 else 0 end) as borrowed_copies,
                   nvl(b.shelf_location, max(bc.shelf_location)) as shelf_location
            from BOOKS b
            left join AUTHORS a on a.author_id = b.author_id
            left join CATEGORIES c on c.category_id = b.category_id
            left join BOOK_ITEMS bc on bc.book_id = b.book_id
            group by b.book_id, b.title, a.author_name, c.category_name, b.isbn,
                     b.publisher, b.publish_year, b.shelf_location
            order by b.title, b.book_id`, binds: {},
    }),
    getSummary: async rows => {
      const result = await executeRows(`select (select count(*) from CATEGORIES) as category_count,
                                               (select count(*) from AUTHORS) as author_count from dual`);
      return {
        'Total book titles': rows.length,
        'Total physical copies': rows.reduce((sum, row) => sum + Number(row.TOTAL_COPIES || 0), 0),
        'Available copies': rows.reduce((sum, row) => sum + Number(row.AVAILABLE_COPIES || 0), 0),
        'Borrowed copies': rows.reduce((sum, row) => sum + Number(row.BORROWED_COPIES || 0), 0),
        'Number of categories': Number(result[0]?.CATEGORY_COUNT || 0),
        'Number of authors': Number(result[0]?.AUTHOR_COUNT || 0),
      };
    },
    columns: [
      { key: 'BOOK_ID', label: 'Book ID', width: 0.65 },
      { key: 'TITLE', label: 'Book Title', width: 4.3 },
      { key: 'AUTHOR_NAME', label: 'Author', width: 1.7 },
      { key: 'CATEGORY_NAME', label: 'Category', width: 1.5 },
      { key: 'ISBN', label: 'ISBN', width: 1.5 },
      { key: 'PUBLISHER', label: 'Publisher', width: 2.5 },
      { key: 'PUBLISH_YEAR', label: 'Year', width: 0.7 },
      { key: 'TOTAL_COPIES', label: 'Total', width: 0.7 },
      { key: 'AVAILABLE_COPIES', label: 'Available', width: 0.9 },
      { key: 'BORROWED_COPIES', label: 'Borrowed', width: 0.8 },
      { key: 'SHELF_LOCATION', label: 'Shelf Location', width: 1.5 },
    ],
  },
  'book-stock': {
    title: 'Book Stock Report',
    fileName: 'book-stock-report',
    getQuery: (filters = {}) => {
      const where = [];
      const binds = {};
      if (filters.categoryId) {
        where.push('category_id = :categoryId');
        binds.categoryId = Number(filters.categoryId);
      }
      if (filters.status && filters.status !== 'ALL') {
        where.push('status = :status');
        binds.status = filters.status;
      }
      const whereSql = where.length ? `where ${where.join(' and ')}` : '';
      return {
        sql: `select book_id, isbn, title, author_name, category_name, total_qty, available_qty, status
              from VW_BOOK_LIST ${whereSql} order by title`,
        binds,
      };
    },
    columns: [
      { key: 'BOOK_ID', label: 'ID', width: 0.6 },
      { key: 'ISBN', label: 'ISBN', width: 1.1 },
      { key: 'TITLE', label: 'Book Title', width: 2.2 },
      { key: 'AUTHOR_NAME', label: 'Author', width: 1.4 },
      { key: 'CATEGORY_NAME', label: 'Category', width: 1.2 },
      { key: 'TOTAL_QTY', label: 'Total', width: 0.6 },
      { key: 'AVAILABLE_QTY', label: 'Available', width: 0.8 },
      { key: 'STATUS', label: 'Status', width: 0.8 },
    ],
  },

  members: {
    title: 'Member Directory & Registration Report',
    fileName: 'member-report',
    getQuery: (filters = {}) => {
      const where = [];
      const binds = {};
      if (filters.status && filters.status !== 'ALL') {
        where.push('status = :status');
        binds.status = filters.status;
      }
      if (filters.startDate) {
        where.push("trunc(created_at) >= to_date(:startDate, 'YYYY-MM-DD')");
        binds.startDate = filters.startDate;
      }
      if (filters.endDate) {
        where.push("trunc(created_at) <= to_date(:endDate, 'YYYY-MM-DD')");
        binds.endDate = filters.endDate;
      }
      const whereSql = where.length ? `where ${where.join(' and ')}` : '';
      return {
        sql: `select member_id, member_code, full_name, gender, phone, email, status, to_char(created_at, 'YYYY-MM-DD') as join_date
              from MEMBERS ${whereSql} order by member_id`,
        binds,
      };
    },
    columns: [
      { key: 'MEMBER_ID', label: 'ID', width: 0.6 },
      { key: 'MEMBER_CODE', label: 'Code', width: 1.0 },
      { key: 'FULL_NAME', label: 'Member Name', width: 1.8 },
      { key: 'GENDER', label: 'Gender', width: 0.8 },
      { key: 'PHONE', label: 'Phone', width: 1.1 },
      { key: 'EMAIL', label: 'Email', width: 1.8 },
      { key: 'STATUS', label: 'Status', width: 0.8 },
      { key: 'JOIN_DATE', label: 'Join Date', width: 1.0 },
    ],
  },

  borrowing: {
    title: 'Book Borrowing Circulation Report',
    fileName: 'borrowing-report',
    getQuery: (filters = {}) => {
      const where = [];
      const binds = {};
      if (filters.status && filters.status !== 'ALL') {
        where.push('br.status = :status');
        binds.status = filters.status;
      }
      if (filters.startDate) {
        where.push("trunc(br.borrow_date) >= to_date(:startDate, 'YYYY-MM-DD')");
        binds.startDate = filters.startDate;
      }
      if (filters.endDate) {
        where.push("trunc(br.borrow_date) <= to_date(:endDate, 'YYYY-MM-DD')");
        binds.endDate = filters.endDate;
      }
      const whereSql = where.length ? `where ${where.join(' and ')}` : '';
      return {
        sql: `select br.borrow_id,
                     m.member_code,
                     m.full_name as member_name,
                     b.title as book_title,
                     bc.item_barcode,
                     to_char(br.borrow_date, 'YYYY-MM-DD') as borrow_date,
                     to_char(br.due_date, 'YYYY-MM-DD') as due_date,
                     case when br.status = 'Borrowed' and sysdate > br.due_date then 'Overdue' else br.status end as status
              from BORROW_RECORDS br
              join MEMBERS m on br.member_id = m.member_id
              join BOOK_ITEMS bc on br.item_id = bc.item_id
              join BOOKS b on bc.book_id = b.book_id
              ${whereSql}
              order by br.borrow_date desc`,
        binds,
      };
    },
    columns: [
      { key: 'BORROW_ID', label: 'Borrow ID', width: 0.8 },
      { key: 'MEMBER_CODE', label: 'Code', width: 0.9 },
      { key: 'MEMBER_NAME', label: 'Member', width: 1.6 },
      { key: 'BOOK_TITLE', label: 'Book Title', width: 2.2 },
      { key: 'ITEM_BARCODE', label: 'Barcode', width: 0.9 },
      { key: 'BORROW_DATE', label: 'Borrowed', width: 1.0 },
      { key: 'DUE_DATE', label: 'Due Date', width: 1.0 },
      { key: 'STATUS', label: 'Status', width: 0.8 },
    ],
  },

  returns: {
    title: 'Book Return & Condition Report',
    fileName: 'returns-report',
    getQuery: (filters = {}) => {
      const where = [];
      const binds = {};
      if (filters.startDate) {
        where.push("trunc(rr.return_date) >= to_date(:startDate, 'YYYY-MM-DD')");
        binds.startDate = filters.startDate;
      }
      if (filters.endDate) {
        where.push("trunc(rr.return_date) <= to_date(:endDate, 'YYYY-MM-DD')");
        binds.endDate = filters.endDate;
      }
      const whereSql = where.length ? `where ${where.join(' and ')}` : '';
      return {
        sql: `select rr.return_id,
                     rr.borrow_id,
                     m.full_name as member_name,
                     b.title as book_title,
                     bc.item_barcode,
                     to_char(rr.return_date, 'YYYY-MM-DD') as return_date,
                     rr.condition_status,
                     nvl(f.fine_amount, 0) as fine_amount
              from RETURN_RECORDS rr
              join BORROW_RECORDS br on rr.borrow_id = br.borrow_id
              join MEMBERS m on br.member_id = m.member_id
              join BOOK_ITEMS bc on br.item_id = bc.item_id
              join BOOKS b on bc.book_id = b.book_id
              left join FINES f on f.borrow_id = br.borrow_id
              ${whereSql}
              order by rr.return_date desc`,
        binds,
      };
    },
    columns: [
      { key: 'RETURN_ID', label: 'Return ID', width: 0.8 },
      { key: 'BORROW_ID', label: 'Borrow ID', width: 0.8 },
      { key: 'MEMBER_NAME', label: 'Member', width: 1.6 },
      { key: 'BOOK_TITLE', label: 'Book Title', width: 2.2 },
      { key: 'ITEM_BARCODE', label: 'Barcode', width: 1.0 },
      { key: 'RETURN_DATE', label: 'Returned', width: 1.0 },
      { key: 'CONDITION_STATUS', label: 'Condition', width: 1.0 },
      { key: 'FINE_AMOUNT', label: 'Fine ($)', width: 0.8 },
    ],
  },

  overdue: {
    title: 'Overdue Books & Late Return Report',
    fileName: 'overdue-books-report',
    getQuery: () => {
      return {
        sql: `select br.borrow_id,
                     m.member_code,
                     m.full_name as member_name,
                     m.phone as member_phone,
                     bc.item_barcode,
                     b.title as book_title,
                     to_char(br.due_date, 'YYYY-MM-DD') as due_date,
                     trunc(sysdate - br.due_date) as late_days
              from BORROW_RECORDS br
              join MEMBERS m on br.member_id = m.member_id
              join BOOK_ITEMS bc on br.item_id = bc.item_id
              join BOOKS b on bc.book_id = b.book_id
              where br.status in ('Borrowed', 'Overdue')
                and sysdate > br.due_date
              order by late_days desc`,
        binds: {},
      };
    },
    columns: [
      { key: 'BORROW_ID', label: 'Loan ID', width: 0.8 },
      { key: 'MEMBER_CODE', label: 'Code', width: 0.9 },
      { key: 'MEMBER_NAME', label: 'Member', width: 1.6 },
      { key: 'MEMBER_PHONE', label: 'Phone', width: 1.1 },
      { key: 'ITEM_BARCODE', label: 'Barcode', width: 1.0 },
      { key: 'BOOK_TITLE', label: 'Book Title', width: 2.2 },
      { key: 'DUE_DATE', label: 'Due Date', width: 1.0 },
      { key: 'LATE_DAYS', label: 'Late (Days)', width: 0.9 },
    ],
  },

  'unpaid-fines': {
    title: 'Outstanding Unpaid Fines Report',
    fileName: 'unpaid-fines-report',
    getQuery: () => {
      return {
        sql: `select f.fine_id,
                     br.borrow_id,
                     m.member_code,
                     m.full_name as member_name,
                     m.phone as member_phone,
                     b.title as book_title,
                     f.fine_amount,
                     f.fine_status,
                     to_char(f.created_at, 'YYYY-MM-DD') as assessed_date
              from FINES f
              join BORROW_RECORDS br on f.borrow_id = br.borrow_id
              join MEMBERS m on br.member_id = m.member_id
              join BOOK_ITEMS bc on br.item_id = bc.item_id
              join BOOKS b on bc.book_id = b.book_id
              where f.fine_status = 'Unpaid'
              order by f.created_at desc`,
        binds: {},
      };
    },
    columns: [
      { key: 'FINE_ID', label: 'Fine ID', width: 0.8 },
      { key: 'BORROW_ID', label: 'Loan ID', width: 0.8 },
      { key: 'MEMBER_NAME', label: 'Member', width: 1.6 },
      { key: 'MEMBER_PHONE', label: 'Phone', width: 1.1 },
      { key: 'BOOK_TITLE', label: 'Book Title', width: 2.2 },
      { key: 'FINE_AMOUNT', label: 'Amount ($)', width: 0.9 },
      { key: 'FINE_STATUS', label: 'Status', width: 0.8 },
      { key: 'ASSESSED_DATE', label: 'Assessed Date', width: 1.1 },
    ],
  },

  'payment-collection': {
    title: 'Fine Payment Collection & Revenue Report',
    fileName: 'payment-collection-report',
    getQuery: (filters = {}) => {
      const where = ["f.fine_status = 'Paid'"];
      const binds = {};
      if (filters.startDate) {
        where.push("trunc(nvl(f.paid_at, f.created_at)) >= to_date(:startDate, 'YYYY-MM-DD')");
        binds.startDate = filters.startDate;
      }
      if (filters.endDate) {
        where.push("trunc(nvl(f.paid_at, f.created_at)) <= to_date(:endDate, 'YYYY-MM-DD')");
        binds.endDate = filters.endDate;
      }
      return {
        sql: `select f.fine_id as payment_id,
                     m.full_name as member_name,
                     b.title as book_title,
                     f.fine_amount as amount,
                     nvl(f.payment_method, 'Cash') as payment_method,
                     to_char(nvl(f.paid_at, f.created_at), 'YYYY-MM-DD') as payment_date,
                     nvl(u.username, 'Admin') as processed_by
              from FINES f
              join BORROW_RECORDS br on f.borrow_id = br.borrow_id
              join MEMBERS m on br.member_id = m.member_id
              join BOOK_ITEMS bc on br.item_id = bc.item_id
              join BOOKS b on bc.book_id = b.book_id
              left join LOGIN_USERS u on f.paid_by = u.user_id
              where ${where.join(' and ')}
              order by nvl(f.paid_at, f.created_at) desc`,
        binds,
      };
    },
    columns: [
      { key: 'PAYMENT_ID', label: 'Receipt #', width: 0.8 },
      { key: 'MEMBER_NAME', label: 'Member Name', width: 1.8 },
      { key: 'BOOK_TITLE', label: 'Book Title', width: 2.2 },
      { key: 'AMOUNT', label: 'Collected ($)', width: 1.0 },
      { key: 'PAYMENT_METHOD', label: 'Method', width: 1.0 },
      { key: 'PAYMENT_DATE', label: 'Paid Date', width: 1.1 },
      { key: 'PROCESSED_BY', label: 'Staff Account', width: 1.1 },
    ],
  },

  reservations: {
    title: 'Book Reservation Requests & Fulfillment Report',
    fileName: 'reservations-report',
    getQuery: (filters = {}) => {
      const where = [];
      const binds = {};
      if (filters.status && filters.status !== 'ALL') {
        where.push('status = :status');
        binds.status = filters.status;
      }
      if (filters.startDate) {
        where.push("trunc(reservation_date) >= to_date(:startDate, 'YYYY-MM-DD')");
        binds.startDate = filters.startDate;
      }
      if (filters.endDate) {
        where.push("trunc(reservation_date) <= to_date(:endDate, 'YYYY-MM-DD')");
        binds.endDate = filters.endDate;
      }
      const whereSql = where.length ? `where ${where.join(' and ')}` : '';
      return {
        sql: `select reservation_id,
                     member_name,
                     book_title,
                     to_char(reservation_date, 'YYYY-MM-DD') as reservation_date,
                     to_char(expiration_date, 'YYYY-MM-DD') as expiration_date,
                     status,
                     nvl(notes, '-') as notes
              from VW_RESERVATIONS
              ${whereSql}
              order by reservation_id desc`,
        binds,
      };
    },
    columns: [
      { key: 'RESERVATION_ID', label: 'Res ID', width: 0.8 },
      { key: 'MEMBER_NAME', label: 'Member Name', width: 1.8 },
      { key: 'BOOK_TITLE', label: 'Book Title', width: 2.2 },
      { key: 'RESERVATION_DATE', label: 'Requested', width: 1.1 },
      { key: 'EXPIRATION_DATE', label: 'Expires', width: 1.1 },
      { key: 'STATUS', label: 'Status', width: 1.0 },
      { key: 'NOTES', label: 'Notes', width: 1.6 },
    ],
  },

  'monthly-activity': {
    title: 'Monthly Library Circulation & Activity Summary',
    fileName: 'monthly-activity-report',
    getQuery: () => {
      return {
        sql: `with month_range as (
                select to_char(add_months(trunc(sysdate, 'MM'), 1 - level), 'YYYY-MM') as month_label
                from dual
                connect by level <= 6
              ),
              borrows as (
                select to_char(borrow_date, 'YYYY-MM') as month_label, count(*) as total_borrowed
                from BORROW_RECORDS
                group by to_char(borrow_date, 'YYYY-MM')
              ),
              returns as (
                select to_char(return_date, 'YYYY-MM') as month_label, count(*) as total_returned
                from RETURN_RECORDS
                group by to_char(return_date, 'YYYY-MM')
              )
              select m.month_label,
                     nvl(b.total_borrowed, 0) as total_borrowed,
                     nvl(r.total_returned, 0) as total_returned
              from month_range m
              left join borrows b on m.month_label = b.month_label
              left join returns r on m.month_label = r.month_label
              order by m.month_label desc`,
        binds: {},
      };
    },
    columns: [
      { key: 'MONTH_LABEL', label: 'Month (YYYY-MM)', width: 2.0 },
      { key: 'TOTAL_BORROWED', label: 'Total Books Borrowed', width: 2.5 },
      { key: 'TOTAL_RETURNED', label: 'Total Books Returned', width: 2.5 },
    ],
  },
};

exports.getReportData = async (req, res) => {
  const reportType = String(req.params.type || '').toLowerCase();
  const definition = REPORT_DEFINITIONS[reportType];
  if (!definition) {
    return res.status(404).json({ message: `Report type "${reportType}" not found.` });
  }
  if (definition.adminOnly && String(req.user?.role || '').toLowerCase() !== 'admin') {
    return res.status(403).json({ message: 'Administrator access is required for this report.' });
  }

  try {
    const { sql, binds } = definition.getQuery(req.query);
    const rows = await executeRows(sql, binds);
    const summary = definition.getSummary ? await definition.getSummary(rows) : undefined;
    res.json({
      title: definition.title,
      total_records: rows.length,
      columns: definition.columns,
      data: rows,
      ...(summary ? { summary } : {}),
    });
  } catch (err) {
    console.error(`Error loading report ${reportType}:`, err);
    res.status(500).json({ message: 'Failed to load report data', error: err.message });
  }
};

exports.downloadPdfReport = async (req, res) => {
  const reportKey = String(req.params.type || '').toLowerCase();
  const definition = REPORT_DEFINITIONS[reportKey];
  if (!definition) {
    return res.status(404).json({ message: 'Report type not found' });
  }
  if (definition.adminOnly && String(req.user?.role || '').toLowerCase() !== 'admin') {
    return res.status(403).json({ message: 'Administrator access is required for this report.' });
  }

  try {
    const { sql, binds } = definition.getQuery(req.query);
    const rows = await executeRows(sql, binds);
    let pdfBuffer;
    if (definition.getSummary) {
      const summary = await definition.getSummary(rows);
      const connection = await db.getConnection();
      let libraryName = 'Advanced University Library';
      try {
        const settings = await getLibrarySettings(connection);
        libraryName = settings.LIBRARY_NAME?.text || libraryName;
      } finally {
        await connection.close();
      }
      pdfBuffer = createLibraryPdfReport({ libraryName, title: definition.title, columns: definition.columns, rows, summary });
    } else {
      pdfBuffer = createPdfReport({ title: definition.title, columns: definition.columns, rows });
    }

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${definition.fileName}.pdf"`);
    res.send(pdfBuffer);
  } catch (err) {
    console.error('Error generating PDF report:', err);
    res.status(500).json({ message: 'Failed to download PDF report', error: err.message });
  }
};

exports.exportCsvReport = async (req, res) => {
  const reportKey = String(req.params.type || '').toLowerCase();
  const definition = REPORT_DEFINITIONS[reportKey];
  if (!definition) {
    return res.status(404).json({ message: 'Report type not found' });
  }
  if (definition.adminOnly && String(req.user?.role || '').toLowerCase() !== 'admin') {
    return res.status(403).json({ message: 'Administrator access is required for this report.' });
  }

  try {
    const { sql, binds } = definition.getQuery(req.query);
    const rows = await executeRows(sql, binds);

    // Keep summary reports self-describing when opened in Excel or Numbers.
    const summary = definition.getSummary ? await definition.getSummary(rows) : null;
    const headers = definition.columns.map(c => `"${c.label.replace(/"/g, '""')}"`).join(',');
    const csvLines = [];
    if (summary) {
      const csvCell = value => `"${String(value ?? '').replace(/"/g, '""')}"`;
      csvLines.push(csvCell(definition.title));
      csvLines.push(`${csvCell('Total records')},${csvCell(rows.length)}`);
      Object.entries(summary).forEach(([label, value]) => csvLines.push(`${csvCell(label)},${csvCell(value)}`));
      csvLines.push('');
    }
    csvLines.push(headers);

    rows.forEach(row => {
      const line = definition.columns
        .map(c => {
          const val = row[c.key] !== null && row[c.key] !== undefined ? String(row[c.key]) : '';
          return `"${val.replace(/"/g, '""')}"`;
        })
        .join(',');
      csvLines.push(line);
    });

    const csvContent = '\uFEFF' + csvLines.join('\r\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${definition.fileName}.csv"`);
    res.send(csvContent);
  } catch (err) {
    console.error('Error exporting CSV report:', err);
    res.status(500).json({ message: 'Failed to export report' });
  }
};

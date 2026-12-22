const db = require('../db');
const oracledb = require('oracledb');
const { getLibrarySettings } = require('../utils/librarySettings');
const { logActivity } = require('../utils/activityLogger');
const { resolveLibrarianId } = require('../utils/librarianHelper');

function normalizeCopyBarcode(value = '') {
  const cleanValue = String(value || '').trim().toUpperCase();
  if (!cleanValue) return null;
  return cleanValue.replace(/^(COPY|BOOK)-/, '');
}

async function getMemberActiveBorrowCount(connection, memberId) {
  const result = await connection.execute(
    `select count(*) active_count
     from BORROW_RECORDS
     where member_id = :memberId
       and status in ('Borrowed', 'Overdue')`,
    { memberId },
    { outFormat: oracledb.OUT_FORMAT_OBJECT }
  );
  return Number(result.rows[0]?.ACTIVE_COUNT || 0);
}

/**
 * Preview loan details before borrowing.
 */
exports.previewBorrow = async (req, res) => {
  const barcode = normalizeCopyBarcode(req.query.barcode);
  const memberCode = String(req.query.member_code || '').trim();
  const memberId = Number(req.query.member_id) || null;

  let connection;
  try {
    connection = await db.getConnection();
    const settings = await getLibrarySettings(connection);
    const maxBorrowLimit = Number(settings.MAX_BORROW_LIMIT?.value || 3);
    const borrowDurationDays = Number(settings.BORROW_DURATION_DAYS?.value || 7);
    const finePerLateDay = Number(settings.FINE_PER_LATE_DAY?.value || 1);

    const response = {
      settings: { maxBorrowLimit, borrowDurationDays, finePerLateDay },
      member: null,
      book: null,
      due_date: new Date(Date.now() + borrowDurationDays * 86400000).toISOString(),
    };

    if (memberCode || memberId) {
      const memberRes = await connection.execute(
        `select member_id, member_code, full_name, status,
                (select count(*) from BORROW_RECORDS where member_id = MEMBERS.member_id and status in ('Borrowed', 'Overdue')) as active_borrows
         from MEMBERS
         where member_id = :memberId or lower(member_code) = lower(:memberCode)`,
        { memberId: memberId || 0, memberCode: memberCode || '' },
        { outFormat: oracledb.OUT_FORMAT_OBJECT }
      );
      if (memberRes.rows.length) {
        response.member = memberRes.rows[0];
      }
    }

    if (barcode) {
      const copyRes = await connection.execute(
        `select bc.item_id, bc.item_barcode, bc.item_status, nvl(bc.book_condition, 'Good') as book_condition,
                nvl(bc.shelf_location, b.shelf_location) as shelf_location,
                b.book_id, b.title, b.isbn, b.available_qty, b.total_qty,
                a.author_name, c.category_name,
                (select max(bi.image_url) keep (dense_rank last order by bi.image_id) from BOOK_IMAGES bi where bi.book_id = b.book_id) as image_url
         from BOOK_ITEMS bc
         join BOOKS b on bc.book_id = b.book_id
         join AUTHORS a on b.author_id = a.author_id
         join CATEGORIES c on b.category_id = c.category_id
         where upper(bc.item_barcode) = :barcode`,
        { barcode },
        { outFormat: oracledb.OUT_FORMAT_OBJECT }
      );
      if (copyRes.rows.length) {
        response.book = copyRes.rows[0];
      }
    }

    res.json(response);
  } catch (err) {
    res.status(500).json({ message: 'Borrow preview failed', error: err.message });
  } finally {
    if (connection) {
      try { await connection.close(); } catch (e) {}
    }
  }
};

exports.borrowBook = async (req, res) => {
  const { item_barcode, member_id } = req.body;
  const normalizedBarcode = normalizeCopyBarcode(item_barcode);
  const memberId = Number(member_id);

  let connection;
  try {
    connection = await db.getConnection();
    const settings = await getLibrarySettings(connection);
    const maxBorrowLimit = Number(settings.MAX_BORROW_LIMIT?.value || 3);
    const borrowDurationDays = Number(settings.BORROW_DURATION_DAYS?.value || 7);

    if (!normalizedBarcode || !memberId) {
      return res.status(400).json({ message: 'Barcode and Member ID are required.' });
    }

    // 1. Verify Member is Active
    const memberResult = await connection.execute(
      `select member_id, member_code, full_name, status from MEMBERS where member_id = :memberId for update`,
      { memberId },
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    if (!memberResult.rows.length) {
      return res.status(400).json({ message: 'Member not found.' });
    }
    const member = memberResult.rows[0];
    if (member.STATUS !== 'Active') {
      return res.status(400).json({ message: 'Member account is currently inactive and cannot borrow books.' });
    }

    const resolvedLibrarianId = await resolveLibrarianId(connection, req.user);

    // 2. Verify Member Borrowing Limit
    const activeCount = await getMemberActiveBorrowCount(connection, memberId);
    if (activeCount >= maxBorrowLimit) {
      const message = `Member "${member.FULL_NAME}" has already reached the maximum limit of ${maxBorrowLimit} borrowed books.`;
      return res.status(400).json({ message, error: message });
    }

    // 3. Verify Book Copy Availability
    const copyResult = await connection.execute(
      `select bc.item_id, bc.book_id, bc.item_status, b.title, b.available_qty
       from BOOK_ITEMS bc
       join BOOKS b on bc.book_id = b.book_id
       where upper(bc.item_barcode) = :copyBarcode`,
      { copyBarcode: normalizedBarcode },
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    const copy = copyResult.rows[0];
    if (!copy) {
      return res.status(400).json({ message: 'Book copy barcode not found in inventory.' });
    }

    if (copy.ITEM_STATUS === 'Reserved') {
      return res.status(400).json({
        message: 'This book copy is currently reserved for another member. Please fulfill or convert through Reservations.'
      });
    }

    if (copy.ITEM_STATUS !== 'Available') {
      return res.status(400).json({
        message: `Book copy is currently ${copy.ITEM_STATUS} and unavailable for borrowing.`
      });
    }

    if (Number(copy.AVAILABLE_QTY || 0) <= 0) {
      return res.status(400).json({ message: 'This book has no available copies in stock.' });
    }

    const lockedCopy = await connection.execute(
      `select item_status from BOOK_ITEMS where item_id = :itemId for update`,
      { itemId: copy.ITEM_ID },
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    if (!lockedCopy.rows.length || lockedCopy.rows[0].ITEM_STATUS !== 'Available') {
      return res.status(400).json({ message: 'This book copy is no longer available for borrowing.' });
    }

    // Prevent duplicate active borrowing of the same book title by the same member
    const duplicateBorrowRes = await connection.execute(
      `select count(*) as cnt
       from BORROW_RECORDS br
       join BOOK_ITEMS bi on br.item_id = bi.item_id
       where br.member_id = :memberId
         and bi.book_id = :bookId
         and br.status in ('Borrowed', 'Overdue')`,
      { memberId, bookId: copy.BOOK_ID },
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    if (Number(duplicateBorrowRes.rows[0]?.CNT || 0) > 0) {
      return res.status(400).json({
        message: `Member "${member.FULL_NAME}" already has an active loan for "${copy.TITLE}". Duplicate active borrowing is prevented.`
      });
    }

    // 4. Insert Borrow Record & Update Tables Safely
    const seqRes = await connection.execute(`select seq_borrow_records.nextval as id from dual`, [], { outFormat: oracledb.OUT_FORMAT_OBJECT });
    const borrowId = Number(seqRes.rows[0].ID);

    await connection.execute(
      `insert into BORROW_RECORDS
         (borrow_id, member_id, item_id, librarian_id, borrow_date, due_date, status)
       values
         (:borrowId, :memberId, :copyId, :resolvedLibrarianId, sysdate, sysdate + :borrowDurationDays, 'Borrowed')`,
      {
        borrowId,
        memberId,
        copyId: copy.ITEM_ID,
        resolvedLibrarianId,
        borrowDurationDays,
      }
    );

    const copyUpdateResult = await connection.execute(
      `update BOOK_ITEMS
       set item_status = 'Borrowed'
       where item_id = :copyId and item_status = 'Available'`,
      { copyId: copy.ITEM_ID }
    );
    if (!copyUpdateResult.rowsAffected) {
      await connection.rollback();
      return res.status(400).json({ message: 'Copy was just reserved or borrowed by another transaction.' });
    }

    const stockResult = await connection.execute(
      `update BOOKS
       set available_qty = available_qty - 1
       where book_id = :bookId and available_qty > 0`,
      { bookId: copy.BOOK_ID }
    );
    if (!stockResult.rowsAffected) {
      await connection.rollback();
      return res.status(400).json({ message: 'This book is currently out of stock.' });
    }

    await connection.execute(
      `begin PKG_LIBRARY_SYSTEM.P_LOG_BARCODE(:barcode, :action_type, :note); end;`,
      {
        barcode: normalizedBarcode,
        action_type: 'Borrow',
        note: `Borrowed for ${borrowDurationDays} day(s) from Borrow screen`,
      }
    );

    await connection.commit();

    await logActivity({
      userId: req.user?.user_id,
      username: req.user?.username,
      actionType: 'BORROW',
      targetEntity: 'Borrow',
      targetId: borrowId,
      details: `Loaned "${copy.TITLE}" (Barcode: ${normalizedBarcode}) to ${member.FULL_NAME} (Due in ${borrowDurationDays} days)`,
      ipAddress: req.ip,
    });

    const borrowDate = new Date();
    const dueDate = new Date(borrowDate.getTime() + borrowDurationDays * 86400000);

    res.status(201).json({
      message: `Borrow processed successfully. Due date is in ${borrowDurationDays} days.`,
      borrow_id: borrowId,
      due_days: borrowDurationDays,
      borrow_date: borrowDate.toISOString(),
      due_date: dueDate.toISOString(),
      book_title: copy.TITLE,
      item_barcode: normalizedBarcode,
      member_name: member.FULL_NAME,
      member_code: member.MEMBER_CODE,
      librarian_name: req.user?.username || 'Staff',
    });
  } catch (err) {
    console.error('Borrow error:', err);
    if (connection) {
      try { await connection.rollback(); } catch (ignored) {}
    }
    res.status(400).json({ message: err.message.replace(/ORA-\d+:\s*/, '') || 'Borrow failed' });
  } finally {
    if (connection) {
      try { await connection.close(); } catch (e) {}
    }
  }
};

exports.getBorrowHistory = async (req, res) => {
  let connection;
  try {
    connection = await db.getConnection();
    const result = await connection.execute(
      `select br.borrow_id,
              m.member_id,
              m.member_code,
              m.full_name member_name,
              bc.item_barcode,
              b.title,
              br.borrow_date,
              br.due_date,
              case
                when br.status = 'Borrowed' and sysdate > br.due_date then 'Overdue'
                else br.status
              end status
       from BORROW_RECORDS br
       join MEMBERS m on br.member_id = m.member_id
       join BOOK_ITEMS bc on br.item_id = bc.item_id
       join BOOKS b on bc.book_id = b.book_id
       where br.status in ('Borrowed', 'Overdue')
         and not exists (select 1 from RETURN_RECORDS rr where rr.borrow_id = br.borrow_id)
         and not exists (select 1 from FINES f where f.borrow_id = br.borrow_id and f.fine_status = 'Paid')
       order by br.borrow_date desc`,
      [],
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ message: 'Failed to load borrow history' });
  } finally {
    if (connection) {
      try { await connection.close(); } catch (e) {}
    }
  }
};

exports.getBorrowDashboard = async (req, res) => {
  let connection;
  try {
    connection = await db.getConnection();
    const result = await connection.execute(
      `select m.member_id,
              m.full_name member_name,
              count(*) over (partition by br.member_id) total_borrowed_books,
              br.borrow_date,
              br.due_date,
              case
                when br.status = 'Borrowed' and sysdate > br.due_date then 'Overdue'
                else br.status
              end return_status
       from BORROW_RECORDS br
       join MEMBERS m on br.member_id = m.member_id
       where br.status in ('Borrowed', 'Overdue')
         and not exists (select 1 from RETURN_RECORDS rr where rr.borrow_id = br.borrow_id)
         and not exists (select 1 from FINES f where f.borrow_id = br.borrow_id and f.fine_status = 'Paid')
       order by m.member_id, br.borrow_date desc`,
      [],
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ message: 'Failed to load borrow dashboard' });
  } finally {
    if (connection) {
      try { await connection.close(); } catch (e) {}
    }
  }
};

exports.getMemberBorrowHistory = async (req, res) => {
  const memberId = Number(req.params.memberId);
  let connection;
  try {
    connection = await db.getConnection();
    const result = await connection.execute(
      `select br.borrow_id, bc.item_barcode, b.title, br.borrow_date, br.due_date, br.status
       from BORROW_RECORDS br
       join BOOK_ITEMS bc on br.item_id = bc.item_id
       join BOOKS b on bc.book_id = b.book_id
       where br.member_id = :memberId
       order by br.borrow_date desc`,
      { memberId },
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ message: 'Failed to load member history' });
  } finally {
    if (connection) {
      try { await connection.close(); } catch (e) {}
    }
  }
};

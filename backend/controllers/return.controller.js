const db = require('../db');
const oracledb = require('oracledb');
const { getLibrarySettings } = require('../utils/librarySettings');
const { logActivity } = require('../utils/activityLogger');

const ALLOWED_CONDITIONS = new Set(['New', 'Good', 'Fair', 'Damaged', 'Lost']);

function normalizeCopyBarcode(value = '') {
  const cleanValue = String(value || '').trim().toUpperCase();
  if (!cleanValue) return null;
  return cleanValue.replace(/^(COPY|BOOK)-/, '');
}

/**
 * Lookup loan details for return preview.
 */
exports.lookupReturn = async (req, res) => {
  const barcode = normalizeCopyBarcode(req.query.barcode);
  const borrowId = Number(req.query.borrow_id) || null;

  if (!barcode && !borrowId) {
    return res.status(400).json({ message: 'Barcode or Borrow ID is required.' });
  }

  let connection;
  try {
    connection = await db.getConnection();
    const settings = await getLibrarySettings(connection);
    const finePerLateDay = Number(settings.FINE_PER_LATE_DAY?.value || 1);

    const whereClause = borrowId ? `br.borrow_id = :borrowId` : `upper(bc.item_barcode) = :barcode`;
    const binds = borrowId ? { borrowId } : { barcode };

    const result = await connection.execute(
      `select br.borrow_id,
              br.member_id,
              m.member_code,
              m.full_name as member_name,
              b.book_id,
              b.title as book_title,
              (select max(bi.image_url) keep (dense_rank last order by bi.image_id)
               from BOOK_IMAGES bi where bi.book_id = b.book_id) as image_url,
              bc.item_id,
              bc.item_barcode,
              nvl(bc.book_condition, 'Good') as book_condition,
              br.borrow_date,
              br.due_date,
              br.status,
              greatest(trunc(sysdate) - trunc(br.due_date), 0) as late_days,
              (select count(*) from RESERVATIONS r where r.book_id = b.book_id and r.status = 'Pending') as pending_reservations
       from BORROW_RECORDS br
       join MEMBERS m on br.member_id = m.member_id
       join BOOK_ITEMS bc on br.item_id = bc.item_id
       join BOOKS b on bc.book_id = b.book_id
       where ${whereClause}
         and br.status in ('Borrowed', 'Overdue')
       order by br.borrow_date desc
       fetch first 1 rows only`,
      binds,
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );

    if (!result.rows.length) {
      return res.status(404).json({ message: 'No active borrowed loan found for this barcode or Borrow ID.' });
    }

    const row = result.rows[0];
    const lateDays = Number(row.LATE_DAYS || 0);
    const estimatedFine = Math.round(lateDays * finePerLateDay * 100) / 100;

    res.json({
      ...row,
      borrow_id: row.BORROW_ID,
      fine_per_day: finePerLateDay,
      estimated_fine: estimatedFine,
      ESTIMATED_FINE: estimatedFine,
      return_date: new Date().toISOString(),
    });
  } catch (err) {
    res.status(500).json({ message: 'Lookup failed', error: err.message });
  } finally {
    if (connection) {
      try { await connection.close(); } catch (e) {}
    }
  }
};

exports.returnBook = async (req, res) => {
  const { item_barcode, borrow_id, condition_status, note } = req.body;
  const normalizedBarcode = normalizeCopyBarcode(item_barcode);
  const normalizedBorrowId = Number(borrow_id) || null;
  const rawCondition = String(condition_status || 'Good').trim();
  if (!ALLOWED_CONDITIONS.has(rawCondition)) {
    return res.status(400).json({ message: 'Return condition must be New, Good, Fair, Damaged, or Lost.' });
  }
  const condition = rawCondition;

  let connection;
  try {
    connection = await db.getConnection();
    const settings = await getLibrarySettings(connection);
    const finePerLateDay = Number(settings.FINE_PER_LATE_DAY?.value || 1);

    // Find candidate loan
    let candidateQuery = '';
    let candidateBinds = {};

    if (normalizedBorrowId) {
      candidateQuery = `
        select br.borrow_id, br.status, br.due_date, br.member_id,
               bc.item_id, bc.item_barcode, b.book_id, b.title,
               greatest(trunc(sysdate) - trunc(br.due_date), 0) as late_days
        from BORROW_RECORDS br
        join BOOK_ITEMS bc on br.item_id = bc.item_id
        join BOOKS b on bc.book_id = b.book_id
        where br.borrow_id = :borrowId`;
      candidateBinds = { borrowId: normalizedBorrowId };
    } else if (normalizedBarcode) {
      candidateQuery = `
        select br.borrow_id, br.status, br.due_date, br.member_id,
               bc.item_id, bc.item_barcode, b.book_id, b.title,
               greatest(trunc(sysdate) - trunc(br.due_date), 0) as late_days
        from BORROW_RECORDS br
        join BOOK_ITEMS bc on br.item_id = bc.item_id
        join BOOKS b on bc.book_id = b.book_id
        where upper(bc.item_barcode) = :barcode
          and br.status in ('Borrowed', 'Overdue')
        order by br.borrow_date desc
        fetch first 1 rows only`;
      candidateBinds = { barcode: normalizedBarcode };
    } else {
      return res.status(400).json({ message: 'Please provide a book barcode or Borrow ID.' });
    }

    const candidateRes = await connection.execute(candidateQuery, candidateBinds, { outFormat: oracledb.OUT_FORMAT_OBJECT });
    const candidate = candidateRes.rows[0];

    if (!candidate) {
      return res.status(404).json({ message: 'No active borrow loan found matching your search.' });
    }

    const lockedLoan = await connection.execute(
      `select status from BORROW_RECORDS where borrow_id = :borrowId for update`,
      { borrowId: candidate.BORROW_ID },
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    const lockedStatus = lockedLoan.rows[0]?.STATUS;
    if (!['Borrowed', 'Overdue'].includes(lockedStatus)) {
      return res.status(400).json({ message: 'This book loan has already been returned. Duplicate returns are prevented.' });
    }

    // Also guard RETURN_RECORDS duplicate insertion
    const existingRet = await connection.execute(
      `select return_id from RETURN_RECORDS where borrow_id = :borrowId`,
      { borrowId: candidate.BORROW_ID },
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    if (existingRet.rows.length) {
      return res.status(400).json({ message: 'This book loan has already been returned. Duplicate returns are prevented.' });
    }

    const lateDays = Number(candidate.LATE_DAYS || 0);
    const fineAmount = Math.round(lateDays * finePerLateDay * 100) / 100;

    // 1. Insert RETURN_RECORD
    await connection.execute(
      `insert into RETURN_RECORDS(return_id, borrow_id, return_date, condition_status, note)
       values(seq_return_records.nextval, :borrowId, sysdate, :conditionStatus, :note)`,
      {
        borrowId: candidate.BORROW_ID,
        conditionStatus: condition,
        note: note || `Returned in ${condition} condition`,
      }
    );

    // 2. Update BORROW_RECORD status
    await connection.execute(
      `update BORROW_RECORDS set status = 'Returned' where borrow_id = :borrowId`,
      { borrowId: candidate.BORROW_ID }
    );

    // 3. Update BOOK_ITEMS copy status and condition (respect chk_item_condition IN ('New','Good','Fair','Damaged'))
    const newCopyStatus = (condition === 'Damaged') ? 'Damaged' : ((condition === 'Lost') ? 'Lost' : 'Available');
    const itemCondition = (condition === 'Lost') ? 'Damaged' : condition;
    await connection.execute(
      `update BOOK_ITEMS
       set item_status = :newCopyStatus,
           book_condition = :itemCondition
       where item_id = :copyId`,
      { newCopyStatus, itemCondition, copyId: candidate.ITEM_ID }
    );

    // 4. Update BOOKS available stock only when copy is returned in borrowable condition
    if (newCopyStatus === 'Available') {
      await connection.execute(
        `update BOOKS set available_qty = least(available_qty + 1, total_qty) where book_id = :bookId`,
        { bookId: candidate.BOOK_ID }
      );
    }

    // 5. Check pending reservations waiting on this book
    const pendingResCountRes = await connection.execute(
      `select count(*) as cnt from RESERVATIONS where book_id = :bookId and status = 'Pending'`,
      { bookId: candidate.BOOK_ID },
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    const pendingReservationsCount = Number(pendingResCountRes.rows[0]?.CNT || 0);

    // 6. Create or Update Fine Record if overdue
    if (fineAmount > 0) {
      await connection.execute(
        `merge into FINES f
         using (select :borrowId borrow_id, :fineAmount fine_amount from dual) src
         on (f.borrow_id = src.borrow_id)
         when matched then
           update set f.fine_amount = src.fine_amount,
                      f.fine_status = 'Unpaid',
                      f.created_at = sysdate
         when not matched then
           insert (fine_id, borrow_id, fine_amount, fine_status, created_at)
           values (seq_fines.nextval, src.borrow_id, src.fine_amount, 'Unpaid', sysdate)`,
        { borrowId: candidate.BORROW_ID, fineAmount }
      );
    }

    // 7. Log Barcode Scan
    if (candidate.ITEM_BARCODE) {
      await connection.execute(
        `begin PKG_LIBRARY_SYSTEM.P_LOG_BARCODE(:barcode, :action_type, :note); end;`,
        {
          barcode: candidate.ITEM_BARCODE,
          action_type: 'Return',
          note: `Returned in ${condition} condition. Late: ${lateDays} day(s). Fine: $${fineAmount.toFixed(2)}`,
        }
      );
    }

    await connection.commit();

    await logActivity({
      userId: req.user?.user_id,
      username: req.user?.username,
      actionType: 'RETURN',
      targetEntity: 'Borrow',
      targetId: candidate.BORROW_ID,
      details: `Processed return for loan #${candidate.BORROW_ID} ("${candidate.TITLE}"). Condition: ${condition}, Late: ${lateDays}d, Fine: $${fineAmount.toFixed(2)}`,
      ipAddress: req.ip,
    });

    res.json({
      message: `Book returned successfully. ${fineAmount > 0 ? `Late fine: $${fineAmount.toFixed(2)} (${lateDays} day(s) overdue).` : 'No overdue fines.'}`,
      late_days: lateDays,
      fine_amount: fineAmount,
      borrow_id: candidate.BORROW_ID,
      condition_status: condition,
      new_copy_status: newCopyStatus,
      pending_reservations_count: pendingReservationsCount,
    });
  } catch (err) {
    console.error('Return book error:', err);
    if (connection) {
      try { await connection.rollback(); } catch (ignored) {}
    }
    res.status(400).json({ message: err.message.replace(/ORA-\d+:\s*/, '') || 'Return processing failed' });
  } finally {
    if (connection) {
      try { await connection.close(); } catch (e) {}
    }
  }
};

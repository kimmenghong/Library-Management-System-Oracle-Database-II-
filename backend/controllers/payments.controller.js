const db = require('../db');
const oracledb = require('oracledb');
const { logActivity } = require('../utils/activityLogger');
const { getAuthenticatedActor } = require('../utils/authenticatedActor');

exports.getPayments = async (req, res) => {
  let connection;
  try {
    connection = await db.getConnection();
    const search = String(req.query.search || '').trim().toLowerCase();
    const status = String(req.query.status || 'ALL').trim().toUpperCase();
    const startDate = String(req.query.start_date || '').trim();
    const endDate = String(req.query.end_date || '').trim();
    const page = parseInt(req.query.page, 10);
    const limit = parseInt(req.query.limit, 10);

    const whereClauses = [];
    const binds = {};

    if (status && status !== 'ALL') {
      whereClauses.push(`upper(fine_status) = :status`);
      binds.status = status;
    }

    if (search) {
      whereClauses.push(
        `(lower(member_name) like :search or lower(member_code) like :search or lower(book_title) like :search or to_char(fine_id) = :exactSearch or to_char(borrow_id) = :exactSearch)`
      );
      binds.search = `%${search}%`;
      binds.exactSearch = search;
    }

    if (startDate) {
      whereClauses.push(`trunc(fine_created_at) >= to_date(:startDate, 'YYYY-MM-DD')`);
      binds.startDate = startDate;
    }

    if (endDate) {
      whereClauses.push(`trunc(fine_created_at) <= to_date(:endDate, 'YYYY-MM-DD')`);
      binds.endDate = endDate;
    }

    const whereSql = whereClauses.length ? `where ${whereClauses.join(' and ')}` : '';

    if (page && limit) {
      const offset = (Math.max(1, page) - 1) * limit;
      const countRes = await connection.execute(
        `select count(*) as total_count from VW_FINE_PAYMENT_SUMMARY ${whereSql}`,
        binds,
        { outFormat: oracledb.OUT_FORMAT_OBJECT }
      );
      const total = Number(countRes.rows[0]?.TOTAL_COUNT || 0);

      const dataBinds = { ...binds, offset, limit };
      const dataRes = await connection.execute(
        `select fine_id as payment_id,
                fine_id,
                borrow_id,
                member_id,
                member_code,
                member_name,
                member_phone,
                book_id,
                book_title,
                item_barcode,
                borrow_date,
                due_date,
                return_date,
                fine_amount as amount,
                fine_status as payment_status,
                fine_created_at as payment_date,
                paid_at,
                payment_method,
                paid_by,
                paid_by_user,
                notes
         from VW_FINE_PAYMENT_SUMMARY
         ${whereSql}
         order by fine_id desc
         offset :offset rows fetch next :limit rows only`,
        dataBinds,
        { outFormat: oracledb.OUT_FORMAT_OBJECT }
      );

      return res.json({
        data: dataRes.rows,
        pagination: {
          total,
          page,
          limit,
          totalPages: Math.ceil(total / limit) || 1,
        },
      });
    }

    // Default unpaginated query (for backward compatibility)
    const result = await connection.execute(
      `select fine_id as payment_id,
              fine_id,
              borrow_id,
              member_id,
              member_code,
              member_name,
              member_phone,
              book_id,
              book_title,
              item_barcode,
              borrow_date,
              due_date,
              return_date,
              fine_amount as amount,
              fine_status as payment_status,
              fine_created_at as payment_date,
              paid_at,
              payment_method,
              paid_by,
              paid_by_user,
              notes
       from VW_FINE_PAYMENT_SUMMARY
       ${whereSql}
       order by fine_id desc`,
      binds,
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    res.json(result.rows);
  } catch (err) {
    console.error('Error in getPayments:', err);
    res.status(500).json({ message: 'Failed to load payments from database', error: err.message });
  } finally {
    if (connection) {
      try { await connection.close(); } catch (e) {}
    }
  }
};

exports.getStats = async (req, res) => {
  let connection;
  try {
    connection = await db.getConnection();
    const result = await connection.execute(
      `select count(*) as total_fine_records,
              count(case when fine_status = 'Unpaid' then 1 end) as unpaid_count,
              nvl(sum(case when fine_status = 'Unpaid' then fine_amount end), 0) as unpaid_amount,
              count(case when fine_status = 'Paid' then 1 end) as paid_count,
              nvl(sum(case when fine_status = 'Paid' then fine_amount end), 0) as paid_amount,
              nvl(sum(fine_amount), 0) as total_amount
       from FINES`,
      [],
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    res.json(result.rows[0] || {});
  } catch (err) {
    res.status(500).json({ message: 'Failed to load fine stats' });
  } finally {
    if (connection) {
      try { await connection.close(); } catch (e) {}
    }
  }
};

exports.createPayment = async (req, res) => {
  const { borrow_id, amount, payment_status, payment_method, notes } = req.body;
  const borrowId = Number(borrow_id);
  const fineAmount = Number(amount || 0);
  const status = String(payment_status || 'Paid').trim();
  const method = payment_method || 'Cash';
  const actor = getAuthenticatedActor(req.user);
  if (!actor) {
    return res.status(401).json({ message: 'Authenticated user details are missing.' });
  }
  const { userId, username } = actor;

  if (!borrowId) {
    return res.status(400).json({ message: 'Borrow ID is required for payment record.' });
  }

  let connection;
  try {
    connection = await db.getConnection();
    const borrowCheck = await connection.execute(
      `select borrow_id from BORROW_RECORDS where borrow_id = :borrowId`,
      { borrowId },
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    if (!borrowCheck.rows.length) {
      return res.status(404).json({ message: 'Borrow record not found' });
    }

    const seqRes = await connection.execute(`select seq_fines.nextval as id from dual`, [], { outFormat: oracledb.OUT_FORMAT_OBJECT });
    const fineId = Number(seqRes.rows[0].ID);

    await connection.execute(
      `merge into FINES f
       using (select :borrowId borrow_id, :fineAmount fine_amount, :status fine_status from dual) src
       on (f.borrow_id = src.borrow_id)
       when matched then
         update set f.fine_amount = src.fine_amount,
                    f.fine_status = src.fine_status,
                    f.paid_by = case when src.fine_status = 'Paid' then :userId else null end,
                    f.paid_at = case when src.fine_status = 'Paid' then sysdate else null end,
                    f.payment_method = :method,
                    f.notes = :notes
       when not matched then
         insert (fine_id, borrow_id, fine_amount, fine_status, created_at, paid_by, paid_at, payment_method, notes)
         values (:fineId, src.borrow_id, src.fine_amount, src.fine_status, sysdate,
                 case when src.fine_status = 'Paid' then :userId else null end,
                 case when src.fine_status = 'Paid' then sysdate else null end,
                 :method, :notes)`,
      { fineId, borrowId, fineAmount, status, userId, method, notes: notes || null }
    );

    await connection.commit();

    await logActivity({
      userId,
      username,
      actionType: 'FINE_PAYMENT',
      targetEntity: 'Payment',
      targetId: fineId,
      details: `Created/updated payment record for loan #${borrowId}: $${fineAmount.toFixed(2)} (${status})`,
      ipAddress: req.ip,
    });

    res.status(201).json({ message: 'Payment record created successfully in database' });
  } catch (err) {
    if (connection) {
      try { await connection.rollback(); } catch (ignored) {}
    }
    res.status(400).json({ message: 'Failed to create payment record', error: err.message });
  } finally {
    if (connection) {
      try { await connection.close(); } catch (e) {}
    }
  }
};

exports.updatePaymentStatus = async (req, res) => {
  const id = Number(req.params.id);
  const status = String(req.body.payment_status || req.body.status || 'Paid').trim();
  if (status.toLowerCase() !== 'paid') {
    return res.status(400).json({ message: 'A payment can only settle an unpaid fine; paid fines cannot be reversed here.' });
  }
  const normalizedStatus = 'Paid';
  const method = req.body.payment_method || 'Cash';
  const notes = req.body.notes || 'Fine collected at circulation desk';
  const actor = getAuthenticatedActor(req.user);
  if (!actor) {
    return res.status(401).json({ message: 'Authenticated user details are missing.' });
  }
  const { userId, username } = actor;

  let connection;
  try {
    connection = await db.getConnection();

    // Check existing fine status
    const curRes = await connection.execute(
      `select fine_id, borrow_id, fine_amount, fine_status
       from FINES
       where fine_id = :id
       for update`,
      { id },
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    if (!curRes.rows.length) {
      return res.status(404).json({ message: 'Fine payment record not found.' });
    }
    const cur = curRes.rows[0];

    // Prevent duplicate payment
    if (normalizedStatus === 'Paid' && cur.FINE_STATUS === 'Paid') {
      return res.status(400).json({
        message: 'This fine has already been paid. Duplicate payment transactions are prevented.'
      });
    }

    const updateResult = await connection.execute(
      `update FINES
       set fine_status = :normalizedStatus,
           paid_by = case when :normalizedStatus = 'Paid' then :userId else null end,
           paid_at = case when :normalizedStatus = 'Paid' then sysdate else null end,
           payment_method = case when :normalizedStatus = 'Paid' then :method else payment_method end,
           notes = nvl(:notes, notes)
       where fine_id = :fineId and fine_status = 'Unpaid'`,
      {
        normalizedStatus,
        userId,
        method,
        notes,
        fineId: cur.FINE_ID
      }
    );
    if (!updateResult.rowsAffected) {
      await connection.rollback();
      return res.status(409).json({ message: 'This fine has already been paid. Duplicate payment transactions are prevented.' });
    }
    await connection.commit();

    await logActivity({
      userId,
      username,
      actionType: 'FINE_PAYMENT',
      targetEntity: 'Fine',
      targetId: cur.FINE_ID,
      details: `Collected fine payment of $${Number(cur.FINE_AMOUNT).toFixed(2)} for loan #${cur.BORROW_ID} via ${method}`,
      ipAddress: req.ip,
    });

    res.json({
      message: `Fine #${cur.FINE_ID} marked as ${normalizedStatus} ($${Number(cur.FINE_AMOUNT).toFixed(2)} received via ${method}).`,
      fine_id: cur.FINE_ID,
      status: normalizedStatus,
    });
  } catch (err) {
    if (connection) {
      try { await connection.rollback(); } catch (ignored) {}
    }
    res.status(400).json({ message: 'Failed to update payment status', error: err.message });
  } finally {
    if (connection) {
      try { await connection.close(); } catch (e) {}
    }
  }
};

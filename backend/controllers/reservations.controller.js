const db = require('../db');
const oracledb = require('oracledb');
const { logActivity } = require('../utils/activityLogger');
const { resolveLibrarianId } = require('../utils/librarianHelper');
const { getAuthenticatedActor } = require('../utils/authenticatedActor');

function reservationsCanViewMemberContact(req) {
  return String(req.user?.role || '').trim().toLowerCase() === 'admin'
    || Number(req.userPermissions?.VIEW_MEMBERS) === 1;
}

/**
 * Get reservations list with search, status filtering, and pagination.
 */
exports.getReservations = async (req, res) => {
  let connection;
  try {
    connection = await db.getConnection();
    const search = String(req.query.search || '').trim().toLowerCase();
    const status = String(req.query.status || 'ALL').trim().toUpperCase();
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.max(1, Math.min(100, parseInt(req.query.limit, 10) || 10));
    const offset = (page - 1) * limit;

    const whereClauses = [];
    const binds = {};

    if (status && status !== 'ALL') {
      whereClauses.push(`upper(status) = :status`);
      binds.status = status;
    }

    if (search) {
      whereClauses.push(
        `(lower(member_name) like :search or lower(member_code) like :search or lower(book_title) like :search or to_char(reservation_id) = :exactSearch or lower(isbn) like :search)`
      );
      binds.search = `%${search}%`;
      binds.exactSearch = search;
    }

    const whereSql = whereClauses.length ? `where ${whereClauses.join(' and ')}` : '';
    const contactColumns = reservationsCanViewMemberContact(req)
      ? 'member_phone, member_email,'
      : '';

    // Count query
    const countResult = await connection.execute(
      `select count(*) as total_count from VW_RESERVATIONS ${whereSql}`,
      binds,
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    const totalCount = Number(countResult.rows[0]?.TOTAL_COUNT || 0);

    // Data query with pagination
    const dataBinds = { ...binds, offset, limit };
    const dataResult = await connection.execute(
      `select reservation_id, member_id, member_code, member_name, ${contactColumns}
              book_id, book_title, isbn, item_id, item_barcode, shelf_location,
              reservation_date, expiration_date, status, notes, created_by_username, is_expired
       from VW_RESERVATIONS
       ${whereSql}
       order by reservation_id desc
       offset :offset rows fetch next :limit rows only`,
      dataBinds,
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );

    res.json({
      data: dataResult.rows,
      pagination: {
        total: totalCount,
        page,
        limit,
        totalPages: Math.ceil(totalCount / limit) || 1,
      },
    });
  } catch (err) {
    console.error('Error fetching reservations:', err);
    res.status(500).json({ message: 'Failed to fetch reservations', error: err.message });
  } finally {
    if (connection) {
      try { await connection.close(); } catch (e) {}
    }
  }
};

/**
 * Get reservations statistics.
 */
exports.getStats = async (req, res) => {
  let connection;
  try {
    connection = await db.getConnection();
    const result = await connection.execute(
      `select
         count(*) as total_reservations,
         count(case when status = 'Pending' then 1 end) as pending_reservations,
         count(case when status = 'Approved' then 1 end) as approved_reservations,
         count(case when status = 'Completed' then 1 end) as completed_reservations,
         count(case when status = 'Cancelled' then 1 end) as cancelled_reservations,
         count(case when status = 'Rejected' then 1 end) as rejected_reservations,
         count(case when status = 'Expired' then 1 end) as expired_reservations
       from RESERVATIONS`,
      [],
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    res.json(result.rows[0] || {});
  } catch (err) {
    console.error('Error fetching reservation stats:', err);
    res.status(500).json({ message: 'Failed to fetch reservation statistics' });
  } finally {
    if (connection) {
      try { await connection.close(); } catch (e) {}
    }
  }
};

/**
 * Get single reservation by ID.
 */
exports.getReservationById = async (req, res) => {
  const id = Number(req.params.id);
  if (!id) return res.status(400).json({ message: 'Valid reservation ID required' });

  let connection;
  try {
    connection = await db.getConnection();
    const contactColumns = reservationsCanViewMemberContact(req)
      ? 'member_phone, member_email,'
      : '';
    const result = await connection.execute(
      `select reservation_id, member_id, member_code, member_name, ${contactColumns}
              book_id, book_title, isbn, item_id, item_barcode, shelf_location,
              reservation_date, expiration_date, status, notes, created_by_username, is_expired
       from VW_RESERVATIONS where reservation_id = :id`,
      { id },
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    if (!result.rows.length) {
      return res.status(404).json({ message: 'Reservation not found' });
    }
    res.json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ message: 'Failed to fetch reservation', error: err.message });
  } finally {
    if (connection) {
      try { await connection.close(); } catch (e) {}
    }
  }
};

/**
 * Create a new book reservation.
 */
exports.createReservation = async (req, res) => {
  const { member_id, book_id, notes } = req.body;
  const memberId = Number(member_id);
  const bookId = Number(book_id);
  const actor = getAuthenticatedActor(req.user);
  if (!actor) {
    return res.status(401).json({ message: 'Authenticated user details are missing.' });
  }
  const { userId, username } = actor;

  if (!memberId || !bookId) {
    return res.status(400).json({ message: 'Member ID and Book ID are required.' });
  }

  let connection;
  try {
    connection = await db.getConnection();

    const binds = {
      p_member_id: memberId,
      p_book_id: bookId,
      p_notes: notes || null,
      p_created_by: userId,
      o_reservation_id: { type: oracledb.NUMBER, dir: oracledb.BIND_OUT },
    };

    await connection.execute(
      `begin
         PKG_LIBRARY_SYSTEM.P_CREATE_RESERVATION(
           :p_member_id,
           :p_book_id,
           :p_notes,
           :p_created_by,
           :o_reservation_id
         );
       end;`,
      binds
    );

    await connection.commit();
    const reservationId = binds.o_reservation_id;

    await logActivity({
      userId,
      username,
      actionType: 'RESERVATION_CREATE',
      targetEntity: 'Reservation',
      targetId: reservationId,
      details: `Created reservation #${reservationId} for Member #${memberId} on Book #${bookId}`,
      ipAddress: req.ip,
    });

    res.status(201).json({
      message: 'Book reservation created successfully.',
      reservation_id: reservationId,
    });
  } catch (err) {
    console.error('Create reservation error:', err);
    if (connection) {
      try { await connection.rollback(); } catch (e) {}
    }
    res.status(400).json({ message: err.message.replace(/ORA-\d+:\s*/, '') || 'Failed to create reservation' });
  } finally {
    if (connection) {
      try { await connection.close(); } catch (e) {}
    }
  }
};

/**
 * Approve a reservation.
 */
exports.approveReservation = async (req, res) => {
  const id = Number(req.params.id);
  const actor = getAuthenticatedActor(req.user);
  if (!actor) {
    return res.status(401).json({ message: 'Authenticated user details are missing.' });
  }
  const { userId, username } = actor;

  let connection;
  try {
    connection = await db.getConnection();
    await connection.execute(
      `begin PKG_LIBRARY_SYSTEM.P_APPROVE_RESERVATION(:id, :adminId); end;`,
      { id, adminId: userId }
    );
    await connection.commit();

    await logActivity({
      userId,
      username,
      actionType: 'RESERVATION_APPROVE',
      targetEntity: 'Reservation',
      targetId: id,
      details: `Approved reservation #${id}. Copy reserved and stock updated.`,
      ipAddress: req.ip,
    });

    res.json({ message: `Reservation #${id} has been approved successfully.` });
  } catch (err) {
    if (connection) {
      try { await connection.rollback(); } catch (e) {}
    }
    res.status(400).json({ message: err.message.replace(/ORA-\d+:\s*/, '') || 'Failed to approve reservation' });
  } finally {
    if (connection) {
      try { await connection.close(); } catch (e) {}
    }
  }
};

/**
 * Reject a reservation.
 */
exports.rejectReservation = async (req, res) => {
  const id = Number(req.params.id);
  const notes = req.body.notes || 'Reservation rejected by administrator';
  const actor = getAuthenticatedActor(req.user);
  if (!actor) {
    return res.status(401).json({ message: 'Authenticated user details are missing.' });
  }
  const { userId, username } = actor;

  let connection;
  try {
    connection = await db.getConnection();
    await connection.execute(
      `begin PKG_LIBRARY_SYSTEM.P_REJECT_RESERVATION(:id, :notes, :adminId); end;`,
      { id, notes, adminId: userId }
    );
    await connection.commit();

    await logActivity({
      userId,
      username,
      actionType: 'RESERVATION_REJECT',
      targetEntity: 'Reservation',
      targetId: id,
      details: `Rejected reservation #${id}. Reason: ${notes}`,
      ipAddress: req.ip,
    });

    res.json({ message: `Reservation #${id} has been rejected.` });
  } catch (err) {
    if (connection) {
      try { await connection.rollback(); } catch (e) {}
    }
    res.status(400).json({ message: err.message.replace(/ORA-\d+:\s*/, '') || 'Failed to reject reservation' });
  } finally {
    if (connection) {
      try { await connection.close(); } catch (e) {}
    }
  }
};

/**
 * Cancel a reservation.
 */
exports.cancelReservation = async (req, res) => {
  const id = Number(req.params.id);
  const actor = getAuthenticatedActor(req.user);
  if (!actor) {
    return res.status(401).json({ message: 'Authenticated user details are missing.' });
  }
  const { userId, username } = actor;

  let connection;
  try {
    connection = await db.getConnection();
    await connection.execute(
      `begin PKG_LIBRARY_SYSTEM.P_CANCEL_RESERVATION(:id, :userId); end;`,
      { id, userId }
    );
    await connection.commit();

    await logActivity({
      userId,
      username,
      actionType: 'RESERVATION_CANCEL',
      targetEntity: 'Reservation',
      targetId: id,
      details: `Cancelled reservation #${id}. Released copy to available stock.`,
      ipAddress: req.ip,
    });

    res.json({ message: `Reservation #${id} has been cancelled.` });
  } catch (err) {
    if (connection) {
      try { await connection.rollback(); } catch (e) {}
    }
    res.status(400).json({ message: err.message.replace(/ORA-\d+:\s*/, '') || 'Failed to cancel reservation' });
  } finally {
    if (connection) {
      try { await connection.close(); } catch (e) {}
    }
  }
};

/**
 * Lightweight member & book options for reservation creation modal.
 */
exports.getReservationOptions = async (req, res) => {
  let connection;
  try {
    connection = await db.getConnection();
    const [membersRes, booksRes] = await Promise.all([
      connection.execute(
        `select member_id, member_code, full_name, status
         from MEMBERS
         where status = 'Active'
         order by full_name asc`,
        [],
        { outFormat: oracledb.OUT_FORMAT_OBJECT }
      ),
      connection.execute(
        `select book_id, title, available_qty, status
         from BOOKS
         where status <> 'Archived'
         order by title asc`,
        [],
        { outFormat: oracledb.OUT_FORMAT_OBJECT }
      ),
    ]);
    res.json({
      members: membersRes.rows,
      books: booksRes.rows,
    });
  } catch (err) {
    res.status(500).json({ message: 'Failed to load reservation options' });
  } finally {
    if (connection) {
      try { await connection.close(); } catch (e) {}
    }
  }
};

/**
 * Convert an approved reservation to an active borrowing transaction.
 */
exports.convertToBorrow = async (req, res) => {
  const id = Number(req.params.id);
  const actor = getAuthenticatedActor(req.user);
  if (!actor) {
    return res.status(401).json({ message: 'Authenticated user details are missing.' });
  }
  const { userId, username } = actor;

  let connection;
  try {
    connection = await db.getConnection();
    const librarianId = await resolveLibrarianId(connection, req.user);
    const binds = {
      p_reservation_id: id,
      p_librarian_id: librarianId,
      o_borrow_id: { type: oracledb.NUMBER, dir: oracledb.BIND_OUT },
    };

    await connection.execute(
      `begin
         PKG_LIBRARY_SYSTEM.P_CONVERT_RESERVATION_TO_BORROW(
           :p_reservation_id,
           :p_librarian_id,
           :o_borrow_id
         );
       end;`,
      binds
    );
    await connection.commit();

    const borrowId = binds.o_borrow_id;

    await logActivity({
      userId,
      username,
      actionType: 'BORROW',
      targetEntity: 'Borrow',
      targetId: borrowId,
      details: `Converted reservation #${id} into borrow transaction #${borrowId}`,
      ipAddress: req.ip,
    });

    res.json({
      message: `Reservation converted to borrowing transaction #${borrowId} successfully.`,
      borrow_id: borrowId,
    });
  } catch (err) {
    if (connection) {
      try { await connection.rollback(); } catch (e) {}
    }
    res.status(400).json({ message: err.message.replace(/ORA-\d+:\s*/, '') || 'Failed to convert reservation to borrow' });
  } finally {
    if (connection) {
      try { await connection.close(); } catch (e) {}
    }
  }
};

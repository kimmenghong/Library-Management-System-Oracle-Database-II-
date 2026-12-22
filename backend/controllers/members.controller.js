const db = require('../db');
const oracledb = require('oracledb');
const { logActivity } = require('../utils/activityLogger');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function memberHasPermission(req, permission) {
  return String(req.user?.role || '').trim().toLowerCase() === 'admin'
    || Number(req.userPermissions?.[permission]) === 1;
}

exports.getMemberStats = async (req, res) => {
  let connection;
  try {
    connection = await db.getConnection();
    const result = await connection.execute(
      `select (select count(*) from MEMBERS) as total_members,
              (select count(*) from MEMBERS where status = 'Active') as active_members,
              (select count(*) from MEMBERS where status <> 'Active') as inactive_members,
              (select count(distinct br.member_id) from BORROW_RECORDS br
               where br.status in ('Borrowed', 'Overdue')) as active_borrowers
       from dual`,
      [],
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    res.json(result.rows[0] || {});
  } catch (err) {
    console.error('Error fetching member statistics:', err);
    res.status(500).json({ message: 'Failed to load member statistics' });
  } finally {
    if (connection) {
      try { await connection.close(); } catch (e) {}
    }
  }
};

exports.getMembers = async (req, res) => {
  let connection;
  try {
    connection = await db.getConnection();
    const search = String(req.query.search || '').trim().toLowerCase();
    const status = String(req.query.status || 'ALL').trim();
    const page = parseInt(req.query.page, 10);
    const limit = parseInt(req.query.limit, 10);

    const whereClauses = [];
    const binds = {};

    if (status && status !== 'ALL') {
      whereClauses.push(`status = :status`);
      binds.status = status;
    }

    if (search) {
      whereClauses.push(
        `(lower(full_name) like :search or lower(member_code) like :search or lower(phone) like :search or lower(email) like :search)`
      );
      binds.search = `%${search}%`;
    }

    const whereSql = whereClauses.length ? `where ${whereClauses.join(' and ')}` : '';
    const activeReservationsProjection = memberHasPermission(req, 'VIEW_RESERVATIONS')
      ? `(select count(*) from RESERVATIONS r where r.member_id = MEMBERS.member_id and r.status in ('Pending', 'Approved')) as active_reservations`
      : `cast(null as number) as active_reservations`;
    const unpaidFinesProjection = memberHasPermission(req, 'MANAGE_PAYMENTS')
      ? `(select nvl(sum(f.fine_amount), 0) from FINES f join BORROW_RECORDS br on f.borrow_id = br.borrow_id where br.member_id = MEMBERS.member_id and f.fine_status = 'Unpaid') as unpaid_fines`
      : `cast(null as number) as unpaid_fines`;

    if (page && limit) {
      const offset = (Math.max(1, page) - 1) * limit;
      const countRes = await connection.execute(
        `select count(*) as total_count from MEMBERS ${whereSql}`,
        binds,
        { outFormat: oracledb.OUT_FORMAT_OBJECT }
      );
      const total = Number(countRes.rows[0]?.TOTAL_COUNT || 0);

      const dataBinds = { ...binds, offset, limit };
      const dataRes = await connection.execute(
        `select member_id, member_code, full_name, gender, dob, phone, email, address, status, created_at,
                (select count(*) from BORROW_RECORDS br where br.member_id = MEMBERS.member_id and br.status in ('Borrowed', 'Overdue')) as active_borrows,
                ${activeReservationsProjection},
                ${unpaidFinesProjection}
         from MEMBERS
         ${whereSql}
         order by member_id desc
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
      `select member_id, member_code, full_name, gender, dob, phone, email, address, status, created_at,
              (select count(*) from BORROW_RECORDS br where br.member_id = MEMBERS.member_id and br.status in ('Borrowed', 'Overdue')) as active_borrows,
              ${activeReservationsProjection},
              ${unpaidFinesProjection}
       from MEMBERS
       ${whereSql}
       order by member_id desc`,
      binds,
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    res.json(result.rows);
  } catch (err) {
    console.error('Error fetching members:', err);
    res.status(500).json({ message: 'Failed to load members', error: err.message });
  } finally {
    if (connection) {
      try { await connection.close(); } catch (e) {}
    }
  }
};

exports.getMemberById = async (req, res) => {
  const id = Number(req.params.id);
  let connection;
  try {
    connection = await db.getConnection();
    const result = await connection.execute(
      `select member_id, member_code, full_name, gender, dob, phone, email, address, status, created_at
       from MEMBERS
       where member_id = :id`,
      { id },
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    if (!result.rows.length) {
      return res.status(404).json({ message: 'Member not found' });
    }
    res.json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ message: 'Failed to get member', error: err.message });
  } finally {
    if (connection) {
      try { await connection.close(); } catch (e) {}
    }
  }
};

/**
 * Get comprehensive member details including active borrows, borrow history,
 * reservation history, and unpaid fines.
 */
exports.getMemberDetails = async (req, res) => {
  const id = Number(req.params.id);
  let connection;
  try {
    connection = await db.getConnection();

    // 1. Member profile
    const memberRes = await connection.execute(
      `select member_id, member_code, full_name, gender, dob, phone, email, address, status, created_at
       from MEMBERS where member_id = :id`,
      { id },
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    if (!memberRes.rows.length) {
      return res.status(404).json({ message: 'Member not found' });
    }
    const member = memberRes.rows[0];

    // 2. Active Loans
    const activeBorrows = await connection.execute(
      `select br.borrow_id, b.title as book_title, bc.item_barcode, br.borrow_date, br.due_date,
              case when br.status = 'Borrowed' and sysdate > br.due_date then 'Overdue' else br.status end as status,
              case when sysdate > br.due_date then trunc(sysdate - br.due_date) else 0 end as late_days
       from BORROW_RECORDS br
       join BOOK_ITEMS bc on br.item_id = bc.item_id
       join BOOKS b on bc.book_id = b.book_id
       where br.member_id = :id and br.status in ('Borrowed', 'Overdue')
       order by br.due_date asc`,
      { id },
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );

    // 3. Borrow History (past returned)
    const canViewFinancials = memberHasPermission(req, 'MANAGE_PAYMENTS');
    const fineColumns = canViewFinancials
      ? `nvl(f.fine_amount, 0) as fine_amount, f.fine_status`
      : `cast(null as number) as fine_amount, cast(null as varchar2(30)) as fine_status`;
    const fineJoin = canViewFinancials ? `left join FINES f on br.borrow_id = f.borrow_id` : '';
    const borrowHistory = await connection.execute(
      `select br.borrow_id, b.title as book_title, bc.item_barcode, br.borrow_date, br.due_date,
              rr.return_date, rr.condition_status, ${fineColumns}
       from BORROW_RECORDS br
       join BOOK_ITEMS bc on br.item_id = bc.item_id
       join BOOKS b on bc.book_id = b.book_id
       left join RETURN_RECORDS rr on br.borrow_id = rr.borrow_id
       ${fineJoin}
       where br.member_id = :id and br.status = 'Returned'
       order by rr.return_date desc
       fetch first 20 rows only`,
      { id },
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );

    // 4. Reservations
    const reservations = memberHasPermission(req, 'VIEW_RESERVATIONS')
      ? await connection.execute(
        `select r.reservation_id, b.title as book_title, r.reservation_date, r.expiration_date,
                r.status, r.notes
         from RESERVATIONS r
         join BOOKS b on r.book_id = b.book_id
         where r.member_id = :id
         order by r.reservation_date desc`,
        { id },
        { outFormat: oracledb.OUT_FORMAT_OBJECT }
      )
      : { rows: [] };

    // 5. Fines
    const fines = canViewFinancials
      ? await connection.execute(
        `select f.fine_id, f.borrow_id, b.title as book_title, f.fine_amount, f.fine_status,
                f.created_at, f.paid_at, f.payment_method
         from FINES f
         join BORROW_RECORDS br on f.borrow_id = br.borrow_id
         join BOOK_ITEMS bc on br.item_id = bc.item_id
         join BOOKS b on bc.book_id = b.book_id
         where br.member_id = :id
         order by f.created_at desc`,
        { id },
        { outFormat: oracledb.OUT_FORMAT_OBJECT }
      )
      : { rows: [] };

    res.json({
      member,
      active_borrows: activeBorrows.rows,
      borrow_history: borrowHistory.rows,
      reservations: reservations.rows,
      fines: fines.rows,
    });
  } catch (err) {
    console.error('Error in getMemberDetails:', err);
    res.status(500).json({ message: 'Failed to load member details', error: err.message });
  } finally {
    if (connection) {
      try { await connection.close(); } catch (e) {}
    }
  }
};

exports.createMember = async (req, res) => {
  const { full_name, gender, dob, phone, email, address, photo } = req.body;
  if (!full_name || !phone || !email) {
    return res.status(400).json({ message: 'Full name, phone, and email are required.' });
  }

  if (!EMAIL_REGEX.test(email)) {
    return res.status(400).json({ message: 'Please provide a valid email address format.' });
  }

  let connection;
  try {
    connection = await db.getConnection();

    // Check duplicate email or phone in Oracle DB
    const duplicateCheck = await connection.execute(
      `select member_id from MEMBERS where lower(trim(email)) = lower(trim(:email)) or trim(phone) = trim(:phone)`,
      { email, phone },
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    if (duplicateCheck.rows.length > 0) {
      return res.status(400).json({ message: 'A member with this email address or phone number already exists.' });
    }

    const seqRes = await connection.execute(
      `select seq_members.nextval as id from dual`,
      [],
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    const memberId = Number(seqRes.rows[0].ID);
    const memberCode = 'MBR-' + String(memberId).padStart(6, '0');

    await connection.execute(
      `insert into MEMBERS(member_id, member_code, full_name, gender, dob, phone, email, address, photo, status, created_at)
       values(:memberId, :memberCode, :full_name, :gender, case when :dob is not null then to_date(:dob, 'YYYY-MM-DD') else sysdate end, :phone, :email, :address, :photo, 'Active', sysdate)`,
      {
        memberId,
        memberCode,
        full_name,
        gender: gender || 'Other',
        dob: dob || null,
        phone,
        email,
        address: address || '',
        photo: photo || null
      }
    );

    await connection.commit();

    await logActivity({
      userId: req.user?.user_id,
      username: req.user?.username,
      actionType: 'MEMBER_REGISTER',
      targetEntity: 'Member',
      targetId: memberId,
      details: `Registered new member ${full_name} (${memberCode})`,
      ipAddress: req.ip,
    });

    const createdRes = await connection.execute(
      `select member_id, member_code, full_name, gender, dob, phone, email, address, status, created_at
       from MEMBERS
       where member_id = :memberId`,
      { memberId },
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );

    res.status(201).json({
      message: 'Member registered successfully',
      member: createdRes.rows[0]
    });
  } catch (err) {
    console.error(err);
    if (connection) {
      try { await connection.rollback(); } catch (ignored) {}
    }
    res.status(400).json({ message: 'Failed to add member', error: err.message });
  } finally {
    if (connection) {
      try { await connection.close(); } catch (e) {}
    }
  }
};

exports.updateMember = async (req, res) => {
  const id = Number(req.params.id);
  const { full_name, gender, dob, phone, email, address, status } = req.body;

  if (email && !EMAIL_REGEX.test(email)) {
    return res.status(400).json({ message: 'Please provide a valid email address format.' });
  }

  let connection;
  try {
    connection = await db.getConnection();

    // Check duplicate email or phone for other members
    if (email || phone) {
      const dup = await connection.execute(
        `select member_id from MEMBERS
         where member_id <> :id
           and (lower(trim(email)) = lower(trim(:email)) or trim(phone) = trim(:phone))`,
        { id, email: email || '', phone: phone || '' },
        { outFormat: oracledb.OUT_FORMAT_OBJECT }
      );
      if (dup.rows.length) {
        return res.status(400).json({ message: 'Another member is already using this email or phone number.' });
      }
    }

    const result = await connection.execute(
      `update MEMBERS
       set full_name = nvl(:full_name, full_name),
           gender = nvl(:gender, gender),
           dob = case when :dob is not null then to_date(:dob, 'YYYY-MM-DD') else dob end,
           phone = nvl(:phone, phone),
           email = nvl(:email, email),
           address = nvl(:address, address),
           status = nvl(:status, status)
       where member_id = :id`,
      { id, full_name: full_name || null, gender: gender || null, dob: dob || null, phone: phone || null, email: email || null, address: address || null, status: status || null }
    );
    await connection.commit();

    if (!result.rowsAffected) {
      return res.status(404).json({ message: 'Member not found' });
    }

    await logActivity({
      userId: req.user?.user_id,
      username: req.user?.username,
      actionType: 'MEMBER_UPDATE',
      targetEntity: 'Member',
      targetId: id,
      details: `Updated member details for #${id} (${full_name || 'Member'})`,
      ipAddress: req.ip,
    });

    res.json({ message: 'Member updated successfully' });
  } catch (err) {
    console.error(err);
    if (connection) {
      try { await connection.rollback(); } catch (ignored) {}
    }
    res.status(400).json({ message: 'Failed to update member', error: err.message });
  } finally {
    if (connection) {
      try { await connection.close(); } catch (e) {}
    }
  }
};

exports.deleteMember = async (req, res) => {
  const id = Number(req.params.id);
  let connection;
  try {
    connection = await db.getConnection();

    // Check 1: Active borrowed books
    const activeLoans = await connection.execute(
      `select count(*) as cnt from BORROW_RECORDS where member_id = :id and status in ('Borrowed', 'Overdue')`,
      { id },
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    if (Number(activeLoans.rows[0]?.CNT || 0) > 0) {
      return res.status(400).json({
        message: 'Cannot delete member: This member currently has unreturned borrowed books. Please return all books first.'
      });
    }

    // Check 2: Active reservations
    const activeRes = await connection.execute(
      `select count(*) as cnt from RESERVATIONS where member_id = :id and status in ('Pending', 'Approved')`,
      { id },
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    if (Number(activeRes.rows[0]?.CNT || 0) > 0) {
      return res.status(400).json({
        message: 'Cannot delete member: This member has active book reservations. Please cancel or complete them first.'
      });
    }

    // Check 3: Outstanding unpaid fines
    const unpaidFines = await connection.execute(
      `select count(*) as cnt from FINES f join BORROW_RECORDS br on f.borrow_id = br.borrow_id where br.member_id = :id and f.fine_status = 'Unpaid'`,
      { id },
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    if (Number(unpaidFines.rows[0]?.CNT || 0) > 0) {
      return res.status(400).json({
        message: 'Cannot delete member: This member has unpaid fines. All outstanding balances must be collected first.'
      });
    }

    // Check 4: Historical loan records. If member has historical borrow records, deactivate instead of hard delete!
    const pastLoans = await connection.execute(
      `select count(*) as cnt from BORROW_RECORDS where member_id = :id`,
      { id },
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    if (Number(pastLoans.rows[0]?.CNT || 0) > 0) {
      await connection.execute(`update MEMBERS set status = 'Inactive' where member_id = :id`, { id });
      await connection.commit();

      await logActivity({
        userId: req.user?.user_id,
        username: req.user?.username,
        actionType: 'MEMBER_DEACTIVATE',
        targetEntity: 'Member',
        targetId: id,
        details: `Deactivated member #${id} to safely preserve historical transaction records.`,
        ipAddress: req.ip,
      });

      return res.json({
        message: 'Member has historical borrowing records and was safely deactivated instead of deleted to protect historical data integrity.'
      });
    }

    // Hard delete if brand new member with no history
    await connection.execute(`delete from MEMBERS where member_id = :id`, { id });
    await connection.commit();

    await logActivity({
      userId: req.user?.user_id,
      username: req.user?.username,
      actionType: 'MEMBER_DELETE',
      targetEntity: 'Member',
      targetId: id,
      details: `Deleted member record #${id}`,
      ipAddress: req.ip,
    });

    res.json({ message: 'Member deleted successfully' });
  } catch (err) {
    console.error(err);
    if (connection) {
      try { await connection.rollback(); } catch (ignored) {}
    }
    res.status(400).json({ message: 'Failed to delete member', error: err.message });
  } finally {
    if (connection) {
      try { await connection.close(); } catch (e) {}
    }
  }
};

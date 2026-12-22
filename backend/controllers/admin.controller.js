const db = require('../db');
const oracledb = require('oracledb');
const { getLibrarySettings, updateLibrarySettings, toClientSettings } = require('../utils/librarySettings');
const { logActivity } = require('../utils/activityLogger');
const { DEFAULT_WEEKLY_HOURS, normalizeSchedule } = require('../utils/openingHours');

async function queryRows(connection, sql, binds = []) {
  const result = await connection.execute(sql, binds, { outFormat: oracledb.OUT_FORMAT_OBJECT });
  return result.rows;
}

exports.getActivityLogs = async (req, res) => {
  let connection;
  try {
    connection = await db.getConnection();
    const search = String(req.query.search || '').trim().toLowerCase();
    const actionType = String(req.query.action_type || 'ALL').trim().toUpperCase();
    const startDate = String(req.query.start_date || '').trim();
    const endDate = String(req.query.end_date || '').trim();
    const page = parseInt(req.query.page, 10) || 1;
    const limit = Math.max(1, Math.min(100, parseInt(req.query.limit, 10) || 15));
    const offset = (Math.max(1, page) - 1) * limit;

    const whereClauses = [];
    const binds = {};

    if (actionType && actionType !== 'ALL') {
      whereClauses.push(`upper(action_type) = :actionType`);
      binds.actionType = actionType;
    }

    if (search) {
      whereClauses.push(
        `(lower(username) like :search or lower(action_type) like :search or lower(details) like :search or lower(target_entity) like :search or to_char(log_id) = :exactSearch)`
      );
      binds.search = `%${search}%`;
      binds.exactSearch = search;
    }

    if (startDate) {
      whereClauses.push(`trunc(created_at) >= to_date(:startDate, 'YYYY-MM-DD')`);
      binds.startDate = startDate;
    }

    if (endDate) {
      whereClauses.push(`trunc(created_at) <= to_date(:endDate, 'YYYY-MM-DD')`);
      binds.endDate = endDate;
    }

    const whereSql = whereClauses.length ? `where ${whereClauses.join(' and ')}` : '';

    const countRes = await connection.execute(
      `select count(*) as total_count from VW_ACTIVITY_LOGS ${whereSql}`,
      binds,
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    const totalCount = Number(countRes.rows[0]?.TOTAL_COUNT || 0);

    const dataBinds = { ...binds, offset, limit };
    const rows = await connection.execute(
      `select log_id, username, action_type, target_entity, target_id, details, created_at, source_type
       from VW_ACTIVITY_LOGS
       ${whereSql}
       order by created_at desc, log_id desc
       offset :offset rows fetch next :limit rows only`,
      dataBinds,
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );

    res.json({
      data: rows.rows,
      pagination: {
        total: totalCount,
        page,
        limit,
        totalPages: Math.ceil(totalCount / limit) || 1,
      },
    });
  } catch (err) {
    console.error('Error fetching activity logs:', err);
    res.status(500).json({ message: 'Failed to load activity logs', error: err.message });
  } finally {
    if (connection) {
      try { await connection.close(); } catch (e) {}
    }
  }
};

exports.getPasswordResetRequests = async (req, res) => {
  let connection;
  try {
    connection = await db.getConnection();
    const rows = await queryRows(
      connection,
      `select request_id,
              staff_id,
              staff_name,
              username,
              email,
              request_message,
              status,
              requested_at,
              reviewed_by_admin,
              reviewed_at
       from VW_PASSWORD_RESET_NOTIFICATIONS
       order by
         case status when 'Pending' then 1 when 'Approved' then 2 else 3 end,
         requested_at desc
       fetch first 25 rows only`
    );
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Failed to load password reset requests' });
  } finally {
    if (connection) await connection.close();
  }
};

async function reviewPasswordResetRequest(req, res, fallbackStatus) {
  const requestId = Number(req.params.id);
  const status = req.body?.status || fallbackStatus || 'Approved';
  let connection;
  try {
    connection = await db.getConnection();
    await connection.execute(
      `update PASSWORD_RESET_REQUESTS
       set status = :status,
           reviewed_by_admin = :adminId,
           reviewed_at = sysdate
       where request_id = :requestId`,
      { status, adminId: req.user.user_id, requestId }
    );
    await connection.commit();

    await logActivity({
      userId: req.user?.user_id,
      username: req.user?.username,
      actionType: 'STAFF_PASSWORD_RESET',
      targetEntity: 'PasswordResetRequest',
      targetId: requestId,
      details: `${status} password reset request #${requestId}`,
      ipAddress: req.ip,
    });

    res.json({ message: `Password reset request ${status.toLowerCase()} successfully` });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Failed to update password reset request' });
  } finally {
    if (connection) await connection.close();
  }
}

exports.reviewPasswordResetRequest = (req, res) => reviewPasswordResetRequest(req, res);
exports.approvePasswordResetRequest = (req, res) => reviewPasswordResetRequest(req, res, 'Approved');
exports.rejectPasswordResetRequest = (req, res) => reviewPasswordResetRequest(req, res, 'Rejected');

exports.getSystemStatus = async (req, res) => {
  let connection;
  try {
    connection = await db.getConnection();
    const rows = await queryRows(
      connection,
      `select
         (select count(*) from BOOKS) as total_books,
         (select nvl(sum(total_qty), 0) from BOOKS) as total_copies,
         (select nvl(sum(available_qty), 0) from BOOKS) as total_available_copies,
         (select count(*) from MEMBERS) as total_members,
         (select count(*) from BORROW_RECORDS where status in ('Borrowed', 'Overdue')) as active_loans,
         (select count(*) from RETURN_RECORDS) as total_returned,
         (select count(*) from RESERVATIONS where status = 'Pending') as pending_reservations,
         (select count(*) from FINES where fine_status = 'Unpaid') as unpaid_fines,
         (select count(*) from LOGIN_USERS) as total_users,
         (select count(*) from BARCODE_LOGS) as barcode_logs,
         (select count(*) from SYSTEM_ACTIVITY_LOGS) as system_logs,
         sysdate as checked_at
       from dual`
    );

    let dbVersion = 'Oracle database connected (version visibility unavailable)';
    try {
      const verRes = await queryRows(connection, `select banner from v$version fetch first 1 rows only`);
      if (verRes.length && verRes[0].BANNER) dbVersion = verRes[0].BANNER;
    } catch (e) {}

    res.json({
      ...(rows[0] || {}),
      db_version: dbVersion,
      db_status: 'Connected & Healthy (Pool Active)',
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Failed to load system status' });
  } finally {
    if (connection) await connection.close();
  }
};

exports.getBorrowSettings = async (req, res) => {
  let connection;
  try {
    connection = await db.getConnection();
    const settings = await getLibrarySettings(connection);
    res.json(toClientSettings(settings));
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Failed to load settings' });
  } finally {
    if (connection) await connection.close();
  }
};

exports.updateBorrowSettings = async (req, res) => {
  let connection;
  try {
    connection = await db.getConnection();
    const settings = await updateLibrarySettings(connection, req.body || {});

    await logActivity({
      userId: req.user?.user_id,
      username: req.user?.username,
      actionType: 'SETTINGS_UPDATE',
      targetEntity: 'SystemSettings',
      targetId: null,
      details: `Updated system settings: Max Borrow: ${settings.MAX_BORROW_LIMIT?.value}, Duration: ${settings.BORROW_DURATION_DAYS?.value}d, Fine: $${settings.FINE_PER_LATE_DAY?.value}/d, Exp: ${settings.RESERVATION_EXPIRATION_DAYS?.value}d`,
      ipAddress: req.ip,
    });

    res.json({
      message: 'System settings saved successfully to Oracle Database.',
      ...toClientSettings(settings),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Failed to update settings' });
  } finally {
    if (connection) await connection.close();
  }
};

exports.getOpeningHours = async (req, res) => {
  let connection;
  try {
    connection = await db.getConnection();
    const settings = await getLibrarySettings(connection);
    const rows = await queryRows(connection,
      `select holiday_id, holiday_name, to_char(holiday_date, 'YYYY-MM-DD') as holiday_date,
              description, holiday_status, to_char(updated_at, 'YYYY-MM-DD HH24:MI:SS') as updated_at
       from LIBRARY_HOLIDAYS order by holiday_date, holiday_name`);
    res.json({ weekly_hours: normalizeSchedule(settings.LIBRARY_WEEKLY_HOURS?.text || DEFAULT_WEEKLY_HOURS), holidays: rows });
  } catch (err) {
    console.error('Failed to load opening hours and holidays:', err);
    res.status(500).json({ message: 'Failed to load opening hours and holidays.' });
  } finally {
    if (connection) await connection.close();
  }
};

exports.updateOpeningHours = async (req, res) => {
  let connection;
  try {
    if (!req.body?.weekly_hours || typeof req.body.weekly_hours !== 'object' || Array.isArray(req.body.weekly_hours)) {
      return res.status(400).json({ message: 'A weekly_hours schedule object is required.' });
    }
    const schedule = normalizeSchedule(req.body?.weekly_hours);
    connection = await db.getConnection();
    await connection.execute(
      `merge into LIBRARY_SETTINGS s
       using (select 'LIBRARY_WEEKLY_HOURS' setting_key from dual) src
       on (s.setting_key = src.setting_key)
       when matched then update set s.setting_text = :schedule, s.updated_at = sysdate
       when not matched then insert (setting_key, setting_value, setting_label, description, setting_text, updated_at)
         values (src.setting_key, 0, 'Weekly Opening Hours', 'Weekly opening schedule in Cambodia local time', :schedule, sysdate)`,
      { schedule: JSON.stringify(schedule) }
    );
    await connection.commit();
    res.json({ message: 'Weekly opening hours saved.', weekly_hours: schedule });
  } catch (err) {
    if (connection) { try { await connection.rollback(); } catch (ignored) {} }
    res.status(err.message?.includes('must') ? 400 : 500).json({ message: err.message || 'Failed to save opening hours.' });
  } finally {
    if (connection) await connection.close();
  }
};

function validateHoliday(body = {}) {
  const name = String(body.holiday_name || '').trim();
  const date = String(body.holiday_date || '').trim();
  const description = String(body.description || '').trim();
  const status = String(body.holiday_status || 'Active').trim();
  if (!name || name.length > 200) throw new Error('Holiday name is required and must be 200 characters or fewer.');
  const parsedDate = /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(`${date}T00:00:00Z`) : null;
  if (!parsedDate || Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== date) {
    throw new Error('Enter a valid holiday date.');
  }
  if (description.length > 1000) throw new Error('Holiday description must be 1,000 characters or fewer.');
  if (!['Active', 'Inactive'].includes(status)) throw new Error('Holiday status must be Active or Inactive.');
  return { name, date, description: description || null, status };
}

exports.getHolidays = async (req, res) => {
  let connection;
  try {
    connection = await db.getConnection();
    const rows = await queryRows(connection,
      `select holiday_id, holiday_name, to_char(holiday_date, 'YYYY-MM-DD') as holiday_date,
              description, holiday_status, to_char(updated_at, 'YYYY-MM-DD HH24:MI:SS') as updated_at
       from LIBRARY_HOLIDAYS order by holiday_date, holiday_name`);
    res.json(rows);
  } catch (err) {
    console.error('Failed to load holidays:', err);
    res.status(500).json({ message: 'Failed to load holidays.' });
  } finally {
    if (connection) await connection.close();
  }
};

exports.createHoliday = async (req, res) => {
  let connection;
  try {
    const item = validateHoliday(req.body);
    connection = await db.getConnection();
    const idResult = await connection.execute('select seq_library_holidays.nextval as holiday_id from dual', [], { outFormat: oracledb.OUT_FORMAT_OBJECT });
    const id = Number(idResult.rows[0].HOLIDAY_ID);
    await connection.execute(
      `insert into LIBRARY_HOLIDAYS (holiday_id, holiday_name, holiday_date, description, holiday_status, created_at, updated_at)
       values (:id, :name, to_date(:holidayDate, 'YYYY-MM-DD'), :description, :status, sysdate, sysdate)`,
      { id, name: item.name, holidayDate: item.date, description: item.description, status: item.status }
    );
    await connection.commit();
    res.status(201).json({ message: 'Holiday added.', holiday: { ...item, holiday_id: id } });
  } catch (err) {
    if (connection) { try { await connection.rollback(); } catch (ignored) {} }
    const duplicate = err.errorNum === 1;
    res.status(duplicate ? 409 : err.message?.startsWith('Holiday') || err.message?.startsWith('Enter a valid') ? 400 : 500)
      .json({ message: duplicate ? 'A holiday is already configured for that date.' : err.message || 'Failed to add holiday.' });
  } finally {
    if (connection) await connection.close();
  }
};

exports.updateHoliday = async (req, res) => {
  let connection;
  try {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id < 1) return res.status(400).json({ message: 'Invalid holiday ID.' });
    const item = validateHoliday(req.body);
    connection = await db.getConnection();
    const result = await connection.execute(
      `update LIBRARY_HOLIDAYS
       set holiday_name = :name, holiday_date = to_date(:holidayDate, 'YYYY-MM-DD'),
           description = :description, holiday_status = :status, updated_at = sysdate
       where holiday_id = :id`,
      { id, name: item.name, holidayDate: item.date, description: item.description, status: item.status }
    );
    if (!result.rowsAffected) return res.status(404).json({ message: 'Holiday not found.' });
    await connection.commit();
    res.json({ message: 'Holiday updated.', holiday: { ...item, holiday_id: id } });
  } catch (err) {
    if (connection) { try { await connection.rollback(); } catch (ignored) {} }
    const duplicate = err.errorNum === 1;
    res.status(duplicate ? 409 : err.message?.startsWith('Holiday') || err.message?.startsWith('Enter a valid') ? 400 : 500)
      .json({ message: duplicate ? 'A holiday is already configured for that date.' : err.message || 'Failed to update holiday.' });
  } finally {
    if (connection) await connection.close();
  }
};

exports.deleteHoliday = async (req, res) => {
  let connection;
  try {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id < 1) return res.status(400).json({ message: 'Invalid holiday ID.' });
    connection = await db.getConnection();
    const result = await connection.execute('delete from LIBRARY_HOLIDAYS where holiday_id = :id', { id });
    if (!result.rowsAffected) return res.status(404).json({ message: 'Holiday not found.' });
    await connection.commit();
    res.json({ message: 'Holiday deleted.' });
  } catch (err) {
    if (connection) { try { await connection.rollback(); } catch (ignored) {} }
    res.status(500).json({ message: 'Failed to delete holiday.' });
  } finally {
    if (connection) await connection.close();
  }
};

exports.downloadBackup = async (req, res) => {
  let connection;
  try {
    connection = await db.getConnection();
    const report = {
      generated_at: new Date().toISOString(),
      generated_by: req.user.username,
      system: 'Advanced Library Management System Using Oracle Database',
      tables: {
        AUTHORS: await queryRows(connection, `select * from AUTHORS order by author_id`),
        CATEGORIES: await queryRows(connection, `select * from CATEGORIES order by category_id`),
        BOOKS: await queryRows(connection, `select * from BOOKS order by book_id`),
        BOOK_ITEMS: await queryRows(connection, `select * from BOOK_ITEMS order by item_id`),
        MEMBERS: await queryRows(connection, `select * from MEMBERS order by member_id`),
        BORROW_RECORDS: await queryRows(connection, `select * from BORROW_RECORDS order by borrow_id`),
        RETURN_RECORDS: await queryRows(connection, `select * from RETURN_RECORDS order by return_id`),
        RESERVATIONS: await queryRows(connection, `select * from RESERVATIONS order by reservation_id`),
        FINES: await queryRows(connection, `select * from FINES order by fine_id`),
        BARCODE_LOGS: await queryRows(connection, `select * from BARCODE_LOGS order by log_id`),
        SYSTEM_ACTIVITY_LOGS: await queryRows(connection, `select * from SYSTEM_ACTIVITY_LOGS order by log_id`),
        LOGIN_USERS: await queryRows(connection, `select user_id, username, role, status from LOGIN_USERS order by user_id`),
      },
    };

    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', 'attachment; filename="library-backup.json"');
    res.send(JSON.stringify(report, null, 2));
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Failed to create backup report' });
  } finally {
    if (connection) await connection.close();
  }
};

exports.getPermissions = async (req, res) => {
  const target = String(req.query.target || 'Staff').trim();
  let connection;
  try {
    connection = await db.getConnection();
    let rows = await queryRows(
      connection,
      `select permission_key, is_allowed from STAFF_PERMISSIONS where lower(trim(role)) = lower(trim(:target)) order by permission_key`,
      { target }
    );
    if (!rows.length && target.toLowerCase() !== 'staff') {
      rows = await queryRows(
        connection,
        `select permission_key, is_allowed from STAFF_PERMISSIONS where lower(trim(role)) = 'staff' order by permission_key`
      );
    }
    const permissions = {};
    rows.forEach(r => {
      permissions[r.PERMISSION_KEY] = Number(r.IS_ALLOWED);
    });

    // Ensure all Semester 2 keys exist in the response
    const REQUIRED_PERMS = [
      'DASHBOARD', 'VIEW_NOTIFICATIONS',
      'VIEW_BOOKS', 'ADD_BOOK', 'EDIT_BOOK', 'DELETE_BOOK', 'MANAGE_INVENTORY',
      'VIEW_MEMBERS', 'ADD_MEMBER', 'EDIT_MEMBER', 'DELETE_MEMBER',
      'BORROW_BOOK', 'RETURN_BOOK', 'VIEW_RESERVATIONS', 'ADD_RESERVATION', 'MANAGE_RESERVATIONS',
      'MANAGE_PAYMENTS', 'BARCODE_SEARCH', 'VIEW_REPORTS', 'EXPORT_REPORTS',
      'MANAGE_STAFF', 'SETTINGS'
    ];
    REQUIRED_PERMS.forEach(p => {
      if (permissions[p] === undefined) {
        permissions[p] = (target.toLowerCase() === 'admin') ? 1 : 0;
      }
    });

    res.json({ target, permissions });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Failed to load permissions' });
  } finally {
    if (connection) await connection.close();
  }
};

exports.updatePermissions = async (req, res) => {
  const target = String(req.body.target || 'Staff').trim();
  const { permissions } = req.body;

  // Protect Admin account from unauthorized privilege modifications
  if (target.toLowerCase() === 'admin') {
    return res.status(403).json({ message: 'Administrator permissions cannot be modified.' });
  }

  if (!permissions || typeof permissions !== 'object') {
    return res.status(400).json({ message: 'Invalid permissions payload' });
  }

  let connection;
  try {
    connection = await db.getConnection();
    for (const [key, isAllowed] of Object.entries(permissions)) {
      const normalizedKey = String(key || '').trim().toUpperCase();
      // Staff accounts must never be granted administrator-only keys
      const val = (normalizedKey === 'MANAGE_STAFF' || normalizedKey === 'SETTINGS')
        ? 0
        : (isAllowed ? 1 : 0);
      await connection.execute(
        `merge into STAFF_PERMISSIONS p
         using (select :target role, upper(trim(:key)) permission_key, :val is_allowed from dual) src
         on (lower(trim(p.role)) = lower(trim(src.role)) and p.permission_key = src.permission_key)
         when matched then
           update set p.is_allowed = src.is_allowed
         when not matched then
           insert (role, permission_key, is_allowed)
           values (src.role, src.permission_key, src.is_allowed)`,
        { target, key: normalizedKey, val }
      );
    }
    await connection.commit();

    await logActivity({
      userId: req.user?.user_id,
      username: req.user?.username,
      actionType: 'PERMISSIONS_UPDATE',
      targetEntity: 'StaffPermissions',
      targetId: null,
      details: `Updated permissions for "${target}"`,
      ipAddress: req.ip,
    });

    const rows = await queryRows(
      connection,
      `select permission_key, is_allowed from STAFF_PERMISSIONS where lower(trim(role)) = lower(trim(:target))`,
      { target }
    );
    const updated = {};
    rows.forEach(r => {
      updated[r.PERMISSION_KEY] = Number(r.IS_ALLOWED);
    });

    res.json({
      message: `Staff permissions for "${target}" updated successfully in Oracle Database`,
      permissions: updated
    });
  } catch (err) {
    console.error(err);
    if (connection) {
      try { await connection.rollback(); } catch (ignored) {}
    }
    res.status(400).json({ message: 'Failed to update permissions', error: err.message });
  } finally {
    if (connection) await connection.close();
  }
};

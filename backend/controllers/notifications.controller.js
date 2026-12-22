const db = require('../db');
const oracledb = require('oracledb');
const { syncAutomatedNotifications } = require('../utils/notificationService');
const { getUserPermissions } = require('../middleware/permission.middleware');

const ADMIN_ONLY_NOTIFICATION_TYPES = new Set(['PASSWORD_RESET', 'STAFF_PASSWORD_RESET', 'SYSTEM_SECURITY']);

function getAllowedNotificationTypesForStaff(perms) {
  const allowed = [];
  if (perms.RETURN_BOOK === 1) {
    allowed.push('OVERDUE', 'DUE_TODAY');
  }
  if (perms.VIEW_BOOKS === 1 || perms.MANAGE_INVENTORY === 1 || perms.DASHBOARD === 1) {
    allowed.push('LOW_STOCK');
  }
  if (perms.VIEW_RESERVATIONS === 1 || perms.MANAGE_RESERVATIONS === 1) {
    allowed.push('NEW_RESERVATION', 'RESERVATION_EXPIRING');
  }
  return allowed;
}

exports.getNotifications = async (req, res) => {
  await syncAutomatedNotifications();

  const isAdmin = String(req.user?.role || '').trim().toLowerCase() === 'admin';
  let connection;
  try {
    connection = await db.getConnection();

    let rows = [];
    if (isAdmin) {
      const result = await connection.execute(
        `select notification_id, notification_type, title, message, link_url, related_id, is_read, created_at
         from NOTIFICATIONS
         order by created_at desc, notification_id desc
         fetch first 50 rows only`,
        [],
        { outFormat: oracledb.OUT_FORMAT_OBJECT }
      );
      rows = result.rows;
    } else {
      const perms = await getUserPermissions(connection, req.user);
      const allowedTypes = getAllowedNotificationTypesForStaff(perms);
      if (allowedTypes.length > 0) {
        const result = await connection.execute(
          `select notification_id, notification_type, title, message, link_url, related_id, is_read, created_at
           from NOTIFICATIONS
           order by created_at desc, notification_id desc
           fetch first 60 rows only`,
          [],
          { outFormat: oracledb.OUT_FORMAT_OBJECT }
        );
        const allowedSet = new Set(allowedTypes);
        rows = result.rows
          .filter(r => {
            const t = String(r.NOTIFICATION_TYPE || '').toUpperCase();
            return !ADMIN_ONLY_NOTIFICATION_TYPES.has(t) && allowedSet.has(t);
          })
          .map(r => {
            // Ensure staff only navigate to pages they have permission to view
            const item = { ...r };
            if (item.LINK_URL === 'return.html' && perms.RETURN_BOOK !== 1) {
              item.LINK_URL = perms.BORROW_BOOK === 1 ? 'borrow.html' : 'dashboard.html';
            } else if (item.LINK_URL === 'books.html' && perms.VIEW_BOOKS !== 1) {
              item.LINK_URL = 'dashboard.html';
            } else if (item.LINK_URL === 'reservations.html' && perms.VIEW_RESERVATIONS !== 1) {
              item.LINK_URL = 'dashboard.html';
            }
            return item;
          })
          .slice(0, 40);
      }
    }

    const unreadCount = rows.filter(r => Number(r.IS_READ) === 0).length;

    res.json({
      unread_count: unreadCount,
      notifications: rows,
    });
  } catch (err) {
    console.error('Error fetching notifications:', err);
    res.status(500).json({ message: 'Failed to fetch notifications' });
  } finally {
    if (connection) {
      try { await connection.close(); } catch (e) {}
    }
  }
};

exports.markAsRead = async (req, res) => {
  const id = Number(req.params.id);
  const isAdmin = String(req.user?.role || '').trim().toLowerCase() === 'admin';
  let connection;
  try {
    connection = await db.getConnection();
    if (isAdmin) {
      await connection.execute(
        `update NOTIFICATIONS set is_read = 1 where notification_id = :id`,
        { id }
      );
    } else {
      const perms = await getUserPermissions(connection, req.user);
      const allowedTypes = getAllowedNotificationTypesForStaff(perms);
      if (!allowedTypes.length) {
        return res.status(403).json({ message: 'No notification permissions granted.' });
      }
      const checkRes = await connection.execute(
        `select notification_type from NOTIFICATIONS where notification_id = :id`,
        { id },
        { outFormat: oracledb.OUT_FORMAT_OBJECT }
      );
      if (!checkRes.rows.length) {
        return res.status(404).json({ message: 'Notification not found' });
      }
      const nType = String(checkRes.rows[0].NOTIFICATION_TYPE || '').toUpperCase();
      if (ADMIN_ONLY_NOTIFICATION_TYPES.has(nType) || !allowedTypes.includes(nType)) {
        return res.status(403).json({ message: 'You do not have permission to update this notification.' });
      }
      await connection.execute(
        `update NOTIFICATIONS set is_read = 1 where notification_id = :id`,
        { id }
      );
    }
    await connection.commit();
    res.json({ message: 'Notification marked as read' });
  } catch (err) {
    res.status(500).json({ message: 'Failed to update notification' });
  } finally {
    if (connection) {
      try { await connection.close(); } catch (e) {}
    }
  }
};

exports.markAllAsRead = async (req, res) => {
  const isAdmin = String(req.user?.role || '').trim().toLowerCase() === 'admin';
  let connection;
  try {
    connection = await db.getConnection();
    if (isAdmin) {
      await connection.execute(`update NOTIFICATIONS set is_read = 1 where is_read = 0`);
    } else {
      const perms = await getUserPermissions(connection, req.user);
      const allowedTypes = getAllowedNotificationTypesForStaff(perms);
      for (const nType of allowedTypes) {
        await connection.execute(
          `update NOTIFICATIONS set is_read = 1 where is_read = 0 and upper(notification_type) = :nType`,
          { nType }
        );
      }
    }
    await connection.commit();
    res.json({ message: 'All authorized notifications marked as read' });
  } catch (err) {
    res.status(500).json({ message: 'Failed to mark all as read' });
  } finally {
    if (connection) {
      try { await connection.close(); } catch (e) {}
    }
  }
};

exports.deleteNotification = async (req, res) => {
  const id = Number(req.params.id);
  const isAdmin = String(req.user?.role || '').trim().toLowerCase() === 'admin';
  if (!isAdmin) {
    return res.status(403).json({ message: 'Only administrators can delete notification records.' });
  }
  let connection;
  try {
    connection = await db.getConnection();
    await connection.execute(`delete from NOTIFICATIONS where notification_id = :id`, { id });
    await connection.commit();
    res.json({ message: 'Notification deleted' });
  } catch (err) {
    res.status(500).json({ message: 'Failed to delete notification' });
  } finally {
    if (connection) {
      try { await connection.close(); } catch (e) {}
    }
  }
};

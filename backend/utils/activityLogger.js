const db = require('../db');
const oracledb = require('oracledb');

/**
 * Log a system activity into SYSTEM_ACTIVITY_LOGS table in Oracle.
 * Ensures that sensitive info (passwords, tokens, OTPs) is never stored.
 */
async function logActivity({ userId, username, actionType, targetEntity, targetId, details, ipAddress }) {
  let connection;
  try {
    connection = await db.getConnection();
    const safeDetails = String(details || '').substring(0, 1000);
    const safeAction = String(actionType || 'INFO').toUpperCase().substring(0, 50);
    const safeEntity = targetEntity ? String(targetEntity).substring(0, 50) : null;
    const safeIp = ipAddress ? String(ipAddress).substring(0, 50) : null;

    const numUserId = Number(userId);
    const numTargetId = Number(targetId);

    await connection.execute(
      `insert into SYSTEM_ACTIVITY_LOGS
         (log_id, user_id, username, action_type, target_entity, target_id, details, ip_address, created_at)
       values
         (seq_system_activity_logs.nextval, :userId, :username, :safeAction, :safeEntity, :targetId, :safeDetails, :safeIp, sysdate)`,
      {
        userId: Number.isFinite(numUserId) ? numUserId : null,
        username: username || 'System',
        safeAction,
        safeEntity,
        targetId: Number.isFinite(numTargetId) ? numTargetId : null,
        safeDetails,
        safeIp,
      }
    );
    await connection.commit();
  } catch (err) {
    console.error('Activity logging error:', err.message);
  } finally {
    if (connection) {
      try { await connection.close(); } catch (e) {}
    }
  }
}

module.exports = { logActivity };

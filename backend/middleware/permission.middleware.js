const db = require('../db');
const oracledb = require('oracledb');

function normalizeRole(role) {
  return String(role || '').trim().toLowerCase();
}

/**
 * Resolve effective permission map for a user (Admin gets all = 1, Staff merges role defaults + username overrides).
 */
async function getUserPermissions(connection, user) {
  const userRole = normalizeRole(user && user.role);
  const permissions = {};

  if (userRole === 'admin') {
    Object.keys(db.DEFAULT_STAFF_PERMISSIONS || {}).forEach(k => {
      permissions[k] = 1;
    });
    return permissions;
  }

  Object.keys(db.DEFAULT_STAFF_PERMISSIONS || {}).forEach(k => {
    permissions[k] = 0;
  });

  const username = String(user && user.username || '').trim().toLowerCase();
  const result = await connection.execute(
    `select upper(trim(permission_key)) as permission_key, is_allowed, lower(trim(role)) as role_key
     from STAFF_PERMISSIONS
     where lower(trim(role)) = 'staff' or lower(trim(role)) = :username`,
    { username },
    { outFormat: oracledb.OUT_FORMAT_OBJECT }
  );

  // First apply generic Staff role permissions
  result.rows
    .filter(r => r.ROLE_KEY === 'staff')
    .forEach(r => {
      permissions[r.PERMISSION_KEY] = Number(r.IS_ALLOWED);
    });

  // Then apply user-specific overrides if any exist
  result.rows
    .filter(r => username && r.ROLE_KEY === username)
    .forEach(r => {
      permissions[r.PERMISSION_KEY] = Number(r.IS_ALLOWED);
    });

  // Never allow Staff role escalation into Admin-only security keys
  permissions.MANAGE_STAFF = 0;
  permissions.SETTINGS = 0;

  return permissions;
}

/**
 * Check if a user has at least one of the specified permission keys.
 */
async function checkPermissions(req, ...permissionKeys) {
  const userRole = normalizeRole(req.user && req.user.role);
  if (!userRole) return { authenticated: false, allowed: false, permissions: {} };
  if (userRole === 'admin') return { authenticated: true, allowed: true, permissions: null };

  let connection;
  try {
    connection = await db.getConnection();
    const permissions = await getUserPermissions(connection, req.user);
    const allowed = permissionKeys.some(key => Number(permissions[String(key).toUpperCase()]) === 1);
    return { authenticated: true, allowed, permissions };
  } finally {
    if (connection) {
      try { await connection.close(); } catch (ignored) {}
    }
  }
}

function requirePermission(permissionKey) {
  return requireAnyPermission(permissionKey);
}

function requireAnyPermission(...permissionKeys) {
  const keys = permissionKeys.flat().filter(Boolean);
  return async (req, res, next) => {
    try {
      const check = await checkPermissions(req, ...keys);
      if (!check.authenticated) {
        return res.status(401).json({ message: 'Authentication required' });
      }
      if (!check.allowed) {
        return res.status(403).json({
          message: `Authorization error: You do not have permission (${keys.join(' or ')}) to perform this action.`
        });
      }
      if (check.permissions) {
        req.userPermissions = check.permissions;
      }
      next();
    } catch (err) {
      console.error('Permission middleware error:', err);
      res.status(500).json({ message: 'Permission verification failed', error: err.message });
    }
  };
}

module.exports = {
  requirePermission,
  requireAnyPermission,
  getUserPermissions,
  normalizeRole,
};

function normalizeRole(role) {
  return String(role || '').trim().toLowerCase();
}

function requireRole(...roles) {
  const allowedRoles = roles.flat().map(normalizeRole);

  return (req, res, next) => {
    try {
      const userRole = normalizeRole(req.user && req.user.role);
      if (!userRole) return res.status(403).json({ message: 'Forbidden: role required' });
      if (!allowedRoles.includes(userRole)) {
        return res.status(403).json({ message: 'Forbidden: insufficient role' });
      }
      next();
    } catch (err) {
      next(err);
    }
  };
}

module.exports = { requireRole };

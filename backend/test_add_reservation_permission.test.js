const test = require('node:test');
const assert = require('node:assert/strict');
const db = require('./db');
const router = require('./routes/reservations.routes');

test('adding reservations requires its own permission, independently of managing holds', async () => {
  const original = db.getConnection;
  let add = 0;
  db.getConnection = async () => ({
    async execute() { return { rows: [
      { ROLE_KEY: 'staff', PERMISSION_KEY: 'MANAGE_RESERVATIONS', IS_ALLOWED: 1 - add },
      { ROLE_KEY: 'staff', PERMISSION_KEY: 'ADD_RESERVATION', IS_ALLOWED: add },
      { ROLE_KEY: 'staff', PERMISSION_KEY: 'VIEW_RESERVATIONS', IS_ALLOWED: 1 },
    ] }; }, async close() {},
  });
  try {
    for (const routePath of ['/', '/options']) {
      const route = router.stack.find(layer => layer.route?.path === routePath && layer.route.methods[routePath === '/' ? 'post' : 'get']).route;
      for (const grant of [0, 1]) {
        add = grant;
        const req = { user: { role: 'Staff', username: 'librarian' } };
        for (const middleware of route.stack.slice(0, -1)) {
          let passed = false;
          const res = { status(code) { this.code = code; return this; }, json() {} };
          await middleware.handle(req, res, () => { passed = true; });
          if (middleware === route.stack[route.stack.length - 2]) {
            assert.equal(passed, grant === 1);
            if (!grant) assert.equal(res.code, 403);
          }
        }
      }
    }
  } finally { db.getConnection = original; }
});

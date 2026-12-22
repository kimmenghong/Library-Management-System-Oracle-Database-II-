const test = require('node:test');
const assert = require('node:assert/strict');
const db = require('./db');
const authController = require('./controllers/auth.controller');

function createResponse() {
  return {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; return this; },
  };
}

test('shared recovery email offers only the primary Admin and Staff accounts', async () => {
  const originalGetConnection = db.getConnection;
  const originalRecoveryEmail = process.env.PASSWORD_RESET_EMAIL;
  process.env.PASSWORD_RESET_EMAIL = 'recovery@example.test';
  let recoveryQuery = '';
  db.getConnection = async () => ({
    async execute(sql) {
      recoveryQuery = sql;
      return { rows: [
        { USER_ID: 1001, USERNAME: 'admin', ROLE: 'Admin', STATUS: 'Active' },
        { USER_ID: 1002, USERNAME: 'staff', ROLE: 'Staff', STATUS: 'Active' },
      ] };
    },
    async rollback() {},
    async close() {},
  });

  try {
    const response = createResponse();
    await authController.sendStaffOtp({ body: { identifier: 'recovery@example.test' } }, response);
    assert.equal(response.statusCode, 200);
    assert.equal(response.body.account_selection_required, true);
    assert.deepEqual(response.body.accounts.map(account => account.role), ['Admin', 'Staff']);
    assert.match(recoveryQuery, /lower\(trim\(lu\.username\)\) in \('admin', 'staff'\)/i);
  } finally {
    db.getConnection = originalGetConnection;
    if (originalRecoveryEmail === undefined) delete process.env.PASSWORD_RESET_EMAIL;
    else process.env.PASSWORD_RESET_EMAIL = originalRecoveryEmail;
  }
});

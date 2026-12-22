const test = require('node:test');
const assert = require('node:assert/strict');
const db = require('./db');
const dashboardController = require('./controllers/dashboard.controller');
const membersController = require('./controllers/members.controller');

function createResponse() {
  return {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; return this; },
  };
}

test('top books query loads covers from BOOK_IMAGES instead of a nonexistent view column', async () => {
  const originalGetConnection = db.getConnection;
  let executedSql = '';
  db.getConnection = async () => ({
    async execute(sql) {
      executedSql = sql;
      return { rows: [{ BOOK_ID: 1, TITLE: 'Example', IMAGE_URL: '/uploads/example.jpg' }] };
    },
    async close() {},
  });

  try {
    const response = createResponse();
    await dashboardController.getTopBooks({}, response);
    assert.equal(response.statusCode, 200);
    assert.match(executedSql, /from VW_TOP_BORROWED_BOOKS v/i);
    assert.match(executedSql, /from BOOK_IMAGES bi/i);
    assert.equal(response.body[0].IMAGE_URL, '/uploads/example.jpg');
  } finally {
    db.getConnection = originalGetConnection;
  }
});

test('member statistics use independent Oracle scalar queries', async () => {
  const originalGetConnection = db.getConnection;
  let executedSql = '';
  db.getConnection = async () => ({
    async execute(sql) {
      executedSql = sql;
      return { rows: [{ TOTAL_MEMBERS: 2, ACTIVE_MEMBERS: 2, INACTIVE_MEMBERS: 0, ACTIVE_BORROWERS: 1 }] };
    },
    async close() {},
  });

  try {
    const response = createResponse();
    await membersController.getMemberStats({}, response);
    assert.equal(response.statusCode, 200);
    assert.match(executedSql, /from dual/i);
    assert.match(executedSql, /select count\(\*\) from MEMBERS where status = 'Active'/i);
    assert.deepEqual(response.body, {
      TOTAL_MEMBERS: 2,
      ACTIVE_MEMBERS: 2,
      INACTIVE_MEMBERS: 0,
      ACTIVE_BORROWERS: 1,
    });
  } finally {
    db.getConnection = originalGetConnection;
  }
});

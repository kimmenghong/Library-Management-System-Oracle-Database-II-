const test = require('node:test');
const assert = require('node:assert/strict');
const db = require('./db');
const dashboardController = require('./controllers/dashboard.controller');
const membersController = require('./controllers/members.controller');
const reservationsController = require('./controllers/reservations.controller');
const barcodeController = require('./controllers/barcode.controller');

function responseCapture() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
}

test('staff dashboard with view-only permissions returns aggregates without patron or finance rows', async () => {
  const originalGetConnection = db.getConnection;
  const statements = [];
  db.getConnection = async () => ({
    async execute(sql) {
      statements.push(sql);
      return {
        rows: [{
          AVAILABLE_COPIES: 4,
          CURRENTLY_BORROWED: 2,
          OVERDUE_BOOKS: 1,
          BORROWED_TODAY: 1,
          RETURNED_TODAY: 0,
          PENDING_RESERVATIONS: 3,
        }],
      };
    },
    async close() {},
  });

  try {
    const res = responseCapture();
    await dashboardController.getStaffOperations({
      user: { role: 'Staff' },
      userPermissions: { RETURN_BOOK: 0, BORROW_BOOK: 0, VIEW_RESERVATIONS: 0 },
    }, res);

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.summary.AVAILABLE_COPIES, 4);
    assert.equal(res.body.summary.PENDING_RESERVATIONS, null);
    assert.deepEqual(res.body.due_today, []);
    assert.deepEqual(res.body.overdue_books, []);
    assert.deepEqual(res.body.pending_reservations, []);
    assert.deepEqual(res.body.recent_borrows, []);
    assert.deepEqual(res.body.recent_returns, []);
    assert.equal(statements.length, 1);
    assert.doesNotMatch(statements.join('\n'), /FINES|MEMBER_NAME|MEMBER_PHONE|MEMBER_EMAIL/i);
  } finally {
    db.getConnection = originalGetConnection;
  }
});

test('staff dashboard summary omits financial columns without payment permission', async () => {
  const originalGetConnection = db.getConnection;
  let statement = '';
  db.getConnection = async () => ({
    async execute(sql) {
      statement = sql;
      return { rows: [{ TOTAL_BOOKS: 5, TOTAL_AVAILABLE_BOOKS: 3, OVERDUE_BOOKS: 1 }] };
    },
    async close() {},
  });

  try {
    const res = responseCapture();
    await dashboardController.getSummary({
      user: { role: 'Staff' },
      userPermissions: { MANAGE_PAYMENTS: 0 },
    }, res);

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.total_books, 5);
    assert.equal(Object.hasOwn(res.body, 'UNPAID_FINE_AMOUNT'), false);
    assert.equal(Object.hasOwn(res.body, 'unpaid_fines'), false);
    assert.doesNotMatch(statement, /FINE/i);
  } finally {
    db.getConnection = originalGetConnection;
  }
});

test('member details do not query or return reservation and financial histories without those permissions', async () => {
  const originalGetConnection = db.getConnection;
  const statements = [];
  db.getConnection = async () => ({
    async execute(sql) {
      statements.push(sql);
      if (sql.includes('from MEMBERS where member_id')) {
        return { rows: [{ MEMBER_ID: 2, MEMBER_CODE: 'MBR-000002', FULL_NAME: 'Test Member' }] };
      }
      return { rows: [] };
    },
    async close() {},
  });

  try {
    const res = responseCapture();
    await membersController.getMemberDetails({
      params: { id: '2' },
      user: { role: 'Staff' },
      userPermissions: { VIEW_RESERVATIONS: 0, MANAGE_PAYMENTS: 0 },
    }, res);

    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body.reservations, []);
    assert.deepEqual(res.body.fines, []);
    assert.equal(statements.some(sql => /from RESERVATIONS/i.test(sql)), false);
    assert.equal(statements.some(sql => /left join FINES|from FINES/i.test(sql)), false);
  } finally {
    db.getConnection = originalGetConnection;
  }
});

test('reservation list excludes member contact fields without member-view permission', async () => {
  const originalGetConnection = db.getConnection;
  const statements = [];
  db.getConnection = async () => ({
    async execute(sql) {
      statements.push(sql);
      return { rows: sql.includes('count(*) as total_count') ? [{ TOTAL_COUNT: 0 }] : [] };
    },
    async close() {},
  });

  try {
    const res = responseCapture();
    await reservationsController.getReservations({
      query: {},
      user: { role: 'Staff' },
      userPermissions: { VIEW_MEMBERS: 0 },
    }, res);

    assert.equal(res.statusCode, 200);
    assert.doesNotMatch(statements[1], /MEMBER_PHONE|MEMBER_EMAIL/i);
  } finally {
    db.getConnection = originalGetConnection;
  }
});

test('barcode lookup omits active borrower and reservation identity without those permissions', async () => {
  const originalGetConnection = db.getConnection;
  const statements = [];
  db.getConnection = async () => ({
    async execute(sql) {
      statements.push(sql);
      return {
        rows: [{
          ITEM_ID: 1,
          ITEM_STATUS: 'Borrowed',
          TITLE: 'Test Book',
        }],
      };
    },
    async close() {},
  });

  try {
    const res = responseCapture();
    await barcodeController.getBookByBarcode({
      params: { barcode: 'copy-123' },
      user: { role: 'Staff' },
      userPermissions: { RETURN_BOOK: 0, VIEW_RESERVATIONS: 0 },
    }, res);

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.borrow_info, null);
    assert.equal(res.body.reservation_info, null);
    assert.equal(statements.length, 1);
  } finally {
    db.getConnection = originalGetConnection;
  }
});

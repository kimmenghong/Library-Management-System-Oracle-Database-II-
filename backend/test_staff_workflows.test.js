const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const db = require('./db');
const catalogController = require('./controllers/catalog.controller');
const borrowController = require('./controllers/borrow.controller');

function createMockRes() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

test('getPublicLibraryInfo returns configured values and nulls only blank DB fields', async () => {
  const originalGetConnection = db.getConnection;
  db.getConnection = async () => ({
    async execute() {
      return {
        rows: [
          { SETTING_KEY: 'LIBRARY_NAME', SETTING_TEXT: 'Advanced University Library' },
          { SETTING_KEY: 'LIBRARY_EMAIL', SETTING_TEXT: 'desk@university.edu' },
          { SETTING_KEY: 'LIBRARY_PHONE', SETTING_TEXT: '' },
          { SETTING_KEY: 'LIBRARY_ADDRESS', SETTING_TEXT: null },
        ],
      };
    },
    async close() {},
  });

  try {
    const res = createMockRes();
    await catalogController.getPublicLibraryInfo({}, res);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, {
      name: 'Advanced University Library',
      email: 'desk@university.edu',
      phone: null,
      address: null,
      opening_hours: null,
      location_url: null,
    });
  } finally {
    db.getConnection = originalGetConnection;
  }
});

test('borrowBook blocks duplicate active loans for the same member and book', async () => {
  const originalGetConnection = db.getConnection;
  let closed = false;
  db.getConnection = async () => ({
    async execute(sql) {
      if (sql.includes('from LIBRARY_SETTINGS')) {
        return {
          rows: [
            { SETTING_KEY: 'MAX_BORROW_LIMIT', SETTING_VALUE: 3 },
            { SETTING_KEY: 'BORROW_DURATION_DAYS', SETTING_VALUE: 7 },
          ],
        };
      }
      if (sql.includes('from MEMBERS')) {
        return { rows: [{ MEMBER_ID: 1001, MEMBER_CODE: 'MBR-001001', FULL_NAME: 'Sopheap K.', STATUS: 'Active' }] };
      }
      if (sql.includes('from LIBRARIANS')) {
        return { rows: [{ LIBRARIAN_ID: 1002 }] };
      }
      if (sql.includes('from BORROW_RECORDS') && sql.includes('active_count')) {
        return { rows: [{ ACTIVE_COUNT: 1 }] };
      }
      if (sql.includes('from BOOK_ITEMS bc')) {
        return { rows: [{ ITEM_ID: 502, BOOK_ID: 1001, ITEM_STATUS: 'Available', TITLE: 'Harry Potter', AVAILABLE_QTY: 2 }] };
      }
      if (sql.includes('from BOOK_ITEMS where item_id')) {
        return { rows: [{ ITEM_STATUS: 'Available' }] };
      }
      if (sql.includes('from BORROW_RECORDS br') && sql.includes('bi.book_id = :bookId')) {
        return { rows: [{ CNT: 1 }] };
      }
      return { rows: [] };
    },
    async close() {
      closed = true;
    },
  });

  try {
    const res = createMockRes();
    await borrowController.borrowBook(
      {
        body: { item_barcode: '1001-2', member_id: 1001 },
        user: { user_id: 1002, username: 'staff', role: 'Staff' },
        ip: '127.0.0.1',
      },
      res
    );
    assert.equal(res.statusCode, 400);
    assert.match(res.body.message, /Duplicate active borrowing is prevented/);
    assert.equal(closed, true);
  } finally {
    db.getConnection = originalGetConnection;
  }
});

test('frontend permission gates and staff workflows match scope rules', () => {
  const authJs = fs.readFileSync(path.join(__dirname, '../frontend/js/auth.js'), 'utf8');
  const apiJs = fs.readFileSync(path.join(__dirname, '../frontend/js/api.js'), 'utf8');
  const booksJs = fs.readFileSync(path.join(__dirname, '../frontend/js/books.js'), 'utf8');
  const borrowHtml = fs.readFileSync(path.join(__dirname, '../frontend/borrow.html'), 'utf8');
  const reportsHtml = fs.readFileSync(path.join(__dirname, '../frontend/reports.html'), 'utf8');
  const reservationsHtml = fs.readFileSync(path.join(__dirname, '../frontend/reservations.html'), 'utf8');

  assert.match(apiJs, /function getFirstPermittedPage/);
  assert.match(authJs, /getFirstPermittedPage/);
  assert.match(booksJs, /canManageInventory/);
  assert.match(borrowHtml, /id="borrowConfirmModal"/);
  assert.match(reportsHtml, /id="downloadPdfBtn"[^>]*data-permission="EXPORT_REPORTS"/);
  assert.match(reservationsHtml, /data-permission="ADD_RESERVATION"/);
});

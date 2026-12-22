const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const db = require('./db');
const catalogController = require('./controllers/catalog.controller');

const frontendPath = file => path.join(__dirname, '..', 'frontend', file);

function createResponse() {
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

test('public catalog binds user filters and uses a whitelisted sort order', async () => {
  const originalGetConnection = db.getConnection;
  const calls = [];
  db.getConnection = async () => ({
    execute: async (sql, binds) => {
      calls.push({ sql, binds });
      return calls.length === 1
        ? { rows: [{ TOTAL_COUNT: 1 }] }
        : { rows: [{ BOOK_ID: 7, TITLE: 'A Book' }] };
    },
    close: async () => {},
  });

  try {
    const response = createResponse();
    await catalogController.getPublicBooks({
      query: {
        search: "reader%' or 1=1 --",
        category_id: '4',
        author_id: '9',
        availability: 'available',
        sort: 'newest',
        page: '2',
        limit: '12',
      },
    }, response);

    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.body.pagination, { total: 1, page: 2, limit: 12, totalPages: 1 });
    assert.equal(calls.length, 2);
    assert.equal(calls[0].binds.search, "%reader%' or 1=1 --%");
    assert.equal(calls[0].binds.categoryId, 4);
    assert.equal(calls[0].binds.authorId, 9);
    assert.match(calls[0].sql, /v\.status = 'Available' and v\.available_qty > 0/);
    assert.match(calls[1].sql, /order by b\.created_at desc, v\.book_id desc/);
    assert.equal(calls[1].binds.offset, 12);
    assert.equal(calls[1].binds.limit, 12);
    assert.doesNotMatch(calls[1].sql, /reader%/);
  } finally {
    db.getConnection = originalGetConnection;
  }
});

test('public catalog rejects unsupported sort values before querying Oracle', async () => {
  const originalGetConnection = db.getConnection;
  let connectionRequested = false;
  db.getConnection = async () => {
    connectionRequested = true;
    throw new Error('Database should not be reached');
  };

  try {
    const response = createResponse();
    await catalogController.getPublicBooks({
      query: { sort: 'title desc; drop table books' },
    }, response);

    assert.equal(response.statusCode, 400);
    assert.match(response.body.message, /Unsupported sort order/);
    assert.equal(connectionRequested, false);
  } finally {
    db.getConnection = originalGetConnection;
  }
});

test('public catalog rejects malformed filter IDs and overlong search values', async () => {
  const originalGetConnection = db.getConnection;
  let connectionRequested = false;
  db.getConnection = async () => {
    connectionRequested = true;
    throw new Error('Database should not be reached');
  };

  try {
    const invalidIdResponse = createResponse();
    await catalogController.getPublicBooks({
      query: { category_id: '4 or 1=1' },
    }, invalidIdResponse);
    assert.equal(invalidIdResponse.statusCode, 400);

    const longSearchResponse = createResponse();
    await catalogController.getPublicBooks({
      query: { search: 'x'.repeat(101) },
    }, longSearchResponse);
    assert.equal(longSearchResponse.statusCode, 400);
    assert.equal(connectionRequested, false);
  } finally {
    db.getConnection = originalGetConnection;
  }
});

test('public pages expose one Admin/Staff sign-in and no member-account links', () => {
  for (const page of ['index.html', 'catalog.html', 'book-details.html']) {
    const html = fs.readFileSync(frontendPath(page), 'utf8');
    assert.equal((html.match(/href="login\.html"/g) || []).length, 1, `${page} should have one sign-in link`);
    assert.doesNotMatch(html, /Member Login|Member Sign Up|Patron Portal|audience=member/);
  }

  const loginPage = fs.readFileSync(frontendPath('login.html'), 'utf8');
  const authScript = fs.readFileSync(frontendPath('js/auth.js'), 'utf8');
  assert.doesNotMatch(loginPage, /memberAccessNotice|Member Login|Member sign-in/);
  assert.doesNotMatch(authScript, /audience=member|memberAccessNotice|getPostLoginDestination/);
  assert.match(authScript, /role === 'admin' \|\| role === 'staff'/);
});

test('public book details show library-desk guidance without a reservation submission action', () => {
  const publicScript = fs.readFileSync(frontendPath('js/public-catalog.js'), 'utf8');
  assert.match(publicScript, /Contact the Library Desk/);
  assert.match(publicScript, /Borrowing and reservations are arranged through authorized library staff/);
  assert.doesNotMatch(publicScript, /api\/reservations|reservations\.html|reserve=1|Request a Reservation|reserveBook\(/);
});
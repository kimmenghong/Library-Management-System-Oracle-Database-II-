const test = require('node:test');
const assert = require('node:assert/strict');
const db = require('./db');
const booksController = require('./controllers/books.controller');
const catalogController = require('./controllers/catalog.controller');

function createResponse() {
  return {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; return this; },
  };
}

test('Admin/Staff and public catalog resolve stale seeded book covers consistently', async () => {
  const originalGetConnection = db.getConnection;
  const staleCoverRow = {
    BOOK_ID: 1010,
    TITLE: 'The Hobbit',
    AUTHOR_NAME: 'J. R. R. Tolkien',
    CATEGORY_NAME: 'Fantasy',
    STATUS: 'Available',
    IMAGE_URL: 'https://covers.openlibrary.org/b/isbn/9780547928227-L.jpg',
  };

  db.getConnection = async () => ({
    async execute(sql) {
      if (sql.includes('count(*) as total_count')) return { rows: [{ TOTAL_COUNT: 1 }] };
      return { rows: [{ ...staleCoverRow }] };
    },
    async close() {},
  });

  try {
    const adminResponse = createResponse();
    await booksController.getBooks({ query: { page: '1', limit: '12' } }, adminResponse);
    const publicResponse = createResponse();
    await catalogController.getPublicBooks({ query: { page: '1', limit: '12' } }, publicResponse);

    assert.equal(adminResponse.statusCode, 200);
    assert.equal(publicResponse.statusCode, 200);
    assert.equal(adminResponse.body.data[0].IMAGE_URL, null);
    assert.equal(publicResponse.body.data[0].IMAGE_URL, null);
    assert.equal(adminResponse.body.data[0].TITLE, publicResponse.body.data[0].TITLE);
    assert.equal(adminResponse.body.data[0].BOOK_ID, publicResponse.body.data[0].BOOK_ID);
  } finally {
    db.getConnection = originalGetConnection;
  }
});

test('Admin/Staff book list sorts newest active titles like public New Arrivals', async () => {
  const originalGetConnection = db.getConnection;
  let dataQuery = '';
  db.getConnection = async () => ({
    async execute(sql) {
      if (sql.includes('count(*) as total_count')) return { rows: [{ TOTAL_COUNT: 0 }] };
      dataQuery = sql;
      return { rows: [] };
    },
    async close() {},
  });

  try {
    const response = createResponse();
    await booksController.getBooks({ query: { page: '1', limit: '10' } }, response);
    assert.equal(response.statusCode, 200);
    assert.match(dataQuery, /join BOOKS b on b\.book_id = v\.book_id/i);
    assert.match(dataQuery, /order by case when v\.status = 'Archived' then 1 else 0 end,\s*b\.created_at desc, v\.book_id desc/i);
  } finally {
    db.getConnection = originalGetConnection;
  }
});

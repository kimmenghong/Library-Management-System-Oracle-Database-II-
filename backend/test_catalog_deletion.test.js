const test = require('node:test');
const assert = require('node:assert/strict');
const db = require('./db');
const books = require('./controllers/books.controller');
const categories = require('./controllers/categories.controller');

async function run(handler, counts, params = { id: '123' }) {
  const original = db.getConnection;
  const writes = [];
  let committed = false;
  db.getConnection = async () => ({
    async execute(sql) {
      if (/select count/i.test(sql)) return { rows: [{ CNT: counts.shift() }] };
      if (/select item_id/i.test(sql)) return { rows: [{ ITEM_ID: 1, BOOK_ID: 123, ITEM_STATUS: 'Available' }] };
      writes.push(sql);
      return { rowsAffected: 1 };
    },
    async commit() { committed = true; },
    async rollback() {}, async close() {},
  });
  const res = { code: 200, status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } };
  try {
    await handler({ params }, res);
    return { res, writes, committed };
  } finally { db.getConnection = original; }
}

test('current loans block book deletion without changing the book', async () => {
  const result = await run(books.deleteBook, [1]);
  assert.equal(result.res.code, 400);
  assert.deepEqual(result.writes, []);
  assert.equal(result.committed, false);
});

test('returned loan history blocks deletion rather than archiving', async () => {
  const result = await run(books.deleteBook, [0, 0, 1]);
  assert.equal(result.res.code, 400);
  assert.match(result.res.body.message, /borrowing history/);
  assert.deepEqual(result.writes, []);
});

test('a book never borrowed can be deleted', async () => {
  const result = await run(books.deleteBook, [0, 0, 0]);
  assert.equal(result.res.code, 200);
  assert.ok(result.writes.some(sql => /delete from BOOKS where/.test(sql)));
  assert.equal(result.committed, true);
});

test('copy deletion preserves returned loan history without marking the copy lost', async () => {
  const result = await run(books.deleteBookCopy, [1], { itemId: '1' });
  assert.equal(result.res.code, 400);
  assert.deepEqual(result.writes, []);
});

test('categories with borrowing history cannot be deleted', async () => {
  const result = await run(categories.deleteCategory, [1]);
  assert.equal(result.res.code, 400);
  assert.match(result.res.body.message, /borrowing history/);
  assert.deepEqual(result.writes, []);
});

test('books must be removed before deleting their category', async () => {
  const result = await run(categories.deleteCategory, [0, 1]);
  assert.equal(result.res.code, 400);
  assert.match(result.res.body.message, /Book Management first/);
  assert.deepEqual(result.writes, []);
});

test('an empty category can be deleted after its books are removed', async () => {
  const result = await run(categories.deleteCategory, [0, 0]);
  assert.equal(result.res.code, 200);
  assert.ok(result.writes.some(sql => /delete from CATEGORIES/.test(sql)));
  assert.equal(result.committed, true);
});

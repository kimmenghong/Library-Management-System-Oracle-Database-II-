const test = require('node:test');
const assert = require('node:assert/strict');
const db = require('./db');
const booksController = require('./controllers/books.controller');

function createResponse() {
  return {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; return this; },
  };
}

test('book creation rejects incomplete or invalid fields before connecting to Oracle', async () => {
  const originalGetConnection = db.getConnection;
  let connectionRequested = false;
  db.getConnection = async () => {
    connectionRequested = true;
    throw new Error('Invalid book payload should not reach Oracle.');
  };

  try {
    for (const body of [
      {},
      { isbn: '123', title: 'Example', author_id: 1, category_id: 1, total_qty: 0 },
      { isbn: '123', title: 'Example', author_id: 'bad', category_id: 1, total_qty: 1 },
    ]) {
      const response = createResponse();
      await booksController.createBook({ body }, response);
      assert.equal(response.statusCode, 400);
      assert.ok(response.body.message);
    }
    assert.equal(connectionRequested, false);
  } finally {
    db.getConnection = originalGetConnection;
  }
});

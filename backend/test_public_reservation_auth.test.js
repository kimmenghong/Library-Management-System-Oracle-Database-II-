const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const express = require('express');
const authMiddleware = require('./middleware/auth.middleware');
const reservationsRoutes = require('./routes/reservations.routes');

test('public requests cannot reach protected reservation routes without authentication', async () => {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = crypto.randomBytes(32).toString('hex');
  let server;

  try {
    const serverSource = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');
    const authIndex = serverSource.indexOf('app.use(authMiddleware);');
    const reservationsIndex = serverSource.indexOf("app.use('/api/reservations', reservationsRoutes);");
    assert.ok(authIndex >= 0 && reservationsIndex > authIndex, 'reservation routes must follow global authentication middleware');

    const app = express();
    app.use(authMiddleware);
    app.use('/api/reservations', reservationsRoutes);
    server = await new Promise((resolve, reject) => {
      const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
      listener.once('error', reject);
    });

    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/reservations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ member_id: 1, book_id: 1 }),
    });
    assert.equal(response.status, 401);
    assert.deepEqual(await response.json(), { message: 'Authentication required' });
  } finally {
    if (server) {
      await new Promise((resolve, reject) => {
        server.close(error => error ? reject(error) : resolve());
      });
    }
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  }
});

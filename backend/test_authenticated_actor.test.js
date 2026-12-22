const test = require('node:test');
const assert = require('node:assert/strict');
const { getAuthenticatedActor } = require('./utils/authenticatedActor');

test('authenticated actor returns the verified user identity', () => {
  assert.deepEqual(
    getAuthenticatedActor({ user_id: 42, username: 'librarian' }),
    { userId: 42, username: 'librarian' }
  );
});

test('authenticated actor rejects missing or invalid identity fields', () => {
  assert.equal(getAuthenticatedActor(null), null);
  assert.equal(getAuthenticatedActor({ user_id: 0, username: 'librarian' }), null);
  assert.equal(getAuthenticatedActor({ user_id: 42 }), null);
});

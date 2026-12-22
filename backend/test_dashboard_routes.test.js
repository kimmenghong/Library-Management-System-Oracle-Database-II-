const test = require('node:test');
const assert = require('node:assert/strict');

test('dashboard routes register all handlers without loading or route errors', () => {
  assert.doesNotThrow(() => require('./routes/dashboard.routes'));
});

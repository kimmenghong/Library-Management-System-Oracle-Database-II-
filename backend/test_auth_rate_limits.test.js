const test = require('node:test');
const assert = require('node:assert/strict');
const authRoutes = require('./routes/auth.routes');
const { createRateLimiter } = require('./middleware/rateLimit.middleware');

test('OTP send, OTP verification, password reset, and approval requests have separate IP limits', () => {
  const paths = ['/send-otp', '/verify-otp', '/reset-password', '/password-reset-request'];
  const limiters = paths.map(path => {
    const route = authRoutes.stack.find(layer => layer.route?.path === path)?.route;
    assert.ok(route, `Expected auth route ${path}`);
    return route.stack[0].handle;
  });

  assert.equal(new Set(limiters).size, paths.length);
});

test('account-selection lookups can be skipped without consuming OTP send attempts', () => {
  const limiter = createRateLimiter({
    windowMs: 60_000,
    maxAttempts: 1,
    message: 'limited',
    now: () => 1000,
    skip: req => req.isAccountLookup,
  });
  let passed = 0;
  let statusCode = 200;
  const response = {
    set() { return this; },
    status(code) { statusCode = code; return this; },
    json() { return this; },
  };

  for (let index = 0; index < 4; index += 1) {
    limiter({ ip: '127.0.0.1', isAccountLookup: true }, response, () => { passed += 1; });
  }
  limiter({ ip: '127.0.0.1', isAccountLookup: false }, response, () => { passed += 1; });
  limiter({ ip: '127.0.0.1', isAccountLookup: false }, response, () => { passed += 1; });

  assert.equal(passed, 5);
  assert.equal(statusCode, 429);
});

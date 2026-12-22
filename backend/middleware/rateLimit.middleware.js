function createRateLimiter({ windowMs, maxAttempts, message, now = Date.now, skip = () => false }) {
  const requestsByKey = new Map();
  const cleanup = setInterval(() => {
    const cutoff = now() - windowMs;
    for (const [key, timestamps] of requestsByKey) {
      const recent = timestamps.filter(timestamp => timestamp > cutoff);
      if (recent.length) requestsByKey.set(key, recent);
      else requestsByKey.delete(key);
    }
  }, Math.min(windowMs, 60_000));
  cleanup.unref?.();

  return function rateLimit(req, res, next) {
    if (skip(req)) return next();
    const key = String(req.ip || req.socket?.remoteAddress || 'unknown');
    const timestamp = now();
    const cutoff = timestamp - windowMs;
    const recent = (requestsByKey.get(key) || []).filter(value => value > cutoff);

    if (recent.length >= maxAttempts) {
      const retryAfter = Math.max(1, Math.ceil((recent[0] + windowMs - timestamp) / 1000));
      res.set('Retry-After', String(retryAfter));
      return res.status(429).json({ message, retry_after_seconds: retryAfter });
    }

    recent.push(timestamp);
    requestsByKey.set(key, recent);
    return next();
  };
}

module.exports = { createRateLimiter };

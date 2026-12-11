/**
 * In-memory sliding-window rate limiter untuk proteksi brute-force & spam
 * pada endpoint autentikasi, verifikasi email, dan OTP.
 */
const stores = new Set();

export function resetAllRateLimiters() {
  for (const store of stores) {
    store.clear();
  }
}

export function createRateLimiter({
  windowMs = 15 * 60 * 1000,
  max = 10,
  keyGenerator = (req) => req.ip || 'unknown',
  message = 'Terlalu banyak permintaan. Silakan coba lagi beberapa saat lagi.',
} = {}) {
  const hits = new Map();
  stores.add(hits);

  return function rateLimitMiddleware(req, res, next) {
    // Izinkan bypass hanya jika secara eksplisit diminta pada test non-rate-limit
    if (process.env.DISABLE_RATE_LIMIT === 'true') {
      return next();
    }

    const key = String(keyGenerator(req));
    const now = Date.now();
    const windowStart = now - windowMs;

    const timestamps = (hits.get(key) || []).filter((ts) => ts > windowStart);

    if (timestamps.length >= max) {
      const retryAfterSec = Math.ceil((timestamps[0] + windowMs - now) / 1000);
      res.setHeader('Retry-After', String(Math.max(1, retryAfterSec)));
      return res.status(429).json({
        success: false,
        status: 'error',
        message,
      });
    }

    timestamps.push(now);
    hits.set(key, timestamps);
    next();
  };
}

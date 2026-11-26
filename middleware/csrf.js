import crypto from 'crypto';

// Routes that must remain open (no CSRF check)
const CSRF_SKIP_ROUTES = [
  { method: 'POST', pattern: /^\/events\/[^/]+\/vote$/ },
  { method: 'POST', pattern: /^\/events\/[^/]+\/self-register$/ },
  { method: 'POST', pattern: /^\/api\/push\/subscribe$/ },
];

export function csrfMiddleware(req, res, next) {
  if (!req.session._csrf) {
    req.session._csrf = crypto.randomBytes(24).toString('hex');
  }
  // Always expose current token to views
  res.locals.csrfToken = req.session._csrf;
  next();
}

export function csrfProtect(req, res, next) {
  const method = req.method.toUpperCase();
  if (!['POST', 'PUT', 'DELETE'].includes(method)) return next();

  // Skip open routes
  for (const rule of CSRF_SKIP_ROUTES) {
    if (rule.method === method && rule.pattern.test(req.path)) return next();
  }

  const rawToken = req.body._csrf || req.headers['x-csrf-token'];
  // Handle case where body parser produces an array (duplicate fields)
  const token = Array.isArray(rawToken) ? rawToken[0] : rawToken;

  if (!token || token !== req.session._csrf) {
    // If session expired, regenerate and redirect back
    if (!req.session._csrf) {
      req.session._csrf = crypto.randomBytes(24).toString('hex');
    }
    // For API calls return JSON, for form submissions redirect with flash
    const isApi = req.path.startsWith('/api/');
    if (isApi) {
      return res.status(403).json({ error: 'Invalid CSRF token' });
    }
    if (req.session) {
      if (!req.session._flash) req.session._flash = {};
      if (!req.session._flash.error_msg) req.session._flash.error_msg = [];
      req.session._flash.error_msg.push('Your session expired. Please try again.');
    }
    return res.redirect('back');
  }
  next();
}

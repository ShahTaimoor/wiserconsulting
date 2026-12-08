/**
 * Rate Limiting Middleware
 * Prevents abuse and DDoS attacks
 */

const rateLimit = require('express-rate-limit');

// General API rate limiter
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100, // Limit each IP to 100 requests per windowMs
  message: {
    success: false,
    message: 'Too many requests from this IP, please try again later.'
  },
  standardHeaders: true,
  legacyHeaders: false,
});

// Strict rate limiter for auth endpoints
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 10, // 10 FAILED attempts per IP per 15 minutes (a correct sign-in is not counted)
  skipSuccessfulRequests: true,
  message: {
    success: false,
    message: 'Too many authentication attempts, please try again later.'
  },
  standardHeaders: true,
  legacyHeaders: false,
});

// File upload rate limiter
const uploadLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 10, // Limit each IP to 10 uploads per hour
  message: {
    success: false,
    message: 'Too many file uploads, please try again later.'
  },
  standardHeaders: true,
  legacyHeaders: false,
});

// The University Finder (admin only). Loading the world list takes about 20 requests and paging through a big list takes many more,
// so this has its own, larger allowance. It is still a limit per IP address.
const universityLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 1000,
  message: {
    success: false,
    message: 'Too many requests from this IP, please try again later.'
  },
  standardHeaders: true,
  legacyHeaders: false,
});

// Document Requirements (admin only). Editing a checklist reloads and saves it many times, so these paths are left out of the general
// limit and have their own. Counted per IP address and before sign-in is checked, so requests with no token are limited too.
// The paths are relative to "/api".
const CHECKLIST_ADMIN_PATHS = Object.freeze(['/tourist-visa/admin/checklists', '/tourist-visa/admin/visa-types']);
const checklistAdminLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 600,
  message: {
    success: false,
    message: 'Too many requests from this IP, please try again later.'
  },
  standardHeaders: true,
  legacyHeaders: false,
});

module.exports = {
  CHECKLIST_ADMIN_PATHS,
  checklistAdminLimiter,
  universityLimiter,
  apiLimiter,
  authLimiter,
  uploadLimiter
};


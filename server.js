require('dotenv').config();

const express = require('express');
const session = require('express-session');
const SqliteStore = require('better-sqlite3-session-store')(session);
const path = require('path');
const { db, isEmpty } = require('./db/database');
const { attachUser } = require('./middleware/auth');
const { initializeWhatsApp } = require('./services/whatsapp');

const app = express();
const PORT = process.env.PORT || 3000;

// ── Middleware ──
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// ── Session Store (SQLite-backed) ──
app.use(session({
  store: new SqliteStore({
    client: db,
    expired: {
      clear: true,
      intervalMs: 900000 // Clear expired sessions every 15 min
    }
  }),
  secret: process.env.SESSION_SECRET || 'nvsss-tracker-fallback-secret',
  resave: false,
  saveUninitialized: false,
  cookie: {
    maxAge: 24 * 60 * 60 * 1000, // 24 hours
    httpOnly: true,
    sameSite: 'lax',
  },
}));

// Attach user to all requests
app.use(attachUser);

// Initialize WhatsApp Web Client
initializeWhatsApp();

// Static files (Disable caching for dev)
app.use(express.static(path.join(__dirname, '..', 'public'), {
  etag: false,
  setHeaders: (res, filePath) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
  }
}));

// ── Auto-seed if database is empty ──
if (isEmpty()) {
  console.log('🌱 Database is empty. Auto-seeding demo data...');
  const seed = require('./db/seed');
  try {
    seed();
  } catch (e) {
    console.error('Seed error:', e);
  }
}

// ── API Routes ──
app.use('/api/auth', require('./routes/auth'));
app.use('/api/students', require('./routes/students'));
app.use('/api/classes', require('./routes/classes'));
app.use('/api/attendance', require('./routes/attendance'));
app.use('/api/users', require('./routes/users'));
app.use('/api/dashboard', require('./routes/dashboard'));

// ── SPA Fallback ──
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log('');
  console.log('╔══════════════════════════════════════════╗');
  console.log('║     🏫  NVSSS Tracker is running!        ║');
  console.log(`║     http://localhost:${PORT}                 ║`);
  console.log('╚══════════════════════════════════════════╝');
  console.log('');
});

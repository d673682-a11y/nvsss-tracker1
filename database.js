/**
 * NVSSS Tracker — SQLite Database Layer
 * Uses better-sqlite3 for synchronous, high-performance SQLite access
 */
const Database = require('better-sqlite3');
const path = require('path');

const DB_PATH = process.env.DB_PATH || path.join(__dirname, '..', '..', 'nvsss-tracker.db');

const db = new Database(DB_PATH);

// Enable WAL mode for better concurrent read performance
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// ── Create Tables ──
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT CHECK(role IN ('admin','teacher','parent','student')) NOT NULL,
    full_name TEXT NOT NULL,
    email TEXT,
    phone TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS classes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    class_name TEXT NOT NULL,
    section TEXT NOT NULL,
    teacher_id INTEGER REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS students (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_uuid TEXT UNIQUE NOT NULL,
    full_name TEXT NOT NULL,
    class_id INTEGER REFERENCES classes(id),
    roll_number INTEGER,
    parent_id INTEGER REFERENCES users(id),
    user_id INTEGER REFERENCES users(id),
    photo_url TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS attendance (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id INTEGER REFERENCES students(id),
    date TEXT NOT NULL,
    status TEXT CHECK(status IN ('present','absent','late')) DEFAULT 'present',
    scan_time DATETIME DEFAULT CURRENT_TIMESTAMP,
    marked_by INTEGER REFERENCES users(id),
    method TEXT CHECK(method IN ('qr_scan','barcode_scan','manual')) DEFAULT 'qr_scan'
  );

  -- Performance indexes
  CREATE INDEX IF NOT EXISTS idx_attendance_student_date ON attendance(student_id, date);
  CREATE INDEX IF NOT EXISTS idx_attendance_date ON attendance(date);
  CREATE INDEX IF NOT EXISTS idx_students_uuid ON students(student_uuid);
  CREATE INDEX IF NOT EXISTS idx_students_class ON students(class_id);
  CREATE INDEX IF NOT EXISTS idx_students_parent ON students(parent_id);
  CREATE INDEX IF NOT EXISTS idx_students_user ON students(user_id);
  CREATE INDEX IF NOT EXISTS idx_classes_teacher ON classes(teacher_id);
  CREATE INDEX IF NOT EXISTS idx_users_username ON users(username);
  CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);
`);

/**
 * Check if the database has any users (used for auto-seeding)
 */
function isEmpty() {
  const row = db.prepare('SELECT COUNT(*) as count FROM users').get();
  return row.count === 0;
}

module.exports = { db, isEmpty };

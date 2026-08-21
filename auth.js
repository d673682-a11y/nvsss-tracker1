const express = require('express');
const bcrypt = require('bcryptjs');
const { db } = require('../db/database');
const router = express.Router();

// POST /api/auth/login
router.post('/login', (req, res) => {
  try {
    const { username, password } = req.body;

    if (!username || !password) {
      return res.status(400).json({ error: 'Username and password are required' });
    }

    const user = db.prepare('SELECT * FROM users WHERE username = ?').get(username);
    if (!user) {
      return res.status(401).json({ error: 'Invalid username or password' });
    }

    const valid = bcrypt.compareSync(password, user.password_hash);
    if (!valid) {
      return res.status(401).json({ error: 'Invalid username or password' });
    }

    req.session.userId = user.id;
    req.session.userRole = user.role;
    req.session.userName = user.full_name;

    res.json({
      id: user.id,
      username: user.username,
      role: user.role,
      full_name: user.full_name,
      email: user.email,
    });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/auth/logout
router.post('/logout', (req, res) => {
  req.session.destroy((err) => {
    if (err) {
      return res.status(500).json({ error: 'Logout failed' });
    }
    res.json({ message: 'Logged out successfully' });
  });
});

// GET /api/auth/me
router.get('/me', (req, res) => {
  try {
    if (!req.session || !req.session.userId) {
      return res.status(401).json({ error: 'Not authenticated' });
    }

    const user = db.prepare(
      'SELECT id, username, role, full_name, email, phone FROM users WHERE id = ?'
    ).get(req.session.userId);

    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    // If student, attach student info
    let studentInfo = null;
    if (user.role === 'student') {
      studentInfo = db.prepare(`
        SELECT s.*, c.class_name, c.section
        FROM students s
        LEFT JOIN classes c ON s.class_id = c.id
        WHERE s.user_id = ?
      `).get(user.id);
    }

    // If parent, attach children info
    let children = [];
    if (user.role === 'parent') {
      children = db.prepare(`
        SELECT s.*, c.class_name, c.section
        FROM students s
        LEFT JOIN classes c ON s.class_id = c.id
        WHERE s.parent_id = ?
      `).all(user.id);
    }

    // If teacher, attach classes
    let teacherClasses = [];
    if (user.role === 'teacher') {
      teacherClasses = db.prepare(
        'SELECT * FROM classes WHERE teacher_id = ?'
      ).all(user.id);
    }

    res.json({ ...user, studentInfo, children, teacherClasses });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

module.exports = router;

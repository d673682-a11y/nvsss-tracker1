const express = require('express');
const bcrypt = require('bcryptjs');
const { db } = require('../db/database');
const { requireRole } = require('../middleware/auth');
const router = express.Router();

// GET /api/users — list users (admin only)
router.get('/', requireRole('admin'), (req, res) => {
  try {
    const { role, search } = req.query;
    const conditions = [];
    const params = {};

    if (role) {
      conditions.push('role = @role');
      params.role = role;
    }
    if (search) {
      conditions.push('(full_name LIKE @search OR username LIKE @search OR email LIKE @search)');
      params.search = `%${search}%`;
    }

    const where = conditions.length > 0 ? 'WHERE ' + conditions.join(' AND ') : '';

    const users = db.prepare(`
      SELECT id, username, role, full_name, email, phone, created_at
      FROM users
      ${where}
      ORDER BY created_at DESC
    `).all(params);

    res.json(users);
  } catch (err) {
    console.error('Error fetching users:', err);
    res.status(500).json({ error: 'Failed to fetch users' });
  }
});

// GET /api/users/:id
router.get('/:id', requireRole('admin'), (req, res) => {
  try {
    const user = db.prepare(
      'SELECT id, username, role, full_name, email, phone, created_at FROM users WHERE id = ?'
    ).get(req.params.id);

    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }
    res.json(user);
  } catch (err) {
    console.error('Error fetching user:', err);
    res.status(500).json({ error: 'Failed to fetch user' });
  }
});

// POST /api/users — create user (admin only)
router.post('/', requireRole('admin'), (req, res) => {
  try {
    const { username, password, role, full_name, email, phone } = req.body;

    if (!username || !password || !role || !full_name) {
      return res.status(400).json({ error: 'username, password, role, and full_name are required' });
    }

    const existing = db.prepare('SELECT id FROM users WHERE username = ?').get(username);
    if (existing) {
      return res.status(409).json({ error: 'Username already exists' });
    }

    const passwordHash = bcrypt.hashSync(password, 10);
    const result = db.prepare(`
      INSERT INTO users (username, password_hash, role, full_name, email, phone)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(username, passwordHash, role, full_name, email || '', phone || '');

    res.status(201).json({ id: result.lastInsertRowid, message: 'User created successfully' });
  } catch (err) {
    console.error('Error creating user:', err);
    res.status(500).json({ error: 'Failed to create user' });
  }
});

// PUT /api/users/:id — update user (admin only)
router.put('/:id', requireRole('admin'), (req, res) => {
  try {
    const { full_name, email, phone, role } = req.body;
    db.prepare(`
      UPDATE users SET full_name = ?, email = ?, phone = ?, role = ?
      WHERE id = ?
    `).run(full_name, email || '', phone || '', role, req.params.id);

    res.json({ message: 'User updated successfully' });
  } catch (err) {
    console.error('Error updating user:', err);
    res.status(500).json({ error: 'Failed to update user' });
  }
});

// PUT /api/users/:id/password — reset password (admin only)
router.put('/:id/password', requireRole('admin'), (req, res) => {
  try {
    const { password } = req.body;
    if (!password) {
      return res.status(400).json({ error: 'Password is required' });
    }

    const passwordHash = bcrypt.hashSync(password, 10);
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(passwordHash, req.params.id);

    res.json({ message: 'Password reset successfully' });
  } catch (err) {
    console.error('Error resetting password:', err);
    res.status(500).json({ error: 'Failed to reset password' });
  }
});

// DELETE /api/users/:id — delete user (admin only)
router.delete('/:id', requireRole('admin'), (req, res) => {
  try {
    if (String(req.params.id) === String(req.session.userId)) {
      return res.status(400).json({ error: 'Cannot delete your own account' });
    }

    const deleteTx = db.transaction((userId) => {
      // 1. If deleting a student user, remove their attendance and student records
      const linkedStudents = db.prepare('SELECT id FROM students WHERE user_id = ?').all(userId);
      linkedStudents.forEach(s => {
        db.prepare('DELETE FROM attendance WHERE student_id = ?').run(s.id);
      });
      db.prepare('DELETE FROM students WHERE user_id = ?').run(userId);

      // 2. If deleting a parent, remove parent_id from students
      db.prepare('UPDATE students SET parent_id = NULL WHERE parent_id = ?').run(userId);

      // 3. If deleting a teacher, remove teacher_id from classes
      db.prepare('UPDATE classes SET teacher_id = NULL WHERE teacher_id = ?').run(userId);

      // 4. If deleting a user who marked attendance, nullify marked_by
      db.prepare('UPDATE attendance SET marked_by = NULL WHERE marked_by = ?').run(userId);

      // 5. Finally, delete the user
      db.prepare('DELETE FROM users WHERE id = ?').run(userId);
    });

    deleteTx(req.params.id);

    res.json({ message: 'User deleted successfully' });
  } catch (err) {
    console.error('Error deleting user:', err);
    res.status(500).json({ error: 'Failed to delete user' });
  }
});

module.exports = router;

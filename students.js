const express = require('express');
const { v4: uuidv4 } = require('uuid');
const QRCode = require('qrcode');
const bcrypt = require('bcryptjs');
const { db } = require('../db/database');
const { requireAuth, requireRole } = require('../middleware/auth');
const router = express.Router();

// GET /api/students — list all or filtered by class
router.get('/', requireAuth, (req, res) => {
  try {
    const { class_id, search } = req.query;
    const conditions = [];
    const params = {};

    // Role-based filtering
    if (req.session.userRole === 'teacher') {
      conditions.push('s.class_id IN (SELECT id FROM classes WHERE teacher_id = @teacherId)');
      params.teacherId = req.session.userId;
    }
    if (req.session.userRole === 'parent') {
      conditions.push('s.parent_id = @parentId');
      params.parentId = req.session.userId;
    }
    if (req.session.userRole === 'student') {
      conditions.push('s.user_id = @userId');
      params.userId = req.session.userId;
    }

    if (class_id) {
      conditions.push('s.class_id = @classId');
      params.classId = class_id;
    }
    if (search) {
      conditions.push('s.full_name LIKE @search');
      params.search = `%${search}%`;
    }

    const where = conditions.length > 0 ? 'WHERE ' + conditions.join(' AND ') : '';

    const students = db.prepare(`
      SELECT s.*,
             c.class_name, c.section,
             u.username,
             p.full_name AS parent_name
      FROM students s
      LEFT JOIN classes c ON s.class_id = c.id
      LEFT JOIN users u ON s.user_id = u.id
      LEFT JOIN users p ON s.parent_id = p.id
      ${where}
      ORDER BY s.full_name ASC
    `).all(params);

    res.json(students);
  } catch (err) {
    console.error('Error fetching students:', err);
    res.status(500).json({ error: 'Failed to fetch students' });
  }
});

// GET /api/students/:id
router.get('/:id', requireAuth, (req, res) => {
  try {
    const student = db.prepare(`
      SELECT s.*,
             c.class_name, c.section,
             u.username,
             p.full_name AS parent_name
      FROM students s
      LEFT JOIN classes c ON s.class_id = c.id
      LEFT JOIN users u ON s.user_id = u.id
      LEFT JOIN users p ON s.parent_id = p.id
      WHERE s.id = ?
    `).get(req.params.id);

    if (!student) {
      return res.status(404).json({ error: 'Student not found' });
    }

    res.json(student);
  } catch (err) {
    console.error('Error fetching student:', err);
    res.status(500).json({ error: 'Failed to fetch student' });
  }
});

// POST /api/students — create student (admin only)
router.post('/', requireRole('admin'), (req, res) => {
  try {
    const { full_name, class_id, roll_number, parent_id, email } = req.body;

    if (!full_name) {
      return res.status(400).json({ error: 'Student name is required' });
    }

    const studentUuid = uuidv4();
    const username = full_name.toLowerCase().replace(/\s+/g, '.') + '.' + Date.now().toString().slice(-4);
    const passwordHash = bcrypt.hashSync('student123', 10);

    // Create student user account
    const userResult = db.prepare(`
      INSERT INTO users (username, password_hash, role, full_name, email)
      VALUES (?, ?, 'student', ?, ?)
    `).run(username, passwordHash, full_name, email || '');

    const result = db.prepare(`
      INSERT INTO students (student_uuid, full_name, class_id, roll_number, parent_id, user_id)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(studentUuid, full_name, class_id || null, roll_number || null, parent_id || null, userResult.lastInsertRowid);

    res.status(201).json({
      id: result.lastInsertRowid,
      student_uuid: studentUuid,
      username,
      message: 'Student created successfully',
    });
  } catch (err) {
    console.error('Error creating student:', err);
    res.status(500).json({ error: 'Failed to create student' });
  }
});

// PUT /api/students/:id — update student (admin only)
router.put('/:id', requireRole('admin'), (req, res) => {
  try {
    const { full_name, class_id, roll_number, parent_id } = req.body;

    const student = db.prepare('SELECT * FROM students WHERE id = ?').get(req.params.id);
    if (!student) {
      return res.status(404).json({ error: 'Student not found' });
    }

    db.prepare(`
      UPDATE students SET full_name = ?, class_id = ?, roll_number = ?, parent_id = ?
      WHERE id = ?
    `).run(full_name, class_id || null, roll_number || null, parent_id || null, req.params.id);

    // Also update linked user's full_name
    if (student.user_id) {
      db.prepare('UPDATE users SET full_name = ? WHERE id = ?').run(full_name, student.user_id);
    }

    res.json({ message: 'Student updated successfully' });
  } catch (err) {
    console.error('Error updating student:', err);
    res.status(500).json({ error: 'Failed to update student' });
  }
});

// DELETE /api/students/:id — delete student (admin only)
router.delete('/:id', requireRole('admin'), (req, res) => {
  try {
    const student = db.prepare('SELECT * FROM students WHERE id = ?').get(req.params.id);

    // Delete attendance records first
    db.prepare('DELETE FROM attendance WHERE student_id = ?').run(req.params.id);
    // Delete the student
    db.prepare('DELETE FROM students WHERE id = ?').run(req.params.id);
    // Delete linked user account
    if (student && student.user_id) {
      db.prepare('DELETE FROM users WHERE id = ?').run(student.user_id);
    }

    res.json({ message: 'Student deleted successfully' });
  } catch (err) {
    console.error('Error deleting student:', err);
    res.status(500).json({ error: 'Failed to delete student' });
  }
});

// GET /api/students/:id/qrcode — generate QR code
router.get('/:id/qrcode', requireAuth, (req, res) => {
  try {
    const student = db.prepare(
      'SELECT student_uuid, full_name FROM students WHERE id = ?'
    ).get(req.params.id);

    if (!student) {
      return res.status(404).json({ error: 'Student not found' });
    }

    QRCode.toDataURL(student.student_uuid, {
      width: 300,
      margin: 2,
      color: { dark: '#1e293b', light: '#ffffff' },
    }).then(qrDataUrl => {
      res.json({ qrcode: qrDataUrl, student_uuid: student.student_uuid, full_name: student.full_name });
    }).catch(err => {
      console.error('QR generation error:', err);
      res.status(500).json({ error: 'Failed to generate QR code' });
    });
  } catch (err) {
    console.error('Error generating QR:', err);
    res.status(500).json({ error: 'Failed to generate QR code' });
  }
});

module.exports = router;

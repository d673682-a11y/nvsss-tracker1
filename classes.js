const express = require('express');
const { db } = require('../db/database');
const { requireAuth, requireRole } = require('../middleware/auth');
const router = express.Router();

// GET /api/classes — list all classes
router.get('/', requireAuth, (req, res) => {
  try {
    const conditions = [];
    const params = {};

    // Teachers only see their own classes
    if (req.session.userRole === 'teacher') {
      conditions.push('c.teacher_id = @teacherId');
      params.teacherId = req.session.userId;
    }

    const where = conditions.length > 0 ? 'WHERE ' + conditions.join(' AND ') : '';

    const classes = db.prepare(`
      SELECT c.*,
             t.full_name AS teacher_name,
             (SELECT COUNT(*) FROM students s WHERE s.class_id = c.id) AS student_count
      FROM classes c
      LEFT JOIN users t ON c.teacher_id = t.id
      ${where}
      ORDER BY c.class_name ASC, c.section ASC
    `).all(params);

    res.json(classes);
  } catch (err) {
    console.error('Error fetching classes:', err);
    res.status(500).json({ error: 'Failed to fetch classes' });
  }
});

// GET /api/classes/:id
router.get('/:id', requireAuth, (req, res) => {
  try {
    const cls = db.prepare(`
      SELECT c.*, t.full_name AS teacher_name
      FROM classes c
      LEFT JOIN users t ON c.teacher_id = t.id
      WHERE c.id = ?
    `).get(req.params.id);

    if (!cls) {
      return res.status(404).json({ error: 'Class not found' });
    }

    // Get students in this class
    const students = db.prepare(`
      SELECT s.*, u.username
      FROM students s
      LEFT JOIN users u ON s.user_id = u.id
      WHERE s.class_id = ?
      ORDER BY s.roll_number ASC
    `).all(req.params.id);

    res.json({ ...cls, students });
  } catch (err) {
    console.error('Error fetching class:', err);
    res.status(500).json({ error: 'Failed to fetch class' });
  }
});

// POST /api/classes — create class (admin only)
router.post('/', requireRole('admin'), (req, res) => {
  try {
    const { class_name, section, teacher_id } = req.body;

    if (!class_name || !section) {
      return res.status(400).json({ error: 'Class name and section are required' });
    }

    const result = db.prepare(`
      INSERT INTO classes (class_name, section, teacher_id)
      VALUES (?, ?, ?)
    `).run(class_name, section, teacher_id || null);

    res.status(201).json({ id: result.lastInsertRowid, message: 'Class created successfully' });
  } catch (err) {
    console.error('Error creating class:', err);
    res.status(500).json({ error: 'Failed to create class' });
  }
});

// PUT /api/classes/:id — update class (admin only)
router.put('/:id', requireRole('admin'), (req, res) => {
  try {
    const { class_name, section, teacher_id } = req.body;

    db.prepare(`
      UPDATE classes SET class_name = ?, section = ?, teacher_id = ?
      WHERE id = ?
    `).run(class_name, section, teacher_id || null, req.params.id);

    res.json({ message: 'Class updated successfully' });
  } catch (err) {
    console.error('Error updating class:', err);
    res.status(500).json({ error: 'Failed to update class' });
  }
});

// DELETE /api/classes/:id — delete class (admin only)
router.delete('/:id', requireRole('admin'), (req, res) => {
  try {
    // Unassign students from this class
    db.prepare('UPDATE students SET class_id = NULL WHERE class_id = ?').run(req.params.id);
    db.prepare('DELETE FROM classes WHERE id = ?').run(req.params.id);
    res.json({ message: 'Class deleted successfully' });
  } catch (err) {
    console.error('Error deleting class:', err);
    res.status(500).json({ error: 'Failed to delete class' });
  }
});

module.exports = router;

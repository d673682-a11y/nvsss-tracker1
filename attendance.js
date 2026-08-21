const express = require('express');
const { db } = require('../db/database');
const { requireAuth, requireRole } = require('../middleware/auth');
const { sendWhatsAppMessage } = require('../services/whatsapp');
const router = express.Router();

// POST /api/attendance/scan — record attendance via QR/barcode scan
router.post('/scan', requireRole('admin', 'teacher'), (req, res) => {
  try {
    const { student_uuid, method } = req.body;

    if (!student_uuid) {
      return res.status(400).json({ error: 'Student UUID is required' });
    }

    const student = db.prepare(`
      SELECT s.*, c.class_name, c.section
      FROM students s
      LEFT JOIN classes c ON s.class_id = c.id
      WHERE s.student_uuid = ?
    `).get(student_uuid);

    if (!student) {
      return res.status(404).json({ error: 'Student not found. Invalid QR code or barcode.' });
    }

    const today = new Date().toISOString().split('T')[0];

    // Check for duplicate scan today
    const existing = db.prepare(
      'SELECT * FROM attendance WHERE student_id = ? AND date = ?'
    ).get(student.id, today);

    if (existing) {
      return res.json({
        duplicate: true,
        message: `${student.full_name} already marked ${existing.status} today`,
        student,
        attendance: existing,
      });
    }

    // Determine status based on time (after 8:30 AM = late)
    const now = new Date();
    const hours = now.getHours();
    const minutes = now.getMinutes();
    const status = (hours > 8 || (hours === 8 && minutes > 30)) ? 'late' : 'present';

    // Determine scan method (qr_scan, barcode_scan, or manual)
    const scanMethod = method || 'qr_scan';

    const result = db.prepare(`
      INSERT INTO attendance (student_id, date, status, scan_time, marked_by, method)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(student.id, today, status, now.toISOString(), req.session.userId, scanMethod);

    // Send WhatsApp notification to parent
    if (student.parent_id && (status === 'present' || status === 'late')) {
      const parent = db.prepare('SELECT phone FROM users WHERE id = ?').get(student.parent_id);
      if (parent && parent.phone) {
        sendWhatsAppMessage(parent.phone, `🏫 NVSSS Tracker: Your child ${student.full_name} has been marked ${status.toUpperCase()} today (${today}).`);
      }
    }

    res.status(201).json({
      duplicate: false,
      message: `${student.full_name} marked as ${status}`,
      student,
      attendance: {
        id: result.lastInsertRowid,
        status,
        scan_time: now.toISOString(),
        method: scanMethod,
      },
    });
  } catch (err) {
    console.error('Scan error:', err);
    res.status(500).json({ error: 'Failed to record attendance' });
  }
});

// POST /api/attendance/manual — mark attendance manually
router.post('/manual', requireRole('admin', 'teacher'), (req, res) => {
  try {
    const { student_id, date, status } = req.body;

    if (!student_id || !date || !status) {
      return res.status(400).json({ error: 'student_id, date, and status are required' });
    }

    const existing = db.prepare(
      'SELECT * FROM attendance WHERE student_id = ? AND date = ?'
    ).get(student_id, date);

    if (existing) {
      db.prepare(`
        UPDATE attendance SET status = ?, marked_by = ?, method = 'manual'
        WHERE id = ?
      `).run(status, req.session.userId, existing.id);
      return res.json({ message: 'Attendance updated', updated: true });
    }

    const result = db.prepare(`
      INSERT INTO attendance (student_id, date, status, marked_by, method)
      VALUES (?, ?, ?, ?, 'manual')
    `).run(student_id, date, status, req.session.userId);

    // Send WhatsApp notification to parent for manual entry
    if (status === 'present' || status === 'late') {
      const student = db.prepare('SELECT full_name, parent_id FROM students WHERE id = ?').get(student_id);
      if (student && student.parent_id) {
        const parent = db.prepare('SELECT phone FROM users WHERE id = ?').get(student.parent_id);
        if (parent && parent.phone) {
          sendWhatsAppMessage(parent.phone, `🏫 NVSSS Tracker: Your child ${student.full_name} has been marked ${status.toUpperCase()} today (${date}).`);
        }
      }
    }

    res.status(201).json({
      id: result.lastInsertRowid,
      message: 'Attendance recorded',
      updated: false,
    });
  } catch (err) {
    console.error('Manual attendance error:', err);
    res.status(500).json({ error: 'Failed to record attendance' });
  }
});

// POST /api/attendance/bulk — bulk mark attendance
router.post('/bulk', requireRole('admin', 'teacher'), (req, res) => {
  try {
    const { records } = req.body; // [{ student_id, status }]
    const date = req.body.date || new Date().toISOString().split('T')[0];

    if (!records || !Array.isArray(records)) {
      return res.status(400).json({ error: 'Records array is required' });
    }

    const upsert = db.prepare(`
      INSERT INTO attendance (student_id, date, status, marked_by, method)
      VALUES (@student_id, @date, @status, @marked_by, 'manual')
      ON CONFLICT(student_id, date) DO UPDATE SET
        status = @status,
        marked_by = @marked_by,
        method = 'manual'
    `);

    // We need a unique constraint for upsert to work, so use a transaction with check instead
    const insertOrUpdate = db.prepare(`
      INSERT INTO attendance (student_id, date, status, marked_by, method)
      VALUES (?, ?, ?, ?, 'manual')
    `);
    const updateExisting = db.prepare(`
      UPDATE attendance SET status = ?, marked_by = ?, method = 'manual'
      WHERE student_id = ? AND date = ?
    `);
    const findExisting = db.prepare(
      'SELECT id FROM attendance WHERE student_id = ? AND date = ?'
    );

    const bulkTransaction = db.transaction((items) => {
      items.forEach(item => {
        const existing = findExisting.get(item.student_id, date);
        if (existing) {
          updateExisting.run(item.status, req.session.userId, item.student_id, date);
        } else {
          insertOrUpdate.run(item.student_id, date, item.status, req.session.userId);
        }
      });
    });

    bulkTransaction(records);
    res.json({ message: `${records.length} attendance records processed` });
  } catch (err) {
    console.error('Bulk attendance error:', err);
    res.status(500).json({ error: 'Failed to process bulk attendance' });
  }
});

// GET /api/attendance — query attendance records
router.get('/', requireAuth, (req, res) => {
  try {
    const { date, class_id, student_id, from, to } = req.query;
    const conditions = [];
    const params = {};

    // Role-based filtering via student scope
    if (req.session.userRole === 'teacher') {
      conditions.push('s.class_id IN (SELECT id FROM classes WHERE teacher_id = @teacherId)');
      params.teacherId = req.session.userId;
    } else if (req.session.userRole === 'parent') {
      conditions.push('s.parent_id = @parentId');
      params.parentId = req.session.userId;
    } else if (req.session.userRole === 'student') {
      conditions.push('s.user_id = @userId');
      params.userId = req.session.userId;
    }

    if (class_id) {
      conditions.push('s.class_id = @classId');
      params.classId = class_id;
    }
    if (student_id) {
      conditions.push('s.id = @studentId');
      params.studentId = student_id;
    }
    if (date) {
      conditions.push('a.date = @date');
      params.date = date;
    }
    if (from && to) {
      conditions.push('a.date >= @from AND a.date <= @to');
      params.from = from;
      params.to = to;
    }

    const where = conditions.length > 0 ? 'WHERE ' + conditions.join(' AND ') : '';

    const records = db.prepare(`
      SELECT a.*,
             s.full_name AS student_name,
             s.roll_number,
             s.student_uuid,
             c.class_name,
             c.section,
             mb.full_name AS marked_by_name
      FROM attendance a
      JOIN students s ON a.student_id = s.id
      LEFT JOIN classes c ON s.class_id = c.id
      LEFT JOIN users mb ON a.marked_by = mb.id
      ${where}
      ORDER BY a.date DESC, a.scan_time DESC
    `).all(params);

    res.json(records);
  } catch (err) {
    console.error('Error fetching attendance:', err);
    res.status(500).json({ error: 'Failed to fetch attendance' });
  }
});

// GET /api/attendance/stats — aggregate statistics
router.get('/stats', requireAuth, (req, res) => {
  try {
    const { class_id, from, to, date } = req.query;
    const conditions = [];
    const params = {};

    // Role-based scope
    if (req.session.userRole === 'teacher') {
      conditions.push('s.class_id IN (SELECT id FROM classes WHERE teacher_id = @teacherId)');
      params.teacherId = req.session.userId;
    } else if (req.session.userRole === 'parent') {
      conditions.push('s.parent_id = @parentId');
      params.parentId = req.session.userId;
    } else if (req.session.userRole === 'student') {
      conditions.push('s.user_id = @userId');
      params.userId = req.session.userId;
    }

    if (class_id) {
      conditions.push('s.class_id = @classId');
      params.classId = class_id;
    }
    if (date) {
      conditions.push('a.date = @date');
      params.date = date;
    }
    if (from && to) {
      conditions.push('a.date >= @from AND a.date <= @to');
      params.from = from;
      params.to = to;
    }

    const where = conditions.length > 0 ? 'WHERE ' + conditions.join(' AND ') : '';

    // Summary stats
    const summary = db.prepare(`
      SELECT
        COUNT(*) as total,
        SUM(CASE WHEN a.status = 'present' THEN 1 ELSE 0 END) as present,
        SUM(CASE WHEN a.status = 'absent' THEN 1 ELSE 0 END) as absent,
        SUM(CASE WHEN a.status = 'late' THEN 1 ELSE 0 END) as late
      FROM attendance a
      JOIN students s ON a.student_id = s.id
      ${where}
    `).get(params);

    // Daily breakdown
    const daily = db.prepare(`
      SELECT
        a.date,
        COUNT(*) as total,
        SUM(CASE WHEN a.status = 'present' THEN 1 ELSE 0 END) as present,
        SUM(CASE WHEN a.status = 'absent' THEN 1 ELSE 0 END) as absent,
        SUM(CASE WHEN a.status = 'late' THEN 1 ELSE 0 END) as late
      FROM attendance a
      JOIN students s ON a.student_id = s.id
      ${where}
      GROUP BY a.date
      ORDER BY a.date ASC
      LIMIT 30
    `).all(params);

    res.json({
      summary: summary || { total: 0, present: 0, absent: 0, late: 0 },
      daily
    });
  } catch (err) {
    console.error('Error fetching stats:', err);
    res.status(500).json({ error: 'Failed to fetch attendance stats' });
  }
});

// GET /api/attendance/student/:id — student attendance history
router.get('/student/:id', requireAuth, (req, res) => {
  try {
    const records = db.prepare(`
      SELECT a.*, mb.full_name AS marked_by_name
      FROM attendance a
      LEFT JOIN users mb ON a.marked_by = mb.id
      WHERE a.student_id = ?
      ORDER BY a.date DESC
    `).all(req.params.id);

    res.json(records);
  } catch (err) {
    console.error('Error fetching student attendance:', err);
    res.status(500).json({ error: 'Failed to fetch student attendance' });
  }
});

module.exports = router;

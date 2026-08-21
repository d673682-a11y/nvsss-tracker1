const express = require('express');
const { db } = require('../db/database');
const { requireAuth } = require('../middleware/auth');
const router = express.Router();

// GET /api/dashboard/admin
router.get('/admin', requireAuth, (req, res) => {
  try {
    const today = new Date().toISOString().split('T')[0];

    const totalStudents = db.prepare('SELECT COUNT(*) as count FROM students').get().count;
    const totalClasses = db.prepare('SELECT COUNT(*) as count FROM classes').get().count;
    const totalTeachers = db.prepare("SELECT COUNT(*) as count FROM users WHERE role = 'teacher'").get().count;
    const totalParents = db.prepare("SELECT COUNT(*) as count FROM users WHERE role = 'parent'").get().count;

    // Today's attendance
    const todayAttendance = db.prepare(`
      SELECT
        COUNT(*) as total,
        SUM(CASE WHEN status = 'present' THEN 1 ELSE 0 END) as present,
        SUM(CASE WHEN status = 'absent' THEN 1 ELSE 0 END) as absent,
        SUM(CASE WHEN status = 'late' THEN 1 ELSE 0 END) as late
      FROM attendance WHERE date = ?
    `).get(today);

    const attendanceRate = totalStudents > 0
      ? Math.round(((todayAttendance.present + todayAttendance.late) / totalStudents) * 100)
      : 0;

    // Weekly trend (last 14 days)
    const weeklyTrend = db.prepare(`
      SELECT
        date,
        COUNT(*) as total,
        SUM(CASE WHEN status = 'present' THEN 1 ELSE 0 END) as present,
        SUM(CASE WHEN status = 'absent' THEN 1 ELSE 0 END) as absent,
        SUM(CASE WHEN status = 'late' THEN 1 ELSE 0 END) as late
      FROM attendance
      GROUP BY date
      ORDER BY date DESC
      LIMIT 14
    `).all().reverse();

    // Recent activity
    const recentActivity = db.prepare(`
      SELECT a.*, s.full_name AS student_name, c.class_name, c.section
      FROM attendance a
      JOIN students s ON a.student_id = s.id
      LEFT JOIN classes c ON s.class_id = c.id
      WHERE a.date = ?
      ORDER BY a.scan_time DESC
      LIMIT 10
    `).all(today);

    // Class-wise attendance for today
    const classWise = db.prepare(`
      SELECT
        c.id, c.class_name, c.section,
        (SELECT COUNT(*) FROM students WHERE class_id = c.id) AS total_students,
        (SELECT COUNT(*) FROM attendance a JOIN students s ON a.student_id = s.id
         WHERE s.class_id = c.id AND a.date = ? AND a.status IN ('present', 'late')) AS present_count
      FROM classes c
      ORDER BY c.class_name ASC
    `).all(today);

    res.json({
      totalStudents,
      totalClasses,
      totalTeachers,
      totalParents,
      todayAttendance: todayAttendance || { total: 0, present: 0, absent: 0, late: 0 },
      attendanceRate,
      weeklyTrend,
      recentActivity,
      classWise,
    });
  } catch (err) {
    console.error('Admin dashboard error:', err);
    res.status(500).json({ error: 'Failed to load dashboard' });
  }
});

// GET /api/dashboard/teacher
router.get('/teacher', requireAuth, (req, res) => {
  try {
    const today = new Date().toISOString().split('T')[0];
    const teacherId = req.session.userId;

    // Get teacher's classes with student counts
    const classes = db.prepare(`
      SELECT c.*,
             (SELECT COUNT(*) FROM students WHERE class_id = c.id) AS total_students
      FROM classes c
      WHERE c.teacher_id = ?
    `).all(teacherId);

    const classIds = classes.map(c => c.id);

    if (classIds.length === 0) {
      return res.json({
        classes: [],
        totalStudents: 0,
        todayAttendance: { total: 0, present: 0, absent: 0, late: 0 },
        todayRecords: []
      });
    }

    const placeholders = classIds.map(() => '?').join(',');

    const totalStudents = classes.reduce((sum, c) => sum + c.total_students, 0);

    // Today's attendance stats for teacher's students
    const todayAttendance = db.prepare(`
      SELECT
        COUNT(*) as total,
        SUM(CASE WHEN a.status = 'present' THEN 1 ELSE 0 END) as present,
        SUM(CASE WHEN a.status = 'absent' THEN 1 ELSE 0 END) as absent,
        SUM(CASE WHEN a.status = 'late' THEN 1 ELSE 0 END) as late
      FROM attendance a
      JOIN students s ON a.student_id = s.id
      WHERE s.class_id IN (${placeholders}) AND a.date = ?
    `).get(...classIds, today);

    // Today's records
    const todayRecords = db.prepare(`
      SELECT a.*,
             s.full_name AS student_name,
             s.roll_number,
             c.class_name, c.section
      FROM attendance a
      JOIN students s ON a.student_id = s.id
      LEFT JOIN classes c ON s.class_id = c.id
      WHERE s.class_id IN (${placeholders}) AND a.date = ?
      ORDER BY a.scan_time DESC
    `).all(...classIds, today);

    res.json({
      classes,
      totalStudents,
      todayAttendance: todayAttendance || { total: 0, present: 0, absent: 0, late: 0 },
      todayRecords
    });
  } catch (err) {
    console.error('Teacher dashboard error:', err);
    res.status(500).json({ error: 'Failed to load dashboard' });
  }
});

// GET /api/dashboard/parent
router.get('/parent', requireAuth, (req, res) => {
  try {
    const today = new Date().toISOString().split('T')[0];
    const parentId = req.session.userId;

    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
    const thirtyDaysStr = thirtyDaysAgo.toISOString().split('T')[0];

    // Get children
    const childrenData = db.prepare(`
      SELECT s.*, c.class_name, c.section
      FROM students s
      LEFT JOIN classes c ON s.class_id = c.id
      WHERE s.parent_id = ?
    `).all(parentId);

    const children = childrenData.map(child => {
      // Today's status
      const todayStatus = db.prepare(
        'SELECT * FROM attendance WHERE student_id = ? AND date = ?'
      ).get(child.id, today) || null;

      // 30-day stats
      const stats = db.prepare(`
        SELECT
          COUNT(*) as total,
          SUM(CASE WHEN status = 'present' THEN 1 ELSE 0 END) as present,
          SUM(CASE WHEN status = 'absent' THEN 1 ELSE 0 END) as absent,
          SUM(CASE WHEN status = 'late' THEN 1 ELSE 0 END) as late
        FROM attendance
        WHERE student_id = ? AND date >= ?
      `).get(child.id, thirtyDaysStr);

      // Recent records
      const recent = db.prepare(
        'SELECT * FROM attendance WHERE student_id = ? ORDER BY date DESC LIMIT 10'
      ).all(child.id);

      return {
        ...child,
        todayStatus,
        stats: stats || { total: 0, present: 0, absent: 0, late: 0 },
        recent
      };
    });

    res.json({ children });
  } catch (err) {
    console.error('Parent dashboard error:', err);
    res.status(500).json({ error: 'Failed to load dashboard' });
  }
});

// GET /api/dashboard/student
router.get('/student', requireAuth, (req, res) => {
  try {
    const today = new Date().toISOString().split('T')[0];
    const userId = req.session.userId;

    const student = db.prepare(`
      SELECT s.*, c.class_name, c.section
      FROM students s
      LEFT JOIN classes c ON s.class_id = c.id
      WHERE s.user_id = ?
    `).get(userId);

    if (!student) {
      return res.status(404).json({ error: 'Student profile not found' });
    }

    const todayStatus = db.prepare(
      'SELECT * FROM attendance WHERE student_id = ? AND date = ?'
    ).get(student.id, today) || null;

    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
    const thirtyDaysStr = thirtyDaysAgo.toISOString().split('T')[0];

    const stats = db.prepare(`
      SELECT
        COUNT(*) as total,
        SUM(CASE WHEN status = 'present' THEN 1 ELSE 0 END) as present,
        SUM(CASE WHEN status = 'absent' THEN 1 ELSE 0 END) as absent,
        SUM(CASE WHEN status = 'late' THEN 1 ELSE 0 END) as late
      FROM attendance
      WHERE student_id = ? AND date >= ?
    `).get(student.id, thirtyDaysStr);

    const recent = db.prepare(
      'SELECT * FROM attendance WHERE student_id = ? ORDER BY date DESC LIMIT 30'
    ).all(student.id);

    // Monthly breakdown
    const monthly = db.prepare(`
      SELECT
        SUBSTR(date, 1, 7) AS month,
        COUNT(*) as total,
        SUM(CASE WHEN status = 'present' THEN 1 ELSE 0 END) as present,
        SUM(CASE WHEN status = 'absent' THEN 1 ELSE 0 END) as absent,
        SUM(CASE WHEN status = 'late' THEN 1 ELSE 0 END) as late
      FROM attendance
      WHERE student_id = ?
      GROUP BY SUBSTR(date, 1, 7)
      ORDER BY month DESC
      LIMIT 6
    `).all(student.id);

    res.json({
      student,
      todayStatus,
      stats: stats || { total: 0, present: 0, absent: 0, late: 0 },
      recent,
      monthly
    });
  } catch (err) {
    console.error('Student dashboard error:', err);
    res.status(500).json({ error: 'Failed to load dashboard' });
  }
});

module.exports = router;

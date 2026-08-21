/**
 * NVSSS Tracker — Database Seeder
 * Seeds rich demo data for all 4 roles with realistic names and attendance history
 */
require('dotenv').config();
const bcrypt = require('bcryptjs');
const { v4: uuidv4 } = require('uuid');
const { db } = require('./database');

function seed() {
  console.log('🌱 Seeding NVSSS Tracker database...\n');

  // Use a transaction for atomicity and performance
  const seedTransaction = db.transaction(() => {
    // Clear existing data (order matters due to foreign keys)
    db.exec(`
      DELETE FROM attendance;
      DELETE FROM students;
      DELETE FROM classes;
      DELETE FROM users;
    `);

    // ── Insert Users ──
    const hash = (pw) => bcrypt.hashSync(pw, 10);

    const insertUser = db.prepare(`
      INSERT INTO users (username, password_hash, role, full_name, email, phone)
      VALUES (@username, @password_hash, @role, @full_name, @email, @phone)
    `);

    // Admin
    const admin = insertUser.run({
      username: 'admin', password_hash: hash('admin123'),
      role: 'admin', full_name: 'System Administrator',
      email: 'admin@nvsss.edu', phone: '555-0001'
    });

    // Teachers
    const teacher1 = insertUser.run({
      username: 't.johnson', password_hash: hash('teacher123'),
      role: 'teacher', full_name: 'Mr. Thomas Johnson',
      email: 'thomas.johnson@nvsss.edu', phone: '555-0010'
    });

    const teacher2 = insertUser.run({
      username: 't.martinez', password_hash: hash('teacher123'),
      role: 'teacher', full_name: 'Ms. Sarah Martinez',
      email: 'sarah.martinez@nvsss.edu', phone: '555-0011'
    });

    // Parents
    const parent1 = insertUser.run({
      username: 'p.smith', password_hash: hash('parent123'),
      role: 'parent', full_name: 'Jane Smith',
      email: 'jane.smith@email.com', phone: '+1234567890'
    });

    const parent2 = insertUser.run({
      username: 'p.davis', password_hash: hash('parent123'),
      role: 'parent', full_name: 'Robert Davis',
      email: 'robert.davis@email.com', phone: '555-0101'
    });

    const parent3 = insertUser.run({
      username: 'p.garcia', password_hash: hash('parent123'),
      role: 'parent', full_name: 'Maria Garcia',
      email: 'maria.garcia@email.com', phone: '555-0102'
    });

    // Student user accounts
    const stuUsers = [
      { username: 'emma.wilson', name: 'Emma Wilson' },
      { username: 'liam.brown', name: 'Liam Brown' },
      { username: 'sophia.chen', name: 'Sophia Chen' },
      { username: 'noah.patel', name: 'Noah Patel' },
      { username: 'olivia.kim', name: 'Olivia Kim' },
      { username: 'ethan.jones', name: 'Ethan Jones' },
      { username: 'ava.singh', name: 'Ava Singh' },
      { username: 'mason.lee', name: 'Mason Lee' },
      { username: 'isabella.lopez', name: 'Isabella Lopez' },
      { username: 'james.taylor', name: 'James Taylor' },
    ];

    const studentUserIds = stuUsers.map(s => {
      const result = insertUser.run({
        username: s.username, password_hash: hash('student123'),
        role: 'student', full_name: s.name,
        email: `${s.username}@student.nvsss.edu`, phone: null
      });
      return result.lastInsertRowid;
    });

    // ── Insert Classes ──
    const insertClass = db.prepare(`
      INSERT INTO classes (class_name, section, teacher_id)
      VALUES (@class_name, @section, @teacher_id)
    `);

    const class1 = insertClass.run({ class_name: '10th Grade', section: 'A', teacher_id: teacher1.lastInsertRowid });
    const class2 = insertClass.run({ class_name: '10th Grade', section: 'B', teacher_id: teacher2.lastInsertRowid });
    const class3 = insertClass.run({ class_name: '9th Grade', section: 'A', teacher_id: teacher1.lastInsertRowid });

    // ── Insert Students ──
    const insertStudent = db.prepare(`
      INSERT INTO students (student_uuid, full_name, class_id, roll_number, parent_id, user_id)
      VALUES (@student_uuid, @full_name, @class_id, @roll_number, @parent_id, @user_id)
    `);

    // Class assignments: 4 in 10A, 3 in 10B, 3 in 9A
    const studentData = [
      { name: 'Emma Wilson', classId: class1.lastInsertRowid, roll: 1, parentId: parent1.lastInsertRowid, userIdx: 0 },
      { name: 'Liam Brown', classId: class1.lastInsertRowid, roll: 2, parentId: parent1.lastInsertRowid, userIdx: 1 },
      { name: 'Sophia Chen', classId: class1.lastInsertRowid, roll: 3, parentId: parent2.lastInsertRowid, userIdx: 2 },
      { name: 'Noah Patel', classId: class1.lastInsertRowid, roll: 4, parentId: parent2.lastInsertRowid, userIdx: 3 },
      { name: 'Olivia Kim', classId: class2.lastInsertRowid, roll: 1, parentId: parent3.lastInsertRowid, userIdx: 4 },
      { name: 'Ethan Jones', classId: class2.lastInsertRowid, roll: 2, parentId: parent3.lastInsertRowid, userIdx: 5 },
      { name: 'Ava Singh', classId: class2.lastInsertRowid, roll: 3, parentId: parent1.lastInsertRowid, userIdx: 6 },
      { name: 'Mason Lee', classId: class3.lastInsertRowid, roll: 1, parentId: parent2.lastInsertRowid, userIdx: 7 },
      { name: 'Isabella Lopez', classId: class3.lastInsertRowid, roll: 2, parentId: parent3.lastInsertRowid, userIdx: 8 },
      { name: 'James Taylor', classId: class3.lastInsertRowid, roll: 3, parentId: parent1.lastInsertRowid, userIdx: 9 },
    ];

    const studentIds = studentData.map(s => {
      const result = insertStudent.run({
        student_uuid: uuidv4(),
        full_name: s.name,
        class_id: s.classId,
        roll_number: s.roll,
        parent_id: s.parentId,
        user_id: studentUserIds[s.userIdx]
      });
      return result.lastInsertRowid;
    });

    // ── Seed Attendance for Past 7 Days ──
    const insertAttendance = db.prepare(`
      INSERT INTO attendance (student_id, date, status, scan_time, marked_by, method)
      VALUES (@student_id, @date, @status, @scan_time, @marked_by, @method)
    `);

    const statuses = ['present', 'present', 'present', 'present', 'present', 'present', 'late', 'absent'];
    const methods = ['qr_scan', 'qr_scan', 'qr_scan', 'barcode_scan', 'manual', 'qr_scan', 'qr_scan', 'manual'];

    for (let dayOffset = 7; dayOffset >= 0; dayOffset--) {
      const d = new Date();
      d.setDate(d.getDate() - dayOffset);
      // Skip weekends
      if (d.getDay() === 0 || d.getDay() === 6) continue;

      const dateStr = d.toISOString().split('T')[0];

      studentIds.forEach((stuId, i) => {
        // Deterministic pseudo-random status based on student + day
        const statusIdx = (i + dayOffset) % statuses.length;
        const status = statuses[statusIdx];
        const method = methods[statusIdx];

        // Generate a realistic scan time (7:30 - 9:00 AM)
        const hours = 7 + Math.floor(((i + dayOffset) % 3));
        const minutes = (15 + ((i * 7 + dayOffset * 13) % 45));
        const scanTime = `${dateStr}T${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:00`;

        const teacherId = i < 4 ? teacher1.lastInsertRowid
          : i < 7 ? teacher2.lastInsertRowid
          : teacher1.lastInsertRowid;

        insertAttendance.run({
          student_id: stuId,
          date: dateStr,
          status,
          scan_time: scanTime,
          marked_by: teacherId,
          method
        });
      });
    }
  });

  // Execute the transaction
  seedTransaction();

  console.log('✅ Seeding complete!');
  console.log('');
  console.log('╔══════════════════════════════════════════╗');
  console.log('║          Test Accounts                   ║');
  console.log('╠══════════════════════════════════════════╣');
  console.log('║  Admin:    admin / admin123              ║');
  console.log('║  Teacher:  t.johnson / teacher123        ║');
  console.log('║  Teacher:  t.martinez / teacher123       ║');
  console.log('║  Parent:   p.smith / parent123           ║');
  console.log('║  Student:  emma.wilson / student123      ║');
  console.log('╚══════════════════════════════════════════╝');
  console.log('');
}

if (require.main === module) {
  seed();
  process.exit(0);
}

module.exports = seed;

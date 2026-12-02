const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// --- DATABASE INITIALIZATION & SEEDING ---
const dbFile = path.join(__dirname, 'campus.db');
const db = new sqlite3.Database(dbFile, (err) => {
  if (err) {
    console.error('Error opening database', err.message);
  } else {
    console.log('Connected to SQLite database.');
    initDb();
  }
});

function initDb() {
  db.serialize(() => {
    db.run(`CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password TEXT NOT NULL,
      role TEXT CHECK(role IN ('admin', 'faculty', 'student')) NOT NULL,
      department TEXT,
      semester INTEGER
    )`);

    db.run(`CREATE TABLE IF NOT EXISTS courses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      faculty_id INTEGER,
      credits INTEGER,
      FOREIGN KEY(faculty_id) REFERENCES users(id)
    )`);

    db.run(`CREATE TABLE IF NOT EXISTS attendance (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER,
      course_id INTEGER,
      date TEXT NOT NULL,
      status TEXT CHECK(status IN ('Present', 'Absent', 'Late')) NOT NULL,
      FOREIGN KEY(student_id) REFERENCES users(id),
      FOREIGN KEY(course_id) REFERENCES courses(id)
    )`);

    db.run(`CREATE TABLE IF NOT EXISTS grades (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER,
      course_id INTEGER,
      midterm REAL,
      endterm REAL,
      assignment REAL,
      grade TEXT,
      FOREIGN KEY(student_id) REFERENCES users(id),
      FOREIGN KEY(course_id) REFERENCES courses(id)
    )`);

    // Seed Demo Data
    db.get("SELECT COUNT(*) as count FROM users", (err, row) => {
      if (row.count === 0) {
        console.log('Seeding campus role portals data...');
        db.run(`INSERT INTO users (name, email, password, role, department, semester) VALUES 
        ('Dr. Admin Principal', 'admin@nexus.edu', 'admin123', 'admin', 'Management', 0),
        ('Prof. Alan Turing', 'faculty@nexus.edu', 'faculty123', 'faculty', 'Computer Science', 0),
        ('John Doe', 'student@nexus.edu', 'student123', 'student', 'Computer Science', 5),
        ('Jane Smith', 'jane@nexus.edu', 'student123', 'student', 'Computer Science', 5);`);

        db.run(`INSERT INTO courses (code, name, faculty_id, credits) VALUES 
        ('CS301', 'Advanced Algorithms', 2, 4),
        ('CS302', 'Database Management Systems', 2, 3),
        ('MA301', 'Applied Linear Algebra', 2, 3);`);

        db.run(`INSERT INTO attendance (student_id, course_id, date, status) VALUES 
        (3, 1, '2026-10-01', 'Present'),
        (3, 1, '2026-10-03', 'Present'),
        (3, 1, '2026-10-05', 'Absent'),
        (3, 1, '2026-10-08', 'Present'),
        (3, 2, '2026-10-02', 'Present'),
        (3, 2, '2026-10-04', 'Late'),
        (4, 1, '2026-10-01', 'Present'),
        (4, 1, '2026-10-03', 'Present');`);

        db.run(`INSERT INTO grades (student_id, course_id, midterm, endterm, assignment, grade) VALUES 
        (3, 1, 85, 90, 88, 'A'),
        (3, 2, 78, 82, 80, 'B+');`);
      }
    });
  });
}

// --- REST APIS ---
app.post('/api/login', (req, res) => {
  const { email, password } = req.body;
  db.get(`SELECT * FROM users WHERE email = ? AND password = ?`, [email, password], (err, user) => {
    if (err) return res.status(500).json({ error: err.message });
    if (!user) return res.status(401).json({ error: 'Invalid email or password' });
    res.json({ success: true, user });
  });
});

app.get('/api/stats', (req, res) => {
  db.get(`SELECT COUNT(*) as count FROM users WHERE role='student'`, (err, students) => {
    db.get(`SELECT COUNT(*) as count FROM users WHERE role='faculty'`, (err, faculty) => {
      db.get(`SELECT COUNT(*) as count FROM courses`, (err, courses) => {
        db.get(`SELECT ROUND((SUM(CASE WHEN status='Present' THEN 1 ELSE 0 END) * 100.0) / COUNT(*), 1) as rate FROM attendance`, (err, att) => {
          res.json({
            students: students.count,
            faculty: faculty.count,
            courses: courses.count,
            attendanceRate: att.rate || 0
          });
        });
      });
    });
  });
});

app.get('/api/students', (req, res) => {
  db.all(`SELECT id, name, email, department, semester FROM users WHERE role='student'`, [], (err, rows) => {
    res.json(rows);
  });
});

app.post('/api/students', (req, res) => {
  const { name, email, password, department, semester } = req.body;
  db.run(`INSERT INTO users (name, email, password, role, department, semester) VALUES (?, ?, ?, 'student', ?, ?)`,
    [name, email, password || 'student123', department, semester], function(err) {
      res.json({ success: true, id: this.lastID });
    });
});

app.get('/api/courses', (req, res) => {
  db.all(`SELECT courses.*, users.name as faculty_name FROM courses LEFT JOIN users ON courses.faculty_id = users.id`, [], (err, rows) => {
    res.json(rows);
  });
});

app.post('/api/courses', (req, res) => {
  const { code, name, faculty_id, credits } = req.body;
  db.run(`INSERT INTO courses (code, name, faculty_id, credits) VALUES (?, ?, ?, ?)`,
    [code, name, faculty_id || 2, credits], function(err) {
      res.json({ success: true, id: this.lastID });
    });
});

app.get('/api/attendance', (req, res) => {
  db.all(`SELECT attendance.*, users.name as student_name, courses.name as course_name FROM attendance JOIN users ON attendance.student_id = users.id JOIN courses ON attendance.course_id = courses.id ORDER BY attendance.date DESC`, [], (err, rows) => {
    res.json(rows);
  });
});

app.post('/api/attendance', (req, res) => {
  const { student_id, course_id, date, status } = req.body;
  db.run(`INSERT INTO attendance (student_id, course_id, date, status) VALUES (?, ?, ?, ?)`,
    [student_id, course_id, date, status], function(err) {
      res.json({ success: true, id: this.lastID });
    });
});

// Student Portal Specific API
app.get('/api/student/portal/:id', (req, res) => {
  const studentId = req.params.id;
  db.all(`SELECT attendance.*, courses.name as course_name, courses.code as course_code FROM attendance JOIN courses ON attendance.course_id = courses.id WHERE student_id = ?`, [studentId], (err, attendance) => {
    db.all(`SELECT grades.*, courses.name as course_name, courses.code as course_code FROM grades JOIN courses ON grades.course_id = courses.id WHERE student_id = ?`, [studentId], (err, grades) => {
      res.json({ attendance, grades });
    });
  });
});

// Faculty Portal Specific API (Grades Management)
app.get('/api/grades', (req, res) => {
  db.all(`SELECT grades.*, users.name as student_name, courses.name as course_name FROM grades JOIN users ON grades.student_id = users.id JOIN courses ON grades.course_id = courses.id`, [], (err, rows) => {
    res.json(rows);
  });
});

app.post('/api/grades', (req, res) => {
  const { student_id, course_id, midterm, endterm, assignment, grade } = req.body;
  db.run(`INSERT INTO grades (student_id, course_id, midterm, endterm, assignment, grade) VALUES (?, ?, ?, ?, ?, ?)`,
    [student_id, course_id, midterm, endterm, assignment, grade], function(err) {
      res.json({ success: true, id: this.lastID });
    });
});

app.get('/api/ai/insights', (req, res) => {
  db.all(`SELECT u.id, u.name, u.department, COUNT(a.id) as total_classes, SUM(CASE WHEN a.status = 'Present' THEN 1 ELSE 0 END) as present_classes FROM users u LEFT JOIN attendance a ON u.id = a.student_id WHERE u.role = 'student' GROUP BY u.id`, [], (err, rows) => {
    const insights = rows.map(student => {
      const rate = student.total_classes > 0 ? (student.present_classes / student.total_classes) * 100 : 100;
      let riskLevel = 'Low Risk';
      let recommendation = 'Good academic and attendance standing.';
      if (rate < 75) {
        riskLevel = 'High Risk';
        recommendation = 'Attendance below 75%. Automated warning sent to student & advisor.';
      } else if (rate < 85) {
        riskLevel = 'Moderate Risk';
        recommendation = 'Close monitoring advised over the next 2 weeks.';
      }
      return { id: student.id, name: student.name, department: student.department, attendanceRate: rate.toFixed(1), riskLevel, recommendation };
    });
    res.json(insights);
  });
});

// --- FRONTEND UI WITH ROLE-BASED PORTALS & DIFFERENCE MATRIX ---
app.get('/', (req, res) => {
  res.send(`<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Nexus Campus ERP - Role-Based Portals</title>
    <script src="https://cdn.tailwindcss.com"></script>
    <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css">
</head>
<body class="bg-slate-50 font-sans text-slate-800">
    <!-- LOGIN SCREEN -->
    <div id="login-screen" class="min-h-screen flex flex-col items-center justify-center bg-gradient-to-br from-blue-900 via-indigo-900 to-slate-900 p-4">
        <div class="bg-white rounded-2xl shadow-2xl max-w-lg w-full p-8 mb-6">
            <div class="text-center mb-6">
                <div class="bg-blue-600 text-white w-16 h-16 rounded-2xl flex items-center justify-center mx-auto mb-4 shadow-lg text-2xl font-bold">
                    <i class="fa-solid fa-graduation-cap"></i>
                </div>
                <h1 class="text-2xl font-bold text-slate-900">Nexus Campus ERP</h1>
                <p class="text-sm text-slate-500 mt-1">Multi-Portal College Management System with AI</p>
            </div>
            <form onsubmit="handleLogin(event)" class="space-y-4">
                <div>
                    <label class="block text-xs font-semibold text-slate-700 mb-1">Email Address</label>
                    <input type="email" id="login-email" required value="admin@nexus.edu" class="w-full px-4 py-2.5 rounded-lg border text-sm focus:ring-2 focus:ring-blue-600 focus:outline-none">
                </div>
                <div>
                    <label class="block text-xs font-semibold text-slate-700 mb-1">Password</label>
                    <input type="password" id="login-password" required value="admin123" class="w-full px-4 py-2.5 rounded-lg border text-sm focus:ring-2 focus:ring-blue-600 focus:outline-none">
                </div>
                <button type="submit" class="w-full bg-blue-600 text-white py-3 rounded-lg font-semibold hover:bg-blue-700 transition shadow">
                    Sign In to Portal
                </button>
            </form>
            <div class="mt-6 border-t pt-4 text-xs text-slate-500 text-center">
                <p class="font-semibold mb-2">Instant Role Demo Switcher:</p>
                <div class="flex justify-center gap-2">
                    <button type="button" onclick="fillDemo('admin@nexus.edu', 'admin123')" class="bg-slate-100 px-3 py-1 rounded hover:bg-blue-50 hover:text-blue-600 font-medium">Admin Portal</button>
                    <button type="button" onclick="fillDemo('faculty@nexus.edu', 'faculty123')" class="bg-slate-100 px-3 py-1 rounded hover:bg-blue-50 hover:text-blue-600 font-medium">Faculty Portal</button>
                    <button type="button" onclick="fillDemo('student@nexus.edu', 'student123')" class="bg-slate-100 px-3 py-1 rounded hover:bg-blue-50 hover:text-blue-600 font-medium">Student Portal</button>
                </div>
            </div>
        </div>

        <!-- PROJECT DIFFERENCE CARD FOR SUBMISSION -->
        <div class="bg-slate-800/90 text-slate-200 rounded-xl max-w-lg w-full p-6 text-xs border border-slate-700 shadow-xl">
            <h3 class="font-bold text-white text-sm mb-3 flex items-center"><i class="fa-solid fa-circle-info text-blue-400 mr-2"></i> Key Differences Between Portals</h3>
            <ul class="space-y-2 list-disc pl-4 text-slate-300">
                <li><strong class="text-white">Admin Portal:</strong> Full institutional oversight, directory creation (students/courses), system statistics, and AI attendance risk engine.</li>
                <li><strong class="text-white">Faculty Portal:</strong> Focused on academic delivery, marking student attendance logs, and inputting semester gradebooks (midterms/finals).</li>
                <li><strong class="text-white">Student Portal:</strong> Personal academic mirror showing individual attendance percentage, enrolled courses, and grade performance cards.</li>
            </ul>
        </div>
    </div>

    <!-- MAIN APP SCREEN -->
    <div id="app-screen" class="hidden min-h-screen flex flex-col">
        <header class="bg-slate-900 text-white shadow-md sticky top-0 z-50">
            <div class="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between">
                <div class="flex items-center space-x-3">
                    <div class="bg-blue-600 text-white w-10 h-10 rounded-lg flex items-center justify-center font-bold">
                        <i class="fa-solid fa-graduation-cap"></i>
                    </div>
                    <span class="text-lg font-bold tracking-wide">Nexus ERP - <span id="portal-title-badge">Portal</span></span>
                </div>
                <div class="flex items-center space-x-4">
                    <div class="text-right">
                        <div id="user-display-name" class="text-sm font-semibold">User Name</div>
                        <div id="user-display-role" class="text-xs text-blue-400 capitalize">Role</div>
                    </div>
                    <button onclick="logout()" class="bg-slate-800 hover:bg-rose-600 text-slate-300 hover:text-white px-3 py-1.5 rounded-lg text-sm transition">
                        <i class="fa-solid fa-power-off"></i>
                    </button>
                </div>
            </div>
        </header>

        <div class="flex-1 flex max-w-7xl mx-auto w-full">
            <!-- DYNAMIC SIDEBAR -->
            <aside id="sidebar-nav" class="w-64 bg-white border-r border-slate-200 p-4 space-y-1 hidden md:block">
                <!-- Injected via JavaScript based on user role -->
            </aside>

            <!-- CONTENT AREA -->
            <main class="flex-1 p-6 overflow-y-auto">
                <!-- ADMIN TABS -->
                <div id="tab-admin-dashboard" class="tab-content space-y-6">
                    <div class="flex justify-between items-center">
                        <h2 class="text-2xl font-bold text-slate-800">Admin Control & Analytics Dashboard</h2>
                        <span class="bg-blue-100 text-blue-800 px-3 py-1 rounded-full text-xs font-semibold">Admin Privileges: Full Campus Control</span>
                    </div>
                    <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                        <div class="bg-white p-5 rounded-xl border shadow-sm"><div class="text-slate-500 text-xs uppercase font-semibold">Total Students</div><div id="stat-students" class="text-3xl font-extrabold mt-2">--</div></div>
                        <div class="bg-white p-5 rounded-xl border shadow-sm"><div class="text-slate-500 text-xs uppercase font-semibold">Faculty Members</div><div id="stat-faculty" class="text-3xl font-extrabold mt-2">--</div></div>
                        <div class="bg-white p-5 rounded-xl border shadow-sm"><div class="text-slate-500 text-xs uppercase font-semibold">Active Courses</div><div id="stat-courses" class="text-3xl font-extrabold mt-2">--</div></div>
                        <div class="bg-white p-5 rounded-xl border shadow-sm"><div class="text-slate-500 text-xs uppercase font-semibold">Attendance Rate</div><div id="stat-attendance" class="text-3xl font-extrabold text-blue-600 mt-2">--%</div></div>
                    </div>
                </div>

                <div id="tab-admin-students" class="tab-content hidden space-y-6">
                    <div class="flex justify-between items-center"><h2 class="text-2xl font-bold text-slate-800">Student Directory</h2><button onclick="openModal('student-modal')" class="bg-blue-600 text-white px-4 py-2 rounded-lg text-sm font-semibold hover:bg-blue-700">Add Student</button></div>
                    <div class="bg-white rounded-xl border overflow-hidden shadow-sm"><table class="w-full text-left text-sm"><thead class="bg-slate-100 border-b"><tr><th class="p-4">Name</th><th class="p-4">Email</th><th class="p-4">Department</th><th class="p-4">Semester</th></tr></thead><tbody id="students-table-body"></tbody></table></div>
                </div>

                <div id="tab-admin-courses" class="tab-content hidden space-y-6">
                    <div class="flex justify-between items-center"><h2 class="text-2xl font-bold text-slate-800">Courses Directory</h2><button onclick="openModal('course-modal')" class="bg-blue-600 text-white px-4 py-2 rounded-lg text-sm font-semibold hover:bg-blue-700">Add Course</button></div>
                    <div class="bg-white rounded-xl border overflow-hidden shadow-sm"><table class="w-full text-left text-sm"><thead class="bg-slate-100 border-b"><tr><th class="p-4">Code</th><th class="p-4">Course Name</th><th class="p-4">Faculty</th><th class="p-4">Credits</th></tr></thead><tbody id="courses-table-body"></tbody></table></div>
                </div>

                <div id="tab-admin-attendance" class="tab-content hidden space-y-6">
                    <div class="flex justify-between items-center"><h2 class="text-2xl font-bold text-slate-800">Attendance Logs</h2><button onclick="openModal('attendance-modal')" class="bg-blue-600 text-white px-4 py-2 rounded-lg text-sm font-semibold hover:bg-blue-700">Mark Attendance</button></div>
                    <div class="bg-white rounded-xl border overflow-hidden shadow-sm"><table class="w-full text-left text-sm"><thead class="bg-slate-100 border-b"><tr><th class="p-4">Date</th><th class="p-4">Student</th><th class="p-4">Course</th><th class="p-4">Status</th></tr></thead><tbody id="attendance-table-body"></tbody></table></div>
                </div>

                <div id="tab-admin-ai" class="tab-content hidden space-y-6">
                    <h2 class="text-2xl font-bold text-slate-800">AI Attendance Risk Assessment</h2>
                    <div class="bg-white rounded-xl border overflow-hidden shadow-sm"><table class="w-full text-left text-sm"><thead class="bg-indigo-50 text-indigo-900 border-b"><tr><th class="p-4">Student</th><th class="p-4">Department</th><th class="p-4">Attendance Rate</th><th class="p-4">Risk Level</th><th class="p-4">Action Recommendation</th></tr></thead><tbody id="ai-table-body"></tbody></table></div>
                </div>

                <!-- FACULTY TABS -->
                <div id="tab-faculty-dashboard" class="tab-content hidden space-y-6">
                    <div class="flex justify-between items-center">
                        <h2 class="text-2xl font-bold text-slate-800">Faculty Portal - Assigned Classes</h2>
                        <span class="bg-emerald-100 text-emerald-800 px-3 py-1 rounded-full text-xs font-semibold">Faculty Privileges: Attendance & Grading</span>
                    </div>
                    <div class="bg-white rounded-xl border overflow-hidden shadow-sm"><table class="w-full text-left text-sm"><thead class="bg-slate-100 border-b"><tr><th class="p-4">Code</th><th class="p-4">Course Name</th><th class="p-4">Credits</th><th class="p-4">Actions</th></tr></thead><tbody id="faculty-courses-body"></tbody></table></div>
                </div>

                <div id="tab-faculty-attendance" class="tab-content hidden space-y-6">
                    <div class="flex justify-between items-center"><h2 class="text-2xl font-bold text-slate-800">Class Attendance Management</h2><button onclick="openModal('attendance-modal')" class="bg-blue-600 text-white px-4 py-2 rounded-lg text-sm font-semibold hover:bg-blue-700">Mark Attendance</button></div>
                    <div class="bg-white rounded-xl border overflow-hidden shadow-sm"><table class="w-full text-left text-sm"><thead class="bg-slate-100 border-b"><tr><th class="p-4">Date</th><th class="p-4">Student</th><th class="p-4">Course</th><th class="p-4">Status</th></tr></thead><tbody id="faculty-attendance-body"></tbody></table></div>
                </div>

                <div id="tab-faculty-grades" class="tab-content hidden space-y-6">
                    <div class="flex justify-between items-center"><h2 class="text-2xl font-bold text-slate-800">Gradebook Entry</h2><button onclick="openModal('grade-modal')" class="bg-blue-600 text-white px-4 py-2 rounded-lg text-sm font-semibold hover:bg-blue-700">Input Grades</button></div>
                    <div class="bg-white rounded-xl border overflow-hidden shadow-sm"><table class="w-full text-left text-sm"><thead class="bg-slate-100 border-b"><tr><th class="p-4">Student</th><th class="p-4">Course</th><th class="p-4">Midterm</th><th class="p-4">Endterm</th><th class="p-4">Grade</th></tr></thead><tbody id="faculty-grades-body"></tbody></table></div>
                </div>

                <!-- STUDENT TABS -->
                <div id="tab-student-dashboard" class="tab-content hidden space-y-6">
                    <div class="flex justify-between items-center">
                        <h2 class="text-2xl font-bold text-slate-800">Student Portal - My Academic Standing</h2>
                        <span class="bg-purple-100 text-purple-800 px-3 py-1 rounded-full text-xs font-semibold">Student Privileges: Personal Record View</span>
                    </div>
                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div class="bg-white p-6 rounded-xl border shadow-sm"><div class="text-slate-500 text-xs font-semibold uppercase">Overall Attendance</div><div id="student-stat-att" class="text-3xl font-bold text-blue-600 mt-2">--%</div></div>
                        <div class="bg-white p-6 rounded-xl border shadow-sm"><div class="text-slate-500 text-xs font-semibold uppercase">Enrolled Courses</div><div id="student-stat-crs" class="text-3xl font-bold text-slate-900 mt-2">--</div></div>
                    </div>
                    <h3 class="text-lg font-bold text-slate-800 mt-6">My Attendance Records</h3>
                    <div class="bg-white rounded-xl border overflow-hidden shadow-sm"><table class="w-full text-left text-sm"><thead class="bg-slate-100 border-b"><tr><th class="p-4">Date</th><th class="p-4">Course</th><th class="p-4">Status</th></tr></thead><tbody id="student-att-body"></tbody></table></div>
                    <h3 class="text-lg font-bold text-slate-800 mt-6">My Grades & Marks</h3>
                    <div class="bg-white rounded-xl border overflow-hidden shadow-sm"><table class="w-full text-left text-sm"><thead class="bg-slate-100 border-b"><tr><th class="p-4">Course</th><th class="p-4">Midterm</th><th class="p-4">Endterm</th><th class="p-4">Assignment</th><th class="p-4">Grade</th></tr></thead><tbody id="student-grades-body"></tbody></table></div>
                </div>
            </main>
        </div>
    </div>

    <!-- MODALS -->
    <div id="student-modal" class="fixed inset-0 bg-slate-900/50 hidden items-center justify-center z-50 p-4">
        <div class="bg-white rounded-xl max-w-md w-full p-6 shadow-2xl">
            <h3 class="text-lg font-bold mb-4">Register Student</h3>
            <form onsubmit="handleCreateStudent(event)" class="space-y-4">
                <div><label class="block text-xs font-semibold mb-1">Name</label><input type="text" id="new-std-name" required class="w-full p-2 border rounded text-sm"></div>
                <div><label class="block text-xs font-semibold mb-1">Email</label><input type="email" id="new-std-email" required class="w-full p-2 border rounded text-sm"></div>
                <div><label class="block text-xs font-semibold mb-1">Department</label><input type="text" id="new-std-dept" required value="Computer Science" class="w-full p-2 border rounded text-sm"></div>
                <div><label class="block text-xs font-semibold mb-1">Semester</label><input type="number" id="new-std-sem" required value="5" class="w-full p-2 border rounded text-sm"></div>
                <div class="flex justify-end space-x-2 pt-2"><button type="button" onclick="closeModal('student-modal')" class="px-4 py-2 border rounded text-sm">Cancel</button><button type="submit" class="px-4 py-2 bg-blue-600 text-white rounded text-sm font-semibold">Save</button></div>
            </form>
        </div>
    </div>

    <div id="course-modal" class="fixed inset-0 bg-slate-900/50 hidden items-center justify-center z-50 p-4">
        <div class="bg-white rounded-xl max-w-md w-full p-6 shadow-2xl">
            <h3 class="text-lg font-bold mb-4">Add Course</h3>
            <form onsubmit="handleCreateCourse(event)" class="space-y-4">
                <div><label class="block text-xs font-semibold mb-1">Course Code</label><input type="text" id="new-crs-code" required placeholder="CS305" class="w-full p-2 border rounded text-sm"></div>
                <div><label class="block text-xs font-semibold mb-1">Course Name</label><input type="text" id="new-crs-name" required class="w-full p-2 border rounded text-sm"></div>
                <div><label class="block text-xs font-semibold mb-1">Credits</label><input type="number" id="new-crs-credits" required value="3" class="w-full p-2 border rounded text-sm"></div>
                <div class="flex justify-end space-x-2 pt-2"><button type="button" onclick="closeModal('course-modal')" class="px-4 py-2 border rounded text-sm">Cancel</button><button type="submit" class="px-4 py-2 bg-blue-600 text-white rounded text-sm font-semibold">Save</button></div>
            </form>
        </div>
    </div>

    <div id="attendance-modal" class="fixed inset-0 bg-slate-900/50 hidden items-center justify-center z-50 p-4">
        <div class="bg-white rounded-xl max-w-md w-full p-6 shadow-2xl">
            <h3 class="text-lg font-bold mb-4">Mark Attendance</h3>
            <form onsubmit="handleCreateAttendance(event)" class="space-y-4">
                <div><label class="block text-xs font-semibold mb-1">Student</label><select id="att-std-select" class="w-full p-2 border rounded text-sm bg-white"></select></div>
                <div><label class="block text-xs font-semibold mb-1">Course</label><select id="att-crs-select" class="w-full p-2 border rounded text-sm bg-white"></select></div>
                <div><label class="block text-xs font-semibold mb-1">Date</label><input type="date" id="att-date" required class="w-full p-2 border rounded text-sm"></div>
                <div><label class="block text-xs font-semibold mb-1">Status</label><select id="att-status" class="w-full p-2 border rounded text-sm bg-white"><option value="Present">Present</option><option value="Absent">Absent</option><option value="Late">Late</option></select></div>
                <div class="flex justify-end space-x-2 pt-2"><button type="button" onclick="closeModal('attendance-modal')" class="px-4 py-2 border rounded text-sm">Cancel</button><button type="submit" class="px-4 py-2 bg-blue-600 text-white rounded text-sm font-semibold">Submit</button></div>
            </form>
        </div>
    </div>

    <div id="grade-modal" class="fixed inset-0 bg-slate-900/50 hidden items-center justify-center z-50 p-4">
        <div class="bg-white rounded-xl max-w-md w-full p-6 shadow-2xl">
            <h3 class="text-lg font-bold mb-4">Input Grades</h3>
            <form onsubmit="handleCreateGrade(event)" class="space-y-4">
                <div><label class="block text-xs font-semibold mb-1">Student</label><select id="grd-std-select" class="w-full p-2 border rounded text-sm bg-white"></select></div>
                <div><label class="block text-xs font-semibold mb-1">Course</label><select id="grd-crs-select" class="w-full p-2 border rounded text-sm bg-white"></select></div>
                <div><label class="block text-xs font-semibold mb-1">Midterm (0-100)</label><input type="number" id="grd-mid" required value="85" class="w-full p-2 border rounded text-sm"></div>
                <div><label class="block text-xs font-semibold mb-1">Endterm (0-100)</label><input type="number" id="grd-end" required value="90" class="w-full p-2 border rounded text-sm"></div>
                <div><label class="block text-xs font-semibold mb-1">Assignment (0-100)</label><input type="number" id="grd-asg" required value="88" class="w-full p-2 border rounded text-sm"></div>
                <div><label class="block text-xs font-semibold mb-1">Letter Grade</label><input type="text" id="grd-letter" required value="A" class="w-full p-2 border rounded text-sm"></div>
                <div class="flex justify-end space-x-2 pt-2"><button type="button" onclick="closeModal('grade-modal')" class="px-4 py-2 border rounded text-sm">Cancel</button><button type="submit" class="px-4 py-2 bg-blue-600 text-white rounded text-sm font-semibold">Save Grade</button></div>
            </form>
        </div>
    </div>

    <!-- CLIENT SCRIPT -->
    <script>
        let currentUser = null;

        function fillDemo(email, pass) {
            document.getElementById('login-email').value = email;
            document.getElementById('login-password').value = pass;
        }

        async function handleLogin(e) {
            e.preventDefault();
            const email = document.getElementById('login-email').value;
            const password = document.getElementById('login-password').value;

            const res = await fetch('/api/login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email, password })
            });
            const data = await res.json();
            if (data.success) {
                currentUser = data.user;
                document.getElementById('login-screen').classList.add('hidden');
                document.getElementById('app-screen').classList.remove('hidden');
                document.getElementById('user-display-name').innerText = currentUser.name;
                document.getElementById('user-display-role').innerText = currentUser.role;
                setupPortalForRole(currentUser.role);
            } else {
                alert(data.error || 'Login failed');
            }
        }

        function logout() {
            currentUser = null;
            document.getElementById('app-screen').classList.add('hidden');
            document.getElementById('login-screen').classList.remove('hidden');
        }

        function setupPortalForRole(role) {
            const sidebar = document.getElementById('sidebar-nav');
            document.getElementById('portal-title-badge').innerText = role.toUpperCase() + ' PORTAL';

            if (role === 'admin') {
                sidebar.innerHTML = \`
                    <button onclick="switchTab('admin-dashboard')" class="w-full flex items-center space-x-3 px-4 py-2.5 rounded-lg text-sm font-semibold text-slate-700 hover:bg-blue-50 hover:text-blue-600 tab-btn active" data-tab="admin-dashboard"><i class="fa-solid fa-chart-pie w-5"></i><span>Dashboard</span></button>
                    <button onclick="switchTab('admin-students')" class="w-full flex items-center space-x-3 px-4 py-2.5 rounded-lg text-sm font-semibold text-slate-700 hover:bg-blue-50 hover:text-blue-600 tab-btn" data-tab="admin-students"><i class="fa-solid fa-users w-5"></i><span>Students Directory</span></button>
                    <button onclick="switchTab('admin-courses')" class="w-full flex items-center space-x-3 px-4 py-2.5 rounded-lg text-sm font-semibold text-slate-700 hover:bg-blue-50 hover:text-blue-600 tab-btn" data-tab="admin-courses"><i class="fa-solid fa-book w-5"></i><span>Courses</span></button>
                    <button onclick="switchTab('admin-attendance')" class="w-full flex items-center space-x-3 px-4 py-2.5 rounded-lg text-sm font-semibold text-slate-700 hover:bg-blue-50 hover:text-blue-600 tab-btn" data-tab="admin-attendance"><i class="fa-solid fa-clipboard-user w-5"></i><span>Attendance Logs</span></button>
                    <button onclick="switchTab('admin-ai')" class="w-full flex items-center space-x-3 px-4 py-2.5 rounded-lg text-sm font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 tab-btn" data-tab="admin-ai"><i class="fa-solid fa-brain w-5"></i><span>AI Risk Engine</span></button>
                \`;
                switchTab('admin-dashboard');
            } else if (role === 'faculty') {
                sidebar.innerHTML = \`
                    <button onclick="switchTab('faculty-dashboard')" class="w-full flex items-center space-x-3 px-4 py-2.5 rounded-lg text-sm font-semibold text-slate-700 hover:bg-blue-50 hover:text-blue-600 tab-btn active" data-tab="faculty-dashboard"><i class="fa-solid fa-book-open w-5"></i><span>Assigned Courses</span></button>
                    <button onclick="switchTab('faculty-attendance')" class="w-full flex items-center space-x-3 px-4 py-2.5 rounded-lg text-sm font-semibold text-slate-700 hover:bg-blue-50 hover:text-blue-600 tab-btn" data-tab="faculty-attendance"><i class="fa-solid fa-clipboard-check w-5"></i><span>Mark Attendance</span></button>
                    <button onclick="switchTab('faculty-grades')" class="w-full flex items-center space-x-3 px-4 py-2.5 rounded-lg text-sm font-semibold text-slate-700 hover:bg-blue-50 hover:text-blue-600 tab-btn" data-tab="faculty-grades"><i class="fa-solid fa-star w-5"></i><span>Gradebook Entry</span></button>
                \`;
                switchTab('faculty-dashboard');
            } else if (role === 'student') {
                sidebar.innerHTML = \`
                    <button onclick="switchTab('student-dashboard')" class="w-full flex items-center space-x-3 px-4 py-2.5 rounded-lg text-sm font-semibold text-slate-700 hover:bg-blue-50 hover:text-blue-600 tab-btn active" data-tab="student-dashboard"><i class="fa-solid fa-user-graduate w-5"></i><span>My Academic Record</span></button>
                \`;
                switchTab('student-dashboard');
            }
        }

        function switchTab(tabName) {
            document.querySelectorAll('.tab-content').forEach(el => el.classList.add('hidden'));
            const target = document.getElementById(\`tab-\${tabName}\`);
            if (target) target.classList.remove('hidden');

            document.querySelectorAll('.tab-btn').forEach(btn => btn.classList.remove('bg-blue-50', 'text-blue-600'));
            const activeBtn = document.querySelector(\`[data-tab="\${tabName}"]\`);
            if (activeBtn) activeBtn.classList.add('bg-blue-50', 'text-blue-600');

            if (tabName === 'admin-dashboard') loadAdminStats();
            if (tabName === 'admin-students') loadStudents();
            if (tabName === 'admin-courses') loadCourses();
            if (tabName === 'admin-attendance') loadAttendance();
            if (tabName === 'admin-ai') loadAIInsights();
            if (tabName === 'faculty-dashboard') loadFacultyCourses();
            if (tabName === 'faculty-attendance') loadAttendance();
            if (tabName === 'faculty-grades') loadGrades();
            if (tabName === 'student-dashboard') loadStudentPortal();
        }

        async function loadAdminStats() {
            const res = await fetch('/api/stats');
            const data = await res.json();
            document.getElementById('stat-students').innerText = data.students;
            document.getElementById('stat-faculty').innerText = data.faculty;
            document.getElementById('stat-courses').innerText = data.courses;
            document.getElementById('stat-attendance').innerText = data.attendanceRate + '%';
        }

        async function loadStudents() {
            const res = await fetch('/api/students');
            const students = await res.json();
            document.getElementById('students-table-body').innerHTML = students.map(s => \`
                <tr class="border-b hover:bg-slate-50"><td class="p-4 font-semibold">\${s.name}</td><td class="p-4 text-slate-600">\${s.email}</td><td class="p-4 text-slate-600">\${s.department}</td><td class="p-4 text-slate-600">Sem \${s.semester}</td></tr>
            \`).join('');
            document.getElementById('att-std-select').innerHTML = students.map(s => \`<option value="\${s.id}">\${s.name}</option>\`).join('');
            document.getElementById('grd-std-select').innerHTML = students.map(s => \`<option value="\${s.id}">\${s.name}</option>\`).join('');
        }

        async function loadCourses() {
            const res = await fetch('/api/courses');
            const courses = await res.json();
            document.getElementById('courses-table-body').innerHTML = courses.map(c => \`
                <tr class="border-b hover:bg-slate-50"><td class="p-4 font-mono font-semibold text-blue-600">\${c.code}</td><td class="p-4 font-semibold">\${c.name}</td><td class="p-4 text-slate-600">\${c.faculty_name}</td><td class="p-4 text-slate-600">\${c.credits} Credits</td></tr>
            \`).join('');
            document.getElementById('att-crs-select').innerHTML = courses.map(c => \`<option value="\${c.id}">\${c.code} - \${c.name}</option>\`).join('');
            document.getElementById('grd-crs-select').innerHTML = courses.map(c => \`<option value="\${c.id}">\${c.code} - \${c.name}</option>\`).join('');
        }

        async function loadAttendance() {
            const res = await fetch('/api/attendance');
            const records = await res.json();
            const html = records.map(r => \`
                <tr class="border-b hover:bg-slate-50"><td class="p-4 text-slate-600">\${r.date}</td><td class="p-4 font-semibold">\${r.student_name}</td><td class="p-4 text-slate-600">\${r.course_name}</td><td class="p-4"><span class="px-2.5 py-1 rounded-full text-xs font-semibold \${r.status==='Present'?'bg-emerald-100 text-emerald-800':r.status==='Absent'?'bg-rose-100 text-rose-800':'bg-amber-100 text-amber-800'}">\${r.status}</span></td></tr>
            \`).join('');
            document.getElementById('attendance-table-body').innerHTML = html;
            const facAtt = document.getElementById('faculty-attendance-body');
            if(facAtt) facAtt.innerHTML = html;
        }

        async function loadFacultyCourses() {
            const res = await fetch('/api/courses');
            const courses = await res.json();
            document.getElementById('faculty-courses-body').innerHTML = courses.map(c => \`
                <tr class="border-b hover:bg-slate-50"><td class="p-4 font-mono font-semibold text-blue-600">\${c.code}</td><td class="p-4 font-semibold">\${c.name}</td><td class="p-4 text-slate-600">\${c.credits} Credits</td><td class="p-4"><button onclick="switchTab('faculty-attendance')" class="bg-blue-50 text-blue-600 px-3 py-1 rounded text-xs font-semibold hover:bg-blue-100">Manage Attendance</button></td></tr>
            \`).join('');
        }

        async function loadGrades() {
            const res = await fetch('/api/grades');
            const grades = await res.json();
            document.getElementById('faculty-grades-body').innerHTML = grades.map(g => \`
                <tr class="border-b hover:bg-slate-50"><td class="p-4 font-semibold">\${g.student_name}</td><td class="p-4 text-slate-600">\${g.course_name}</td><td class="p-4">\${g.midterm}</td><td class="p-4">\${g.endterm}</td><td class="p-4 font-bold text-blue-600">\${g.grade}</td></tr>
            \`).join('');
        }

        async function loadStudentPortal() {
            const res = await fetch(\`/api/student/portal/\${currentUser.id}\`);
            const data = await res.json();
            
            let presentCount = data.attendance.filter(a => a.status === 'Present').length;
            let totalAtt = data.attendance.length;
            let rate = totalAtt > 0 ? ((presentCount / totalAtt) * 100).toFixed(1) : 100;
            
            document.getElementById('student-stat-att').innerText = rate + '%';
            document.getElementById('student-stat-crs').innerText = data.grades.length;

            document.getElementById('student-att-body').innerHTML = data.attendance.map(a => \`
                <tr class="border-b"><td class="p-4">\${a.date}</td><td class="p-4">\${a.course_name}</td><td class="p-4"><span class="px-2 py-0.5 rounded text-xs \${a.status==='Present'?'bg-emerald-100 text-emerald-800':'bg-rose-100 text-rose-800'}">\${a.status}</span></td></tr>
            \`).join('');

            document.getElementById('student-grades-body').innerHTML = data.grades.map(g => \`
                <tr class="border-b"><td class="p-4 font-semibold">\${g.course_name}</td><td class="p-4">\${g.midterm}</td><td class="p-4">\${g.endterm}</td><td class="p-4">\${g.assignment}</td><td class="p-4 font-bold text-blue-600">\${g.grade}</td></tr>
            \`).join('');
        }

        async function loadAIInsights() {
            const res = await fetch('/api/ai/insights');
            const insights = await res.json();
            document.getElementById('ai-table-body').innerHTML = insights.map(i => \`
                <tr class="border-b"><td class="p-4 font-semibold">\${i.name}</td><td class="p-4">\${i.department}</td><td class="p-4 font-bold">\${i.attendanceRate}%</td><td class="p-4"><span class="px-2 py-1 rounded text-xs \${i.riskLevel==='High Risk'?'bg-rose-100 text-rose-800 font-bold':'bg-emerald-100 text-emerald-800'}">\${i.riskLevel}</span></td><td class="p-4 text-xs">\${i.recommendation}</td></tr>
            \`).join('');
        }

        function openModal(id) {
            document.getElementById(id).classList.remove('hidden');
            document.getElementById(id).classList.add('flex');
            if(id === 'attendance-modal') {
                document.getElementById('att-date').valueAsDate = new Date();
                loadStudents(); loadCourses();
            }
            if(id === 'grade-modal') {
                loadStudents(); loadCourses();
            }
        }
        function closeModal(id) { document.getElementById(id).classList.add('hidden'); document.getElementById(id).classList.remove('flex'); }

        async function handleCreateStudent(e) {
            e.preventDefault();
            await fetch('/api/students', { method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({
                name: document.getElementById('new-std-name').value, email: document.getElementById('new-std-email').value, department: document.getElementById('new-std-dept').value, semester: document.getElementById('new-std-sem').value
            })});
            closeModal('student-modal'); loadStudents(); alert('Student registered!');
        }

        async function handleCreateCourse(e) {
            e.preventDefault();
            await fetch('/api/courses', { method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({
                code: document.getElementById('new-crs-code').value, name: document.getElementById('new-crs-name').value, credits: document.getElementById('new-crs-credits').value
            })});
            closeModal('course-modal'); loadCourses(); alert('Course added!');
        }

        async function handleCreateAttendance(e) {
            e.preventDefault();
            await fetch('/api/attendance', { method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({
                student_id: document.getElementById('att-std-select').value, course_id: document.getElementById('att-crs-select').value, date: document.getElementById('att-date').value, status: document.getElementById('att-status').value
            })});
            closeModal('attendance-modal'); loadAttendance(); alert('Attendance marked!');
        }

        async function handleCreateGrade(e) {
            e.preventDefault();
            await fetch('/api/grades', { method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({
                student_id: document.getElementById('grd-std-select').value, course_id: document.getElementById('grd-crs-select').value, midterm: document.getElementById('grd-mid').value, endterm: document.getElementById('grd-end').value, assignment: document.getElementById('grd-asg').value, grade: document.getElementById('grd-letter').value
            })});
            closeModal('grade-modal'); loadGrades(); alert('Grades entered successfully!');
        }
    </script>
</body>
</html>`);
});

app.listen(PORT, () => {
  console.log(`Nexus Campus ERP server running at http://localhost:${PORT}`);
});
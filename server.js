const express = require('express');
const session = require('express-session');
const sqlite3 = require('sqlite3').verbose();
const bcrypt = require('bcryptjs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const db = new sqlite3.Database(path.join(__dirname, 'campus.db'));
app.use(express.json());
app.use(express.urlencoded({extended:true}));
app.use(session({
  secret: process.env.SESSION_SECRET || 'change-this-development-secret',
  resave:false, saveUninitialized:false,
  cookie:{httpOnly:true,sameSite:'lax',maxAge:8*60*60*1000}
}));
app.use(express.static(path.join(__dirname,'public')));

const run = (sql, params=[]) => new Promise((resolve,reject)=>db.run(sql,params,function(e){e?reject(e):resolve({id:this.lastID,changes:this.changes})}));
const get = (sql, params=[]) => new Promise((resolve,reject)=>db.get(sql,params,(e,r)=>e?reject(e):resolve(r)));
const all = (sql, params=[]) => new Promise((resolve,reject)=>db.all(sql,params,(e,r)=>e?reject(e):resolve(r)));

async function init(){
  await run(`CREATE TABLE IF NOT EXISTS users(
    id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('admin','faculty','student')),
    department TEXT DEFAULT 'Computer Science', semester INTEGER DEFAULT 1, created_at TEXT DEFAULT CURRENT_TIMESTAMP)`);
  await run(`CREATE TABLE IF NOT EXISTS courses(
    id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE NOT NULL, name TEXT NOT NULL,
    faculty_id INTEGER, credits INTEGER DEFAULT 3, semester INTEGER DEFAULT 1,
    FOREIGN KEY(faculty_id) REFERENCES users(id))`);
  await run(`CREATE TABLE IF NOT EXISTS attendance(
    id INTEGER PRIMARY KEY AUTOINCREMENT, student_id INTEGER NOT NULL, course_id INTEGER NOT NULL,
    date TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('Present','Absent','Late')),
    UNIQUE(student_id,course_id,date), FOREIGN KEY(student_id) REFERENCES users(id),
    FOREIGN KEY(course_id) REFERENCES courses(id))`);
  await run(`CREATE TABLE IF NOT EXISTS grades(
    id INTEGER PRIMARY KEY AUTOINCREMENT, student_id INTEGER NOT NULL, course_id INTEGER NOT NULL,
    midterm REAL DEFAULT 0, endterm REAL DEFAULT 0, assignment REAL DEFAULT 0, grade TEXT,
    UNIQUE(student_id,course_id), FOREIGN KEY(student_id) REFERENCES users(id),
    FOREIGN KEY(course_id) REFERENCES courses(id))`);
  const count = await get('SELECT COUNT(*) AS n FROM users');
  if(!count.n){
    const people=[
      ['Dr. Admin Principal','admin@nexus.edu','admin123','admin','Management',0],
      ['Prof. Alan Turing','faculty@nexus.edu','faculty123','faculty','Computer Science',0],
      ['John Doe','student@nexus.edu','student123','student','Computer Science',5],
      ['Jane Smith','jane@nexus.edu','student123','student','Computer Science',5]
    ];
    for(const p of people) await run('INSERT INTO users(name,email,password_hash,role,department,semester) VALUES(?,?,?,?,?,?)',[p[0],p[1],await bcrypt.hash(p[2],10),p[3],p[4],p[5]]);
    await run('INSERT INTO courses(code,name,faculty_id,credits,semester) VALUES(?,?,?,?,?)',['CS301','Computer Organization and Architecture (COA)',2,3,3]);
    await run('INSERT INTO courses(code,name,faculty_id,credits,semester) VALUES(?,?,?,?,?)',['CS302','Database Management Systems (DBMS)',2,4,3]);
    await run('INSERT INTO courses(code,name,faculty_id,credits,semester) VALUES(?,?,?,?,?)',['MA301','Applied Linear Algebra',2,3,5]);
    const records=[[3,1,'2026-10-01','Present'],[3,1,'2026-10-03','Present'],[3,1,'2026-10-05','Absent'],[3,1,'2026-10-08','Present'],[3,2,'2026-10-02','Present'],[3,2,'2026-10-04','Late'],[4,1,'2026-10-01','Present'],[4,1,'2026-10-03','Present']];
    for(const r of records) await run('INSERT INTO attendance(student_id,course_id,date,status) VALUES(?,?,?,?)',r);
    await run('INSERT INTO grades(student_id,course_id,midterm,endterm,assignment,grade) VALUES(?,?,?,?,?,?)',[3,1,85,90,88,'A']);
    await run('INSERT INTO grades(student_id,course_id,midterm,endterm,assignment,grade) VALUES(?,?,?,?,?,?)',[3,2,78,82,80,'B+']);
  }
  // Keep a useful CSE engineering subject catalogue available on both fresh and existing databases.
  const faculty = await get("SELECT id FROM users WHERE role='faculty' ORDER BY id LIMIT 1");
  const subjects = [
    ['BT101','Engineering Mathematics-I',1,4],['BT102','Engineering Physics',1,3],['BT103','Programming for Problem Solving (C)',1,3],['BT104','Basic Electrical Engineering',1,3],['BT105','Engineering Chemistry',1,3],['BT106','English Communication',1,2],
    ['BT201','Engineering Mathematics-II',2,4],['CS201','Python Programming',2,3],['CS202','Data Structures',2,4],['CS203','Digital Logic Design',2,3],['CS204','Object-Oriented Programming with Java',2,3],
    ['CS301','Computer Organization and Architecture (COA)',3,3],['CS302','Database Management Systems (DBMS)',3,4],['CS303','Operating Systems',3,4],['CS304','Design and Analysis of Algorithms',3,4],['CS305','Theory of Computation',3,3],['CS306','Web Technology',3,3],
    ['CS401','Computer Networks',4,4],['CS402','Software Engineering',4,3],['CS403','Compiler Design',4,3],['CS404','Artificial Intelligence',4,3],['CS405','Microprocessors',4,3],
    ['CS501','Machine Learning',5,3],['CS502','Information Security',5,3],['CS503','Cloud Computing',5,3],['CS504','Data Mining',5,3],
    ['CS601','Big Data Analytics',6,3],['CS602','Internet of Things',6,3],['CS603','Distributed Systems',6,3],
    ['CS701','Deep Learning',7,3],['CS702','Mobile Application Development',7,3],['CS801','Project Work',8,6],['CS802','Internship / Industrial Training',8,2]
  ];
  for (const [code,name,semester,credits] of subjects) {
    await run('INSERT OR IGNORE INTO courses(code,name,faculty_id,credits,semester) VALUES(?,?,?,?,?)',[code,name,faculty?faculty.id:null,credits,semester]);
  }
}
const safeUser = u => ({id:u.id,name:u.name,email:u.email,role:u.role,department:u.department,semester:u.semester});
const auth = (req,res,next)=>req.session.user?next():res.status(401).json({error:'Please sign in again.'});
const roles = (...allowed)=>(req,res,next)=>!req.session.user?res.status(401).json({error:'Please sign in.'}):allowed.includes(req.session.user.role)?next():res.status(403).json({error:'You do not have permission for this action.'});
const asyncRoute = fn => (req,res,next)=>Promise.resolve(fn(req,res,next)).catch(next);

app.post('/api/login',asyncRoute(async(req,res)=>{
  const {email,password}=req.body;
  if(!email||!password) return res.status(400).json({error:'Email and password are required.'});
  const user=await get('SELECT * FROM users WHERE lower(email)=lower(?)',[email.trim()]);
  if(!user||!(await bcrypt.compare(password,user.password_hash))) return res.status(401).json({error:'Invalid email or password.'});
  req.session.user=safeUser(user); res.json({user:req.session.user});
}));
app.post('/api/logout',(req,res)=>req.session.destroy(()=>res.json({success:true})));
app.get('/api/me',(req,res)=>res.json({user:req.session.user||null}));
app.get('/api/stats',auth,roles('admin'),asyncRoute(async(req,res)=>{
 const students=await get("SELECT COUNT(*) n FROM users WHERE role='student'");
 const faculty=await get("SELECT COUNT(*) n FROM users WHERE role='faculty'");
 const courses=await get('SELECT COUNT(*) n FROM courses');
 const att=await get("SELECT ROUND(100.0*SUM(CASE WHEN status='Present' THEN 1 ELSE 0 END)/NULLIF(COUNT(*),0),1) rate FROM attendance");
 res.json({students:students.n,faculty:faculty.n,courses:courses.n,attendanceRate:att.rate||0});
}));
app.get('/api/students',auth,roles('admin','faculty'),asyncRoute(async(req,res)=>res.json(await all("SELECT id,name,email,department,semester FROM users WHERE role='student' ORDER BY name"))));
app.post('/api/students',auth,roles('admin'),asyncRoute(async(req,res)=>{
 const {name,email,password,department,semester}=req.body;
 if(!name?.trim()||!email?.trim()) return res.status(400).json({error:'Full name and email are required.'});
 const cleanEmail=email.trim().toLowerCase();
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) return res.status(400).json({error:'Enter a valid email address.'});
 const term=Number(semester);
 if(!Number.isInteger(term)||term<1||term>8) return res.status(400).json({error:'Semester must be between 1 and 8.'});
 const existing=await get('SELECT id FROM users WHERE lower(email)=lower(?)',[cleanEmail]);
 if(existing) return res.status(409).json({error:'This email is already registered. Use a different email address.'});
 const result=await run("INSERT INTO users(name,email,password_hash,role,department,semester) VALUES(?,?,?,'student',?,?)",[name.trim(),cleanEmail,await bcrypt.hash(password||'student123',10),(department||'Computer Science').trim(),term]);
 res.status(201).json({success:true,id:result.id});
}));
app.get('/api/faculty',auth,roles('admin'),asyncRoute(async(req,res)=>res.json(await all("SELECT id,name,email,department FROM users WHERE role='faculty' ORDER BY name"))));
app.post('/api/faculty',auth,roles('admin'),asyncRoute(async(req,res)=>{
 const {name,email,password,department}=req.body;
 if(!name||!email) return res.status(400).json({error:'Name and email are required.'});
 const result=await run("INSERT INTO users(name,email,password_hash,role,department) VALUES(?,?,?,'faculty',?)",[name.trim(),email.trim(),await bcrypt.hash(password||'faculty123',10),department||'Computer Science']);
 res.status(201).json({success:true,id:result.id});
}));
app.get('/api/courses',auth,asyncRoute(async(req,res)=>{
 let sql="SELECT c.*,u.name faculty_name FROM courses c LEFT JOIN users u ON c.faculty_id=u.id"; let params=[];
 if(req.session.user.role==='faculty'){sql+=' WHERE c.faculty_id=?';params.push(req.session.user.id);}
 if(req.session.user.role==='student'){sql+=' WHERE c.semester=?';params.push(req.session.user.semester||1);}
 res.json(await all(sql+' ORDER BY c.code',params));
}));
app.post('/api/courses',auth,roles('admin'),asyncRoute(async(req,res)=>{
 const {code,name,faculty_id,credits,semester}=req.body;
 if(!code||!name) return res.status(400).json({error:'Course code and name are required.'});
 const result=await run('INSERT INTO courses(code,name,faculty_id,credits,semester) VALUES(?,?,?,?,?)',[code.trim().toUpperCase(),name.trim(),faculty_id||null,Number(credits)||3,Number(semester)||1]);
 res.status(201).json({success:true,id:result.id});
}));
app.get('/api/attendance',auth,roles('admin','faculty'),asyncRoute(async(req,res)=>{
 let sql="SELECT a.*,u.name student_name,c.name course_name,c.code course_code FROM attendance a JOIN users u ON a.student_id=u.id JOIN courses c ON a.course_id=c.id";let params=[];
 if(req.session.user.role==='faculty'){sql+=' WHERE c.faculty_id=?';params.push(req.session.user.id);}
 res.json(await all(sql+' ORDER BY a.date DESC,a.id DESC',params));
}));
app.post('/api/attendance',auth,roles('admin','faculty'),asyncRoute(async(req,res)=>{
 const {student_id,course_id,date,status}=req.body;
 if(!student_id||!course_id||!date||!['Present','Absent','Late'].includes(status))return res.status(400).json({error:'Complete all attendance fields.'});
 const course=await get('SELECT faculty_id FROM courses WHERE id=?',[course_id]);
 if(!course)return res.status(400).json({error:'Course not found.'});
 if(req.session.user.role==='faculty'&&course.faculty_id!==req.session.user.id)return res.status(403).json({error:'This course is not assigned to you.'});
 await run(`INSERT INTO attendance(student_id,course_id,date,status) VALUES(?,?,?,?)
 ON CONFLICT(student_id,course_id,date) DO UPDATE SET status=excluded.status`,[student_id,course_id,date,status]);
 res.json({success:true});
}));
app.get('/api/grades',auth,roles('admin','faculty'),asyncRoute(async(req,res)=>{
 let sql="SELECT g.*,u.name student_name,c.name course_name,c.code course_code FROM grades g JOIN users u ON g.student_id=u.id JOIN courses c ON g.course_id=c.id";let params=[];
 if(req.session.user.role==='faculty'){sql+=' WHERE c.faculty_id=?';params.push(req.session.user.id);}
 res.json(await all(sql+' ORDER BY u.name',params));
}));
app.post('/api/grades',auth,roles('admin','faculty'),asyncRoute(async(req,res)=>{
 const {student_id,course_id,midterm,endterm,assignment,grade}=req.body;
 const vals=[midterm,endterm,assignment].map(Number);
 if(!student_id||!course_id||vals.some(v=>!Number.isFinite(v)||v<0||v>100))return res.status(400).json({error:'Enter marks between 0 and 100.'});
 const course=await get('SELECT faculty_id FROM courses WHERE id=?',[course_id]);
 if(!course)return res.status(400).json({error:'Course not found.'});
 if(req.session.user.role==='faculty'&&course.faculty_id!==req.session.user.id)return res.status(403).json({error:'This course is not assigned to you.'});
 await run(`INSERT INTO grades(student_id,course_id,midterm,endterm,assignment,grade) VALUES(?,?,?,?,?,?)
 ON CONFLICT(student_id,course_id) DO UPDATE SET midterm=excluded.midterm,endterm=excluded.endterm,assignment=excluded.assignment,grade=excluded.grade`,
 [student_id,course_id,...vals,(grade||'').trim()||'Pending']);
 res.json({success:true});
}));
app.get('/api/student/portal',auth,roles('student'),asyncRoute(async(req,res)=>{
 const id=req.session.user.id;
 const attendance=await all('SELECT a.*,c.name course_name,c.code course_code FROM attendance a JOIN courses c ON c.id=a.course_id WHERE a.student_id=? ORDER BY a.date DESC',[id]);
 const grades=await all('SELECT g.*,c.name course_name,c.code course_code FROM grades g JOIN courses c ON c.id=g.course_id WHERE g.student_id=? ORDER BY c.code',[id]);
 const courses=await all('SELECT * FROM courses WHERE semester=?',[req.session.user.semester||1]);
 res.json({attendance,grades,courses});
}));
app.get('/api/insights',auth,roles('admin'),asyncRoute(async(req,res)=>{
 const rows=await all(`SELECT u.id,u.name,u.department,COUNT(a.id) total,
 SUM(CASE WHEN a.status='Present' THEN 1 ELSE 0 END) present
 FROM users u LEFT JOIN attendance a ON a.student_id=u.id WHERE u.role='student' GROUP BY u.id ORDER BY u.name`);
 res.json(rows.map(s=>{const rate=s.total?100*s.present/s.total:100;return {id:s.id,name:s.name,department:s.department,attendanceRate:rate.toFixed(1),riskLevel:rate<75?'High risk':rate<85?'Moderate risk':'Low risk',recommendation:rate<75?'Follow up with student and advisor.':rate<85?'Monitor attendance over the next two weeks.':'Attendance is currently in a healthy range.'}}));
}));
app.use('/api', (err,req,res,next)=>{
 console.error('API error:',err.message,err.code||'');
 if(err.code==='SQLITE_CONSTRAINT_UNIQUE'||String(err.code||'').startsWith('SQLITE_CONSTRAINT')) return res.status(409).json({error:'A record with this email or subject code already exists. Check the value and try again.'});
 res.status(500).json({error:'Could not save the record: '+(err.message||'Unexpected server error')});
});
app.get('*',(req,res)=>res.sendFile(path.join(__dirname,'public','index.html')));
init().then(()=>app.listen(PORT,()=>console.log(`Nexus Campus running at http://localhost:${PORT}`))).catch(e=>{console.error('Database setup failed:',e);process.exit(1)});

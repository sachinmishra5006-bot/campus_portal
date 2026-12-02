# Nexus Campus Portals

A Node.js/Express college portal with three roles and three selectable visual styles.

## Requirements
- Node.js 18+ (LTS recommended)
- Internet connection only for the optional Google Fonts are not required; styles use system fonts.

## Run on Windows
1. Extract `nexus-campus-portals.zip`.
2. Open the extracted folder in VS Code or PowerShell.
3. Run `npm install`
4. Run `npm start`
5. Open http://localhost:3000

The SQLite database (`campus.db`) is created automatically on first launch.

## Demo accounts
- Admin: `admin@nexus.edu` / `admin123`
- Faculty: `faculty@nexus.edu` / `faculty123`
- Student: `student@nexus.edu` / `student123`

## Included
- Student portal: courses, attendance history, grades, semester summary.
- Faculty portal: assigned courses, attendance entry, gradebook.
- Admin portal: add students, faculty, and CSE subjects; manage attendance and grades; view attendance insights.
- CSE subject catalogue across semesters 1–8, including Python Programming, Data Structures, COA, DBMS, Operating Systems, Computer Networks, Algorithms, AI, Machine Learning, Web Technology, Cloud Computing and more.
- Add Subject form lets admins enter a code, name, faculty, credits and semester. Add Student lets admins create student profiles with semester details.
- Three styles: Modern, Classic, Neon.
- Session login, hashed demo passwords, role checks, SQLite persistence and input validation.

## Important
Demo credentials are for local testing. Before deployment, set a strong `SESSION_SECRET`, configure secure cookies for HTTPS, add CSRF protection, validate all inputs more strictly, and replace seeded accounts/passwords. Attendance insights are simple rules, not an AI or official academic decision system.

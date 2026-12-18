import { eq } from 'drizzle-orm';
import { db } from './index.ts';
import {
  academicEvents,
  attendance,
  attendanceSettings,
  classes,
  correctionRequests,
  notifications,
  sections,
  students,
  subjects,
  teacherAssignments,
  teachers,
  users,
} from './schema.ts';
import { generateQrSecret, hashPassword } from '../lib/security.ts';

function formatDateOffset(daysAgo: number): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return d.toISOString().slice(0, 10);
}

function getRecentWeekdays(count: number): string[] {
  const dates: string[] = [];
  let offset = 0;
  while (dates.length < count) {
    const d = new Date();
    d.setDate(d.getDate() - offset);
    const day = d.getDay();
    if (day !== 0 && day !== 6) {
      dates.push(d.toISOString().slice(0, 10));
    }
    offset++;
  }
  return dates.reverse();
}

export async function ensureDefaultSettings() {
  const existing = await db.select().from(attendanceSettings).limit(1);
  if (existing.length === 0) {
    await db.insert(attendanceSettings).values({
      institutionName: 'ATTENDX Institute of Technology',
      academicYear: '2026-2027',
      minAttendancePct: 75,
      workingDays: JSON.stringify(['Mon', 'Tue', 'Wed', 'Thu', 'Fri']),
      classStartTime: '08:30',
      classEndTime: '15:30',
      lateGraceMinutes: 15,
      allowCorrectionRequests: true,
      allowQrAttendance: true,
    });
  }
}

export async function seedDemoInstitution(actorUserId: number) {
  await ensureDefaultSettings();

  // Check if demo classes already exist
  const existingDemo = await db.select().from(classes).where(eq(classes.isDemo, true)).limit(1);
  if (existingDemo.length > 0) {
    return { message: 'Sample demo data is already loaded.', alreadySeeded: true };
  }

  const demoPasswordHash = hashPassword('AttendxDemo#2026');

  // 1. Classes
  const insertedClasses = await db
    .insert(classes)
    .values([
      {
        name: 'B.Tech Computer Science - Sem 4',
        code: 'DEMO-CS4',
        department: 'Computer Science',
        academicYear: '2026-2027',
        description: 'Core undergraduate computer science cohort (Sample Demo)',
        isDemo: true,
      },
      {
        name: 'B.Tech Electronics - Sem 4',
        code: 'DEMO-EC4',
        department: 'Electronics',
        academicYear: '2026-2027',
        description: 'Embedded systems and signal processing cohort (Sample Demo)',
        isDemo: true,
      },
      {
        name: 'MBA Analytics - Sem 2',
        code: 'DEMO-MBA2',
        department: 'Management',
        academicYear: '2026-2027',
        description: 'Business intelligence and quantitative finance (Sample Demo)',
        isDemo: true,
      },
    ])
    .onConflictDoNothing()
    .returning();

  const allDemoClasses = insertedClasses.length
    ? insertedClasses
    : await db.select().from(classes).where(eq(classes.isDemo, true));

  const csClass = allDemoClasses.find((c) => c.code === 'DEMO-CS4')!;
  const ecClass = allDemoClasses.find((c) => c.code === 'DEMO-EC4')!;
  const mbaClass = allDemoClasses.find((c) => c.code === 'DEMO-MBA2')!;

  // 2. Sections
  const insertedSections = await db
    .insert(sections)
    .values([
      { classId: csClass.id, name: 'A', roomNumber: 'LH-201', capacity: 45, isDemo: true },
      { classId: csClass.id, name: 'B', roomNumber: 'LH-202', capacity: 45, isDemo: true },
      { classId: ecClass.id, name: 'A', roomNumber: 'EC-104', capacity: 40, isDemo: true },
      { classId: mbaClass.id, name: 'A', roomNumber: 'MG-301', capacity: 35, isDemo: true },
    ])
    .onConflictDoNothing()
    .returning();

  const allDemoSections = insertedSections.length
    ? insertedSections
    : await db.select().from(sections).where(eq(sections.isDemo, true));

  const csA = allDemoSections.find((s) => s.classId === csClass.id && s.name === 'A')!;
  const csB = allDemoSections.find((s) => s.classId === csClass.id && s.name === 'B')!;
  const ecA = allDemoSections.find((s) => s.classId === ecClass.id && s.name === 'A')!;
  const mbaA = allDemoSections.find((s) => s.classId === mbaClass.id && s.name === 'A')!;

  // 3. Subjects
  const insertedSubjects = await db
    .insert(subjects)
    .values([
      { classId: csClass.id, name: 'Data Structures & Algorithms', code: 'DEMO-CS401', department: 'Computer Science', credits: 4, isDemo: true },
      { classId: csClass.id, name: 'Database Management Systems', code: 'DEMO-CS402', department: 'Computer Science', credits: 4, isDemo: true },
      { classId: csClass.id, name: 'Operating Systems', code: 'DEMO-CS403', department: 'Computer Science', credits: 3, isDemo: true },
      { classId: ecClass.id, name: 'Digital Signal Processing', code: 'DEMO-EC401', department: 'Electronics', credits: 4, isDemo: true },
      { classId: ecClass.id, name: 'Microcontrollers Lab', code: 'DEMO-EC402', department: 'Electronics', credits: 3, isDemo: true },
      { classId: mbaClass.id, name: 'Applied Econometrics', code: 'DEMO-MB201', department: 'Management', credits: 3, isDemo: true },
    ])
    .onConflictDoNothing()
    .returning();

  const allDemoSubjects = insertedSubjects.length
    ? insertedSubjects
    : await db.select().from(subjects).where(eq(subjects.isDemo, true));

  const csSub1 = allDemoSubjects.find((s) => s.code === 'DEMO-CS401')!;
  const csSub2 = allDemoSubjects.find((s) => s.code === 'DEMO-CS402')!;
  const csSub3 = allDemoSubjects.find((s) => s.code === 'DEMO-CS403')!;
  const ecSub1 = allDemoSubjects.find((s) => s.code === 'DEMO-EC401')!;
  const ecSub2 = allDemoSubjects.find((s) => s.code === 'DEMO-EC402')!;
  const mbaSub1 = allDemoSubjects.find((s) => s.code === 'DEMO-MB201')!;

  // 4. Demo Teachers
  const teacherSpecs = [
    {
      email: 'dr.ananya.sharma@demo.attendx.edu',
      username: 'demo.ananya',
      fullName: 'Dr. Ananya Sharma',
      department: 'Computer Science',
      employeeId: 'DEMO-FAC-101',
      designation: 'Associate Professor',
      phone: '+91 98201 11201',
    },
    {
      email: 'prof.rohan.mehta@demo.attendx.edu',
      username: 'demo.rohan',
      fullName: 'Prof. Rohan Mehta',
      department: 'Electronics',
      employeeId: 'DEMO-FAC-102',
      designation: 'Assistant Professor',
      phone: '+91 98201 11202',
    },
    {
      email: 'dr.kavita.nair@demo.attendx.edu',
      username: 'demo.kavita',
      fullName: 'Dr. Kavita Nair',
      department: 'Management',
      employeeId: 'DEMO-FAC-103',
      designation: 'Professor',
      phone: '+91 98201 11203',
    },
  ];

  const createdTeachers: { id: number; userId: number; employeeId: string }[] = [];
  for (const spec of teacherSpecs) {
    const [u] = await db
      .insert(users)
      .values({
        email: spec.email,
        username: spec.username,
        passwordHash: demoPasswordHash,
        fullName: spec.fullName,
        role: 'teacher',
        department: spec.department,
        phone: spec.phone,
        isDemo: true,
      })
      .onConflictDoUpdate({
        target: users.email,
        set: { fullName: spec.fullName, isDemo: true },
      })
      .returning();

    const [t] = await db
      .insert(teachers)
      .values({
        userId: u.id,
        employeeId: spec.employeeId,
        department: spec.department,
        designation: spec.designation,
        phone: spec.phone,
        joiningDate: '2022-07-15',
        isDemo: true,
      })
      .onConflictDoUpdate({
        target: teachers.employeeId,
        set: { department: spec.department },
      })
      .returning();
    createdTeachers.push(t);
  }

  const [tAnanya, tRohan, tKavita] = createdTeachers;

  // 5. Teacher assignments
  await db
    .insert(teacherAssignments)
    .values([
      { teacherId: tAnanya.id, classId: csClass.id, sectionId: csA.id, subjectId: csSub1.id, canMarkAttendance: true, isDemo: true },
      { teacherId: tAnanya.id, classId: csClass.id, sectionId: csA.id, subjectId: csSub2.id, canMarkAttendance: true, isDemo: true },
      { teacherId: tAnanya.id, classId: csClass.id, sectionId: csB.id, subjectId: csSub3.id, canMarkAttendance: true, isDemo: true },
      { teacherId: tRohan.id, classId: ecClass.id, sectionId: ecA.id, subjectId: ecSub1.id, canMarkAttendance: true, isDemo: true },
      { teacherId: tRohan.id, classId: ecClass.id, sectionId: ecA.id, subjectId: ecSub2.id, canMarkAttendance: true, isDemo: true },
      { teacherId: tKavita.id, classId: mbaClass.id, sectionId: mbaA.id, subjectId: mbaSub1.id, canMarkAttendance: true, isDemo: true },
    ])
    .onConflictDoNothing();

  // 6. Demo Students
  const studentSpecs = [
    // CS4-A
    { name: 'Aarav Patel', roll: '01', code: 'DEMO-CS24-001', cls: csClass, sec: csA, email: 'aarav.patel@demo.attendx.edu', profileRate: 0.94 },
    { name: 'Diya Kulkarni', roll: '02', code: 'DEMO-CS24-002', cls: csClass, sec: csA, email: 'diya.kulkarni@demo.attendx.edu', profileRate: 0.89 },
    { name: 'Kabir Verma', roll: '03', code: 'DEMO-CS24-003', cls: csClass, sec: csA, email: 'kabir.verma@demo.attendx.edu', profileRate: 0.62 }, // Low
    { name: 'Meera Iyer', roll: '04', code: 'DEMO-CS24-004', cls: csClass, sec: csA, email: 'meera.iyer@demo.attendx.edu', profileRate: 0.96 },
    { name: 'Vivaan Rao', roll: '05', code: 'DEMO-CS24-005', cls: csClass, sec: csA, email: 'vivaan.rao@demo.attendx.edu', profileRate: 0.71 }, // Low
    { name: 'Sanya Deshmukh', roll: '06', code: 'DEMO-CS24-006', cls: csClass, sec: csA, email: 'sanya.d@demo.attendx.edu', profileRate: 0.85 },
    // CS4-B
    { name: 'Arjun Menon', roll: '01', code: 'DEMO-CS24-101', cls: csClass, sec: csB, email: 'arjun.menon@demo.attendx.edu', profileRate: 0.91 },
    { name: 'Ishita Bose', roll: '02', code: 'DEMO-CS24-102', cls: csClass, sec: csB, email: 'ishita.bose@demo.attendx.edu', profileRate: 0.66 }, // Low
    { name: 'Reyansh Joshi', roll: '03', code: 'DEMO-CS24-103', cls: csClass, sec: csB, email: 'reyansh.joshi@demo.attendx.edu', profileRate: 0.88 },
    { name: 'Tara Singh', roll: '04', code: 'DEMO-CS24-104', cls: csClass, sec: csB, email: 'tara.singh@demo.attendx.edu', profileRate: 0.82 },
    // EC4-A
    { name: 'Devansh Gupta', roll: '01', code: 'DEMO-EC24-001', cls: ecClass, sec: ecA, email: 'devansh.g@demo.attendx.edu', profileRate: 0.92 },
    { name: 'Neha Choudhary', roll: '02', code: 'DEMO-EC24-002', cls: ecClass, sec: ecA, email: 'neha.c@demo.attendx.edu', profileRate: 0.69 }, // Low
    { name: 'Siddharth Nair', roll: '03', code: 'DEMO-EC24-003', cls: ecClass, sec: ecA, email: 'siddharth.n@demo.attendx.edu', profileRate: 0.86 },
    { name: 'Riya Kapoor', roll: '04', code: 'DEMO-EC24-004', cls: ecClass, sec: ecA, email: 'riya.k@demo.attendx.edu', profileRate: 0.95 },
    // MBA2-A
    { name: 'Aditi Saxena', roll: '01', code: 'DEMO-MB25-001', cls: mbaClass, sec: mbaA, email: 'aditi.s@demo.attendx.edu', profileRate: 0.93 },
    { name: 'Karan Malhotra', roll: '02', code: 'DEMO-MB25-002', cls: mbaClass, sec: mbaA, email: 'karan.m@demo.attendx.edu', profileRate: 0.78 },
    { name: 'Pooja Bhatia', roll: '03', code: 'DEMO-MB25-003', cls: mbaClass, sec: mbaA, email: 'pooja.b@demo.attendx.edu', profileRate: 0.89 },
    { name: 'Nikhil Jain', roll: '04', code: 'DEMO-MB25-004', cls: mbaClass, sec: mbaA, email: 'nikhil.j@demo.attendx.edu', profileRate: 0.91 },
  ];

  const createdStudents: { id: number; userId: number; cls: typeof csClass; sec: typeof csA; rate: number; name: string }[] = [];
  for (let i = 0; i < studentSpecs.length; i++) {
    const sp = studentSpecs[i];
    const [u] = await db
      .insert(users)
      .values({
        email: sp.email,
        username: `demo.${sp.code.toLowerCase()}`,
        passwordHash: demoPasswordHash,
        fullName: sp.name,
        role: 'student',
        department: sp.cls.department,
        phone: `+91 98100 ${String(20000 + i)}`,
        isDemo: true,
      })
      .onConflictDoUpdate({
        target: users.email,
        set: { fullName: sp.name, isDemo: true },
      })
      .returning();

    const [st] = await db
      .insert(students)
      .values({
        userId: u.id,
        studentCode: sp.code,
        rollNumber: sp.roll,
        classId: sp.cls.id,
        sectionId: sp.sec.id,
        department: sp.cls.department,
        academicYear: '2026-2027',
        phone: `+91 98100 ${String(20000 + i)}`,
        guardianName: `Parent of ${sp.name.split(' ')[0]}`,
        guardianPhone: `+91 98200 ${String(30000 + i)}`,
        qrSecret: generateQrSecret(),
        isDemo: true,
      })
      .onConflictDoUpdate({
        target: students.studentCode,
        set: { rollNumber: sp.roll },
      })
      .returning();

    createdStudents.push({ id: st.id, userId: u.id, cls: sp.cls, sec: sp.sec, rate: sp.profileRate, name: sp.name });
  }

  // 7. Attendance records over last 15 weekdays (deterministic pattern)
  const weekdays = getRecentWeekdays(15);
  const attRows: (typeof attendance.$inferInsert)[] = [];
  let seedCounter = 7;
  const nextRand = () => {
    seedCounter = (seedCounter * 16807) % 2147483647;
    return (seedCounter - 1) / 2147483646;
  };

  for (const st of createdStudents) {
    const classSubjects =
      st.cls.id === csClass.id
        ? st.sec.id === csA.id
          ? [csSub1, csSub2]
          : [csSub3]
        : st.cls.id === ecClass.id
          ? [ecSub1, ecSub2]
          : [mbaSub1];

    const markerId =
      st.cls.id === csClass.id ? tAnanya.userId : st.cls.id === ecClass.id ? tRohan.userId : tKavita.userId;

    for (const dt of weekdays) {
      for (const sub of classSubjects) {
        const r = nextRand();
        let status = 'PRESENT';
        if (r > st.rate) {
          if (r > st.rate + 0.14) status = 'ABSENT';
          else if (r > st.rate + 0.08) status = 'LATE';
          else if (r > st.rate + 0.04) status = 'HALF_DAY';
          else status = 'EXCUSED';
        }
        attRows.push({
          studentId: st.id,
          classId: st.cls.id,
          sectionId: st.sec.id,
          subjectId: sub.id,
          date: dt,
          status,
          source: r < 0.25 ? 'QR' : 'MANUAL',
          remarks: status === 'EXCUSED' ? 'Medical / official event' : null,
          markedByUserId: markerId,
          isDemo: true,
        });
      }
    }
  }

  if (attRows.length > 0) {
    await db.insert(attendance).values(attRows).onConflictDoNothing();
  }

  // 8. Sample Correction Requests
  const lowStudent = createdStudents.find((s) => s.name === 'Kabir Verma');
  if (lowStudent) {
    const absentRec = await db
      .select()
      .from(attendance)
      .where(eq(attendance.studentId, lowStudent.id))
      .limit(10);
    const target = absentRec.find((a) => a.status === 'ABSENT') || absentRec[0];
    if (target) {
      await db.insert(correctionRequests).values({
        attendanceId: target.id,
        studentId: lowStudent.id,
        requestedStatus: 'EXCUSED',
        reason: 'Attended inter-college robotics workshop with faculty permission slip.',
        status: 'PENDING',
        isDemo: true,
      });
    }
  }

  // 9. Sample Notifications
  await db.insert(notifications).values([
    {
      targetRole: 'admin',
      title: 'Low Attendance Alert Summary',
      message: '4 sample students are currently below the 75% attendance threshold. Review the Low Attendance tab in Reports.',
      type: 'WARNING',
      linkView: 'reports',
      isDemo: true,
    },
    {
      targetRole: 'teacher',
      title: 'Pending Correction Request',
      message: 'Kabir Verma (DEMO-CS24-003) submitted an attendance correction request for review.',
      type: 'INFO',
      linkView: 'corrections',
      isDemo: true,
    },
    {
      userId: actorUserId,
      title: 'Demo Institution Loaded',
      message: 'Sample classes, teachers, students, and 15 days of attendance have been added to PostgreSQL. Remove them anytime in Settings.',
      type: 'SUCCESS',
      linkView: 'settings',
      isDemo: true,
    },
  ]);

  // 10. Academic Events
  await db.insert(academicEvents).values([
    {
      title: 'Mid-Semester Examinations',
      eventDate: formatDateOffset(-14),
      category: 'Examination',
      description: 'Minimum 75% attendance required to obtain hall tickets.',
      createdByUserId: actorUserId,
      isDemo: true,
    },
    {
      title: 'Annual Tech Symposium',
      eventDate: formatDateOffset(-21),
      category: 'Event',
      description: 'Excused attendance applies for registered student coordinators.',
      createdByUserId: actorUserId,
      isDemo: true,
    },
    {
      title: 'Parent-Faculty Review Meeting',
      eventDate: formatDateOffset(-9),
      category: 'Meeting',
      description: 'Quarterly attendance and academic progress consultation.',
      createdByUserId: actorUserId,
      isDemo: true,
    },
  ]);

  return {
    message: 'Sample demo institution loaded into PostgreSQL.',
    alreadySeeded: false,
    counts: {
      classes: allDemoClasses.length,
      sections: allDemoSections.length,
      subjects: allDemoSubjects.length,
      teachers: createdTeachers.length,
      students: createdStudents.length,
      attendanceRecords: attRows.length,
    },
  };
}

export async function clearDemoInstitution() {
  // Cascading deletes remove sections, subjects, teachers, assignments, students, attendance, corrections
  await db.delete(attendance).where(eq(attendance.isDemo, true));
  await db.delete(correctionRequests).where(eq(correctionRequests.isDemo, true));
  await db.delete(teacherAssignments).where(eq(teacherAssignments.isDemo, true));
  await db.delete(students).where(eq(students.isDemo, true));
  await db.delete(teachers).where(eq(teachers.isDemo, true));
  await db.delete(subjects).where(eq(subjects.isDemo, true));
  await db.delete(sections).where(eq(sections.isDemo, true));
  await db.delete(classes).where(eq(classes.isDemo, true));
  await db.delete(notifications).where(eq(notifications.isDemo, true));
  await db.delete(academicEvents).where(eq(academicEvents.isDemo, true));
  await db.delete(users).where(eq(users.isDemo, true));
  return { message: 'All sample demo records removed.' };
}

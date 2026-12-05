import "dotenv/config";
import path from "node:path";
import fs from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

import express, {
  type Request,
  type Response,
  type NextFunction,
} from "express";

import cookieParser from "cookie-parser";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import { createServer as createViteServer } from "vite";

import {
  db,
  initDB,
  listProfessorSubjects,
  getProfessorAssessment,
  createAssessment,
  updateAssessment,
  setAssessmentStatus,
  deleteAssessment,
  listAssessmentSubmissions,
  getSubmissionForProfessor,
  gradeSubmission,
  listStudentAssessments,
  getStudentAssessment,
  startAssessmentAttempt,
  saveAttemptAnswers,
  submitAttempt,
  listStudentSubmissions,
  listStudentGrades,
} from "./server/db.js";

// =====================================================
// ENVIRONMENT & SERVER SETUP
// =====================================================

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const parsedPort = Number(process.env.PORT);
const PORT = Number.isInteger(parsedPort) && parsedPort > 0 ? parsedPort : 5001;
const NODE_ENV = process.env.NODE_ENV || "development";
const DEFAULT_ACADEMIC_YEAR = "2026-2027";
const DEFAULT_SEMESTER = "1st Semester";

const secret = process.env.JWT_SECRET?.trim();
if (!secret || secret.length < 32) {
  throw new Error("JWT_SECRET must contain at least 32 characters.");
}

const JWT_SECRET: jwt.Secret = secret;
const TOKEN_EXPIRY = "7d";

const app = express();

app.disable("x-powered-by");
app.set("etag", false);
if (NODE_ENV === "production") {
  app.set("trust proxy", 1);
}

app.use((req, res, next) => {
  const origin = req.headers.origin;
  const allowedOrigins = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    `http://localhost:${PORT}`,
    `http://127.0.0.1:${PORT}`,
  ];

  if (origin && allowedOrigins.includes(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
  }
  res.setHeader("Access-Control-Allow-Credentials", "true");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");

  if (req.method === "OPTIONS") {
    return res.sendStatus(204);
  }
  next();
});

app.use("/api", (_req, res, next) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Expires", "0");
  next();
});

// 25MB limit to support base64 file/image/video uploads in ProfessorDashboard
app.use(express.json({ limit: "25mb" }));
app.use(express.urlencoded({ extended: true, limit: "25mb" }));
app.use(cookieParser());

// =====================================================
// COMPATIBILITY COLUMN ALIGNMENT & BACKFILL
// =====================================================

function getTableColumns(table: string): Set<string> {
  try {
    const cols = db.pragma(`table_info(${table})`) as Array<{ name: string }>;
    return new Set(cols.map((c) => c.name));
  } catch {
    return new Set();
  }
}

function ensureCompatibleColumns() {
  // SQLite ALTER TABLE ADD COLUMN requires constant defaults (not CURRENT_TIMESTAMP).
  const migrations: Array<{ table: string; column: string; ddl: string }> = [
    { table: "users", column: "approved_by", ddl: "ALTER TABLE users ADD COLUMN approved_by INTEGER" },
    { table: "users", column: "approved_at", ddl: "ALTER TABLE users ADD COLUMN approved_at TEXT" },
    { table: "users", column: "status", ddl: "ALTER TABLE users ADD COLUMN status TEXT NOT NULL DEFAULT 'APPROVED'" },
    { table: "users", column: "section", ddl: "ALTER TABLE users ADD COLUMN section TEXT" },
    { table: "users", column: "course_id", ddl: "ALTER TABLE users ADD COLUMN course_id INTEGER" },
    { table: "users", column: "department_id", ddl: "ALTER TABLE users ADD COLUMN department_id INTEGER" },
    { table: "users", column: "security_question", ddl: "ALTER TABLE users ADD COLUMN security_question TEXT" },
    { table: "users", column: "security_answer_hash", ddl: "ALTER TABLE users ADD COLUMN security_answer_hash TEXT" },
    { table: "professor_assignments", column: "enrolled_by", ddl: "ALTER TABLE professor_assignments ADD COLUMN enrolled_by INTEGER" },
    { table: "professor_assignments", column: "enrolled_at", ddl: "ALTER TABLE professor_assignments ADD COLUMN enrolled_at TEXT" },
    { table: "professor_assignments", column: "year_level", ddl: "ALTER TABLE professor_assignments ADD COLUMN year_level TEXT" },
    { table: "class_enrollments", column: "offering_id", ddl: "ALTER TABLE class_enrollments ADD COLUMN offering_id INTEGER" },
    { table: "class_enrollments", column: "assignment_id", ddl: "ALTER TABLE class_enrollments ADD COLUMN assignment_id INTEGER" },
    { table: "class_enrollments", column: "subject_id", ddl: "ALTER TABLE class_enrollments ADD COLUMN subject_id INTEGER" },
    { table: "class_enrollments", column: "year_level", ddl: "ALTER TABLE class_enrollments ADD COLUMN year_level TEXT DEFAULT ''" },
    { table: "class_enrollments", column: "enrolled_by", ddl: "ALTER TABLE class_enrollments ADD COLUMN enrolled_by INTEGER" },
    { table: "class_enrollments", column: "enrolled_by_name", ddl: "ALTER TABLE class_enrollments ADD COLUMN enrolled_by_name TEXT" },
    { table: "class_enrollments", column: "enrolled_at", ddl: "ALTER TABLE class_enrollments ADD COLUMN enrolled_at TEXT DEFAULT ''" },
    { table: "materials", column: "subject_name", ddl: "ALTER TABLE materials ADD COLUMN subject_name TEXT" },
    { table: "materials", column: "file_name", ddl: "ALTER TABLE materials ADD COLUMN file_name TEXT" },
    { table: "materials", column: "mime_type", ddl: "ALTER TABLE materials ADD COLUMN mime_type TEXT" },
    { table: "materials", column: "created_at", ddl: "ALTER TABLE materials ADD COLUMN created_at TEXT DEFAULT ''" },
    { table: "announcements", column: "message", ddl: "ALTER TABLE announcements ADD COLUMN message TEXT" },
    { table: "announcements", column: "content", ddl: "ALTER TABLE announcements ADD COLUMN content TEXT" },
    { table: "announcements", column: "event_date", ddl: "ALTER TABLE announcements ADD COLUMN event_date TEXT" },
    { table: "announcements", column: "event_time", ddl: "ALTER TABLE announcements ADD COLUMN event_time TEXT" },
    { table: "announcements", column: "scheduled_at", ddl: "ALTER TABLE announcements ADD COLUMN scheduled_at TEXT" },
    { table: "questions", column: "assessment_id", ddl: "ALTER TABLE questions ADD COLUMN assessment_id INTEGER" },
    { table: "notifications", column: "created_at", ddl: "ALTER TABLE notifications ADD COLUMN created_at TEXT" },
    { table: "notifications", column: "read_at", ddl: "ALTER TABLE notifications ADD COLUMN read_at TEXT" },
    { table: "departments", column: "updated_at", ddl: "ALTER TABLE departments ADD COLUMN updated_at TEXT" },
    { table: "courses", column: "updated_at", ddl: "ALTER TABLE courses ADD COLUMN updated_at TEXT" },
    { table: "subjects", column: "updated_at", ddl: "ALTER TABLE subjects ADD COLUMN updated_at TEXT" },
    { table: "course_sections", column: "updated_at", ddl: "ALTER TABLE course_sections ADD COLUMN updated_at TEXT" },
    { table: "consultations", column: "updated_at", ddl: "ALTER TABLE consultations ADD COLUMN updated_at TEXT" },
    { table: "exercises", column: "assessment_id", ddl: "ALTER TABLE exercises ADD COLUMN assessment_id INTEGER" },
    { table: "exercises", column: "difficulty", ddl: "ALTER TABLE exercises ADD COLUMN difficulty TEXT" },
    { table: "exercises", column: "subject_id", ddl: "ALTER TABLE exercises ADD COLUMN subject_id INTEGER" },
    { table: "exercises", column: "subject_name", ddl: "ALTER TABLE exercises ADD COLUMN subject_name TEXT" },
    { table: "submissions", column: "roll", ddl: "ALTER TABLE submissions ADD COLUMN roll TEXT" },
    { table: "submissions", column: "date", ddl: "ALTER TABLE submissions ADD COLUMN date TEXT" },
    { table: "submissions", column: "output", ddl: "ALTER TABLE submissions ADD COLUMN output TEXT" },
    { table: "submissions", column: "exercise_title", ddl: "ALTER TABLE submissions ADD COLUMN exercise_title TEXT" },
    { table: "submissions", column: "subject_id", ddl: "ALTER TABLE submissions ADD COLUMN subject_id INTEGER" },
  ];

  for (const m of migrations) {
    try {
      const cols = getTableColumns(m.table);
      if (cols.size > 0 && !cols.has(m.column)) {
        db.exec(m.ddl);
      }
    } catch (err) {
      console.warn(`[database] Column check skipped (${m.table}.${m.column}):`, err);
    }
  }
}

function backfillSubjectEnrollments() {
  try {
    const cols = getTableColumns("class_enrollments");
    const paCols = getTableColumns("professor_assignments");
    if (!cols.has("subject_id") || paCols.size === 0) return;

    if (cols.has("offering_id") && paCols.has("id") && paCols.has("subject_id")) {
      db.prepare(
        `UPDATE class_enrollments
         SET subject_id = (
           SELECT pa.subject_id
           FROM professor_assignments pa
           WHERE pa.id = class_enrollments.offering_id
           LIMIT 1
         )
         WHERE subject_id IS NULL
           AND offering_id IS NOT NULL`
      ).run();
    }

    const canMatchSectionTerm =
      cols.has("course_id") &&
      cols.has("section") &&
      cols.has("academic_year") &&
      cols.has("semester") &&
      paCols.has("course_id") &&
      paCols.has("section") &&
      paCols.has("academic_year") &&
      paCols.has("semester") &&
      paCols.has("subject_id");

    if (canMatchSectionTerm) {
      db.prepare(
        `UPDATE class_enrollments
         SET subject_id = (
           SELECT pa.subject_id
           FROM professor_assignments pa
           WHERE pa.course_id = class_enrollments.course_id
             AND LOWER(TRIM(COALESCE(pa.section, ''))) = LOWER(TRIM(COALESCE(class_enrollments.section, '')))
             AND COALESCE(pa.academic_year, '') = COALESCE(class_enrollments.academic_year, '')
             AND COALESCE(pa.semester, '') = COALESCE(class_enrollments.semester, '')
             AND (
               SELECT COUNT(*)
               FROM professor_assignments pa2
               WHERE pa2.course_id = class_enrollments.course_id
                 AND LOWER(TRIM(COALESCE(pa2.section, ''))) = LOWER(TRIM(COALESCE(class_enrollments.section, '')))
                 AND COALESCE(pa2.academic_year, '') = COALESCE(class_enrollments.academic_year, '')
                 AND COALESCE(pa2.semester, '') = COALESCE(class_enrollments.semester, '')
             ) = 1
           LIMIT 1
         )
         WHERE subject_id IS NULL`
      ).run();
    }
  } catch (err) {
    console.warn("[database] Subject enrollment backfill skipped:", err);
  }
}

function redistributeQuestionPoints(assessmentId: number) {
  const a = db.prepare(`SELECT total_points FROM assessments WHERE id = ?`).get(assessmentId) as any;
  const rows = db
    .prepare(`SELECT id FROM assessment_questions WHERE assessment_id = ? ORDER BY sort_order, id`)
    .all(assessmentId) as Array<{ id: number }>;
  const total = Number(a?.total_points || 0);
  if (!(total > 0) || !rows.length) return;

  const base = Math.floor((total / rows.length) * 100) / 100;
  const last = Math.round((total - base * (rows.length - 1)) * 100) / 100;
  const update = db.prepare(`UPDATE assessment_questions SET points = ? WHERE id = ?`);
  rows.forEach((row, i) => update.run(i === rows.length - 1 ? last : base, row.id));
}

function ensureSchemaSafetyNet() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS broadcast_notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      type TEXT DEFAULT 'General Announcement',
      target_audience TEXT DEFAULT 'all',
      status TEXT DEFAULT 'Draft',
      created_by INTEGER,
      published_at TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT
    );
    CREATE TABLE IF NOT EXISTS notification_reads (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      notification_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      read_at TEXT DEFAULT CURRENT_TIMESTAMP,
      UNIQUE (notification_id, user_id)
    );
  `);

  if (getTableColumns("notifications").has("created_at")) {
    db.exec(`
      UPDATE notifications SET created_at = CURRENT_TIMESTAMP WHERE created_at IS NULL;
      CREATE TRIGGER IF NOT EXISTS trg_notifications_created
      AFTER INSERT ON notifications
      WHEN NEW.created_at IS NULL
      BEGIN
        UPDATE notifications SET created_at = CURRENT_TIMESTAMP WHERE id = NEW.id;
      END;
    `);
  }
}

// Repairs questions that were saved to the legacy `questions` table but never
// reached `assessment_questions` (the cause of "Add at least one question").
function backfillAssessmentQuestions() {
  try {
    const orphans = db
      .prepare(
        `SELECT q.* FROM questions q
         JOIN assessments a ON a.id = q.assessment_id
         WHERE q.assessment_id IS NOT NULL
           AND NOT EXISTS (
             SELECT 1 FROM assessment_questions aq
             WHERE aq.assessment_id = q.assessment_id
               AND aq.question_text = COALESCE(NULLIF(TRIM(q.question_text), ''), q.question)
           )
         ORDER BY q.assessment_id, q.id`
      )
      .all() as Array<Record<string, any>>;

    if (!orphans.length) return;

    const insert = db.prepare(
      `INSERT INTO assessment_questions
         (assessment_id, question_text, question_type, points, correct_answer, answer_choices, sort_order, created_at)
       VALUES (?, ?, 'multiple_choice', 1, ?, ?, ?, ?)`
    );
    const countStmt = db.prepare(`SELECT COUNT(*) AS n FROM assessment_questions WHERE assessment_id = ?`);
    const touched = new Set<number>();

    db.transaction(() => {
      for (const q of orphans) {
        let options: string[] = [];
        try {
          const parsed = JSON.parse(String(q.options_json ?? "[]"));
          if (Array.isArray(parsed)) options = parsed.map((o) => String(o ?? "").trim()).filter(Boolean);
        } catch {
          options = [];
        }
        options = options.slice(0, 4);
        if (options.length < 2) continue;

        const raw = String(q.correct_answer ?? "").trim();
        let idx = raw !== "" && Number.isInteger(Number(raw)) ? Number(raw) : -1;
        if (idx < 0 || idx >= options.length) {
          idx = options.findIndex((o) => o.toLowerCase() === raw.toLowerCase());
        }
        if (idx < 0) idx = 0;

        const assessmentId = Number(q.assessment_id);
        const n = Number((countStmt.get(assessmentId) as any)?.n ?? 0);
        insert.run(
          assessmentId,
          String(q.question_text || q.question || "Question"),
          String(idx),
          JSON.stringify(options),
          n,
          new Date().toISOString()
        );
        touched.add(assessmentId);
      }
      touched.forEach(redistributeQuestionPoints);
    })();

    console.log(`[database] Repaired ${touched.size} assessment(s) with unlinked questions.`);
  } catch (err) {
    console.warn("[database] Assessment question backfill skipped:", err);
  }
}

// =====================================================
// TYPES & HELPERS
// =====================================================

type UserRole = "admin" | "student" | "professor";
type AccountStatusDB = "APPROVED" | "PENDING" | "REJECTED";

type Outcome<T> =
  | { ok: true; value: T }
  | { ok: false; code: number; message: string };

const fail = (code: number, message: string) =>
  ({ ok: false as const, code, message });

interface AuthUser {
  id: number;
  username: string;
  role: UserRole;
  name: string;
  roll: string | null;
}

interface AuthRequest extends Request {
  user?: AuthUser;
}

interface UserRow extends AuthUser {
  password_hash: string;
  status?: string | null;
  email?: string | null;
  department?: string | null;
  course?: string | null;
  course_id?: number | null;
  department_id?: number | null;
  year_level?: string | null;
  section?: string | null;
  security_question?: string | null;
  security_answer_hash?: string | null;
}

function normalizeRole(value: unknown): UserRole | null {
  const role = String(value ?? "").trim().toLowerCase();
  if (role === "admin" || role === "administrator") return "admin";
  if (role === "student") return "student";
  if (role === "professor" || role === "faculty" || role === "teacher") {
    return "professor";
  }
  return null;
}

function sendForbidden(
  req: AuthRequest,
  res: Response,
  message = "You do not have permission to do this.",
  extra: Record<string, unknown> = {}
) {
  console.warn("[auth] 403 Forbidden:", {
    method: req.method,
    originalUrl: req.originalUrl,
    user: req.user
      ? { id: req.user.id, username: req.user.username, role: req.user.role }
      : null,
  });

  return res.status(403).json({ success: false, message, ...extra });
}

function parsePositiveId(raw: unknown): number | null {
  const num = Number(raw);
  return Number.isInteger(num) && num > 0 ? num : null;
}

function normalizeActiveStatus(
  raw: unknown,
  fallback: "Active" | "Inactive" = "Active"
): "Active" | "Inactive" {
  const val = String(raw ?? "").trim().toLowerCase();
  if (val === "inactive") return "Inactive";
  if (val === "active") return "Active";
  return fallback;
}

function normalizeAccountStatusDB(
  raw: unknown,
  fallback: AccountStatusDB = "APPROVED"
): AccountStatusDB {
  const val = String(raw ?? "").trim().toUpperCase();
  if (val === "APPROVED" || val === "PENDING" || val === "REJECTED") {
    return val;
  }
  return fallback;
}

function resolveCourseId(input: {
  course_id?: unknown;
  course_code?: unknown;
  course?: unknown;
}): number | null {
  const byId = parsePositiveId(input.course_id);
  if (byId) {
    const row = db.prepare(`SELECT id FROM courses WHERE id = ? LIMIT 1`).get(byId) as
      | { id: number }
      | undefined;
    if (row) return row.id;
  }

  const candidates = [input.course_code, input.course]
    .map((v) => String(v ?? "").trim())
    .filter(Boolean);

  for (const val of candidates) {
    const row = db
      .prepare(
        `SELECT id FROM courses
         WHERE LOWER(TRIM(code)) = LOWER(?) OR LOWER(TRIM(name)) = LOWER(?)
         LIMIT 1`
      )
      .get(val, val) as { id: number } | undefined;
    if (row) return row.id;
  }

  return null;
}

function ensureClassEnrollment(
  studentRow: {
    id: number;
    role?: string | null;
    course?: string | null;
    course_id?: number | null;
    year_level?: string | null;
    section?: string | null;
  },
  overrides: Record<string, any> = {}
): number[] {
  if (normalizeRole(studentRow.role) !== "student") {
    return [];
  }

  const cols = getTableColumns("class_enrollments");
  const paCols = getTableColumns("professor_assignments");

  const upsertEnrollment = (params: {
    subjectId: number;
    offeringId: number | null;
    courseId: number;
    section: string;
    yearLevel: string;
    academicYear: string;
    semester: string;
    enrolledBy?: number | null;
  }): number => {
    const existing = db
      .prepare(
        `SELECT id FROM class_enrollments
         WHERE student_id = ? AND subject_id = ?
         LIMIT 1`
      )
      .get(studentRow.id, params.subjectId) as { id: number } | undefined;

    if (existing) {
      db.prepare(
        `UPDATE class_enrollments
         SET status = 'Enrolled',
             course_id = COALESCE(?, course_id),
             section = COALESCE(NULLIF(TRIM(?), ''), section),
             offering_id = COALESCE(offering_id, ?),
             year_level = COALESCE(NULLIF(TRIM(year_level), ''), ?),
             academic_year = COALESCE(NULLIF(TRIM(?), ''), academic_year),
             semester = COALESCE(NULLIF(TRIM(?), ''), semester),
             updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`
      ).run(
        params.courseId,
        params.section,
        params.offeringId,
        params.yearLevel,
        params.academicYear,
        params.semester,
        existing.id
      );
      return existing.id;
    }

    const fields = [
      "student_id",
      "course_id",
      "section",
      "year_level",
      "academic_year",
      "semester",
      "status",
    ];
    const values: unknown[] = [
      studentRow.id,
      params.courseId,
      params.section,
      params.yearLevel,
      params.academicYear,
      params.semester,
      "Enrolled",
    ];

    if (cols.has("subject_id")) {
      fields.push("subject_id");
      values.push(params.subjectId);
    }
    if (cols.has("offering_id")) {
      fields.push("offering_id");
      values.push(params.offeringId);
    }
    if (params.enrolledBy && cols.has("enrolled_by")) {
      fields.push("enrolled_by");
      values.push(params.enrolledBy);
    }
    if (cols.has("enrolled_at")) {
      fields.push("enrolled_at");
      values.push(new Date().toISOString());
    }

    const info = db
      .prepare(
        `INSERT INTO class_enrollments (${fields.join(", ")})
         VALUES (${fields.map(() => "?").join(", ")})`
      )
      .run(...values);

    return Number(info.lastInsertRowid);
  };

  const subjectId = parsePositiveId(overrides.subject_id ?? overrides.subjectId);
  const offeringId = parsePositiveId(overrides.offering_id ?? overrides.offeringId);
  const enrolledBy = parsePositiveId(overrides.enrolled_by ?? overrides.enrolledBy);

  let courseId = resolveCourseId({
    course_id: overrides.course_id ?? studentRow.course_id,
    course_code: overrides.course_code,
    course: overrides.course ?? studentRow.course,
  });
  let section = String(overrides.section ?? studentRow.section ?? "").trim();
  const yearLevel = String(overrides.year_level ?? studentRow.year_level ?? "").trim();
  let academicYear = String(overrides.academic_year || DEFAULT_ACADEMIC_YEAR).trim();
  let semester = String(overrides.semester || DEFAULT_SEMESTER).trim();

  if (subjectId || offeringId) {
    let resolvedSubjectId = subjectId;
    const resolvedOfferingId = offeringId;

    if (resolvedOfferingId) {
      const pa = db
        .prepare(
          `SELECT id, subject_id, course_id, section, academic_year, semester
           FROM professor_assignments
           WHERE id = ?
           LIMIT 1`
        )
        .get(resolvedOfferingId) as
        | {
            id: number;
            subject_id: number;
            course_id: number;
            section: string;
            academic_year: string;
            semester: string;
          }
        | undefined;

      if (pa) {
        resolvedSubjectId = resolvedSubjectId ?? pa.subject_id;
        courseId = courseId ?? pa.course_id;
        section = section || pa.section;
        academicYear = overrides.academic_year || pa.academic_year || academicYear;
        semester = overrides.semester || pa.semester || semester;
      }
    }

    if (!resolvedSubjectId || !courseId) {
      return [];
    }

    const id = upsertEnrollment({
      subjectId: resolvedSubjectId,
      offeringId: resolvedOfferingId,
      courseId,
      section,
      yearLevel,
      academicYear,
      semester,
      enrolledBy,
    });
    return [id];
  }

  if (!courseId) {
    return [];
  }

  const whereClauses: string[] = [
    `pa.course_id = ?`,
    `LOWER(COALESCE(pa.status, 'active')) = 'active'`,
  ];
  const queryParams: unknown[] = [courseId];

  if (section) {
    whereClauses.push(
      `(TRIM(COALESCE(pa.section, '')) = '' OR LOWER(TRIM(pa.section)) = LOWER(TRIM(?)))`
    );
    queryParams.push(section);
  }

  if (yearLevel && paCols.has("year_level")) {
    whereClauses.push(
      `(TRIM(COALESCE(pa.year_level, '')) = '' OR LOWER(TRIM(pa.year_level)) = LOWER(TRIM(?)))`
    );
    queryParams.push(yearLevel);
  }

  if (overrides.academic_year) {
    whereClauses.push(`pa.academic_year = ?`);
    queryParams.push(String(overrides.academic_year).trim());
  }
  if (overrides.semester) {
    whereClauses.push(`pa.semester = ?`);
    queryParams.push(String(overrides.semester).trim());
  }

  const matchingAssignments = db
    .prepare(
      `SELECT pa.id,
              pa.subject_id,
              pa.course_id,
              pa.section,
              COALESCE(NULLIF(TRIM(pa.academic_year), ''), ?) AS academic_year,
              COALESCE(NULLIF(TRIM(pa.semester), ''), ?) AS semester
       FROM professor_assignments pa
       WHERE ${whereClauses.join(" AND ")}
       ORDER BY pa.id ASC`
    )
    .all(academicYear, semester, ...queryParams) as Array<{
    id: number;
    subject_id: number;
    course_id: number;
    section: string;
    academic_year: string;
    semester: string;
  }>;

  if (matchingAssignments.length === 0) {
    return [];
  }

  const enrolledIds: number[] = [];
  for (const pa of matchingAssignments) {
    if (!pa.subject_id) continue;
    const id = upsertEnrollment({
      subjectId: pa.subject_id,
      offeringId: pa.id,
      courseId: pa.course_id,
      section: pa.section,
      yearLevel,
      academicYear: pa.academic_year,
      semester: pa.semester,
      enrolledBy,
    });
    enrolledIds.push(id);
  }

  return enrolledIds;
}

// =====================================================
// PROFESSOR OFFERING OWNERSHIP & ENROLLMENT HELPERS
// =====================================================

interface OfferingRecord {
  id: number;
  professor_id: number;
  course_id: number;
  subject_id: number;
  section: string;
  academic_year: string;
  semester: string;
  course_name: string;
  course_code: string;
  subject_name: string;
  subject_title: string;
  subject_code: string | null;
}

function getOwnedOfferingForProfessor(
  rawOfferingId: unknown,
  professorId: number
): Outcome<OfferingRecord> {
  const offeringId = parsePositiveId(rawOfferingId);
  if (!offeringId) {
    return fail(400, "Invalid course offering ID.");
  }

  const offering = db
    .prepare(
      `SELECT pa.id,
              pa.professor_id,
              pa.course_id,
              pa.subject_id,
              pa.section,
              pa.academic_year,
              pa.semester,
              COALESCE(c.name, 'BS Computer Engineering') AS course_name,
              COALESCE(c.code, 'BSCpE') AS course_code,
              COALESCE(s.name, 'Assigned Subject') AS subject_name,
              COALESCE(s.name, 'Assigned Subject') AS subject_title,
              s.code AS subject_code
       FROM professor_assignments pa
       LEFT JOIN courses c ON c.id = pa.course_id
       LEFT JOIN subjects s ON s.id = pa.subject_id
       WHERE pa.id = ?
       LIMIT 1`
    )
    .get(offeringId) as OfferingRecord | undefined;

  if (!offering) {
    return fail(404, "Course offering not found.");
  }

  if (Number(offering.professor_id) !== Number(professorId)) {
    return fail(
      403,
      "Access denied: You cannot access or modify courses assigned to another professor."
    );
  }

  return { ok: true, value: offering };
}

function enrollStudentInOfferingRecord(
  actor: AuthUser,
  rawOfferingId: unknown,
  rawStudentId: unknown
): Outcome<{ id: number; enrollment: unknown }> {
  const owned = getOwnedOfferingForProfessor(rawOfferingId, actor.id);
  if (!owned.ok) return owned;

  const studentId = parsePositiveId(rawStudentId);
  if (!studentId) {
    return fail(400, "Valid student ID is required.");
  }

  const student = db
    .prepare(
      `SELECT id, name, roll, role, UPPER(COALESCE(status, 'PENDING')) AS status,
              course, year_level, section
       FROM users
       WHERE id = ?
       LIMIT 1`
    )
    .get(studentId) as
    | {
        id: number;
        name: string;
        roll: string | null;
        role: string;
        status: string;
        course: string | null;
        year_level: string | null;
        section: string | null;
      }
    | undefined;

  if (!student || normalizeRole(student.role) !== "student") {
    return fail(404, "Student account not found.");
  }

  if (student.status !== "APPROVED") {
    return fail(400, "Only admin-approved students can be enrolled into a subject.");
  }

  const offering = owned.value;
  const duplicate = db
    .prepare(
      `SELECT id
       FROM class_enrollments
       WHERE student_id = ?
         AND (
           offering_id = ?
           OR subject_id = ?
         )
       LIMIT 1`
    )
    .get(student.id, offering.id, offering.subject_id) as { id: number } | undefined;

  if (duplicate) {
    return fail(409, "Student is already enrolled in this subject.");
  }

  const cols = getTableColumns("class_enrollments");
  const fields = [
    "student_id",
    "course_id",
    "section",
    "year_level",
    "academic_year",
    "semester",
    "status",
  ];
  const values: unknown[] = [
    student.id,
    offering.course_id,
    offering.section,
    student.year_level || "",
    offering.academic_year,
    offering.semester,
    "Enrolled",
  ];

  if (cols.has("subject_id")) {
    fields.push("subject_id");
    values.push(offering.subject_id);
  }
  if (cols.has("offering_id")) {
    fields.push("offering_id");
    values.push(offering.id);
  }
  if (cols.has("enrolled_by")) {
    fields.push("enrolled_by");
    values.push(actor.id);
  }
  if (cols.has("enrolled_at")) {
    fields.push("enrolled_at");
    values.push(new Date().toISOString());
  }

  const info = db
    .prepare(
      `INSERT INTO class_enrollments (${fields.join(", ")})
       VALUES (${fields.map(() => "?").join(", ")})`
    )
    .run(...values);

  const id = Number(info.lastInsertRowid);
  const enrollment = db
    .prepare(
      `SELECT se.*,
              u.name AS student_name,
              u.roll AS student_number,
              u.roll AS student_roll,
              u.course,
              u.section,
              COALESCE(s.id, pa.subject_id) AS subject_id,
              COALESCE(s.name, s2.name) AS subject_name,
              COALESCE(s.code, s2.code) AS subject_code,
              prof.name AS enrolled_by_name
       FROM class_enrollments se
       LEFT JOIN users u ON u.id = se.student_id
       LEFT JOIN subjects s ON s.id = se.subject_id
       LEFT JOIN professor_assignments pa ON pa.id = se.offering_id
       LEFT JOIN subjects s2 ON s2.id = pa.subject_id
       LEFT JOIN users prof ON prof.id = se.enrolled_by
       WHERE se.id = ?`
    )
    .get(id);

  return { ok: true, value: { id, enrollment } };
}

function unenrollStudentFromOfferingRecord(
  actor: AuthUser,
  rawOfferingId: unknown,
  rawStudentId: unknown,
  rawEnrollmentId?: unknown
): Outcome<{ id: number }> {
  const owned = getOwnedOfferingForProfessor(rawOfferingId, actor.id);
  if (!owned.ok) return owned;

  const studentId = parsePositiveId(rawStudentId);
  const enrollmentId = parsePositiveId(rawEnrollmentId);
  if (!studentId && !enrollmentId) {
    return fail(400, "Student ID or enrollment ID is required.");
  }

  const offering = owned.value;
  const info = enrollmentId
    ? db
        .prepare(
          `DELETE FROM class_enrollments
           WHERE id = ? AND (offering_id = ? OR subject_id = ?)`
        )
        .run(enrollmentId, offering.id, offering.subject_id)
    : db
        .prepare(
          `DELETE FROM class_enrollments
           WHERE student_id = ?
             AND (offering_id = ? OR subject_id = ?)`
        )
        .run(studentId, offering.id, offering.subject_id);

  if (!info.changes) {
    return fail(404, "Enrollment record not found in your assigned subject.");
  }

  return { ok: true, value: { id: enrollmentId ?? studentId! } };
}

function publicUser(user: AuthUser) {
  return {
    id: user.id,
    username: user.username,
    role: user.role,
    name: user.name,
    roll: user.roll,
    roll_number: user.roll,
  };
}

function createToken(user: AuthUser): string {
  return jwt.sign(
    {
      id: user.id,
      username: user.username,
      role: user.role,
      name: user.name,
      roll: user.roll,
    },
    JWT_SECRET,
    { expiresIn: TOKEN_EXPIRY }
  );
}

function setAuthCookie(res: Response, token: string) {
  res.cookie("token", token, {
    httpOnly: true,
    secure: NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: "/",
  });
}

function clearAuthCookie(res: Response) {
  res.clearCookie("token", {
    httpOnly: true,
    secure: NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
  });
}

function parseQuestionRow(question: Record<string, unknown>, hideAnswer = false) {
  let options: string[] = [];
  try {
    const parsed = JSON.parse(String(question.options_json || "[]"));
    options = Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    options = [];
  }

  const copy: Record<string, unknown> = { ...question, options };
  if (hideAnswer) {
    delete copy.answer;
    delete copy.correct_answer;
    delete copy.answer_index;
    delete copy.correct_index;
  }
  return copy;
}

function pushNotification(
  userId: number | null,
  targetRole: UserRole | null,
  title: string,
  message: string,
  type = "general"
) {
  try {
    db.prepare(
      `INSERT INTO notifications (user_id, target_role, title, message, type)
       VALUES (?, ?, ?, ?, ?)`
    ).run(userId, targetRole, title, message, type);
  } catch (err) {
    console.warn("[notifications] Auto-notification skipped:", err);
  }
}

function resolvePythonBinary(): string | null {
  const candidates =
    process.platform === "win32"
      ? ["python", "python3", "py"]
      : ["python3", "python"];

  for (const bin of candidates) {
    const check = spawnSync(bin, ["--version"], {
      encoding: "utf8",
      timeout: 2000,
    });
    if (!check.error && check.status === 0) {
      return bin;
    }
  }
  return null;
}

function runPythonSnippet(code: string): {
  output: string;
  passed: boolean;
  exitCode: number | null;
} {
  const pythonBin = resolvePythonBinary();
  if (!pythonBin) {
    throw new Error("Python runtime is not available on the server.");
  }

  const result = spawnSync(pythonBin, ["-I", "-B", "-c", code], {
    encoding: "utf8",
    timeout: 5000,
    maxBuffer: 256 * 1024,
  });

  if (result.error) {
    if ((result.error as NodeJS.ErrnoException).code === "ETIMEDOUT") {
      return {
        output: "Execution timed out (limit: 5s).",
        passed: false,
        exitCode: null,
      };
    }
    throw result.error;
  }

  const combined = `${result.stdout || ""}${result.stderr || ""}`.trim();
  return {
    output: combined || "(No output)",
    passed: result.status === 0 && !(result.stderr || "").trim(),
    exitCode: result.status,
  };
}

function insertMaterialRecord(raw: Record<string, any>) {
  const subjectId = parsePositiveId(raw.subject_id);
  const title = String(raw.title ?? "").trim();
  const url = String(raw.url ?? "").trim();
  const type = String(raw.type ?? "link").trim().toLowerCase() || "link";

  if (!subjectId || !title || !url) {
    throw new Error("Subject, title, and resource URL/file are required.");
  }

  const dbSubject = db
    .prepare(`SELECT name FROM subjects WHERE id = ?`)
    .get(subjectId) as { name?: string } | undefined;

  const resolvedSubject = String(
    raw.subject_name || raw.subject || dbSubject?.name || "General"
  ).trim();

  const cols = getTableColumns("materials");
  const fields: string[] = ["subject_id", "title", "type", "url"];
  const values: any[] = [subjectId, title, type, url];

  if (cols.has("subject")) {
    fields.push("subject");
    values.push(resolvedSubject);
  }
  if (cols.has("subject_name")) {
    fields.push("subject_name");
    values.push(resolvedSubject);
  }
  if (cols.has("file_name")) {
    fields.push("file_name");
    values.push(type === "link" ? null : raw.file_name || null);
  }
  if (cols.has("mime_type")) {
    fields.push("mime_type");
    values.push(type === "link" ? null : raw.mime_type || null);
  }
  if (cols.has("created_at")) {
    fields.push("created_at");
    values.push(new Date().toISOString());
  }

  const placeholders = fields.map(() => "?").join(", ");
  const info = db
    .prepare(`INSERT INTO materials (${fields.join(", ")}) VALUES (${placeholders})`)
    .run(...values);

  return Number(info.lastInsertRowid);
}

function updateMaterialRecord(
  rawId: unknown,
  raw: Record<string, any>
): Outcome<{ id: number; material: unknown }> {
  const id = parsePositiveId(rawId);
  if (!id) return fail(400, "Invalid material ID.");

  const existing = db
    .prepare(`SELECT * FROM materials WHERE id = ?`)
    .get(id) as Record<string, any> | undefined;

  if (!existing) return fail(404, "Learning material not found.");

  const title = String(raw.title ?? raw.name ?? existing.title ?? "").trim();
  if (!title) return fail(400, "Material title is required.");

  const hasSubjectIdInput =
    raw.subject_id !== undefined &&
    raw.subject_id !== null &&
    String(raw.subject_id).trim() !== "";
  const parsedSubjectId = hasSubjectIdInput ? parsePositiveId(raw.subject_id) : null;
  const subjectId = parsedSubjectId ?? parsePositiveId(existing.subject_id) ?? null;

  const dbSubject = subjectId
    ? (db.prepare(`SELECT name FROM subjects WHERE id = ?`).get(subjectId) as
        | { name?: string }
        | undefined)
    : undefined;

  const resolvedSubject = String(
    raw.subject_name ??
      raw.subject ??
      dbSubject?.name ??
      existing.subject_name ??
      existing.subject ??
      "General"
  ).trim();

  const type =
    String(raw.type ?? existing.type ?? "link")
      .trim()
      .toLowerCase() || "link";

  const url = String(raw.url ?? raw.file_url ?? "").trim();

  const cols = getTableColumns("materials");
  const updates: string[] = ["title = ?", "type = ?"];
  const params: unknown[] = [title, type];

  if (cols.has("subject_id")) {
    updates.push("subject_id = ?");
    params.push(subjectId);
  }
  if (cols.has("subject_name")) {
    updates.push("subject_name = ?");
    params.push(resolvedSubject);
  }
  if (cols.has("subject")) {
    updates.push("subject = ?");
    params.push(resolvedSubject);
  }
  if (url && cols.has("url")) {
    updates.push("url = ?");
    params.push(url);
  }
  if (raw.file_name !== undefined && cols.has("file_name")) {
    updates.push("file_name = ?");
    params.push(type === "link" ? null : raw.file_name || existing.file_name || null);
  }
  if (raw.mime_type !== undefined && cols.has("mime_type")) {
    updates.push("mime_type = ?");
    params.push(type === "link" ? null : raw.mime_type || existing.mime_type || null);
  }
  if (cols.has("updated_at")) {
    updates.push("updated_at = CURRENT_TIMESTAMP");
  }

  params.push(id);
  db.prepare(`UPDATE materials SET ${updates.join(", ")} WHERE id = ?`).run(...params);

  const material = db.prepare(`SELECT * FROM materials WHERE id = ?`).get(id);
  return { ok: true, value: { id, material } };
}

function insertAnnouncementRecord(
  raw: Record<string, any>,
  fallbackAuthor = "Administrator"
) {
  const title = String(raw.title ?? "").trim();
  const body = String(raw.body ?? raw.message ?? raw.content ?? "").trim();
  const author = String(raw.author ?? fallbackAuthor).trim();
  const category = String(raw.category ?? "General").trim();

  const rawDate = String(raw.event_date ?? raw.date ?? "").trim();
  const rawTime = String(raw.event_time ?? "").trim();
  const eventDate = rawDate || new Date().toISOString().split("T")[0];
  const eventTime = rawTime || "08:00";
  const scheduledAt =
    String(raw.scheduled_at ?? "").trim() || `${eventDate} ${eventTime}`;
  const date = String(raw.date ?? eventDate).trim();

  if (!title || !body) {
    throw new Error("Title and message are required.");
  }

  const cols = getTableColumns("announcements");
  const fields: string[] = ["title", "body", "author", "category", "date"];
  const values: any[] = [title, body, author, category, date];

  if (cols.has("message")) {
    fields.push("message");
    values.push(body);
  }
  if (cols.has("content")) {
    fields.push("content");
    values.push(body);
  }
  if (cols.has("event_date")) {
    fields.push("event_date");
    values.push(eventDate);
  }
  if (cols.has("event_time")) {
    fields.push("event_time");
    values.push(eventTime);
  }
  if (cols.has("scheduled_at")) {
    fields.push("scheduled_at");
    values.push(scheduledAt);
  }

  const placeholders = fields.map(() => "?").join(", ");
  const info = db
    .prepare(`INSERT INTO announcements (${fields.join(", ")}) VALUES (${placeholders})`)
    .run(...values);

  return Number(info.lastInsertRowid);
}

function updateAnnouncementRecord(
  rawId: unknown,
  raw: Record<string, any>
): Outcome<{ id: number; announcement: unknown }> {
  const id = parsePositiveId(rawId);
  if (!id) return fail(400, "Invalid announcement ID.");

  const existing = db
    .prepare(`SELECT * FROM announcements WHERE id = ?`)
    .get(id) as Record<string, any> | undefined;

  if (!existing) return fail(404, "Announcement not found.");

  const title =
    raw.title !== undefined
      ? String(raw.title).trim()
      : String(existing.title ?? "").trim();
  const body =
    raw.body !== undefined || raw.message !== undefined || raw.content !== undefined
      ? String(raw.body ?? raw.message ?? raw.content ?? "").trim()
      : String(existing.body ?? existing.message ?? existing.content ?? "").trim();

  if (!title || !body) {
    return fail(400, "Title and message are required.");
  }

  const category =
    raw.category !== undefined
      ? String(raw.category).trim() || "General"
      : String(existing.category ?? "General").trim();

  const fallbackDate = String(
    existing.event_date ?? existing.date ?? new Date().toISOString().split("T")[0]
  );
  const eventDate =
    raw.event_date !== undefined || raw.date !== undefined
      ? String(raw.event_date ?? raw.date ?? "").trim() || fallbackDate
      : fallbackDate;

  const eventTime =
    raw.event_time !== undefined
      ? String(raw.event_time).trim() || "08:00"
      : String(existing.event_time ?? "08:00");

  const scheduledAt =
    raw.scheduled_at !== undefined
      ? String(raw.scheduled_at).trim() || `${eventDate} ${eventTime}`
      : `${eventDate} ${eventTime}`;

  const date =
    raw.date !== undefined ? String(raw.date).trim() || eventDate : eventDate;

  const cols = getTableColumns("announcements");
  const updates: string[] = ["title = ?", "body = ?", "category = ?", "date = ?"];
  const params: unknown[] = [title, body, category, date];

  if (cols.has("message")) {
    updates.push("message = ?");
    params.push(body);
  }
  if (cols.has("content")) {
    updates.push("content = ?");
    params.push(body);
  }
  if (cols.has("event_date")) {
    updates.push("event_date = ?");
    params.push(eventDate);
  }
  if (cols.has("event_time")) {
    updates.push("event_time = ?");
    params.push(eventTime);
  }
  if (cols.has("scheduled_at")) {
    updates.push("scheduled_at = ?");
    params.push(scheduledAt);
  }
  if (cols.has("updated_at")) {
    updates.push("updated_at = CURRENT_TIMESTAMP");
  }

  params.push(id);
  db.prepare(`UPDATE announcements SET ${updates.join(", ")} WHERE id = ?`).run(...params);

  const announcement = db.prepare(`SELECT * FROM announcements WHERE id = ?`).get(id);
  return { ok: true, value: { id, announcement } };
}

const ALLOWED_CONSULTATION_STATUSES = [
  "pending",
  "approved",
  "rejected",
  "completed",
  "cancelled",
] as const;

function applyConsultationStatusUpdate(
  id: number,
  rawStatus: unknown,
  actor: AuthUser
): Outcome<unknown> {
  const status = String(rawStatus ?? "").trim().toLowerCase();

  if (
    !Number.isInteger(id) ||
    id <= 0 ||
    !(ALLOWED_CONSULTATION_STATUSES as readonly string[]).includes(status)
  ) {
    return fail(400, "Invalid consultation ID or status.");
  }

  const consultation = db
    .prepare(`SELECT id, student_id, professor_id, topic FROM consultations WHERE id = ?`)
    .get(id) as
    | { id: number; student_id: number; professor_id: number | null; topic: string }
    | undefined;

  if (!consultation) {
    return fail(404, "Consultation not found.");
  }

  if (
    actor.role === "professor" &&
    consultation.professor_id !== null &&
    consultation.professor_id !== actor.id
  ) {
    return fail(403, "This consultation is assigned to another professor.");
  }

  const info = db
    .prepare(
      `UPDATE consultations
       SET status = ?,
           professor_id = COALESCE(professor_id, ?),
           updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`
    )
    .run(status, actor.role === "professor" ? actor.id : null, id);

  if (!info.changes) {
    return fail(404, "No consultation record was updated.");
  }

  pushNotification(
    consultation.student_id,
    "student",
    `Consultation ${status.toUpperCase()}`,
    `Your consultation request regarding "${consultation.topic}" was marked as ${status}.`,
    "consultation"
  );

  const updated = db.prepare(`SELECT * FROM consultations WHERE id = ?`).get(id);
  return { ok: true, value: updated };
}

function deleteUserSafely(targetId: number, requesterId?: number) {
  if (!Number.isInteger(targetId) || targetId <= 0) {
    throw new Error("Invalid user ID.");
  }
  if (requesterId && requesterId === targetId) {
    throw new Error("You cannot delete your own administrator account.");
  }

  const existing = db
    .prepare(`SELECT id, role FROM users WHERE id = ?`)
    .get(targetId) as { id: number; role?: string } | undefined;

  if (!existing) {
    throw new Error("User account not found.");
  }

  if (String(existing.role || "").toLowerCase() === "admin") {
    const adminCount = db
      .prepare(`SELECT COUNT(*) AS count FROM users WHERE LOWER(role) = 'admin'`)
      .get() as { count: number };
    if ((adminCount?.count ?? 0) <= 1) {
      throw new Error("At least one administrator account must remain active.");
    }
  }

  const tx = db.transaction((uid: number) => {
    const owned = db
      .prepare(`SELECT COUNT(*) AS n FROM assessments WHERE professor_id = ? OR created_by = ?`)
      .get(uid, uid) as { n: number };
    if (Number(owned?.n) > 0) {
      throw new Error("This user owns assessments. Delete or archive them before deleting the account.");
    }

    db.prepare(`UPDATE assessment_submissions SET graded_by = NULL WHERE graded_by = ?`).run(uid);
    db.prepare(
      `DELETE FROM assessment_answers
       WHERE submission_id IN (SELECT id FROM assessment_submissions WHERE student_id = ?)`
    ).run(uid);
    db.prepare(`DELETE FROM assessment_submissions WHERE student_id = ?`).run(uid);
    db.prepare(`DELETE FROM results WHERE student_id = ?`).run(uid);
    db.prepare(`DELETE FROM class_enrollments WHERE student_id = ?`).run(uid);
    db.prepare(`DELETE FROM professor_assignments WHERE professor_id = ?`).run(uid);
    db.prepare(`DELETE FROM consultations WHERE student_id = ? OR professor_id = ?`).run(uid, uid);
    db.prepare(`DELETE FROM planner_tasks WHERE user_id = ?`).run(uid);
    db.prepare(`DELETE FROM notifications WHERE user_id = ?`).run(uid);
    return db.prepare(`DELETE FROM users WHERE id = ?`).run(uid);
  });

  const result = tx(targetId);
  if (!result.changes) {
    throw new Error("User account not found.");
  }
}

// =====================================================
// PLANNER TASK HELPERS (shared by REST + /api/sync)
// =====================================================

const ALLOWED_PLANNER_TASK_STATUSES = new Set(["pending", "in_progress", "completed"]);

function createPlannerTaskRecord(
  userId: number,
  body: Record<string, any>
): Outcome<{ id: number; task: unknown }> {
  const title = String(body?.title ?? "").trim();
  const dueDateRaw = String(body?.due_date ?? body?.dueDate ?? "").trim();
  const status = String(body?.status ?? "pending").trim().toLowerCase() || "pending";
  const description = String(body?.description ?? body?.notes ?? "").trim();

  if (!title) return fail(400, "Task title is required.");
  if (!ALLOWED_PLANNER_TASK_STATUSES.has(status)) return fail(400, "Invalid task status.");

  const dueDate = dueDateRaw || null;
  if (dueDate && !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) {
    return fail(400, "Use a valid YYYY-MM-DD due date.");
  }

  const cols = getTableColumns("planner_tasks");
  const fields: string[] = ["user_id", "title"];
  const values: unknown[] = [userId, title];

  if (cols.has("due_date")) {
    fields.push("due_date");
    values.push(dueDate);
  }
  if (cols.has("status")) {
    fields.push("status");
    values.push(status);
  }
  if (cols.has("description")) {
    fields.push("description");
    values.push(description);
  } else if (cols.has("notes")) {
    fields.push("notes");
    values.push(description);
  }

  const placeholders = fields.map(() => "?").join(", ");
  const info = db
    .prepare(`INSERT INTO planner_tasks (${fields.join(", ")}) VALUES (${placeholders})`)
    .run(...values);

  const id = Number(info.lastInsertRowid);
  const task = db
    .prepare(`SELECT * FROM planner_tasks WHERE id = ? AND user_id = ?`)
    .get(id, userId);

  return { ok: true, value: { id, task } };
}

function updatePlannerTaskRecord(
  userId: number,
  rawId: unknown,
  body: Record<string, any>
): Outcome<{ id: number; task: unknown }> {
  const id = parsePositiveId(rawId);
  if (!id) return fail(400, "Invalid task ID.");

  const existing = db
    .prepare(`SELECT * FROM planner_tasks WHERE id = ? AND user_id = ?`)
    .get(id, userId) as Record<string, any> | undefined;

  if (!existing) return fail(404, "Task not found.");

  const title =
    body?.title !== undefined ? String(body.title).trim() : String(existing.title);
  if (!title) return fail(400, "Task title cannot be empty.");

  const dueDate =
    body?.due_date !== undefined || body?.dueDate !== undefined
      ? String(body?.due_date ?? body?.dueDate ?? "").trim() || null
      : existing.due_date ?? null;

  if (dueDate && !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) {
    return fail(400, "Use a valid YYYY-MM-DD due date.");
  }

  const status =
    body?.status !== undefined
      ? String(body.status).trim().toLowerCase()
      : String(existing.status ?? "pending").toLowerCase();

  if (!ALLOWED_PLANNER_TASK_STATUSES.has(status)) return fail(400, "Invalid task status.");

  const cols = getTableColumns("planner_tasks");
  const updates: string[] = ["title = ?"];
  const params: unknown[] = [title];

  if (cols.has("due_date")) {
    updates.push("due_date = ?");
    params.push(dueDate);
  }
  if (cols.has("status")) {
    updates.push("status = ?");
    params.push(status);
  }
  if (body?.description !== undefined && cols.has("description")) {
    updates.push("description = ?");
    params.push(String(body.description).trim());
  } else if (body?.notes !== undefined && cols.has("notes")) {
    updates.push("notes = ?");
    params.push(String(body.notes).trim());
  }
  if (cols.has("updated_at")) {
    updates.push("updated_at = CURRENT_TIMESTAMP");
  }

  params.push(id, userId);
  db.prepare(
    `UPDATE planner_tasks SET ${updates.join(", ")} WHERE id = ? AND user_id = ?`
  ).run(...params);

  const task = db
    .prepare(`SELECT * FROM planner_tasks WHERE id = ? AND user_id = ?`)
    .get(id, userId);

  return { ok: true, value: { id, task } };
}

function deletePlannerTaskRecord(
  userId: number,
  rawId: unknown
): Outcome<{ id: number }> {
  const id = parsePositiveId(rawId);
  if (!id) return fail(400, "Invalid task ID.");

  const info = db
    .prepare(`DELETE FROM planner_tasks WHERE id = ? AND user_id = ?`)
    .run(id, userId);

  if (!info.changes) return fail(404, "Task not found.");
  return { ok: true, value: { id } };
}

// =====================================================
// PROFESSOR ASSIGNMENT HELPERS (shared by REST + /api/sync)
// =====================================================

interface AssignmentRow {
  id: number;
  professor_id: number;
  course_id: number;
  subject_id: number;
  section: string;
  year_level?: string | null;
  academic_year: string;
  semester: string;
}

interface AssignmentData {
  professorId: number;
  courseId: number;
  subjectId: number;
  section: string;
  yearLevel: string | null;
  academicYear: string;
  semester: string;
}

function validateAssignment(
  body: Record<string, any>,
  existing?: AssignmentRow
): Outcome<AssignmentData> {
  const pickId = (key: string, fallback?: number) =>
    body[key] !== undefined ? parsePositiveId(body[key]) : fallback ?? null;

  const professorId = pickId("professor_id", existing?.professor_id);
  const courseId = pickId("course_id", existing?.course_id);
  const subjectId = pickId("subject_id", existing?.subject_id);
  const section = String(body.section ?? existing?.section ?? "").trim();
  const yearLevelRaw =
    body.year_level !== undefined
      ? String(body.year_level ?? "").trim()
      : String(existing?.year_level ?? "").trim();
  const yearLevel = yearLevelRaw || null;
  const academicYear = String(body.academic_year ?? existing?.academic_year ?? "").trim();
  const semester = String(body.semester ?? existing?.semester ?? "").trim();

  if (!professorId || !courseId || !subjectId || !academicYear || !semester) {
    return fail(400, "Professor, course, subject, academic year, and semester are required.");
  }
  if (section.length > 60 || academicYear.length > 30 || semester.length > 30) {
    return fail(400, "Section, academic year, or semester is too long.");
  }

  const professor = db
    .prepare(`SELECT id FROM users WHERE id = ? AND LOWER(role) = 'professor'`)
    .get(professorId);
  if (!professor) return fail(400, "Selected professor was not found.");

  const course = db.prepare(`SELECT id FROM courses WHERE id = ?`).get(courseId);
  if (!course) return fail(400, "Selected course was not found.");

  const subject = db
    .prepare(`SELECT id, course_id FROM subjects WHERE id = ?`)
    .get(subjectId) as { id: number; course_id: number | null } | undefined;
  if (!subject) return fail(400, "Selected subject was not found.");

  if (subject.course_id && subject.course_id !== courseId) {
    return fail(400, "The selected subject does not belong to the selected course.");
  }

  const duplicate = db
    .prepare(
      `SELECT pa.id, u.name AS professor_name
       FROM professor_assignments pa
       JOIN users u ON u.id = pa.professor_id
       WHERE pa.subject_id = ? AND pa.course_id = ?
         AND pa.academic_year = ? AND pa.semester = ? AND pa.id != ?
       LIMIT 1`
    )
    .get(subjectId, courseId, academicYear, semester, existing?.id ?? 0) as
    | { id: number; professor_name: string }
    | undefined;
  if (duplicate) {
    return fail(
      409,
      `This subject is already assigned to ${duplicate.professor_name} for ${semester} ${academicYear}.`
    );
  }

  return {
    ok: true,
    value: { professorId, courseId, subjectId, section, yearLevel, academicYear, semester },
  };
}

function saveAssignment(
  body: Record<string, any>,
  id: number | null
): Outcome<{ id: number; assignment: unknown }> {
  let existing: AssignmentRow | undefined;
  if (id) {
    existing = db.prepare(`SELECT * FROM professor_assignments WHERE id = ?`).get(id) as
      | AssignmentRow
      | undefined;
    if (!existing) return fail(404, "Assignment not found.");
  }

  const checked = validateAssignment(body, existing);
  if (!checked.ok) return checked;
  const d = checked.value;
  const now = new Date().toISOString();
  const paCols = getTableColumns("professor_assignments");

  try {
    let savedId: number;

    if (existing) {
      const updates = [
        "professor_id = ?",
        "course_id = ?",
        "subject_id = ?",
        "section = ?",
        "academic_year = ?",
        "semester = ?",
      ];
      const params: unknown[] = [
        d.professorId,
        d.courseId,
        d.subjectId,
        d.section,
        d.academicYear,
        d.semester,
      ];

      if (paCols.has("year_level")) {
        updates.push("year_level = ?");
        params.push(d.yearLevel);
      }
      if (paCols.has("updated_at")) {
        updates.push("updated_at = ?");
        params.push(now);
      }

      params.push(existing.id);
      db.prepare(
        `UPDATE professor_assignments SET ${updates.join(", ")} WHERE id = ?`
      ).run(...params);

      savedId = existing.id;
    } else {
      const fields = [
        "professor_id",
        "course_id",
        "subject_id",
        "section",
        "academic_year",
        "semester",
      ];
      const values: unknown[] = [
        d.professorId,
        d.courseId,
        d.subjectId,
        d.section,
        d.academicYear,
        d.semester,
      ];

      if (paCols.has("year_level")) {
        fields.push("year_level");
        values.push(d.yearLevel);
      }
      if (paCols.has("status")) {
        fields.push("status");
        values.push("Active");
      }
      if (paCols.has("updated_at")) {
        fields.push("updated_at");
        values.push(now);
      }

      const info = db
        .prepare(
          `INSERT INTO professor_assignments (${fields.join(", ")})
           VALUES (${fields.map(() => "?").join(", ")})`
        )
        .run(...values);

      savedId = Number(info.lastInsertRowid);
    }

    const assignment = db
      .prepare(`SELECT * FROM professor_assignments WHERE id = ?`)
      .get(savedId);
    return { ok: true, value: { id: savedId, assignment } };
  } catch (error: any) {
    if (String(error?.message).includes("UNIQUE constraint failed")) {
      return fail(409, "That professor assignment already exists for this term.");
    }
    throw error;
  }
}

function removeAssignment(id: number): Outcome<{ id: number }> {
  const info = db.prepare(`DELETE FROM professor_assignments WHERE id = ?`).run(id);
  if (!info.changes) return fail(404, "Assignment not found.");
  return { ok: true, value: { id } };
}

// =====================================================
// AUTHENTICATION MIDDLEWARE
// =====================================================

function authenticateJWT(req: AuthRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  const bearer = header?.startsWith("Bearer ") ? header.slice(7) : null;
  const token = bearer || req.cookies?.token;

  if (!token) {
    return res.status(401).json({ success: false, message: "Authentication required." });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET) as AuthUser;
    const normalizedRole = normalizeRole(decoded.role);

    if (typeof decoded.id !== "number" || !decoded.username || !normalizedRole) {
      return res.status(401).json({ success: false, message: "Invalid authentication token." });
    }

    req.user = { ...decoded, role: normalizedRole };
    next();
  } catch {
    return res.status(401).json({
      success: false,
      message: "Your session has expired. Please sign in again.",
    });
  }
}

function requireRole(...allowedRoles: string[]) {
  const allowed = allowedRoles.map((r) => r.trim().toLowerCase());
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    const role = String(req.user?.role ?? "").trim().toLowerCase();
    if (!role || !allowed.includes(role)) {
      return sendForbidden(req, res, "You do not have permission to do this.");
    }
    return next();
  };
}

// =====================================================
// HEALTH & AUTH ROUTES
// =====================================================

app.get("/api/health", (_req, res) => {
  res.json({
    success: true,
    message: "EduTrack API is running.",
    port: PORT,
    timestamp: new Date().toISOString(),
  });
});

app.post("/api/auth/register", async (req, res) => {
  try {
    const body = req.body ?? {};
    const username = String(body.username ?? "").trim().toLowerCase();
    const name = String(body.name ?? "").trim();
    const password = String(body.password ?? "");
    const role = normalizeRole(body.role);
    const email = String(body.email ?? "").trim().toLowerCase();
    const securityQuestion = String(body.securityQuestion ?? "").trim();
    const securityAnswer = String(body.securityAnswer ?? "").trim();

    const submittedId =
      role === "student"
        ? body.student_id ?? body.roll_number ?? body.roll
        : body.employee_id ?? body.roll;
    const roll = String(submittedId ?? "").trim();

    if (
      !username ||
      !name ||
      !password ||
      !role ||
      !email ||
      !roll ||
      !securityQuestion ||
      !securityAnswer
    ) {
      return res.status(400).json({
        success: false,
        message: "Complete all required registration fields.",
      });
    }
    if (username.length < 3) {
      return res.status(400).json({ success: false, message: "Username must contain at least 3 characters." });
    }
    if (/\s/.test(username)) {
      return res.status(400).json({ success: false, message: "Username must not contain spaces." });
    }
    if (password.length < 8) {
      return res.status(400).json({ success: false, message: "Password must contain at least 8 characters." });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ success: false, message: "Enter a valid email address." });
    }

    let courseId: number | null = null;
    let departmentId: number | null = null;
    let courseName: string | null = null;
    let departmentName: string | null = null;
    let yearLevel: string | null = null;
    let sectionName: string | null = null;

    if (role === "student") {
      const enteredCourse = String(body.course ?? "").trim();
      const enteredYear = String(body.year_level ?? "").trim();
      const enteredSection = String(body.section ?? "").trim();

      if (!enteredCourse || !enteredYear || !enteredSection) {
        return res.status(400).json({ success: false, message: "Enter your course, year level and section." });
      }

      const courseRow = db
        .prepare(
          `SELECT id, code, name
           FROM courses
           WHERE LOWER(TRIM(name)) = LOWER(?) OR LOWER(TRIM(code)) = LOWER(?)
           LIMIT 1`
        )
        .get(enteredCourse, enteredCourse) as
        | { id: number; code: string; name: string }
        | undefined;

      courseId = courseRow ? Number(courseRow.id) : null;
      courseName = courseRow ? courseRow.name : enteredCourse;
      yearLevel = enteredYear;
      sectionName = enteredSection;

      if (courseRow) {
        const sectionRow = db
          .prepare(
            `SELECT year_level, section_name
             FROM course_sections
             WHERE course_id = ?
               AND LOWER(TRIM(year_level)) = LOWER(?)
               AND LOWER(TRIM(section_name)) = LOWER(?)
             LIMIT 1`
          )
          .get(courseRow.id, enteredYear, enteredSection) as
          | { year_level: string; section_name: string }
          | undefined;

        if (sectionRow) {
          yearLevel = sectionRow.year_level;
          sectionName = sectionRow.section_name;
        }
      }
    }

    if (role === "professor") {
      const enteredDepartment = String(body.department ?? "").trim();
      const explicitDeptId = parsePositiveId(body.department_id);

      if (!enteredDepartment && !explicitDeptId) {
        return res.status(400).json({ success: false, message: "Enter your department." });
      }

      const departmentRow = explicitDeptId
        ? (db
            .prepare(`SELECT id, name FROM departments WHERE id = ? LIMIT 1`)
            .get(explicitDeptId) as { id: number; name: string } | undefined)
        : (db
            .prepare(
              `SELECT id, name
               FROM departments
               WHERE LOWER(TRIM(name)) = LOWER(?) OR LOWER(TRIM(code)) = LOWER(?)
               LIMIT 1`
            )
            .get(enteredDepartment, enteredDepartment) as
            | { id: number; name: string }
            | undefined);

      departmentId = departmentRow ? Number(departmentRow.id) : null;
      departmentName = departmentRow ? departmentRow.name : enteredDepartment;
    }

    if (role === "admin") {
      const enteredDepartment = String(body.department ?? "").trim();
      departmentName = enteredDepartment || null;
    }

    const duplicate = db
      .prepare(
        `SELECT id FROM users
         WHERE LOWER(username) = LOWER(?)
            OR (roll IS NOT NULL AND LOWER(roll) = LOWER(?))
            OR (email IS NOT NULL AND LOWER(email) = LOWER(?))
         LIMIT 1`
      )
      .get(username, roll, email);

    if (duplicate) {
      return res.status(409).json({
        success: false,
        message: "Username, ID number or email is already registered.",
      });
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const answerHash = await bcrypt.hash(securityAnswer.toLowerCase(), 12);

    const result = db
      .prepare(
        `INSERT INTO users (
          username, password_hash, role, name, roll, status, email,
          department, course, year_level, section, course_id, department_id,
          security_question, security_answer_hash
        )
        VALUES (?, ?, ?, ?, ?, 'PENDING', ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        username,
        passwordHash,
        role,
        name,
        roll,
        email,
        departmentName,
        courseName,
        yearLevel,
        sectionName,
        courseId,
        departmentId,
        securityQuestion,
        answerHash
      );

    pushNotification(
      null,
      "admin",
      "Account Approval Needed",
      `${name} (${username}) registered as ${role} and awaits approval.`,
      "auth"
    );

    return res.status(202).json({
      success: true,
      status: "pending",
      message:
        "Registration submitted successfully. Your account is pending administrator approval.",
      user: {
        id: Number(result.lastInsertRowid),
        username,
        name,
        role,
        status: "pending",
        email,
        student_id: role === "student" ? roll : null,
        employee_id: role !== "student" ? roll : null,
        course_id: courseId,
        course: courseName,
        year_level: yearLevel,
        section: sectionName,
        department_id: departmentId,
        department: departmentName,
      },
    });
  } catch (error: any) {
    console.error("[auth] Registration error:", error);
    if (String(error?.message ?? "").includes("UNIQUE")) {
      return res.status(409).json({
        success: false,
        message: "Username or ID number is already registered.",
      });
    }
    return res.status(500).json({ success: false, message: "Unable to create account." });
  }
});

app.post("/api/auth/login", async (req: AuthRequest, res: Response) => {
  try {
    const loginUsername = String(req.body?.username ?? "").trim();
    const rawPassword = String(req.body?.password ?? "");

    if (!loginUsername || !rawPassword) {
      return res.status(400).json({ success: false, message: "Enter your username and password." });
    }

    const user = db
      .prepare(`SELECT * FROM users WHERE LOWER(username) = LOWER(?) LIMIT 1`)
      .get(loginUsername) as UserRow | undefined;

    if (!user || !user.password_hash) {
      return res.status(401).json({ success: false, message: "Invalid username or password." });
    }

    const validPassword = await bcrypt.compare(rawPassword, String(user.password_hash));
    if (!validPassword) {
      return res.status(401).json({ success: false, message: "Invalid username or password." });
    }

    const normalizedRole = normalizeRole(user.role);
    const accountStatus = String(user.status ?? "APPROVED").toUpperCase();
    if (accountStatus === "PENDING") {
      return sendForbidden(req, res, "Your account is waiting for administrator approval.", {
        status: "pending",
      });
    }
    if (accountStatus === "REJECTED") {
      return sendForbidden(
        req,
        res,
        "Your account registration was rejected. Please contact the administrator.",
        { status: "rejected" }
      );
    }
    if (accountStatus !== "APPROVED" || !normalizedRole) {
      return sendForbidden(req, res, "Your account is not authorized to sign in.");
    }

    const authUser: AuthUser = {
      id: Number(user.id),
      username: String(user.username),
      role: normalizedRole,
      name: String(user.name),
      roll: user.roll ? String(user.roll) : null,
    };

    const token = createToken(authUser);
    setAuthCookie(res, token);

    return res.json({
      success: true,
      message: "Login successful.",
      status: "approved",
      user: {
        ...publicUser(authUser),
        status: "approved",
        student_id: authUser.role === "student" ? user.roll ?? null : null,
        employee_id: authUser.role !== "student" ? user.roll ?? null : null,
        email: user.email ?? null,
        department: user.department ?? null,
        course: user.course ?? null,
        year_level: user.year_level ?? null,
        section: user.section ?? null,
      },
      token,
    });
  } catch (error) {
    console.error("[auth] Login error:", error);
    return res.status(500).json({ success: false, message: "Unable to log in." });
  }
});

app.post("/api/auth/forgot-password/question", (req, res) => {
  try {
    const username = String(req.body?.username ?? "").trim();
    if (!username) {
      return res.status(400).json({ success: false, message: "Enter your username." });
    }

    const user = db
      .prepare(
        `SELECT username, security_question
         FROM users
         WHERE LOWER(username) = LOWER(?) AND role IN ('student', 'professor', 'admin')
         LIMIT 1`
      )
      .get(username) as { username: string; security_question: string | null } | undefined;

    if (!user || !user.security_question) {
      return res.status(404).json({ success: false, message: "Account or security question not found." });
    }

    return res.json({ success: true, securityQuestion: user.security_question });
  } catch (error) {
    console.error("[auth] Security question error:", error);
    return res.status(500).json({ success: false, message: "Unable to retrieve security question." });
  }
});

app.post("/api/auth/forgot-password/reset", async (req, res) => {
  try {
    const username = String(req.body?.username ?? "").trim();
    const answer = String(req.body?.securityAnswer ?? "").trim().toLowerCase();
    const newPassword = String(req.body?.newPassword ?? "");

    if (!username || !answer || !newPassword) {
      return res.status(400).json({ success: false, message: "Complete all password recovery fields." });
    }
    if (newPassword.length < 8) {
      return res.status(400).json({ success: false, message: "New password must contain at least 8 characters." });
    }

    const user = db
      .prepare(
        `SELECT id, security_answer_hash
         FROM users
         WHERE LOWER(username) = LOWER(?) AND role IN ('student', 'professor', 'admin')
         LIMIT 1`
      )
      .get(username) as { id: number; security_answer_hash: string | null } | undefined;

    if (!user || !user.security_answer_hash) {
      return res.status(400).json({ success: false, message: "Unable to verify the account recovery details." });
    }

    const answerMatches = await bcrypt.compare(answer, user.security_answer_hash);
    if (!answerMatches) {
      return res.status(400).json({ success: false, message: "Incorrect security answer." });
    }

    const passwordHash = await bcrypt.hash(newPassword, 12);
    db.prepare(`UPDATE users SET password_hash = ? WHERE id = ?`).run(passwordHash, user.id);

    return res.json({ success: true, message: "Password reset successfully. You can now sign in." });
  } catch (error) {
    console.error("[auth] Password reset error:", error);
    return res.status(500).json({ success: false, message: "Unable to reset your password." });
  }
});

app.get("/api/auth/me", authenticateJWT, (req: AuthRequest, res: Response) => {
  try {
    const user = db
      .prepare(`SELECT id, username, role, name, roll FROM users WHERE id = ? LIMIT 1`)
      .get(req.user!.id) as AuthUser | undefined;

    if (!user) {
      clearAuthCookie(res);
      return res.status(401).json({ success: false, message: "Your account no longer exists." });
    }

    const normalizedRole = normalizeRole(user.role);
    if (!normalizedRole) {
      clearAuthCookie(res);
      return res.status(401).json({ success: false, message: "Invalid account role." });
    }

    return res.json({ success: true, user: publicUser({ ...user, role: normalizedRole }) });
  } catch (error) {
    console.error("[auth] Session error:", error);
    return res.status(500).json({ success: false, message: "Unable to restore your session." });
  }
});

app.post("/api/auth/logout", (_req, res) => {
  clearAuthCookie(res);
  res.json({ success: true, message: "Logged out successfully." });
});

// =====================================================
// PUBLIC ACADEMIC OPTIONS FOR REGISTRATION
// =====================================================

app.get("/api/auth/registration-options", (_req, res) => {
  try {
    const courses = db
      .prepare(
        `SELECT id, code, name, department_id
         FROM courses WHERE UPPER(status) = 'ACTIVE' ORDER BY name ASC`
      )
      .all() as Array<{ id: number; code: string; name: string; department_id: number }>;

    const sections = db
      .prepare(
        `SELECT id, course_id, year_level, section_name AS name
         FROM course_sections WHERE UPPER(status) = 'ACTIVE'
         ORDER BY year_level, section_name`
      )
      .all() as Array<{ id: number; course_id: number; year_level: string; name: string }>;

    const departments = db
      .prepare(
        `SELECT id, code, name FROM departments
         WHERE UPPER(status) = 'ACTIVE' ORDER BY name ASC`
      )
      .all();

    return res.json({
      success: true,
      courses: courses.map((course) => ({
        ...course,
        sections: sections.filter((section) => Number(section.course_id) === Number(course.id)),
      })),
      departments,
      yearLevels: ["1st Year", "2nd Year", "3rd Year", "4th Year"],
    });
  } catch (error) {
    console.error("[auth] Registration options error:", error);
    return res.status(500).json({ success: false, message: "Unable to load registration options." });
  }
});

app.get("/api/academic/courses", (_req, res) => {
  try {
    const courses = db
      .prepare(
        `SELECT id, code, name, department_id, status
         FROM courses WHERE UPPER(status) = 'ACTIVE' ORDER BY name ASC`
      )
      .all();
    return res.json({ success: true, courses });
  } catch (error) {
    console.error("[academic] Load courses error:", error);
    return res.status(500).json({ success: false, message: "Unable to load courses." });
  }
});

app.get("/api/academic/departments", (_req, res) => {
  try {
    const departments = db
      .prepare(
        `SELECT id, code, name, description, status
         FROM departments WHERE UPPER(status) = 'ACTIVE' ORDER BY name ASC`
      )
      .all();
    return res.json({ success: true, departments });
  } catch (error) {
    console.error("[academic] Load departments error:", error);
    return res.status(500).json({ success: false, message: "Unable to load departments." });
  }
});

// =====================================================
// DATABASE SNAPSHOT ENDPOINT (GET /api/db)
// =====================================================

app.get("/api/db", authenticateJWT, (req: AuthRequest, res: Response) => {
  try {
    const user = req.user!;
    const userId = Number(user.id);
    const role = user.role;
    const isStudent = role === "student";
    const isProfessor = role === "professor";
    const identifier = String(user.roll || user.username || "").trim();

    const departments = db.prepare(`SELECT * FROM departments ORDER BY name ASC`).all();
    const courses = db
      .prepare(
        `SELECT c.*, d.name AS department_name, d.code AS department_code
         FROM courses c LEFT JOIN departments d ON d.id = c.department_id ORDER BY c.name ASC`
      )
      .all();
    const course_sections = db
      .prepare(
        `SELECT cs.*, c.name AS course_name, c.code AS course_code
         FROM course_sections cs LEFT JOIN courses c ON c.id = cs.course_id
         ORDER BY c.name, cs.year_level, cs.section_name`
      )
      .all();
    const subjects = db
      .prepare(
        `SELECT s.*, c.name AS course_name, c.code AS course_code
         FROM subjects s LEFT JOIN courses c ON c.id = s.course_id ORDER BY s.name ASC`
      )
      .all();
    const materials = db
      .prepare(
        `SELECT m.*, s.name AS subject_name, s.code AS subject_code
         FROM materials m LEFT JOIN subjects s ON s.id = m.subject_id ORDER BY m.id DESC`
      )
      .all();

    // Legacy practice-bank questions. Questions linked to an assessment are never sent to students.
    const questionRows = db.prepare(`SELECT * FROM questions ORDER BY id DESC`).all() as Array<
      Record<string, unknown>
    >;
    const questions = questionRows
      .filter((q) => !isStudent || q.assessment_id == null)
      .map((q) => parseQuestionRow(q, isStudent));

    const results = isStudent
      ? db
          .prepare(`SELECT *, roll AS roll_number FROM results WHERE roll = ? ORDER BY date DESC, id DESC`)
          .all(identifier)
      : db.prepare(`SELECT *, roll AS roll_number FROM results ORDER BY date DESC, id DESC`).all();

    const events = db.prepare(`SELECT * FROM events ORDER BY date ASC, id DESC`).all();
    const announcements = db
      .prepare(
        `SELECT id, title, body,
                COALESCE(message, body) AS message,
                COALESCE(content, body) AS content,
                event_date, event_time, scheduled_at,
                author, author AS professorName, category, date
         FROM announcements ORDER BY id DESC`
      )
      .all();

    const exercises = db.prepare(`SELECT * FROM exercises ORDER BY id DESC`).all();
    const submissions = isStudent
      ? db
          .prepare(`SELECT *, roll AS roll_number FROM submissions WHERE roll = ? ORDER BY date DESC, id DESC`)
          .all(identifier)
      : db.prepare(`SELECT *, roll AS roll_number FROM submissions ORDER BY date DESC, id DESC`).all();

    const users = isStudent
      ? db
          .prepare(
            `SELECT id, username, name, role, department, department_id
             FROM users
             WHERE LOWER(role) = 'professor'
               AND UPPER(COALESCE(status, 'APPROVED')) = 'APPROVED'
             ORDER BY name ASC`
          )
          .all()
      : db
          .prepare(
            `SELECT id, username, name, role, roll, roll AS roll_number,
                    UPPER(COALESCE(status, 'APPROVED')) AS status,
                    email, department, department_id, course, course_id, year_level, section, created_at
             FROM users ORDER BY name ASC`
          )
          .all();

    const consultations = isStudent
      ? db
          .prepare(
            `SELECT * FROM consultations WHERE student_id = ?
             ORDER BY consultation_date DESC, consultation_time DESC`
          )
          .all(userId)
      : isProfessor
        ? db
            .prepare(
              `SELECT * FROM consultations WHERE professor_id = ?
               ORDER BY consultation_date DESC, consultation_time DESC`
            )
            .all(userId)
        : db
            .prepare(
              `SELECT * FROM consultations
               ORDER BY consultation_date DESC, consultation_time DESC`
            )
            .all();

    const plannerTasks = db
      .prepare(`SELECT * FROM planner_tasks WHERE user_id = ? ORDER BY due_date ASC, id DESC`)
      .all(userId);

    // Students only receive assessments they are eligible for (approved + enrolled + published).
    const assessments = isStudent
      ? listStudentAssessments(userId)
      : db
          .prepare(
            `SELECT a.*, s.name AS subject_name, s.code AS subject_code
             FROM assessments a LEFT JOIN subjects s ON s.id = a.subject_id
             ${isProfessor ? "WHERE a.professor_id = ?" : ""}
             ORDER BY a.id DESC`
          )
          .all(...(isProfessor ? [userId] : []));

    const professor_assignments = db
      .prepare(
        `SELECT pa.*,
                p.name AS professor_name,
                s.name AS subject_name,
                s.name AS subject_title,
                s.code AS subject_code,
                c.name AS course_name,
                c.code AS course_code
         FROM professor_assignments pa
         LEFT JOIN users p ON p.id = pa.professor_id
         LEFT JOIN subjects s ON s.id = pa.subject_id
         LEFT JOIN courses c ON c.id = pa.course_id
         ${isProfessor ? "WHERE pa.professor_id = ?" : ""}
         ORDER BY pa.id DESC`
      )
      .all(...(isProfessor ? [userId] : []));

    const class_enrollments = db
      .prepare(
        `SELECT ce.*,
                st.name AS student_name,
                st.roll AS student_roll,
                st.roll AS student_number,
                st.email AS student_email,
                st.course AS student_course,
                st.course_id,
                st.year_level,
                st.section AS student_section,
                c.code AS course_code,
                c.name AS course_name,
                COALESCE(ce.subject_id, pa.subject_id) AS subject_id,
                COALESCE(s.name, s2.name) AS subject_name,
                COALESCE(s.code, s2.code) AS subject_code,
                COALESCE(ce.enrolled_by_name, prof.name) AS enrolled_by_name
         FROM class_enrollments ce
         LEFT JOIN users st ON st.id = ce.student_id
         LEFT JOIN courses c ON c.id = ce.course_id
         LEFT JOIN subjects s ON s.id = ce.subject_id
         LEFT JOIN professor_assignments pa ON pa.id = COALESCE(ce.offering_id, ce.assignment_id)
         LEFT JOIN subjects s2 ON s2.id = pa.subject_id
         LEFT JOIN users prof ON prof.id = ce.enrolled_by
         ${
           isStudent
             ? "WHERE ce.student_id = ?"
             : isProfessor
               ? `WHERE pa.professor_id = ?
                    OR (
                      pa.id IS NULL
                      AND EXISTS (
                        SELECT 1 FROM professor_assignments pa2
                        WHERE pa2.professor_id = ?
                          AND pa2.subject_id = ce.subject_id
                          AND pa2.course_id = ce.course_id
                          AND LOWER(TRIM(pa2.section)) = LOWER(TRIM(ce.section))
                          AND pa2.academic_year = ce.academic_year
                          AND pa2.semester = ce.semester
                      )
                    )`
               : ""
         }
         ORDER BY ce.id DESC`
      )
      .all(...(isStudent ? [userId] : isProfessor ? [userId, userId] : []));

    const notificationRows = db
      .prepare(
        `SELECT * FROM notifications
         WHERE user_id = ? OR user_id IS NULL
         ORDER BY created_at DESC, id DESC LIMIT 50`
      )
      .all(userId) as Array<Record<string, any>>;

    const notifications = notificationRows.filter((item) => {
      if (!item.target_role) return true;
      return String(item.target_role).toLowerCase() === role;
    });

    const broadcast_notifications = db
      .prepare(
        `SELECT bn.*, nr.read_at,
                CASE WHEN nr.id IS NULL THEN 0 ELSE 1 END AS is_read
         FROM broadcast_notifications bn
         LEFT JOIN notification_reads nr ON nr.notification_id = bn.id AND nr.user_id = ?
         WHERE bn.status = 'Published'
           AND (bn.target_audience = 'all' OR bn.target_audience = ?)
         ORDER BY bn.published_at DESC, bn.id DESC`
      )
      .all(userId, role);

    return res.status(200).json({
      success: true,
      database: "SQLite",
      connected: true,
      departments,
      courses,
      course_sections,
      subjects,
      materials,
      questions,
      results,
      events,
      announcements,
      exercises,
      submissions,
      users,
      consultations,
      plannerTasks,
      assessments,
      professor_assignments,
      course_offerings: professor_assignments,
      class_enrollments,
      enrollments: class_enrollments,
      notifications,
      broadcast_notifications,
    });
  } catch (error) {
    console.error("[database] GET /api/db ERROR:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to retrieve database data.",
      error: NODE_ENV === "development" && error instanceof Error ? error.message : undefined,
    });
  }
});

// =====================================================
// UNIFIED SYNC ENDPOINT (/api/sync)
// Assessments are NOT handled here any more: use the /api/assessments routes below.
// =====================================================

app.post("/api/sync", authenticateJWT, async (req: AuthRequest, res: Response) => {
  try {
    const action = String(req.body?.action ?? "").trim();
    const payload = (req.body?.payload ?? {}) as Record<string, any>;
    const actor = req.user!;

    if (!action) {
      return res.status(400).json({ success: false, message: "Sync action is required." });
    }

    switch (action) {
      case "add_planner_task": {
        const out = createPlannerTaskRecord(actor.id, payload);
        if (!out.ok) return res.status(out.code).json({ success: false, message: out.message });
        return res.status(201).json({ success: true, message: "Task created.", id: out.value.id, task: out.value.task });
      }

      case "update_planner_task": {
        const out = updatePlannerTaskRecord(actor.id, payload.id, payload);
        if (!out.ok) return res.status(out.code).json({ success: false, message: out.message });
        return res.json({ success: true, message: "Task updated.", id: out.value.id, task: out.value.task });
      }

      case "delete_planner_task": {
        const out = deletePlannerTaskRecord(actor.id, payload.id);
        if (!out.ok) return res.status(out.code).json({ success: false, message: out.message });
        return res.json({ success: true, message: "Task deleted.", id: out.value.id });
      }

      case "enroll_student": {
        if (actor.role !== "professor" && actor.role !== "admin") {
          return sendForbidden(req, res, "Professor or administrator access required.");
        }
        const out = enrollStudentInOfferingRecord(
          actor,
          payload.offering_id ?? payload.offeringId,
          payload.student_id ?? payload.studentId
        );
        if (!out.ok) {
          return out.code === 403
            ? sendForbidden(req, res, out.message)
            : res.status(out.code).json({ success: false, message: out.message });
        }
        return res.status(201).json({
          success: true,
          message: "Student enrolled into subject.",
          id: out.value.id,
          enrollment: out.value.enrollment,
        });
      }

      case "unenroll_student": {
        if (actor.role !== "professor" && actor.role !== "admin") {
          return sendForbidden(req, res, "Professor or administrator access required.");
        }
        const out = unenrollStudentFromOfferingRecord(
          actor,
          payload.offering_id ?? payload.offeringId,
          payload.student_id ?? payload.studentId,
          payload.enrollment_id ?? payload.enrollmentId
        );
        if (!out.ok) {
          return out.code === 403
            ? sendForbidden(req, res, out.message)
            : res.status(out.code).json({ success: false, message: out.message });
        }
        return res.json({ success: true, message: "Student removed from subject.", id: out.value.id });
      }

      case "add_user": {
        if (actor.role !== "admin") return sendForbidden(req, res, "Administrator access required.");
        const cleanUsername = String(payload.username ?? "").trim().toLowerCase();
        const cleanName = String(payload.name ?? "").trim();
        const cleanPassword = String(payload.password ?? "");
        const selectedRole = normalizeRole(payload.role);
        const rawRoll = payload.roll ?? payload.roll_number;
        const cleanRoll = rawRoll ? String(rawRoll).trim() : null;
        const cleanStatus = normalizeAccountStatusDB(payload.status, "APPROVED");

        if (!cleanUsername || !cleanName || !cleanPassword || !selectedRole) {
          return res.status(400).json({ success: false, message: "Complete all required fields." });
        }
        if (cleanPassword.length < 8) {
          return res.status(400).json({ success: false, message: "Password must contain at least 8 characters." });
        }

        const passwordHash = await bcrypt.hash(cleanPassword, 12);
        const info = db
          .prepare(
            `INSERT INTO users (username, password_hash, role, name, roll, status, email, department, course, year_level, section)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            cleanUsername,
            passwordHash,
            selectedRole,
            cleanName,
            cleanRoll,
            cleanStatus,
            payload.email ? String(payload.email).trim() : null,
            payload.department ? String(payload.department).trim() : null,
            payload.course ? String(payload.course).trim() : null,
            payload.year_level ? String(payload.year_level).trim() : null,
            payload.section ? String(payload.section).trim() : null
          );

        return res.status(201).json({ success: true, id: Number(info.lastInsertRowid) });
      }

      case "update_user_status": {
        if (actor.role !== "admin") return sendForbidden(req, res, "Administrator access required.");
        const userId = parsePositiveId(payload.id);
        const status = normalizeAccountStatusDB(payload.status, "APPROVED");
        if (!userId) return res.status(400).json({ success: false, message: "Invalid user ID." });

        const user = db.prepare(`SELECT * FROM users WHERE id = ?`).get(userId) as UserRow | undefined;
        if (!user) return res.status(404).json({ success: false, message: "User not found." });

        let enrolledCount = 0;
        const tx = db.transaction(() => {
          db.prepare(`UPDATE users SET status = ? WHERE id = ?`).run(status, userId);
          if (status === "APPROVED" && normalizeRole(user.role) === "student") {
            enrolledCount = ensureClassEnrollment(user, { ...payload, enrolled_by: actor.id }).length;
          }
        });
        tx();
        return res.json({ success: true, status: status.toLowerCase(), enrolled_count: enrolledCount });
      }

      case "delete_user": {
        if (actor.role !== "admin") return sendForbidden(req, res, "Administrator access required.");
        const targetId = parsePositiveId(payload.id);
        if (!targetId) return res.status(400).json({ success: false, message: "Invalid user ID." });
        deleteUserSafely(targetId, actor.id);
        return res.json({ success: true, message: "User account deleted.", id: targetId });
      }

      case "add_material": {
        if (actor.role !== "professor" && actor.role !== "admin") {
          return sendForbidden(req, res, "Faculty or administrator access required.");
        }
        const id = insertMaterialRecord(payload);
        const material = db.prepare(`SELECT * FROM materials WHERE id = ?`).get(id);
        return res.status(201).json({ success: true, message: "Learning material saved.", id, material });
      }

      case "update_material": {
        if (actor.role !== "professor" && actor.role !== "admin") {
          return sendForbidden(req, res, "Faculty or administrator access required.");
        }
        const out = updateMaterialRecord(payload.id, payload);
        if (!out.ok) {
          return out.code === 403
            ? sendForbidden(req, res, out.message)
            : res.status(out.code).json({ success: false, message: out.message });
        }
        return res.json({ success: true, message: "Learning material updated.", id: out.value.id, material: out.value.material });
      }

      case "delete_material": {
        if (actor.role !== "professor" && actor.role !== "admin") {
          return sendForbidden(req, res, "Faculty or administrator access required.");
        }
        const id = parsePositiveId(payload.id);
        if (!id) return res.status(400).json({ success: false, message: "Invalid material ID." });
        const info = db.prepare(`DELETE FROM materials WHERE id = ?`).run(id);
        if (!info.changes) return res.status(404).json({ success: false, message: "Learning material not found." });
        return res.json({ success: true, message: "Learning material deleted.", id });
      }

      case "add_announcement": {
        if (actor.role !== "professor" && actor.role !== "admin") {
          return sendForbidden(req, res, "Faculty or administrator access required.");
        }
        const id = insertAnnouncementRecord(payload, actor.name);
        const announcement = db.prepare(`SELECT * FROM announcements WHERE id = ?`).get(id);
        return res.status(201).json({ success: true, message: "Announcement published.", id, announcement });
      }

      case "update_announcement": {
        if (actor.role !== "professor" && actor.role !== "admin") {
          return sendForbidden(req, res, "Faculty or administrator access required.");
        }
        const out = updateAnnouncementRecord(payload.id, payload);
        if (!out.ok) {
          return out.code === 403
            ? sendForbidden(req, res, out.message)
            : res.status(out.code).json({ success: false, message: out.message });
        }
        return res.json({ success: true, message: "Announcement updated.", id: out.value.id, announcement: out.value.announcement });
      }

      case "delete_announcement": {
        if (actor.role !== "professor" && actor.role !== "admin") {
          return sendForbidden(req, res, "Faculty or administrator access required.");
        }
        const id = parsePositiveId(payload.id);
        if (!id) return res.status(400).json({ success: false, message: "Invalid announcement ID." });
        db.prepare(`DELETE FROM announcements WHERE id = ?`).run(id);
        return res.json({ success: true, message: "Announcement deleted.", id });
      }

      case "update_consultation": {
        if (actor.role !== "professor" && actor.role !== "admin") {
          return sendForbidden(req, res, "Faculty or administrator access required.");
        }
        const id = parsePositiveId(payload.id);
        if (!id) return res.status(400).json({ success: false, message: "Invalid consultation ID." });
        const outcome = applyConsultationStatusUpdate(id, payload.status, actor);
        if (!outcome.ok) {
          return outcome.code === 403
            ? sendForbidden(req, res, outcome.message)
            : res.status(outcome.code).json({ success: false, message: outcome.message });
        }
        return res.json({ success: true, consultation: outcome.value });
      }

      // Content Builder question. Writes the bank copy AND the authoritative assessment_questions row.
      case "add_question": {
        if (actor.role !== "professor" && actor.role !== "admin") {
          return sendForbidden(req, res, "Faculty or administrator access required.");
        }

        const assessmentId = parsePositiveId(payload.assessment_id ?? payload.assessmentId);
        const subject = String(payload.subject_name ?? payload.subject ?? "General").trim();
        const subjectId = parsePositiveId(payload.subject_id);
        const questionText = String(payload.question_text ?? payload.question ?? "").trim();

        let rawOptions: unknown = payload.options;
        if (typeof rawOptions === "string") {
          try {
            rawOptions = JSON.parse(rawOptions);
          } catch {
            rawOptions = [];
          }
        }
        const options = (Array.isArray(rawOptions)
          ? rawOptions.map((opt: unknown) => String(opt ?? "").trim()).filter(Boolean)
          : []
        ).slice(0, 4);

        if (!questionText || options.length < 2) {
          return res.status(400).json({
            success: false,
            message: "Question and at least two options are required.",
          });
        }

        const rawAnswer = Number(payload.correct_answer ?? payload.answer ?? 0);
        const answer =
          Number.isInteger(rawAnswer) && rawAnswer >= 0 && rawAnswer < options.length ? rawAnswer : 0;

        if (assessmentId) {
          const owner = db
            .prepare(`SELECT id, professor_id FROM assessments WHERE id = ?`)
            .get(assessmentId) as { id: number; professor_id: number | null } | undefined;
          if (!owner) {
            return res.status(404).json({ success: false, message: "Assessment not found." });
          }
          if (actor.role === "professor" && Number(owner.professor_id) !== Number(actor.id)) {
            return sendForbidden(req, res, "You can only add questions to your own assessments.");
          }
          const started = db
            .prepare(`SELECT COUNT(*) AS n FROM assessment_submissions WHERE assessment_id = ?`)
            .get(assessmentId) as { n: number };
          if (Number(started?.n) > 0) {
            return res.status(409).json({
              success: false,
              message: "Questions cannot be added after students have started this assessment.",
            });
          }
        }

        const explicitPoints = Number(payload.points);
        const hasPoints = Number.isFinite(explicitPoints) && explicitPoints > 0;

        const id = db.transaction(() => {
          // Bank copy (shown in the professor dashboard list)
          const info = db
            .prepare(
              `INSERT INTO questions
                 (assessment_id, subject_id, subject, question_type, question, question_text,
                  options_json, correct_answer, points)
               VALUES (?, ?, ?, 'multiple_choice', ?, ?, ?, ?, ?)`
            )
            .run(
              assessmentId,
              subjectId,
              subject,
              questionText,
              questionText,
              JSON.stringify(options),
              String(answer),
              hasPoints ? explicitPoints : 1
            );
          const legacyId = Number(info.lastInsertRowid);

          // Authoritative copy used by publishing, student attempts and grading
          if (assessmentId) {
            const cnt = db
              .prepare(`SELECT COUNT(*) AS n FROM assessment_questions WHERE assessment_id = ?`)
              .get(assessmentId) as { n: number };

            db.prepare(
              `INSERT INTO assessment_questions
                 (assessment_id, question_text, question_type, points, correct_answer,
                  answer_choices, sort_order, created_at)
               VALUES (?, ?, 'multiple_choice', ?, ?, ?, ?, ?)`
            ).run(
              assessmentId,
              questionText,
              hasPoints ? explicitPoints : 1,
              String(answer),
              JSON.stringify(options),
              Number(cnt?.n ?? 0),
              new Date().toISOString()
            );

            if (!hasPoints) redistributeQuestionPoints(assessmentId);
          }
          return legacyId;
        })();

        const createdRow = db.prepare("SELECT * FROM questions WHERE id = ?").get(id) as
          | Record<string, unknown>
          | undefined;

        return res.status(201).json({
          success: true,
          message: "Question saved.",
          id,
          assessment_id: assessmentId,
          question: createdRow ? parseQuestionRow(createdRow, false) : undefined,
        });
      }

      case "add_exercise": {
        if (actor.role !== "professor" && actor.role !== "admin") {
          return sendForbidden(req, res, "Faculty or administrator access required.");
        }
        const title = String(payload.title ?? "").trim();
        const description = String(payload.description ?? payload.prompt ?? "").trim();
        if (!title || !description) {
          return res.status(400).json({ success: false, message: "Exercise title and instructions are required." });
        }

        const assessmentId = parsePositiveId(payload.assessment_id ?? payload.assessmentId);
        if (assessmentId) {
          const owner = db
            .prepare(`SELECT professor_id FROM assessments WHERE id = ?`)
            .get(assessmentId) as { professor_id: number | null } | undefined;
          if (!owner) return res.status(404).json({ success: false, message: "Assessment not found." });
          if (actor.role === "professor" && Number(owner.professor_id) !== Number(actor.id)) {
            return sendForbidden(req, res, "You can only add exercises to your own assessments.");
          }
        }

        const starter = String(payload.starter_code ?? payload.starter ?? "");
        const expected = String(payload.expected_output ?? payload.expected ?? "").trim();
        const subjectName = String(payload.subject_name ?? payload.subject ?? "General").trim();

        const info = db
          .prepare(
            `INSERT INTO exercises
               (title, prompt, starter, expected, subject, description, starter_code,
                total_points, assessment_id, difficulty, subject_id, subject_name)
             VALUES (?, ?, ?, ?, ?, ?, ?, 100, ?, ?, ?, ?)`
          )
          .run(
            title, description, starter, expected, subjectName, description, starter,
            assessmentId, String(payload.difficulty ?? "Beginner"),
            parsePositiveId(payload.subject_id), subjectName
          );

        return res.status(201).json({ success: true, message: "Exercise saved.", id: Number(info.lastInsertRowid) });
      }

      case "delete_question":
      case "delete_question_text": {
        if (actor.role !== "professor" && actor.role !== "admin") {
          return sendForbidden(req, res, "Faculty or administrator access required.");
        }
        const id = parsePositiveId(payload.id);
        if (!id) return res.status(400).json({ success: false, message: "Invalid question ID." });
        db.prepare(`DELETE FROM questions WHERE id = ?`).run(id);
        return res.json({ success: true, id });
      }

      case "delete_exercise": {
        if (actor.role !== "professor" && actor.role !== "admin") {
          return sendForbidden(req, res, "Faculty or administrator access required.");
        }
        const id = parsePositiveId(payload.id);
        if (!id) return res.status(400).json({ success: false, message: "Invalid exercise ID." });
        db.prepare(`DELETE FROM exercises WHERE id = ?`).run(id);
        return res.json({ success: true, id });
      }

      case "add_subject": {
        if (actor.role !== "admin") return sendForbidden(req, res, "Administrator access required.");
        const code = String(payload.code ?? "").trim() || null;
        const name = String(payload.name ?? "").trim();
        const description = String(payload.description ?? "").trim();
        const courseId = parsePositiveId(payload.course_id);
        if (!name) return res.status(400).json({ success: false, message: "Subject name is required." });
        const info = db
          .prepare(`INSERT INTO subjects (code, name, course_id, description) VALUES (?, ?, ?, ?)`)
          .run(code, name, courseId, description);
        return res.status(201).json({ success: true, id: Number(info.lastInsertRowid) });
      }

      case "update_subject": {
        if (actor.role !== "admin") return sendForbidden(req, res, "Administrator access required.");
        const id = parsePositiveId(payload.id);
        if (!id) return res.status(400).json({ success: false, message: "Invalid subject ID." });
        const existing = db.prepare(`SELECT * FROM subjects WHERE id = ?`).get(id) as
          | { code: string | null; name: string; course_id: number | null; description: string | null }
          | undefined;
        if (!existing) return res.status(404).json({ success: false, message: "Subject not found." });

        const nextName = payload.name !== undefined ? String(payload.name).trim() : existing.name;
        if (!nextName) return res.status(400).json({ success: false, message: "Subject name is required." });

        db.prepare(
          `UPDATE subjects SET code = ?, name = ?, course_id = ?, description = ? WHERE id = ?`
        ).run(
          payload.code !== undefined ? String(payload.code).trim() || null : existing.code,
          nextName,
          payload.course_id !== undefined ? parsePositiveId(payload.course_id) : existing.course_id,
          payload.description !== undefined ? String(payload.description).trim() : existing.description ?? "",
          id
        );
        return res.json({ success: true, id });
      }

      case "delete_subject": {
        if (actor.role !== "admin") return sendForbidden(req, res, "Administrator access required.");
        const id = parsePositiveId(payload.id);
        if (!id) return res.status(400).json({ success: false, message: "Invalid subject ID." });
        db.prepare(`DELETE FROM subjects WHERE id = ?`).run(id);
        return res.json({ success: true, id });
      }

      case "add_assignment":
      case "update_assignment": {
        if (actor.role !== "admin") return sendForbidden(req, res, "Administrator access required.");
        const id = action === "update_assignment" ? parsePositiveId(payload.id) : null;
        if (action === "update_assignment" && !id) {
          return res.status(400).json({ success: false, message: "Invalid assignment ID." });
        }
        const out = saveAssignment(payload, id);
        if (!out.ok) {
          return out.code === 403
            ? sendForbidden(req, res, out.message)
            : res.status(out.code).json({ success: false, message: out.message });
        }
        return res
          .status(action === "add_assignment" ? 201 : 200)
          .json({ success: true, id: out.value.id, assignment: out.value.assignment });
      }

      case "delete_assignment": {
        if (actor.role !== "admin") return sendForbidden(req, res, "Administrator access required.");
        const id = parsePositiveId(payload.id);
        if (!id) return res.status(400).json({ success: false, message: "Invalid assignment ID." });
        const out = removeAssignment(id);
        if (!out.ok) {
          return out.code === 403
            ? sendForbidden(req, res, out.message)
            : res.status(out.code).json({ success: false, message: out.message });
        }
        return res.json({ success: true, id });
      }

      default:
        return res.status(400).json({
          success: false,
          message: `Unsupported sync action: ${action}`,
        });
    }
  } catch (error: any) {
    console.error("[sync] Error:", error);
    const isSqlError = String(error?.code ?? "").startsWith("SQLITE_") || String(error?.code ?? "") === "ERR_SQLITE_ERROR";
    return res.status(isSqlError ? 500 : 400).json({
      success: false,
      message: isSqlError
        ? "Database error while saving changes."
        : error?.message || "Unable to synchronize changes.",
    });
  }
});

// =====================================================
// ACADEMIC MANAGEMENT ROUTES (/api/academic)
// =====================================================

app.get("/api/academic/overview", authenticateJWT, requireRole("admin"), (_req, res) => {
  try {
    const departments = db
      .prepare(
        `SELECT d.*,
                (SELECT COUNT(*) FROM courses c WHERE c.department_id = d.id) AS course_count
         FROM departments d ORDER BY d.name ASC`
      )
      .all();

    const courses = db
      .prepare(
        `SELECT c.*,
                COALESCE(d.name, 'Unassigned') AS department_name,
                COALESCE(d.code, '') AS department_code,
                (SELECT COUNT(*) FROM subjects s WHERE s.course_id = c.id) AS subject_count
         FROM courses c LEFT JOIN departments d ON d.id = c.department_id ORDER BY c.name ASC`
      )
      .all();

    const subjects = db
      .prepare(
        `SELECT s.*, c.code AS course_code, c.name AS course_name
         FROM subjects s LEFT JOIN courses c ON c.id = s.course_id ORDER BY s.name ASC`
      )
      .all();

    const professors = db
      .prepare(
        `SELECT u.id, u.username, u.name, u.email, u.department,
                (SELECT COUNT(*) FROM professor_assignments pa WHERE pa.professor_id = u.id AND pa.status = 'Active') AS assignment_count
         FROM users u WHERE u.role = 'professor' ORDER BY u.name ASC`
      )
      .all();

    const assignments = db
      .prepare(
        `SELECT pa.*,
                p.name AS professor_name,
                p.email AS professor_email,
                s.name AS subject_name,
                s.code AS subject_code,
                c.code AS course_code,
                c.name AS course_name,
                COALESCE(d.name, p.department, '—') AS department_name
         FROM professor_assignments pa
         JOIN users p ON p.id = pa.professor_id
         JOIN subjects s ON s.id = pa.subject_id
         JOIN courses c ON c.id = pa.course_id
         LEFT JOIN departments d ON d.id = c.department_id
         WHERE pa.status = 'Active'
         ORDER BY pa.id DESC`
      )
      .all();

    return res.json({ success: true, departments, courses, subjects, professors, assignments });
  } catch (error) {
    console.error("[academic] Overview error:", error);
    return res.status(500).json({ success: false, message: "Unable to load academic overview." });
  }
});

app.post("/api/academic/sections", authenticateJWT, requireRole("admin"), (req, res) => {
  try {
    const courseId = parsePositiveId(req.body?.course_id);
    const yearLevel = String(req.body?.year_level ?? "").trim();
    const sectionName = String(req.body?.section_name ?? req.body?.name ?? "").trim();
    if (!courseId || !yearLevel || !sectionName) {
      return res.status(400).json({ success: false, message: "Course, year level and section name are required." });
    }
    const course = db
      .prepare(`SELECT id FROM courses WHERE id = ? AND UPPER(status) = 'ACTIVE'`)
      .get(courseId);
    if (!course) return res.status(400).json({ success: false, message: "Select an active course." });

    const result = db
      .prepare(`INSERT INTO course_sections (course_id, year_level, section_name) VALUES (?, ?, ?)`)
      .run(courseId, yearLevel, sectionName);
    const section = db.prepare(`SELECT * FROM course_sections WHERE id = ?`).get(Number(result.lastInsertRowid));
    return res.status(201).json({ success: true, section });
  } catch (error: any) {
    if (String(error?.message ?? "").includes("UNIQUE")) {
      return res.status(409).json({ success: false, message: "That section already exists for this course and year level." });
    }
    console.error("[academic] Create section error:", error);
    return res.status(500).json({ success: false, message: "Unable to create section." });
  }
});

app.put("/api/academic/sections/:id", authenticateJWT, requireRole("admin"), (req, res) => {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ success: false, message: "Invalid section ID." });
    const current = db.prepare(`SELECT * FROM course_sections WHERE id = ?`).get(id) as any;
    if (!current) return res.status(404).json({ success: false, message: "Section not found." });

    const courseId = parsePositiveId(req.body?.course_id ?? current.course_id);
    const yearLevel = String(req.body?.year_level ?? current.year_level).trim();
    const sectionName = String(req.body?.section_name ?? req.body?.name ?? current.section_name).trim();
    const status = normalizeActiveStatus(req.body?.status ?? current.status);
    if (!courseId || !yearLevel || !sectionName) {
      return res.status(400).json({ success: false, message: "Course, year level and section name are required." });
    }

    db.prepare(
      `UPDATE course_sections
       SET course_id = ?, year_level = ?, section_name = ?, status = ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`
    ).run(courseId, yearLevel, sectionName, status, id);
    return res.json({ success: true, section: db.prepare(`SELECT * FROM course_sections WHERE id = ?`).get(id) });
  } catch (error: any) {
    if (String(error?.message ?? "").includes("UNIQUE")) {
      return res.status(409).json({ success: false, message: "That section already exists." });
    }
    console.error("[academic] Update section error:", error);
    return res.status(500).json({ success: false, message: "Unable to update section." });
  }
});

app.delete("/api/academic/sections/:id", authenticateJWT, requireRole("admin"), (req, res) => {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ success: false, message: "Invalid section ID." });
    const secRow = db
      .prepare(`SELECT id, course_id, year_level, section_name FROM course_sections WHERE id = ?`)
      .get(id) as { id: number; course_id: number; year_level: string; section_name: string } | undefined;
    if (!secRow) return res.status(404).json({ success: false, message: "Section not found." });

    const linked = db
      .prepare(
        `SELECT COUNT(*) AS total
         FROM class_enrollments
         WHERE course_id = ?
           AND LOWER(TRIM(COALESCE(section, ''))) = LOWER(TRIM(?))`
      )
      .get(secRow.course_id, secRow.section_name) as { total: number };

    if (Number(linked.total) > 0) {
      return res.status(409).json({
        success: false,
        message: "This section has student enrollments. Set it inactive instead.",
      });
    }

    db.prepare(`DELETE FROM course_sections WHERE id = ?`).run(id);
    return res.json({ success: true, message: "Section deleted." });
  } catch (error) {
    console.error("[academic] Delete section error:", error);
    return res.status(500).json({ success: false, message: "Unable to delete section." });
  }
});

app.post("/api/academic/departments", authenticateJWT, requireRole("admin"), (req, res) => {
  try {
    const code = String(req.body?.code ?? "").trim().toUpperCase();
    const name = String(req.body?.name ?? "").trim();
    const description = String(req.body?.description ?? "").trim();
    const status = normalizeActiveStatus(req.body?.status, "Active");

    if (!code || !name) {
      return res.status(400).json({ success: false, message: "Department code and name are required." });
    }

    const duplicate = db.prepare(`SELECT id FROM departments WHERE UPPER(code) = ? LIMIT 1`).get(code);
    if (duplicate) {
      return res.status(409).json({ success: false, message: "A department with that code already exists." });
    }

    const info = db
      .prepare(`INSERT INTO departments (code, name, description, status) VALUES (?, ?, ?, ?)`)
      .run(code, name, description, status);
    const department = db.prepare(`SELECT * FROM departments WHERE id = ?`).get(Number(info.lastInsertRowid));
    return res.status(201).json({ success: true, department });
  } catch (error) {
    console.error("[academic] Create department error:", error);
    return res.status(500).json({ success: false, message: "Unable to create department." });
  }
});

app.put("/api/academic/departments/:id", authenticateJWT, requireRole("admin"), (req, res) => {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ success: false, message: "Invalid department ID." });
    const existing = db.prepare(`SELECT * FROM departments WHERE id = ?`).get(id) as
      | { code: string; name: string; description: string; status: string }
      | undefined;
    if (!existing) return res.status(404).json({ success: false, message: "Department not found." });

    const code = String(req.body?.code ?? existing.code).trim().toUpperCase();
    const name = String(req.body?.name ?? existing.name).trim();
    const description = String(req.body?.description ?? existing.description ?? "").trim();
    const status = normalizeActiveStatus(req.body?.status ?? existing.status, "Active");
    if (!code || !name) {
      return res.status(400).json({ success: false, message: "Department code and name are required." });
    }

    const duplicate = db
      .prepare(`SELECT id FROM departments WHERE UPPER(code) = ? AND id != ? LIMIT 1`)
      .get(code, id);
    if (duplicate) {
      return res.status(409).json({ success: false, message: "Another department already uses that code." });
    }

    db.prepare(
      `UPDATE departments SET code = ?, name = ?, description = ?, status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`
    ).run(code, name, description, status, id);
    const department = db.prepare(`SELECT * FROM departments WHERE id = ?`).get(id);
    return res.json({ success: true, department });
  } catch (error) {
    console.error("[academic] Update department error:", error);
    return res.status(500).json({ success: false, message: "Unable to update department." });
  }
});

app.delete("/api/academic/departments/:id", authenticateJWT, requireRole("admin"), (req, res) => {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ success: false, message: "Invalid department ID." });

    const linkedCourses = db.prepare(`SELECT COUNT(*) AS cnt FROM courses WHERE department_id = ?`).get(id) as {
      cnt: number;
    };
    if (linkedCourses.cnt > 0) {
      return res.status(409).json({ success: false, message: "Cannot delete department while courses are assigned to it." });
    }

    const result = db.prepare(`DELETE FROM departments WHERE id = ?`).run(id);
    if (!result.changes) return res.status(404).json({ success: false, message: "Department not found." });
    return res.json({ success: true, message: "Department deleted." });
  } catch (error) {
    console.error("[academic] Delete department error:", error);
    return res.status(500).json({ success: false, message: "Unable to delete department." });
  }
});

app.post("/api/academic/courses", authenticateJWT, requireRole("admin"), (req, res) => {
  try {
    const code = String(req.body?.code ?? "").trim().toUpperCase();
    const name = String(req.body?.name ?? "").trim();
    const departmentId =
      req.body?.department_id == null || req.body.department_id === ""
        ? null
        : parsePositiveId(req.body.department_id);
    const description = String(req.body?.description ?? "").trim();
    const status = normalizeActiveStatus(req.body?.status, "Active");

    if (!code || !name || !departmentId) {
      return res.status(400).json({ success: false, message: "Course code, name, and department are required." });
    }

    const dept = db.prepare(`SELECT id FROM departments WHERE id = ?`).get(departmentId);
    if (!dept) return res.status(400).json({ success: false, message: "Selected department not found." });

    const duplicate = db.prepare(`SELECT id FROM courses WHERE UPPER(code) = ? LIMIT 1`).get(code);
    if (duplicate) return res.status(409).json({ success: false, message: "A course with that code already exists." });

    const info = db
      .prepare(`INSERT INTO courses (code, name, department_id, description, status) VALUES (?, ?, ?, ?, ?)`)
      .run(code, name, departmentId, description, status);
    const course = db.prepare(`SELECT * FROM courses WHERE id = ?`).get(Number(info.lastInsertRowid));
    return res.status(201).json({ success: true, course });
  } catch (error) {
    console.error("[academic] Create course error:", error);
    return res.status(500).json({ success: false, message: "Unable to create course." });
  }
});

app.put("/api/academic/courses/:id", authenticateJWT, requireRole("admin"), (req, res) => {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ success: false, message: "Invalid course ID." });
    const existing = db.prepare(`SELECT * FROM courses WHERE id = ?`).get(id) as
      | { code: string; name: string; department_id: number; description: string; status: string }
      | undefined;
    if (!existing) return res.status(404).json({ success: false, message: "Course not found." });

    const code = String(req.body?.code ?? existing.code).trim().toUpperCase();
    const name = String(req.body?.name ?? existing.name).trim();
    const departmentId =
      req.body?.department_id !== undefined
        ? parsePositiveId(req.body.department_id)
        : existing.department_id;
    const description = String(req.body?.description ?? existing.description ?? "").trim();
    const status = normalizeActiveStatus(req.body?.status ?? existing.status, "Active");

    if (!code || !name || !departmentId) {
      return res.status(400).json({ success: false, message: "Course code, name, and department are required." });
    }

    const dept = db.prepare(`SELECT id FROM departments WHERE id = ?`).get(departmentId);
    if (!dept) return res.status(400).json({ success: false, message: "Selected department not found." });

    const duplicate = db.prepare(`SELECT id FROM courses WHERE UPPER(code) = ? AND id != ? LIMIT 1`).get(code, id);
    if (duplicate) return res.status(409).json({ success: false, message: "Another course already uses that code." });

    db.prepare(
      `UPDATE courses SET code = ?, name = ?, department_id = ?, description = ?, status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`
    ).run(code, name, departmentId, description, status, id);
    const course = db.prepare(`SELECT * FROM courses WHERE id = ?`).get(id);
    return res.json({ success: true, course });
  } catch (error) {
    console.error("[academic] Update course error:", error);
    return res.status(500).json({ success: false, message: "Unable to update course." });
  }
});

app.delete("/api/academic/courses/:id", authenticateJWT, requireRole("admin"), (req, res) => {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ success: false, message: "Invalid course ID." });

    const linkedSubjects = db.prepare(`SELECT COUNT(*) AS cnt FROM subjects WHERE course_id = ?`).get(id) as { cnt: number };
    const linkedEnrollments = db.prepare(`SELECT COUNT(*) AS cnt FROM class_enrollments WHERE course_id = ?`).get(id) as {
      cnt: number;
    };

    if (linkedSubjects.cnt > 0 || linkedEnrollments.cnt > 0) {
      return res.status(409).json({
        success: false,
        message: "Cannot delete course while subjects or student enrollments depend on it.",
      });
    }

    const result = db.prepare(`DELETE FROM courses WHERE id = ?`).run(id);
    if (!result.changes) return res.status(404).json({ success: false, message: "Course not found." });
    return res.json({ success: true, message: "Course deleted." });
  } catch (error) {
    console.error("[academic] Delete course error:", error);
    return res.status(500).json({ success: false, message: "Unable to delete course." });
  }
});

app.post("/api/academic/subjects", authenticateJWT, requireRole("admin"), (req, res) => {
  try {
    const code = String(req.body?.code ?? "").trim();
    const name = String(req.body?.name ?? "").trim();
    const description = String(req.body?.description ?? "").trim();
    const courseId =
      req.body?.course_id == null || req.body.course_id === ""
        ? null
        : parsePositiveId(req.body.course_id);

    if (!name) return res.status(400).json({ success: false, message: "Subject name is required." });

    let departmentName: string | null = null;
    if (courseId) {
      const courseRow = db
        .prepare(
          `SELECT c.id, d.name AS dept_name
           FROM courses c LEFT JOIN departments d ON d.id = c.department_id WHERE c.id = ?`
        )
        .get(courseId) as { id: number; dept_name: string | null } | undefined;
      if (!courseRow) return res.status(400).json({ success: false, message: "Selected course not found." });
      departmentName = courseRow.dept_name;
    }

    const info = db
      .prepare(`INSERT INTO subjects (code, name, course_id, department, description) VALUES (?, ?, ?, ?, ?)`)
      .run(code || null, name, courseId, departmentName, description);
    const subject = db.prepare(`SELECT * FROM subjects WHERE id = ?`).get(Number(info.lastInsertRowid));
    return res.status(201).json({ success: true, subject });
  } catch (error) {
    console.error("[academic] Create subject error:", error);
    return res.status(500).json({ success: false, message: "Unable to create subject." });
  }
});

app.put("/api/academic/subjects/:id", authenticateJWT, requireRole("admin"), (req, res) => {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ success: false, message: "Invalid subject ID." });
    const existing = db.prepare(`SELECT * FROM subjects WHERE id = ?`).get(id) as
      | { code: string | null; name: string; course_id: number | null; department: string | null; description: string }
      | undefined;
    if (!existing) return res.status(404).json({ success: false, message: "Subject not found." });

    const code = req.body?.code !== undefined ? String(req.body.code).trim() || null : existing.code;
    const name = String(req.body?.name ?? existing.name).trim();
    const description = String(req.body?.description ?? existing.description ?? "").trim();
    const courseId =
      req.body?.course_id !== undefined
        ? req.body.course_id
          ? parsePositiveId(req.body.course_id)
          : null
        : existing.course_id;

    if (!name) return res.status(400).json({ success: false, message: "Subject name is required." });

    let departmentName = existing.department;
    if (courseId) {
      const courseRow = db
        .prepare(
          `SELECT c.id, d.name AS dept_name
           FROM courses c LEFT JOIN departments d ON d.id = c.department_id WHERE c.id = ?`
        )
        .get(courseId) as { id: number; dept_name: string | null } | undefined;
      if (!courseRow) return res.status(400).json({ success: false, message: "Selected course not found." });
      departmentName = courseRow.dept_name ?? departmentName;
    }

    db.prepare(
      `UPDATE subjects SET code = ?, name = ?, course_id = ?, department = ?, description = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`
    ).run(code, name, courseId, departmentName, description, id);
    const subject = db.prepare(`SELECT * FROM subjects WHERE id = ?`).get(id);
    return res.json({ success: true, subject });
  } catch (error) {
    console.error("[academic] Update subject error:", error);
    return res.status(500).json({ success: false, message: "Unable to update subject." });
  }
});

app.delete("/api/academic/subjects/:id", authenticateJWT, requireRole("admin"), (req, res) => {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ success: false, message: "Invalid subject ID." });

    const linkedAssignments = db
      .prepare(`SELECT COUNT(*) AS cnt FROM professor_assignments WHERE subject_id = ? AND status = 'Active'`)
      .get(id) as { cnt: number };
    if (linkedAssignments.cnt > 0) {
      return res.status(409).json({
        success: false,
        message: "Cannot delete subject while active professor assignments depend on it.",
      });
    }

    const linkedAssessments = db
      .prepare(`SELECT COUNT(*) AS cnt FROM assessments WHERE subject_id = ?`)
      .get(id) as { cnt: number };
    if (linkedAssessments.cnt > 0) {
      return res.status(409).json({
        success: false,
        message: "Cannot delete subject while assessments depend on it.",
      });
    }

    const result = db.prepare(`DELETE FROM subjects WHERE id = ?`).run(id);
    if (!result.changes) return res.status(404).json({ success: false, message: "Subject not found." });
    return res.json({ success: true, message: "Subject deleted." });
  } catch (error) {
    console.error("[academic] Delete subject error:", error);
    return res.status(500).json({ success: false, message: "Unable to delete subject." });
  }
});

app.post("/api/academic/assignments", authenticateJWT, requireRole("admin"), (req, res) => {
  try {
    const out = saveAssignment(req.body ?? {}, null);
    if (!out.ok) return res.status(out.code).json({ success: false, message: out.message });
    return res.status(201).json({
      success: true,
      message: "Professor assignment created successfully.",
      assignment: out.value.assignment,
    });
  } catch (error) {
    console.error("[academic] Create assignment error:", error);
    return res.status(500).json({ success: false, message: "Unable to create professor assignment." });
  }
});

app.put("/api/academic/assignments/:id", authenticateJWT, requireRole("admin"), (req, res) => {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ success: false, message: "Invalid assignment ID." });
    const out = saveAssignment(req.body ?? {}, id);
    if (!out.ok) return res.status(out.code).json({ success: false, message: out.message });
    return res.json({
      success: true,
      message: "Professor assignment updated successfully.",
      assignment: out.value.assignment,
    });
  } catch (error) {
    console.error("[academic] Update assignment error:", error);
    return res.status(500).json({ success: false, message: "Unable to update professor assignment." });
  }
});

app.delete("/api/academic/assignments/:id", authenticateJWT, requireRole("admin"), (req, res) => {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ success: false, message: "Invalid assignment ID." });
    const out = removeAssignment(id);
    if (!out.ok) return res.status(out.code).json({ success: false, message: out.message });
    return res.json({ success: true, message: "Assignment removed.", id });
  } catch (error) {
    console.error("[academic] Delete assignment error:", error);
    return res.status(500).json({ success: false, message: "Unable to delete professor assignment." });
  }
});

app.get("/api/student/:studentId/professors", authenticateJWT, (req: AuthRequest, res: Response) => {
  try {
    const studentId = parsePositiveId(req.params.studentId);
    if (!studentId) return res.status(400).json({ success: false, message: "Invalid student ID." });
    if (req.user!.role === "student" && req.user!.id !== studentId) {
      return sendForbidden(req, res, "You can only view your own assigned professors.");
    }

    const params: unknown[] = [studentId];
    let termClause = "";
    if (req.query.academic_year) {
      termClause += " AND pa.academic_year = ?";
      params.push(String(req.query.academic_year));
    }
    if (req.query.semester) {
      termClause += " AND pa.semester = ?";
      params.push(String(req.query.semester));
    }

    const assignments = db
      .prepare(
        `SELECT DISTINCT
           pa.id AS assignment_id,
           pa.course_id,
           c.code AS course_code,
           c.name AS course_name,
           pa.section,
           pa.academic_year,
           pa.semester,
           pa.subject_id,
           s.code AS subject_code,
           s.name AS subject_name,
           pa.professor_id,
           p.name AS professor_name,
           p.email AS professor_email,
           p.department AS professor_department,
           se.year_level,
           se.status AS enrollment_status
         FROM class_enrollments se
         INNER JOIN professor_assignments pa
           ON (
             (se.offering_id IS NOT NULL AND pa.id = se.offering_id)
             OR (se.subject_id IS NOT NULL AND pa.subject_id = se.subject_id)
           )
         LEFT JOIN courses c ON c.id = pa.course_id
         LEFT JOIN subjects s ON s.id = pa.subject_id
         LEFT JOIN users p ON p.id = pa.professor_id
         WHERE se.student_id = ?
           AND LOWER(se.status) = 'enrolled'
           AND LOWER(pa.status) = 'active'
           ${termClause}
         ORDER BY c.code, pa.section, s.name`
      )
      .all(...params);

    return res.json({ success: true, assignments });
  } catch (error) {
    console.error("[academic] Student professors error:", error);
    return res.status(500).json({ success: false, message: "Failed to load assigned professors." });
  }
});

// =====================================================
// MATERIALS, LAB, LEGACY QUESTIONS, ANNOUNCEMENTS
// =====================================================

app.post("/api/lab/run", authenticateJWT, (req: AuthRequest, res: Response) => {
  try {
    const code = String(req.body?.code ?? "");
    if (!code.trim()) {
      return res.status(400).json({
        success: false,
        message: "Python code is required.",
        error: "Python code is required.",
      });
    }

    const exerciseId = parsePositiveId(req.body?.exercise_id);
    let expectedOutput: string | null = null;
    if (exerciseId) {
      const ex = db
        .prepare(`SELECT expected FROM exercises WHERE id = ? LIMIT 1`)
        .get(exerciseId) as { expected?: string } | undefined;
      if (ex?.expected && ex.expected.trim()) {
        expectedOutput = ex.expected.trim();
      }
    }

    const execResult = runPythonSnippet(code);
    const passed =
      expectedOutput !== null ? execResult.output.trim() === expectedOutput : execResult.passed;

    return res.json({
      success: true,
      output: execResult.output,
      passed,
      exitCode: execResult.exitCode,
      expected: expectedOutput,
    });
  } catch (error: any) {
    console.error("[lab] Run error:", error);
    return res.status(500).json({
      success: false,
      passed: false,
      error: error?.message || "Unable to run Python code.",
    });
  }
});

app.post("/api/materials", authenticateJWT, requireRole("professor", "admin"), (req, res) => {
  try {
    const id = insertMaterialRecord(req.body ?? {});
    const material = db.prepare(`SELECT * FROM materials WHERE id = ?`).get(id);
    return res.status(201).json({ success: true, message: "Learning material saved.", id, material });
  } catch (err: any) {
    console.error("[materials] Create error:", err);
    return res.status(400).json({ success: false, message: err?.message || "Failed to save learning material." });
  }
});

app.put("/api/materials/:id", authenticateJWT, requireRole("professor", "admin"), (req: AuthRequest, res) => {
  try {
    const out = updateMaterialRecord(req.params.id, req.body ?? {});
    if (!out.ok) {
      return out.code === 403
        ? sendForbidden(req, res, out.message)
        : res.status(out.code).json({ success: false, message: out.message });
    }
    return res.json({ success: true, message: "Learning material updated.", id: out.value.id, material: out.value.material });
  } catch (err: any) {
    console.error("[materials] Update error:", err);
    return res.status(400).json({ success: false, message: err?.message || "Failed to update learning material." });
  }
});

app.delete("/api/materials/:id", authenticateJWT, requireRole("professor", "admin"), (req, res) => {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ success: false, message: "Invalid material ID." });
    const info = db.prepare("DELETE FROM materials WHERE id = ?").run(id);
    if (!info.changes) return res.status(404).json({ success: false, message: "Material not found." });
    return res.json({ success: true, message: "Material deleted.", id });
  } catch (err: any) {
    console.error("[materials] Delete error:", err);
    return res.status(500).json({ success: false, message: err?.message || "Failed to delete material." });
  }
});

app.delete("/api/questions/:id", authenticateJWT, requireRole("professor", "admin"), (req, res) => {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ success: false, message: "Invalid question ID." });

    const info = db.prepare("DELETE FROM questions WHERE id = ?").run(id);
    if (!info.changes) return res.status(404).json({ success: false, message: "Question not found." });

    return res.json({ success: true, message: "Question deleted successfully.", id, deleted: true });
  } catch (error: any) {
    console.error("[questions] Delete error:", error);
    return res.status(500).json({ success: false, message: error?.message || "Unable to delete question." });
  }
});

app.post("/api/announcements", authenticateJWT, requireRole("professor", "admin"), (req: AuthRequest, res) => {
  try {
    const id = insertAnnouncementRecord(req.body ?? {}, req.user!.name);
    const announcement = db.prepare(`SELECT * FROM announcements WHERE id = ?`).get(id);
    return res.status(201).json({ success: true, message: "Announcement published.", id, announcement });
  } catch (err: any) {
    console.error("[announcements] Create error:", err);
    return res.status(400).json({ success: false, message: err?.message || "Failed to publish announcement." });
  }
});

app.put("/api/announcements/:id", authenticateJWT, requireRole("professor", "admin"), (req: AuthRequest, res) => {
  try {
    const out = updateAnnouncementRecord(req.params.id, req.body ?? {});
    if (!out.ok) {
      return out.code === 403
        ? sendForbidden(req, res, out.message)
        : res.status(out.code).json({ success: false, message: out.message });
    }
    return res.json({ success: true, message: "Announcement updated.", id: out.value.id, announcement: out.value.announcement });
  } catch (err: any) {
    console.error("[announcements] Update error:", err);
    return res.status(500).json({ success: false, message: err?.message || "Failed to update announcement." });
  }
});

app.delete("/api/announcements/:id", authenticateJWT, requireRole("professor", "admin"), (req, res) => {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ success: false, message: "Invalid announcement ID." });
    const info = db.prepare("DELETE FROM announcements WHERE id = ?").run(id);
    if (!info.changes) return res.status(404).json({ success: false, message: "Announcement not found." });
    return res.json({ success: true, message: "Announcement deleted.", id });
  } catch (err: any) {
    console.error("[announcements] Delete error:", err);
    return res.status(500).json({ success: false, message: err?.message || "Failed to delete announcement." });
  }
});

// =====================================================
// ASSESSMENT & QUIZ MANAGEMENT ROUTES
// Business rules live in server/db.ts; routes only authenticate, authorize and respond.
// =====================================================

function respondService<T>(
  req: AuthRequest,
  res: Response,
  out: Outcome<T>,
  okStatus = 200
) {
  if (!out.ok) {
    return out.code === 403
      ? sendForbidden(req, res, out.message)
      : res.status(out.code).json({ success: false, message: out.message });
  }
  return res.status(okStatus).json({ success: true, ...(out.value as object) });
}

const idParam = (req: Request) => parsePositiveId(req.params.id);
const badId = (res: Response, what: string) =>
  res.status(400).json({ success: false, message: `Invalid ${what} ID.` });

// ---- Student lab submission (Python exercises) ----------------------
app.post("/api/submissions", authenticateJWT, requireRole("student"), (req: AuthRequest, res: Response) => {
  try {
    const exerciseId = parsePositiveId(req.body?.exercise_id);
    const code = String(req.body?.code ?? "");
    if (!exerciseId) {
      return res.status(400).json({ success: false, message: "Valid exercise is required." });
    }
    if (!code.trim()) {
      return res.status(400).json({ success: false, message: "Python code is required." });
    }

    const exCols = getTableColumns("exercises");
    const hasAssessmentId = exCols.has("assessment_id");
    const hasExpected = exCols.has("expected");

    const exercise = db
      .prepare(
        `SELECT id, title, subject_id${hasAssessmentId ? ", assessment_id" : ""}${hasExpected ? ", expected" : ""}
         FROM exercises WHERE id = ?`
      )
      .get(exerciseId) as any;

    if (!exercise) {
      return res.status(404).json({ success: false, message: "Exercise not found." });
    }

    const userCols = getTableColumns("users");
    const student = userCols.has("roll")
      ? (db.prepare(`SELECT roll FROM users WHERE id = ?`).get(req.user!.id) as any)
      : undefined;

    const now = new Date().toISOString();
    const output = String(req.body?.output ?? "");
    const status = String(req.body?.status ?? "Submitted").trim() || "Submitted";

    const subCols = getTableColumns("submissions");
    const fields: string[] = [];
    const values: unknown[] = [];

    const addField = (col: string, val: unknown) => {
      if (subCols.has(col)) {
        fields.push(col);
        values.push(val);
      }
    };

    addField("student_id", req.user!.id);
    addField("exercise_id", exerciseId);
    addField("assessment_id", exercise.assessment_id ?? null);
    addField("answer", output);
    addField("code", code);
    addField("output", output);
    addField("status", status);
    addField("submitted_at", now);
    addField("roll", student?.roll ?? req.user?.roll ?? null);
    addField("date", now.slice(0, 10));
    addField("exercise_title", exercise.title);
    addField("subject_id", exercise.subject_id ?? null);
    addField("created_at", now);

    if (fields.length === 0) {
      return res.status(500).json({ success: false, message: "Submissions table not found." });
    }

    const info = db
      .prepare(
        `INSERT INTO submissions (${fields.join(", ")})
         VALUES (${fields.map(() => "?").join(", ")})`
      )
      .run(...values);

    return res.status(201).json({
      success: true,
      message: "Exercise submitted.",
      id: Number(info.lastInsertRowid),
    });
  } catch (error) {
    console.error("[submissions] Create error:", error);
    return res.status(500).json({ success: false, message: "Unable to submit exercise." });
  }
});
app.get(
  "/api/assessments/:id/questions",
  authenticateJWT,
  (req: AuthRequest, res: Response) => {
    try {
      const assessmentId = parsePositiveId(req.params.id);
      if (!assessmentId) {
        return res.status(400).json({
          success: false,
          message: "Invalid assessment ID.",
        });
      }

      const assessment = db
        .prepare(`SELECT * FROM assessments WHERE id = ? LIMIT 1`)
        .get(assessmentId) as Record<string, unknown> | undefined;

      if (!assessment) {
        return res.status(404).json({
          success: false,
          message: "Assessment not found.",
        });
      }

      const aqCols = getTableColumns("assessment_questions");
      const qCols = getTableColumns("questions");

      const orderCol = aqCols.has("position")
        ? "position"
        : aqCols.has("sort_order")
        ? "sort_order"
        : "id";

      let rows: Array<Record<string, unknown>> = [];

      if (aqCols.size > 0 && aqCols.has("assessment_id")) {
        rows = db
          .prepare(
            `SELECT * FROM assessment_questions
             WHERE assessment_id = ?
             ORDER BY ${orderCol} ASC, id ASC`
          )
          .all(assessmentId) as Array<Record<string, unknown>>;
      }

      if (rows.length === 0 && qCols.size > 0 && qCols.has("assessment_id")) {
        rows = db
          .prepare(
            `SELECT * FROM questions
             WHERE assessment_id = ?
             ORDER BY id ASC`
          )
          .all(assessmentId) as Array<Record<string, unknown>>;
      }

      const includeAnswers =
        req.user?.role === "professor" || req.user?.role === "admin";

      const questions = rows.map((row, index) => {
        const parsed = parseQuestionRow(row, !includeAnswers);
        return {
          ...parsed,
          id: parsed.id ?? row.question_id ?? row.id ?? index + 1,
          question_id: row.question_id ?? row.id ?? parsed.id,
          assessment_id: assessmentId,
          points: Number(row.points ?? parsed.points ?? 1),
          question_type: String(row.question_type ?? parsed.question_type ?? "mcq"),
        };
      });

      return res.json({
        success: true,
        assessment_id: assessmentId,
        questions,
      });
    } catch (error: any) {
      console.error("[assessments] Get questions error:", error);
      return res.status(500).json({
        success: false,
        message: "Unable to load assessment questions.",
      });
    }
  }
);
// ---- Professor ------------------------------------------------------

app.get("/api/professor/subjects", authenticateJWT, requireRole("professor"), (req: AuthRequest, res) => {
  return res.json({ success: true, subjects: listProfessorSubjects(req.user!.id) });
});

app.post(
  "/api/assessments",
  authenticateJWT,
  requireRole("professor", "admin"),
  (req: AuthRequest, res) => {
    return respondService(req, res, createAssessment(req.user!.id, req.body ?? {}), 201);
  }
);

// Must be registered before "/api/assessments/:id"
app.get("/api/assessments/created", authenticateJWT, requireRole("professor"), (req: AuthRequest, res) => {
  const assessments = db
    .prepare(
      `SELECT a.*, s.name AS subject_name, s.code AS subject_code
       FROM assessments a
       LEFT JOIN subjects s ON s.id = a.subject_id
       WHERE a.professor_id = ?
       ORDER BY a.id DESC`
    )
    .all(req.user!.id);
  return res.json({ success: true, assessments });
});

app.get("/api/assessments/:id", authenticateJWT, requireRole("professor"), (req: AuthRequest, res) => {
  const id = idParam(req);
  if (!id) return badId(res, "assessment");
  return respondService(req, res, getProfessorAssessment(req.user!.id, id));
});

app.put("/api/assessments/:id", authenticateJWT, requireRole("professor"), (req: AuthRequest, res) => {
  const id = idParam(req);
  if (!id) return badId(res, "assessment");
  return respondService(req, res, updateAssessment(req.user!.id, id, req.body ?? {}));
});

app.patch("/api/assessments/:id/status", authenticateJWT, requireRole("professor"), (req: AuthRequest, res) => {
  const id = idParam(req);
  if (!id) return badId(res, "assessment");
  return respondService(req, res, setAssessmentStatus(req.user!.id, id, req.body?.status));
});

app.delete("/api/assessments/:id", authenticateJWT, requireRole("professor"), (req: AuthRequest, res) => {
  const id = idParam(req);
  if (!id) return badId(res, "assessment");
  return respondService(req, res, deleteAssessment(req.user!.id, id));
});

app.get("/api/assessments/:id/submissions", authenticateJWT, requireRole("professor"), (req: AuthRequest, res) => {
  const id = idParam(req);
  if (!id) return badId(res, "assessment");
  return respondService(req, res, listAssessmentSubmissions(req.user!.id, id));
});

app.get("/api/submissions/:id", authenticateJWT, requireRole("professor"), (req: AuthRequest, res) => {
  const id = idParam(req);
  if (!id) return badId(res, "submission");
  return respondService(req, res, getSubmissionForProfessor(req.user!.id, id));
});

app.put("/api/submissions/:id/grade", authenticateJWT, requireRole("professor"), (req: AuthRequest, res) => {
  const id = idParam(req);
  if (!id) return badId(res, "submission");
  return respondService(req, res, gradeSubmission(req.user!.id, id, req.body ?? {}));
});

// ---- Student --------------------------------------------------------

app.get("/api/student/assessments", authenticateJWT, requireRole("student"), (req: AuthRequest, res) => {
  return res.json({ success: true, assessments: listStudentAssessments(req.user!.id) });
});

app.get("/api/student/assessments/:id", authenticateJWT, requireRole("student"), (req: AuthRequest, res) => {
  const id = idParam(req);
  if (!id) return badId(res, "assessment");
  return respondService(req, res, getStudentAssessment(req.user!.id, id));
});

app.post("/api/student/assessments/:id/start", authenticateJWT, requireRole("student"), (req: AuthRequest, res) => {
  const id = idParam(req);
  if (!id) return badId(res, "assessment");
  return respondService(req, res, startAssessmentAttempt(req.user!.id, id), 201);
});

app.put("/api/student/submissions/:id/answers", authenticateJWT, requireRole("student"), (req: AuthRequest, res) => {
  const id = idParam(req);
  if (!id) return badId(res, "submission");
  return respondService(req, res, saveAttemptAnswers(req.user!.id, id, req.body?.answers ?? {}));
});

app.post("/api/student/submissions/:id/submit", authenticateJWT, requireRole("student"), (req: AuthRequest, res) => {
  const id = idParam(req);
  if (!id) return badId(res, "submission");
  return respondService(req, res, submitAttempt(req.user!.id, id, req.body?.answers));
});

app.get("/api/student/submissions", authenticateJWT, requireRole("student"), (req: AuthRequest, res) => {
  return res.json({ success: true, submissions: listStudentSubmissions(req.user!.id) });
});

app.get("/api/student/grades", authenticateJWT, requireRole("student"), (req: AuthRequest, res) => {
  return res.json({ success: true, ...listStudentGrades(req.user!.id) });
});

// =====================================================
// ADMIN ROUTES
// =====================================================

app.get("/api/admin/dashboard", authenticateJWT, requireRole("admin"), (_req, res) => {
  try {
    const users = db
      .prepare(
        `SELECT id, username, name, role, roll, LOWER(COALESCE(status, 'APPROVED')) AS status,
                email, department, course, year_level, section, created_at
         FROM users ORDER BY id DESC`
      )
      .all();
    const subjects = db.prepare(`SELECT * FROM subjects ORDER BY name`).all();
    const announcements = db
      .prepare(
        `SELECT id, title, body,
                COALESCE(message, body) AS message,
                COALESCE(content, body) AS content,
                event_date, event_time, scheduled_at,
                author, author AS professorName, category, date
         FROM announcements ORDER BY id DESC`
      )
      .all();
    const questions = (
      db.prepare(`SELECT * FROM questions ORDER BY id DESC`).all() as Array<Record<string, unknown>>
    ).map((q) => parseQuestionRow(q, false));
    const exercises = db.prepare(`SELECT * FROM exercises ORDER BY id DESC`).all();
    const results = db.prepare(`SELECT *, roll AS roll_number FROM results ORDER BY date DESC`).all();

    const statistics = db
      .prepare(
        `SELECT
          COUNT(*) AS total,
          SUM(CASE WHEN role = 'admin' THEN 1 ELSE 0 END) AS admins,
          SUM(CASE WHEN role = 'student' THEN 1 ELSE 0 END) AS students,
          SUM(CASE WHEN role = 'professor' THEN 1 ELSE 0 END) AS professors
         FROM users`
      )
      .get();

    res.json({ success: true, statistics, users, subjects, announcements, questions, exercises, results });
  } catch (error) {
    console.error("[admin] Dashboard error:", error);
    res.status(500).json({ success: false, message: "Unable to load admin dashboard." });
  }
});

app.post("/api/admin/users", authenticateJWT, requireRole("admin"), async (req, res) => {
  try {
    const { username, password, name, role, roll, roll_number, email, department, course, year_level, section, status } =
      req.body ?? {};
    const cleanUsername = String(username ?? "").trim().toLowerCase();
    const cleanName = String(name ?? "").trim();
    const cleanPassword = String(password ?? "");
    const selectedRole = normalizeRole(role);
    const rawRoll = roll ?? roll_number;
    const cleanRoll = rawRoll ? String(rawRoll).trim() : null;
    const cleanStatus = normalizeAccountStatusDB(status, "APPROVED");

    if (!cleanUsername || !cleanName || !cleanPassword || !selectedRole) {
      return res.status(400).json({ success: false, message: "Complete all required fields." });
    }
    if (cleanPassword.length < 8) {
      return res.status(400).json({ success: false, message: "Password must contain at least 8 characters." });
    }

    const existing = db
      .prepare(
        `SELECT id FROM users
         WHERE LOWER(username) = LOWER(?)
            OR (? IS NOT NULL AND roll IS NOT NULL AND LOWER(roll) = LOWER(?))
         LIMIT 1`
      )
      .get(cleanUsername, cleanRoll, cleanRoll);
    if (existing) {
      return res.status(409).json({ success: false, message: "Username or student number already exists." });
    }

    const passwordHash = await bcrypt.hash(cleanPassword, 12);
    const result = db
      .prepare(
        `INSERT INTO users (username, password_hash, role, name, roll, status, email, department, course, year_level, section)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        cleanUsername,
        passwordHash,
        selectedRole,
        cleanName,
        cleanRoll,
        cleanStatus,
        email ? String(email).trim() : null,
        department ? String(department).trim() : null,
        course ? String(course).trim() : null,
        year_level ? String(year_level).trim() : null,
        section ? String(section).trim() : null
      );

    const createdId = Number(result.lastInsertRowid);
    if (selectedRole === "student" && cleanStatus === "APPROVED") {
      ensureClassEnrollment(
        {
          id: createdId,
          role: selectedRole,
          course: course ? String(course).trim() : null,
          year_level: year_level ? String(year_level).trim() : null,
          section: section ? String(section).trim() : null,
        },
        req.body ?? {}
      );
    }

    const user = db
      .prepare(
        `SELECT id, username, name, role, roll, roll AS roll_number,
                LOWER(COALESCE(status, 'APPROVED')) AS status,
                email, department, course, year_level, section, created_at
         FROM users WHERE id = ?`
      )
      .get(createdId);

    res.status(201).json({ success: true, message: "User account created.", id: createdId, user });
  } catch (error) {
    console.error("[admin] Create user error:", error);
    res.status(500).json({ success: false, message: "Unable to create user account." });
  }
});

app.put("/api/admin/users/:id", authenticateJWT, requireRole("admin"), async (req, res) => {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ success: false, message: "Invalid user ID." });

    const existing = db.prepare(`SELECT * FROM users WHERE id = ?`).get(id) as UserRow | undefined;
    if (!existing) return res.status(404).json({ success: false, message: "User not found." });

    const cleanName = String(req.body?.name ?? existing.name).trim();
    const cleanUsername = String(req.body?.username ?? existing.username).trim().toLowerCase();
    const selectedRole = normalizeRole(req.body?.role ?? existing.role) ?? existing.role;
    const rawRoll = req.body?.roll !== undefined ? req.body.roll : req.body?.roll_number;
    const cleanRoll = rawRoll !== undefined ? (rawRoll ? String(rawRoll).trim() : null) : existing.roll;
    const cleanStatus =
      req.body?.status !== undefined
        ? normalizeAccountStatusDB(req.body.status, normalizeAccountStatusDB(existing.status, "APPROVED"))
        : normalizeAccountStatusDB(existing.status, "APPROVED");

    if (!cleanName || !cleanUsername) {
      return res.status(400).json({ success: false, message: "Name and username are required." });
    }

    if (req.body?.password !== undefined && String(req.body.password) !== "") {
      if (String(req.body.password).length < 8) {
        return res.status(400).json({ success: false, message: "Password must contain at least 8 characters." });
      }
      const passwordHash = await bcrypt.hash(String(req.body.password), 12);
      db.prepare(
        `UPDATE users SET username = ?, name = ?, role = ?, roll = ?, status = ?, password_hash = ? WHERE id = ?`
      ).run(cleanUsername, cleanName, selectedRole, cleanRoll, cleanStatus, passwordHash, id);
    } else {
      db.prepare(
        `UPDATE users SET username = ?, name = ?, role = ?, roll = ?, status = ? WHERE id = ?`
      ).run(cleanUsername, cleanName, selectedRole, cleanRoll, cleanStatus, id);
    }

    const updatedRow = db.prepare(`SELECT * FROM users WHERE id = ?`).get(id) as unknown as UserRow | undefined;
    if (updatedRow && selectedRole === "student" && cleanStatus === "APPROVED") {
      ensureClassEnrollment(updatedRow, req.body ?? {});
    }

    const updated = db
      .prepare(
        `SELECT id, username, name, role, roll, roll AS roll_number,
                LOWER(COALESCE(status, 'APPROVED')) AS status, created_at
         FROM users WHERE id = ?`
      )
      .get(id);

    return res.json({ success: true, message: "User updated.", user: updated });
  } catch (error) {
    console.error("[admin] Update user error:", error);
    return res.status(500).json({ success: false, message: "Unable to update user." });
  }
});

app.patch("/api/admin/users/:id/status", authenticateJWT, requireRole("admin"), (req: AuthRequest, res: Response) => {
  try {
    const userId = parsePositiveId(req.params.id);
    const status = String(req.body?.status ?? "").trim().toUpperCase();

    if (!userId) return res.status(400).json({ success: false, message: "Invalid user ID." });
    if (!["APPROVED", "REJECTED", "PENDING"].includes(status)) {
      return res.status(400).json({ success: false, message: "Status must be APPROVED, REJECTED, or PENDING." });
    }

    const user = db.prepare(`SELECT * FROM users WHERE id = ?`).get(userId) as UserRow | undefined;
    if (!user) return res.status(404).json({ success: false, message: "User not found." });

    let enrolledCount = 0;
    const tx = db.transaction(() => {
      db.prepare(`UPDATE users SET status = ? WHERE id = ?`).run(status, userId);
      if (status === "APPROVED" && normalizeRole(user.role) === "student") {
        enrolledCount = ensureClassEnrollment(user, {
          ...(req.body ?? {}),
          enrolled_by: req.user!.id,
        }).length;
      }
    });
    tx();

    return res.json({
      success: true,
      message: `Account ${status.toLowerCase()} successfully.`,
      status: status.toLowerCase(),
      enrolled_count: enrolledCount,
    });
  } catch (error) {
    console.error("[admin] Account status update error:", error);
    return res.status(500).json({ success: false, message: "Failed to update account status." });
  }
});

app.delete("/api/admin/users/:id", authenticateJWT, requireRole("admin"), (req: AuthRequest, res: Response) => {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ success: false, message: "Invalid user ID." });

    deleteUserSafely(id, req.user!.id);
    return res.json({ success: true, message: "User account deleted.", id });
  } catch (error: any) {
    console.error("[admin] Delete user error:", error);
    const status = String(error?.message).includes("not found") ? 404 : 400;
    return res.status(status).json({
      success: false,
      message: error?.message || "Unable to delete user account.",
    });
  }
});

// =====================================================
// STUDENT & PROFESSOR ROUTES
// =====================================================

app.get("/api/student/dashboard", authenticateJWT, requireRole("student"), (req: AuthRequest, res: Response) => {
  try {
    const identifier = req.user!.roll || req.user!.username;
    const results = db.prepare(`SELECT *, roll AS roll_number FROM results WHERE roll = ? ORDER BY date DESC`).all(identifier);
    const submissions = db.prepare(`SELECT *, roll AS roll_number FROM submissions WHERE roll = ? ORDER BY date DESC`).all(identifier);
    const announcements = db.prepare(`SELECT * FROM announcements ORDER BY id DESC LIMIT 10`).all();
    const events = db.prepare(`SELECT * FROM events ORDER BY date ASC LIMIT 10`).all();

    res.json({ success: true, user: publicUser(req.user!), results, submissions, announcements, events });
  } catch (error) {
    console.error("[student] Dashboard error:", error);
    res.status(500).json({ success: false, message: "Unable to load student dashboard." });
  }
});

app.get("/api/professor/offerings", authenticateJWT, requireRole("professor"), (req: AuthRequest, res: Response) => {
  try {
    const offerings = db
      .prepare(
        `SELECT pa.id,
                pa.professor_id,
                pa.course_id,
                pa.subject_id,
                pa.section,
                pa.academic_year,
                pa.semester,
                COALESCE(c.name, 'BS Computer Engineering') AS course_name,
                COALESCE(c.code, 'BSCpE') AS course_code,
                COALESCE(s.name, 'Assigned Subject') AS subject_title,
                s.name AS subject_name,
                COALESCE(s.code, 'SUBJ') AS subject_code
         FROM professor_assignments pa
         LEFT JOIN courses c ON c.id = pa.course_id
         LEFT JOIN subjects s ON s.id = pa.subject_id
         WHERE pa.professor_id = ?
           AND LOWER(COALESCE(pa.status, 'active')) = 'active'
         ORDER BY pa.academic_year DESC, pa.semester ASC, s.name ASC`
      )
      .all(req.user!.id);

    return res.json({ success: true, offerings });
  } catch (error) {
    console.error("[professor] Offerings load error:", error);
    return res.status(500).json({ success: false, message: "Unable to load assigned offerings." });
  }
});

app.post(
  "/api/professor/offerings/:offeringId/enroll",
  authenticateJWT,
  requireRole("professor"),
  (req: AuthRequest, res: Response) => {
    const out = enrollStudentInOfferingRecord(
      req.user!,
      req.params.offeringId,
      req.body?.student_id ?? req.body?.studentId
    );
    if (!out.ok) {
      return out.code === 403
        ? sendForbidden(req, res, out.message)
        : res.status(out.code).json({ success: false, message: out.message });
    }
    return res.status(201).json({
      success: true,
      message: "Student enrolled into subject.",
      id: out.value.id,
      enrollment: out.value.enrollment,
    });
  }
);

app.delete(
  "/api/professor/offerings/:offeringId/enroll/:studentId",
  authenticateJWT,
  requireRole("professor"),
  (req: AuthRequest, res: Response) => {
    const out = unenrollStudentFromOfferingRecord(
      req.user!,
      req.params.offeringId,
      req.params.studentId
    );
    if (!out.ok) {
      return out.code === 403
        ? sendForbidden(req, res, out.message)
        : res.status(out.code).json({ success: false, message: out.message });
    }
    return res.json({ success: true, message: "Student removed from subject.", id: out.value.id });
  }
);

app.get("/api/professor/dashboard", authenticateJWT, requireRole("professor"), (_req, res) => {
  try {
    const students = db
      .prepare(`SELECT id, username, name, roll, roll AS roll_number FROM users WHERE role = 'student' ORDER BY name`)
      .all();
    const results = db.prepare(`SELECT *, roll AS roll_number FROM results ORDER BY date DESC`).all();
    const subjects = db.prepare(`SELECT * FROM subjects ORDER BY name`).all();
    const submissions = db.prepare(`SELECT *, roll AS roll_number FROM submissions ORDER BY date DESC`).all();

    res.json({ success: true, students, results, subjects, submissions });
  } catch (error) {
    console.error("[professor] Dashboard error:", error);
    res.status(500).json({ success: false, message: "Unable to load professor dashboard." });
  }
});

// =====================================================
// CONSULTATIONS & PLANNER TASKS
// =====================================================

app.get("/api/consultations", authenticateJWT, (req: AuthRequest, res: Response) => {
  try {
    const consultations =
      req.user!.role === "student"
        ? db
            .prepare(
              `SELECT * FROM consultations WHERE student_id = ?
               ORDER BY consultation_date DESC, consultation_time DESC`
            )
            .all(req.user!.id)
        : req.user!.role === "professor"
          ? db
              .prepare(
                `SELECT * FROM consultations WHERE professor_id = ?
                 ORDER BY consultation_date DESC, consultation_time DESC`
              )
              .all(req.user!.id)
          : db
              .prepare(
                `SELECT * FROM consultations
                 ORDER BY consultation_date DESC, consultation_time DESC`
              )
              .all();
    return res.json({ success: true, consultations });
  } catch (error) {
    console.error("[consultations] Fetch error:", error);
    return res.status(500).json({ success: false, message: "Unable to retrieve consultations." });
  }
});

app.post("/api/consultations", authenticateJWT, requireRole("student"), (req: AuthRequest, res: Response) => {
  try {
    const consultationDate = String(req.body?.consultation_date ?? req.body?.date ?? "").trim();
    const consultationTime = String(req.body?.consultation_time ?? req.body?.time ?? "").trim();
    const topic = String(req.body?.topic ?? "").trim();
    const notes = String(req.body?.notes ?? "").trim();

    if (!consultationDate || !consultationTime || !topic) {
      return res.status(400).json({ success: false, message: "Date, time, and consultation topic are required." });
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(consultationDate)) {
      return res.status(400).json({ success: false, message: "Use a valid YYYY-MM-DD date." });
    }

    const student = db
      .prepare(`SELECT id, name, roll FROM users WHERE id = ? AND role = 'student'`)
      .get(req.user!.id) as { id: number; name: string; roll: string | null } | undefined;
    if (!student) return res.status(404).json({ success: false, message: "Student account not found." });

    let professorId: number | null = null;
    let professorName: string | null = req.body?.professor_name ? String(req.body.professor_name).trim() : null;

    if (req.body?.professor_id !== undefined && req.body?.professor_id !== null && req.body?.professor_id !== "") {
      professorId = parsePositiveId(req.body.professor_id);
      if (!professorId) return res.status(400).json({ success: false, message: "Invalid professor selection." });

      const professor = db
        .prepare(`SELECT id, name FROM users WHERE id = ? AND role = 'professor'`)
        .get(professorId) as { id: number; name: string } | undefined;
      if (!professor) return res.status(400).json({ success: false, message: "Selected professor was not found." });
      professorName = professor.name;
    }

    const result = db
      .prepare(
        `INSERT INTO consultations (
          student_id, student_name, student_roll,
          professor_id, professor_name,
          consultation_date, consultation_time, topic, notes, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`
      )
      .run(
        student.id,
        student.name,
        student.roll,
        professorId,
        professorName,
        consultationDate,
        consultationTime,
        topic,
        notes
      );

    const consultation = db
      .prepare(`SELECT * FROM consultations WHERE id = ?`)
      .get(Number(result.lastInsertRowid));
    return res.status(201).json({ success: true, message: "Consultation request submitted.", consultation });
  } catch (error) {
    console.error("[consultations] Create error:", error);
    return res.status(500).json({ success: false, message: "Unable to submit consultation request." });
  }
});

const handleConsultationStatusRoute = (req: AuthRequest, res: Response) => {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ success: false, message: "Invalid consultation ID." });

    const outcome = applyConsultationStatusUpdate(id, req.body?.status, req.user!);
    if (!outcome.ok) {
      return outcome.code === 403
        ? sendForbidden(req, res, outcome.message)
        : res.status(outcome.code).json({ success: false, message: outcome.message });
    }
    return res.json({ success: true, message: "Consultation status updated.", consultation: outcome.value });
  } catch (error) {
    console.error("[consultations] Update error:", error);
    return res.status(500).json({ success: false, message: "Unable to update consultation." });
  }
};

app.patch("/api/consultations/:id/status", authenticateJWT, requireRole("admin", "professor"), handleConsultationStatusRoute);
app.put("/api/consultations/:id", authenticateJWT, requireRole("admin", "professor"), handleConsultationStatusRoute);

app.get("/api/planner/tasks", authenticateJWT, (req: AuthRequest, res: Response) => {
  try {
    const tasks = db
      .prepare(`SELECT * FROM planner_tasks WHERE user_id = ? ORDER BY due_date ASC, id DESC`)
      .all(req.user!.id);
    return res.json({ success: true, tasks });
  } catch (error) {
    console.error("[planner] Fetch error:", error);
    return res.status(500).json({ success: false, message: "Unable to load planner tasks." });
  }
});

app.post("/api/planner/tasks", authenticateJWT, (req: AuthRequest, res: Response) => {
  try {
    const out = createPlannerTaskRecord(req.user!.id, req.body ?? {});
    if (!out.ok) return res.status(out.code).json({ success: false, message: out.message });
    return res.status(201).json({ success: true, message: "Task created.", id: out.value.id, task: out.value.task });
  } catch (error) {
    console.error("[planner] Create error:", error);
    return res.status(500).json({ success: false, message: "Unable to create planner task." });
  }
});

const handlePlannerTaskUpdate = (req: AuthRequest, res: Response) => {
  try {
    const out = updatePlannerTaskRecord(req.user!.id, req.params.id, req.body ?? {});
    if (!out.ok) return res.status(out.code).json({ success: false, message: out.message });
    return res.json({ success: true, message: "Task updated.", id: out.value.id, task: out.value.task });
  } catch (error) {
    console.error("[planner] Update error:", error);
    return res.status(500).json({ success: false, message: "Unable to update planner task." });
  }
};

app.patch("/api/planner/tasks/:id", authenticateJWT, handlePlannerTaskUpdate);
app.put("/api/planner/tasks/:id", authenticateJWT, handlePlannerTaskUpdate);

app.delete("/api/planner/tasks/:id", authenticateJWT, (req: AuthRequest, res: Response) => {
  try {
    const out = deletePlannerTaskRecord(req.user!.id, req.params.id);
    if (!out.ok) return res.status(out.code).json({ success: false, message: out.message });
    return res.json({ success: true, message: "Task deleted.", id: out.value.id });
  } catch (error) {
    console.error("[planner] Delete error:", error);
    return res.status(500).json({ success: false, message: "Unable to delete planner task." });
  }
});

// =====================================================
// BROADCAST NOTIFICATIONS
// =====================================================

const NOTIFICATION_TYPES = [
  "General Announcement",
  "Academic Announcement",
  "Important Notice",
  "System Update",
  "Maintenance Notice",
  "Reminder",
] as const;
const NOTIFICATION_AUDIENCES = ["all", "student", "professor", "admin"] as const;
const NOTIFICATION_STATUSES = ["Draft", "Published", "Archived"] as const;

function pickOption<T extends readonly string[]>(raw: unknown, options: T): T[number] | null {
  const val = String(raw ?? "").trim().toLowerCase();
  return options.find((o) => o.toLowerCase() === val) ?? null;
}

interface NotificationRow {
  id: number;
  title: string;
  message: string;
  type: string;
  target_audience: string;
  status: string;
}

function parseNotificationBody(
  body: Record<string, any>,
  existing?: NotificationRow
): Outcome<{ title: string; message: string; type: string; audience: string; status: string }> {
  const title = String(body.title ?? existing?.title ?? "").trim();
  const message = String(body.message ?? existing?.message ?? "").trim();
  const type = pickOption(body.type ?? existing?.type ?? "General Announcement", NOTIFICATION_TYPES);
  const audience = pickOption(
    body.target_audience ?? existing?.target_audience ?? "all",
    NOTIFICATION_AUDIENCES
  );
  const status = pickOption(body.status ?? existing?.status ?? "Draft", NOTIFICATION_STATUSES);

  if (!title || !message) return fail(400, "Title and message are required.");
  if (title.length > 150) return fail(400, "Title must be 150 characters or fewer.");
  if (message.length > 2000) return fail(400, "Message must be 2000 characters or fewer.");
  if (!type) return fail(400, "Invalid notification type.");
  if (!audience) return fail(400, "Invalid target audience.");
  if (!status) return fail(400, "Status must be Draft, Published, or Archived.");

  return { ok: true, value: { title, message, type, audience, status } };
}

const NOTIFICATION_ADMIN_SELECT = `
  SELECT n.*, u.name AS created_by_name,
         (SELECT COUNT(*) FROM notification_reads r WHERE r.notification_id = n.id) AS read_count
  FROM broadcast_notifications n
  LEFT JOIN users u ON u.id = n.created_by`;

function getNotificationAudienceValues(role: UserRole): string[] {
  const audienceMap: Record<UserRole, string[]> = {
    student: ["all", "student", "students"],
    professor: ["all", "professor", "professors"],
    admin: ["all", "admin", "admins"],
  };
  return audienceMap[role];
}

function getUserNotifications(userId: number, role: UserRole) {
  const audiences = getNotificationAudienceValues(role);
  const placeholders = audiences.map(() => "?").join(", ");

  const personalNotifications = db
    .prepare(
      `SELECT
        n.id,
        n.title,
        n.message,
        n.type,
        n.target_role AS target_audience,
        n.created_at,
        n.created_at AS published_at,
        n.read_at,
        CASE WHEN n.read_at IS NULL THEN 0 ELSE 1 END AS is_read,
        'personal' AS notification_source
       FROM notifications n
       WHERE n.user_id = ?
          OR (n.user_id IS NULL AND LOWER(TRIM(COALESCE(n.target_role, ''))) = ?)`
    )
    .all(userId, role) as any[];

  const broadcastNotifications = db
    .prepare(
      `SELECT
        n.id,
        n.title,
        n.message,
        n.type,
        n.target_audience,
        n.created_at,
        COALESCE(n.published_at, n.created_at) AS published_at,
        r.read_at,
        CASE WHEN r.id IS NULL THEN 0 ELSE 1 END AS is_read,
        'broadcast' AS notification_source
       FROM broadcast_notifications n
       LEFT JOIN notification_reads r
         ON r.notification_id = n.id
        AND r.user_id = ?
       WHERE n.status = 'Published'
         AND LOWER(TRIM(n.target_audience)) IN (${placeholders})`
    )
    .all(userId, ...audiences) as any[];

  return [...personalNotifications, ...broadcastNotifications].sort((a, b) => {
    const dateA = new Date(a.published_at || a.created_at || 0).getTime();
    const dateB = new Date(b.published_at || b.created_at || 0).getTime();
    return dateB - dateA;
  });
}

function getUserUnreadCount(userId: number, role: UserRole): number {
  return getUserNotifications(userId, role).filter(
    (notification) => Number(notification.is_read) === 0
  ).length;
}

app.get("/api/notifications", authenticateJWT, (req: AuthRequest, res: Response) => {
  try {
    const user = req.user!;
    if (user.role === "admin") {
      const notifications = db.prepare(`${NOTIFICATION_ADMIN_SELECT} ORDER BY n.id DESC`).all();
      return res.json({ success: true, notifications, unread_count: 0 });
    }
    const notifications = getUserNotifications(Number(user.id), user.role);
    const unreadCount = notifications.filter((n) => Number(n.is_read) === 0).length;
    return res.json({ success: true, notifications, unread_count: unreadCount });
  } catch (error) {
    console.error("[notifications] List error:", error);
    return res.status(500).json({ success: false, message: "Unable to load notifications." });
  }
});

app.get("/api/notifications/my", authenticateJWT, (req: AuthRequest, res: Response) => {
  try {
    const user = req.user!;
    const notifications = getUserNotifications(Number(user.id), user.role);
    const unreadCount = notifications.filter((n) => Number(n.is_read) === 0).length;
    return res.json({ success: true, notifications, unread_count: unreadCount });
  } catch (error) {
    console.error("[notifications] My notifications error:", error);
    return res.status(500).json({ success: false, message: "Unable to load your notifications." });
  }
});

app.get("/api/notifications/unread-count", authenticateJWT, (req: AuthRequest, res: Response) => {
  try {
    const user = req.user!;
    return res.json({ success: true, unread_count: getUserUnreadCount(Number(user.id), user.role) });
  } catch (error) {
    console.error("[notifications] Unread count error:", error);
    return res.status(500).json({ success: false, message: "Unable to count notifications." });
  }
});

app.patch("/api/notifications/read-all", authenticateJWT, (req: AuthRequest, res: Response) => {
  try {
    const user = req.user!;
    const userId = Number(user.id);
    const audiences = getNotificationAudienceValues(user.role);
    const placeholders = audiences.map(() => "?").join(", ");

    db.prepare(
      `UPDATE notifications
       SET read_at = CURRENT_TIMESTAMP
       WHERE read_at IS NULL
         AND (user_id = ? OR (user_id IS NULL AND LOWER(TRIM(COALESCE(target_role, ''))) = ?))`
    ).run(userId, user.role);

    db.prepare(
      `INSERT OR IGNORE INTO notification_reads (notification_id, user_id)
       SELECT n.id, ?
       FROM broadcast_notifications n
       WHERE n.status = 'Published'
         AND LOWER(TRIM(n.target_audience)) IN (${placeholders})`
    ).run(userId, ...audiences);

    return res.json({ success: true, message: "All notifications marked as read.", unread_count: 0 });
  } catch (error) {
    console.error("[notifications] Read-all error:", error);
    return res.status(500).json({ success: false, message: "Unable to update notifications." });
  }
});

app.patch("/api/notifications/:id/read", authenticateJWT, (req: AuthRequest, res: Response) => {
  try {
    const user = req.user!;
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ success: false, message: "Invalid notification ID." });

    const userId = Number(user.id);
    const personal = db
      .prepare(
        `SELECT id FROM notifications
         WHERE id = ?
           AND (user_id = ? OR (user_id IS NULL AND LOWER(TRIM(COALESCE(target_role, ''))) = ?))`
      )
      .get(id, userId, user.role) as { id: number } | undefined;

    if (personal) {
      db.prepare(`UPDATE notifications SET read_at = CURRENT_TIMESTAMP WHERE id = ? AND read_at IS NULL`).run(id);
    } else {
      const audiences = getNotificationAudienceValues(user.role);
      const placeholders = audiences.map(() => "?").join(", ");
      const broadcast = db
        .prepare(
          `SELECT id FROM broadcast_notifications
           WHERE id = ?
             AND status = 'Published'
             AND LOWER(TRIM(target_audience)) IN (${placeholders})`
        )
        .get(id, ...audiences);

      if (!broadcast) return res.status(404).json({ success: false, message: "Notification not found." });
      db.prepare(`INSERT OR IGNORE INTO notification_reads (notification_id, user_id) VALUES (?, ?)`).run(id, userId);
    }

    return res.json({
      success: true,
      message: "Notification marked as read.",
      unread_count: getUserUnreadCount(userId, user.role),
    });
  } catch (error) {
    console.error("[notifications] Read error:", error);
    return res.status(500).json({ success: false, message: "Unable to mark notification as read." });
  }
});

app.post("/api/notifications", authenticateJWT, requireRole("admin"), (req: AuthRequest, res: Response) => {
  try {
    const parsed = parseNotificationBody(req.body ?? {});
    if (!parsed.ok) return res.status(parsed.code).json({ success: false, message: parsed.message });
    const d = parsed.value;

    const info = db
      .prepare(
        `INSERT INTO broadcast_notifications
           (title, message, type, target_audience, status, created_by, published_at)
         VALUES (?, ?, ?, ?, ?, ?, CASE WHEN ? = 'Published' THEN CURRENT_TIMESTAMP ELSE NULL END)`
      )
      .run(d.title, d.message, d.type, d.audience, d.status, req.user!.id, d.status);

    const notification = db
      .prepare(`${NOTIFICATION_ADMIN_SELECT} WHERE n.id = ?`)
      .get(Number(info.lastInsertRowid));
    return res.status(201).json({ success: true, message: "Notification created successfully.", notification });
  } catch (error) {
    console.error("[notifications] Create error:", error);
    return res.status(500).json({ success: false, message: "Unable to create notification." });
  }
});

app.put("/api/notifications/:id", authenticateJWT, requireRole("admin"), (req: AuthRequest, res: Response) => {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ success: false, message: "Invalid notification ID." });

    const existing = db.prepare(`SELECT * FROM broadcast_notifications WHERE id = ?`).get(id) as
      | NotificationRow
      | undefined;
    if (!existing) return res.status(404).json({ success: false, message: "Notification not found." });

    const parsed = parseNotificationBody(req.body ?? {}, existing);
    if (!parsed.ok) return res.status(parsed.code).json({ success: false, message: parsed.message });
    const d = parsed.value;

    db.prepare(
      `UPDATE broadcast_notifications
       SET title = ?, message = ?, type = ?, target_audience = ?, status = ?,
           published_at = CASE WHEN ? = 'Published' THEN COALESCE(published_at, CURRENT_TIMESTAMP) ELSE published_at END,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`
    ).run(d.title, d.message, d.type, d.audience, d.status, d.status, id);

    const notification = db.prepare(`${NOTIFICATION_ADMIN_SELECT} WHERE n.id = ?`).get(id);
    return res.json({ success: true, message: "Notification updated successfully.", notification });
  } catch (error) {
    console.error("[notifications] Update error:", error);
    return res.status(500).json({ success: false, message: "Unable to update notification." });
  }
});

app.patch("/api/notifications/:id/status", authenticateJWT, requireRole("admin"), (req: AuthRequest, res: Response) => {
  try {
    const id = parsePositiveId(req.params.id);
    const status = pickOption(req.body?.status, NOTIFICATION_STATUSES);
    if (!id) return res.status(400).json({ success: false, message: "Invalid notification ID." });
    if (!status) return res.status(400).json({ success: false, message: "Status must be Draft, Published, or Archived." });

    const info = db
      .prepare(
        `UPDATE broadcast_notifications
         SET status = ?,
             published_at = CASE WHEN ? = 'Published' THEN COALESCE(published_at, CURRENT_TIMESTAMP) ELSE published_at END,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`
      )
      .run(status, status, id);

    if (!info.changes) return res.status(404).json({ success: false, message: "Notification not found." });
    const notification = db.prepare(`${NOTIFICATION_ADMIN_SELECT} WHERE n.id = ?`).get(id);
    return res.json({ success: true, message: `Notification ${status.toLowerCase()} successfully.`, notification });
  } catch (error) {
    console.error("[notifications] Status error:", error);
    return res.status(500).json({ success: false, message: "Unable to change notification status." });
  }
});

app.delete("/api/notifications/:id", authenticateJWT, requireRole("admin"), (req: AuthRequest, res: Response) => {
  try {
    const id = parsePositiveId(req.params.id);
    if (!id) return res.status(400).json({ success: false, message: "Invalid notification ID." });

    const info = db.prepare(`DELETE FROM broadcast_notifications WHERE id = ?`).run(id);
    if (!info.changes) return res.status(404).json({ success: false, message: "Notification not found." });
    return res.json({ success: true, message: "Notification deleted successfully.", id });
  } catch (error) {
    console.error("[notifications] Delete error:", error);
    return res.status(500).json({ success: false, message: "Unable to delete notification." });
  }
});

// =====================================================
// API 404 & ERROR HANDLER
// =====================================================

app.use("/api", (req, res) => {
  res.status(404).json({
    success: false,
    message: `API endpoint not found: ${req.method} ${req.originalUrl}`,
  });
});

app.use((error: any, req: Request, res: Response, _next: NextFunction) => {
  if (res.headersSent) return;

  // Malformed JSON body (e.g. a client sent body: { ... } without JSON.stringify)
  if (error?.type === "entity.parse.failed") {
    console.warn(
      `[server] Invalid JSON on ${req.method} ${req.originalUrl}:`,
      String(error.body ?? "").slice(0, 200)
    );
    return res.status(400).json({
      success: false,
      message: "Invalid JSON request body. Send JSON.stringify(data) with Content-Type: application/json.",
    });
  }

  if (error?.type === "entity.too.large") {
    return res.status(413).json({ success: false, message: "Request body is too large." });
  }

  console.error("[server] Request error:", error);
  res.status(500).json({ success: false, message: "Internal server error." });
});

// =====================================================
// START SERVER
// =====================================================

async function startServer() {
  console.log("[database] Initializing database...");
  initDB(); // creates tables and runs migrateAssessmentSchema()
  ensureCompatibleColumns();
  ensureSchemaSafetyNet();
  backfillSubjectEnrollments();
  backfillAssessmentQuestions();
  console.log("[database] Connected successfully.");

  if (NODE_ENV === "development") {
    const vite = await createViteServer({
      configFile: path.resolve(__dirname, "vite.config.ts"),
      server: { middlewareMode: true },
      appType: "custom",
    });

    app.use(vite.middlewares);

    app.use(async (req, res, next) => {
      if (req.method !== "GET" || req.path.startsWith("/api/")) {
        return next();
      }

      try {
        const indexPath = path.resolve(__dirname, "index.html");
        let html = await fs.readFile(indexPath, "utf-8");
        html = await vite.transformIndexHtml(req.originalUrl, html);
        res.status(200).set({ "Content-Type": "text/html" }).end(html);
      } catch (error) {
        next(error);
      }
    });
  } else {
    const distPath = path.resolve(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("/{*splat}", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  const server = app.listen(PORT, "0.0.0.0", () => {
    console.log(`[server] Listening on http://localhost:${PORT}`);
    console.log(`Environment: ${NODE_ENV}`);
  });

  server.on("error", (error) => {
    console.error("[server] HTTP error:", error);
    process.exit(1);
  });
}

startServer().catch((error) => {
  console.error("[server] Startup failed:", error);
  if (error?.cause) {
    console.error("[server] Error cause:", error.cause);
  }
  process.exit(1);
});
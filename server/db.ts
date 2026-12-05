import "dotenv/config";

import { DatabaseSync, type StatementSync } from "node:sqlite";
import bcrypt from "bcryptjs";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// =====================================================
// DATABASE CONFIGURATION
// =====================================================

export const DB_PATH = path.resolve(
  process.cwd(),
  process.env.DATABASE_PATH || "data/edutrack.db"
);

fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

type SqlValue = string | number | bigint | null | Uint8Array;

function normalize(params: unknown[]): SqlValue[] {
  return params.map((value) => {
    if (value === undefined) return null;
    if (typeof value === "boolean") return value ? 1 : 0;

    if (
      typeof value === "string" ||
      typeof value === "number" ||
      typeof value === "bigint" ||
      value === null ||
      value instanceof Uint8Array
    ) {
      return value;
    }

    throw new Error(`Unsupported SQLite parameter type: ${typeof value}`);
  });
}

function assertSafeIdentifier(identifier: string, label = "identifier"): string {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(identifier)) {
    throw new Error(`Unsafe SQL ${label}: ${identifier}`);
  }
  return identifier;
}

// =====================================================
// SQLITE WRAPPER
// =====================================================

class Statement {
  constructor(private readonly stmt: StatementSync) {}

  run(...params: unknown[]) {
    return this.stmt.run(...normalize(params));
  }

  get(...params: unknown[]) {
    return this.stmt.get(...normalize(params));
  }

  all(...params: unknown[]) {
    return this.stmt.all(...normalize(params));
  }
}

class Database {
  private readonly raw: DatabaseSync;

  constructor(file: string) {
    this.raw = new DatabaseSync(file);
  }

  prepare(sql: string) {
    return new Statement(this.raw.prepare(sql));
  }

  exec(sql: string) {
    this.raw.exec(sql);
  }

  pragma(text: string, opts?: { simple?: boolean }) {
    const rows = this.raw
      .prepare(`PRAGMA ${text}`)
      .all() as Record<string, unknown>[];

    return opts?.simple
      ? rows[0]
        ? Object.values(rows[0])[0]
        : undefined
      : rows;
  }

  transaction<A extends unknown[], R>(fn: (...args: A) => R) {
    return (...args: A): R => {
      this.raw.exec("BEGIN IMMEDIATE");
      try {
        const result = fn(...args);
        this.raw.exec("COMMIT");
        return result;
      } catch (error) {
        try {
          this.raw.exec("ROLLBACK");
        } catch {
          // Preserve original error.
        }
        throw error;
      }
    };
  }

  async backup(target: string) {
    const absoluteTarget = path.resolve(target);
    fs.mkdirSync(path.dirname(absoluteTarget), { recursive: true });

    if (fs.existsSync(absoluteTarget)) {
      throw new Error(`Backup destination already exists: ${absoluteTarget}`);
    }

    const safe = absoluteTarget.replace(/'/g, "''");
    this.raw.exec(`VACUUM INTO '${safe}'`);
    console.log("[database] Backup created:", absoluteTarget);
  }

  close() {
    this.raw.close();
  }
}

export const db = new Database(DB_PATH);

db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");
db.pragma("busy_timeout = 5000");
console.log("[database] Connected SQLite database:", DB_PATH);

// =====================================================
// HELPERS
// =====================================================

function tableExists(table: string): boolean {
  const safeTable = assertSafeIdentifier(table, "table name");
  return Boolean(
    db
      .prepare(
        `SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ? COLLATE NOCASE`
      )
      .get(safeTable)
  );
}

function getColumnNames(table: string): Set<string> {
  const safeTable = assertSafeIdentifier(table, "table name");
  if (!tableExists(safeTable)) return new Set();
  const cols = db
    .prepare(`PRAGMA table_info("${safeTable}")`)
    .all() as Array<{ name: string }>;
  return new Set(cols.map((c) => c.name.toLowerCase()));
}

function ensureColumn(table: string, column: string, definition: string): void {
  const safeTable = assertSafeIdentifier(table, "table name");
  const safeColumn = assertSafeIdentifier(column, "column name");
  if (!tableExists(safeTable)) return;

  const cols = getColumnNames(safeTable);
  if (cols.has(safeColumn.toLowerCase())) {
    return;
  }

  db.exec(`ALTER TABLE "${safeTable}" ADD COLUMN "${safeColumn}" ${definition}`);
}

function isColumnEmpty(table: string, column: string): boolean {
  const safeTable = assertSafeIdentifier(table, "table name");
  const safeColumn = assertSafeIdentifier(column, "column name");

  const row = db
    .prepare(
      `
      SELECT COUNT(*) AS non_empty
      FROM "${safeTable}"
      WHERE "${safeColumn}" IS NOT NULL
        AND TRIM(CAST("${safeColumn}" AS TEXT)) != ''
      `
    )
    .get() as { non_empty: number };

  return Number(row?.non_empty ?? 0) === 0;
}

function dropEmptyColumns(
  table: string,
  candidateColumns: string[],
  protectedColumns: string[] = ["id"]
): void {
  const safeTable = assertSafeIdentifier(table, "table name");
  if (!tableExists(safeTable)) return;

  const protectedSet = new Set(protectedColumns.map((c) => c.toLowerCase()));

  const fkCols = new Set(
    (
      db.prepare(`PRAGMA foreign_key_list("${safeTable}")`).all() as Array<{
        from: string;
      }>
    ).map((fk) => fk.from.toLowerCase())
  );

  const idxCols = new Set<string>();
  const indexes = db
    .prepare(`PRAGMA index_list("${safeTable}")`)
    .all() as Array<{ name: string }>;
  for (const idx of indexes) {
    const safeIdx = assertSafeIdentifier(idx.name, "index name");
    const info = db
      .prepare(`PRAGMA index_info("${safeIdx}")`)
      .all() as Array<{ name: string | null }>;
    for (const col of info) {
      if (col.name) idxCols.add(col.name.toLowerCase());
    }
  }

  const existingCols = new Map<string, string>(
    (
      db.prepare(`PRAGMA table_info("${safeTable}")`).all() as Array<{
        name: string;
      }>
    ).map((col) => [col.name.toLowerCase(), col.name])
  );

  for (const rawCol of candidateColumns) {
    const safeCol = assertSafeIdentifier(rawCol, "column name");
    const lower = safeCol.toLowerCase();
    const actualName = existingCols.get(lower);

    if (!actualName) continue;
    if (protectedSet.has(lower) || fkCols.has(lower) || idxCols.has(lower)) {
      continue;
    }

    if (isColumnEmpty(safeTable, actualName)) {
      try {
        db.exec(`ALTER TABLE "${safeTable}" DROP COLUMN "${actualName}"`);
        console.log(`[database] Dropped empty column ${safeTable}.${actualName}`);
      } catch (err) {
        console.warn(
          `[database] Skipped dropping ${safeTable}.${actualName}:`,
          (err as Error).message
        );
      }
    }
  }
}

function hasCascadeOnQuestionsAssessmentFk(): boolean {
  if (!tableExists("questions")) return true;
  const fks = db
    .prepare(`PRAGMA foreign_key_list("questions")`)
    .all() as Array<{
    from: string;
    table: string;
    on_delete: string;
  }>;
  const targetFk = fks.find(
    (fk) =>
      fk.from.toLowerCase() === "assessment_id" &&
      fk.table.toLowerCase() === "assessments"
  );
  return Boolean(targetFk && targetFk.on_delete.toUpperCase() === "CASCADE");
}

function hasArchivedInAssessmentsCheck(): boolean {
  if (!tableExists("assessments")) return true;
  const row = db
    .prepare(
      `SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'assessments' COLLATE NOCASE`
    )
    .get() as { sql?: string } | undefined;
  return Boolean(row?.sql && /'archived'/i.test(row.sql));
}

// =====================================================
// DATABASE SCHEMA
// =====================================================

const SCHEMA = `
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'student',
  name TEXT NOT NULL,
  roll TEXT,
  email TEXT,
  department TEXT,
  course TEXT,
  course_id INTEGER,
  department_id INTEGER,
  year_level TEXT,
  section TEXT,
  status TEXT NOT NULL DEFAULT 'PENDING',
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS departments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT UNIQUE,
  name TEXT NOT NULL,
  description TEXT,
  status TEXT DEFAULT 'Active'
);

CREATE TABLE IF NOT EXISTS courses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT UNIQUE,
  name TEXT NOT NULL,
  department_id INTEGER,
  description TEXT,
  status TEXT DEFAULT 'Active',
  FOREIGN KEY (department_id) REFERENCES departments(id)
);

CREATE TABLE IF NOT EXISTS course_sections (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  course_id INTEGER NOT NULL,
  year_level TEXT,
  section TEXT,
  section_name TEXT,
  status TEXT DEFAULT 'Active',
  FOREIGN KEY (course_id) REFERENCES courses(id)
);

CREATE TABLE IF NOT EXISTS subjects (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  course_id INTEGER,
  department TEXT,
  code TEXT,
  name TEXT NOT NULL,
  description TEXT,
  status TEXT DEFAULT 'Active',
  FOREIGN KEY (course_id) REFERENCES courses(id)
);

CREATE TABLE IF NOT EXISTS professor_assignments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  professor_id INTEGER NOT NULL,
  subject_id INTEGER NOT NULL,
  course_id INTEGER NOT NULL,
  section TEXT DEFAULT 'General',
  academic_year TEXT NOT NULL DEFAULT '2026-2027',
  semester TEXT NOT NULL DEFAULT '1st Semester',
  status TEXT DEFAULT 'Active',
  assigned_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (professor_id) REFERENCES users(id),
  FOREIGN KEY (subject_id) REFERENCES subjects(id),
  FOREIGN KEY (course_id) REFERENCES courses(id)
);

CREATE TABLE IF NOT EXISTS class_enrollments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER NOT NULL,
  assignment_id INTEGER,
  offering_id INTEGER,
  subject_id INTEGER NOT NULL,
  course_id INTEGER NOT NULL,
  section TEXT DEFAULT 'General',
  academic_year TEXT,
  semester TEXT,
  status TEXT DEFAULT 'Enrolled',
  enrolled_by INTEGER,
  enrolled_by_name TEXT,
  enrolled_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (student_id) REFERENCES users(id),
  FOREIGN KEY (assignment_id) REFERENCES professor_assignments(id),
  FOREIGN KEY (offering_id) REFERENCES professor_assignments(id),
  FOREIGN KEY (subject_id) REFERENCES subjects(id),
  FOREIGN KEY (course_id) REFERENCES courses(id),
  FOREIGN KEY (enrolled_by) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS materials (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  subject_id INTEGER,
  title TEXT NOT NULL,
  subject TEXT,
  type TEXT DEFAULT 'Document',
  content TEXT,
  url TEXT,
  author TEXT,
  date TEXT,
  FOREIGN KEY (subject_id) REFERENCES subjects(id)
);

CREATE TABLE IF NOT EXISTS assessments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  professor_id INTEGER,
  subject_id INTEGER,
  course_id INTEGER,
  title TEXT NOT NULL,
  description TEXT,
  instructions TEXT,
  assessment_type TEXT DEFAULT 'quiz',
  total_points REAL DEFAULT 100,
  passing_score REAL DEFAULT 75,
  available_at TEXT,
  deadline TEXT,
  time_limit INTEGER,
  allow_retakes INTEGER DEFAULT 0,
  max_attempts INTEGER DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('draft','published','closed','archived')),
  created_by INTEGER,
  due_date TEXT,
  created_at TEXT,
  updated_at TEXT,
  FOREIGN KEY (professor_id) REFERENCES users(id),
  FOREIGN KEY (subject_id) REFERENCES subjects(id),
  FOREIGN KEY (course_id) REFERENCES courses(id),
  FOREIGN KEY (created_by) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS questions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  assessment_id INTEGER,
  subject_id INTEGER,
  subject TEXT,
  question_type TEXT DEFAULT 'multiple_choice',
  question TEXT NOT NULL,
  question_text TEXT,
  options_json TEXT,
  correct_answer TEXT,
  difficulty TEXT,
  explanation TEXT,
  points REAL DEFAULT 1,
  FOREIGN KEY (assessment_id) REFERENCES assessments(id) ON DELETE CASCADE,
  FOREIGN KEY (subject_id) REFERENCES subjects(id)
);

CREATE TABLE IF NOT EXISTS exercises (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  prompt TEXT,
  starter TEXT,
  expected TEXT,
  subject TEXT,
  description TEXT,
  starter_code TEXT,
  total_points INTEGER DEFAULT 100
);

CREATE TABLE IF NOT EXISTS submissions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER,
  exercise_id INTEGER,
  assessment_id INTEGER,
  answer TEXT,
  code TEXT,
  score REAL DEFAULT 0,
  status TEXT DEFAULT 'Submitted',
  submitted_at TEXT DEFAULT CURRENT_TIMESTAMP,
  feedback TEXT,
  FOREIGN KEY (student_id) REFERENCES users(id),
  FOREIGN KEY (exercise_id) REFERENCES exercises(id),
  FOREIGN KEY (assessment_id) REFERENCES assessments(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS results (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER,
  roll TEXT,
  student_name TEXT,
  subject TEXT,
  subject_id INTEGER,
  score REAL DEFAULT 0,
  total REAL DEFAULT 0,
  percentage REAL DEFAULT 0,
  date TEXT,
  FOREIGN KEY (student_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS consultations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER,
  student_name TEXT,
  student_roll TEXT,
  professor_id INTEGER,
  professor_name TEXT,
  consultation_date TEXT,
  consultation_time TEXT,
  topic TEXT,
  notes TEXT,
  status TEXT DEFAULT 'PENDING',
  FOREIGN KEY (student_id) REFERENCES users(id),
  FOREIGN KEY (professor_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  date TEXT,
  subject TEXT,
  type TEXT,
  description TEXT,
  details TEXT
);

CREATE TABLE IF NOT EXISTS announcements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  body TEXT,
  author TEXT,
  category TEXT,
  date TEXT
);

CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,
  target_role TEXT,
  title TEXT NOT NULL,
  message TEXT,
  type TEXT DEFAULT 'general',
  is_read INTEGER DEFAULT 0,
  FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS planner_tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  due_date TEXT,
  priority TEXT DEFAULT 'Normal',
  status TEXT DEFAULT 'PENDING',
  FOREIGN KEY (user_id) REFERENCES users(id)
);
`;

const ASSESSMENT_SCHEMA = `
CREATE TABLE IF NOT EXISTS assessment_questions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  assessment_id INTEGER NOT NULL,
  question_text TEXT NOT NULL,
  question_type TEXT NOT NULL
    CHECK (question_type IN ('multiple_choice','true_false','identification','short_answer')),
  points REAL NOT NULL DEFAULT 1 CHECK (points > 0),
  correct_answer TEXT,
  answer_choices TEXT,
  accepted_answers TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT,
  FOREIGN KEY (assessment_id) REFERENCES assessments(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS assessment_submissions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  assessment_id INTEGER NOT NULL,
  student_id INTEGER NOT NULL,
  attempt_number INTEGER NOT NULL DEFAULT 1,
  started_at TEXT NOT NULL,
  submitted_at TEXT,
  total_score REAL NOT NULL DEFAULT 0,
  total_points REAL NOT NULL DEFAULT 0,
  percentage REAL NOT NULL DEFAULT 0,
  grading_status TEXT NOT NULL DEFAULT 'in_progress'
    CHECK (grading_status IN ('in_progress','pending_review','graded')),
  result_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (result_status IN ('pending','passed','failed')),
  feedback TEXT,
  graded_by INTEGER,
  graded_at TEXT,
  UNIQUE (assessment_id, student_id, attempt_number),
  FOREIGN KEY (assessment_id) REFERENCES assessments(id) ON DELETE CASCADE,
  FOREIGN KEY (student_id) REFERENCES users(id),
  FOREIGN KEY (graded_by) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS assessment_answers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  submission_id INTEGER NOT NULL,
  question_id INTEGER NOT NULL,
  student_answer TEXT,
  is_correct INTEGER,
  points_earned REAL NOT NULL DEFAULT 0,
  feedback TEXT,
  graded_at TEXT,
  UNIQUE (submission_id, question_id),
  FOREIGN KEY (submission_id) REFERENCES assessment_submissions(id) ON DELETE CASCADE,
  FOREIGN KEY (question_id) REFERENCES assessment_questions(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_aq_assessment ON assessment_questions(assessment_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_asub_assessment ON assessment_submissions(assessment_id);
CREATE INDEX IF NOT EXISTS idx_asub_student ON assessment_submissions(student_id);
CREATE INDEX IF NOT EXISTS idx_aans_submission ON assessment_answers(submission_id);
CREATE UNIQUE INDEX IF NOT EXISTS ux_asub_active
  ON assessment_submissions(assessment_id, student_id) WHERE submitted_at IS NULL;
`;

// =====================================================
// DATABASE MIGRATIONS & CLEANUP
// =====================================================

function rebuildQuestionsWithCascade(): void {
  if (!tableExists("questions") || hasCascadeOnQuestionsAssessmentFk()) {
    return;
  }

  const existingCols = getColumnNames("questions");
  const hasAssessmentId = existingCols.has("assessment_id");
  const hasSubjectId = existingCols.has("subject_id");
  const hasSubject = existingCols.has("subject");
  const hasQuestionType = existingCols.has("question_type");
  const hasQuestion = existingCols.has("question");
  const hasQuestionText = existingCols.has("question_text");
  const hasOptionsJson = existingCols.has("options_json");
  const hasCorrectAnswer = existingCols.has("correct_answer");
  const hasDifficulty = existingCols.has("difficulty");
  const hasExplanation = existingCols.has("explanation");
  const hasPoints = existingCols.has("points");

  const questionExpr = hasQuestion
    ? hasQuestionText
      ? "COALESCE(NULLIF(TRIM(question), ''), NULLIF(TRIM(question_text), ''), '')"
      : "COALESCE(question, '')"
    : hasQuestionText
      ? "COALESCE(question_text, '')"
      : "''";

  const questionTextExpr = hasQuestionText
    ? hasQuestion
      ? "COALESCE(NULLIF(TRIM(question_text), ''), question)"
      : "question_text"
    : hasQuestion
      ? "question"
      : "NULL";

  const questionTypeExpr = hasQuestionType
    ? "COALESCE(NULLIF(TRIM(question_type), ''), 'multiple_choice')"
    : "'multiple_choice'";

  const pointsExpr = hasPoints ? "COALESCE(points, 1)" : "1";

  const rebuildTx = db.transaction(() => {
    db.exec(`PRAGMA foreign_keys = OFF;`);

    db.exec(`
      CREATE TABLE questions_new (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        assessment_id INTEGER,
        subject_id INTEGER,
        subject TEXT,
        question_type TEXT DEFAULT 'multiple_choice',
        question TEXT NOT NULL,
        question_text TEXT,
        options_json TEXT,
        correct_answer TEXT,
        difficulty TEXT,
        explanation TEXT,
        points REAL DEFAULT 1,
        FOREIGN KEY (assessment_id) REFERENCES assessments(id) ON DELETE CASCADE,
        FOREIGN KEY (subject_id) REFERENCES subjects(id)
      );

      INSERT INTO questions_new (
        id, assessment_id, subject_id, subject, question_type,
        question, question_text, options_json, correct_answer,
        difficulty, explanation, points
      )
      SELECT
        id,
        ${hasAssessmentId ? "assessment_id" : "NULL"},
        ${hasSubjectId ? "subject_id" : "NULL"},
        ${hasSubject ? "subject" : "NULL"},
        ${questionTypeExpr},
        ${questionExpr},
        ${questionTextExpr},
        ${hasOptionsJson ? "options_json" : "NULL"},
        ${hasCorrectAnswer ? "correct_answer" : "NULL"},
        ${hasDifficulty ? "difficulty" : "NULL"},
        ${hasExplanation ? "explanation" : "NULL"},
        ${pointsExpr}
      FROM questions;

      DROP TABLE questions;
      ALTER TABLE questions_new RENAME TO questions;
    `);

    db.exec(`PRAGMA foreign_keys = ON;`);
  });

  try {
    rebuildTx();
    console.log("[database] Rebuilt questions table with ON DELETE CASCADE.");
  } finally {
    db.exec(`PRAGMA foreign_keys = ON;`);
  }
}

function rebuildAssessmentsWithArchivedStatus(): void {
  if (!tableExists("assessments") || hasArchivedInAssessmentsCheck()) {
    return;
  }

  const cols = getColumnNames("assessments");
  const hasCol = (name: string) => cols.has(name.toLowerCase());

  const rebuildTx = db.transaction(() => {
    db.exec(`PRAGMA foreign_keys = OFF;`);

    db.exec(`
      CREATE TABLE assessments_new (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        professor_id INTEGER,
        subject_id INTEGER,
        course_id INTEGER,
        title TEXT NOT NULL,
        description TEXT,
        instructions TEXT,
        assessment_type TEXT DEFAULT 'quiz',
        total_points REAL DEFAULT 100,
        passing_score REAL DEFAULT 75,
        available_at TEXT,
        deadline TEXT,
        time_limit INTEGER,
        allow_retakes INTEGER DEFAULT 0,
        max_attempts INTEGER DEFAULT 1,
        status TEXT NOT NULL DEFAULT 'published'
          CHECK (status IN ('draft','published','closed','archived')),
        created_by INTEGER,
        due_date TEXT,
        created_at TEXT,
        updated_at TEXT,
        FOREIGN KEY (professor_id) REFERENCES users(id),
        FOREIGN KEY (subject_id) REFERENCES subjects(id),
        FOREIGN KEY (course_id) REFERENCES courses(id),
        FOREIGN KEY (created_by) REFERENCES users(id)
      );

      INSERT INTO assessments_new (
        id, professor_id, subject_id, course_id, title, description,
        instructions, assessment_type, total_points, passing_score,
        available_at, deadline, time_limit, allow_retakes, max_attempts,
        status, created_by, due_date, created_at, updated_at
      )
      SELECT
        id,
        ${hasCol("professor_id") ? "COALESCE(professor_id, created_by)" : hasCol("created_by") ? "created_by" : "NULL"},
        ${hasCol("subject_id") ? "subject_id" : "NULL"},
        ${hasCol("course_id") ? "course_id" : "NULL"},
        title,
        ${hasCol("description") ? "description" : "NULL"},
        ${hasCol("instructions") ? "instructions" : "NULL"},
        ${hasCol("assessment_type") ? "COALESCE(assessment_type, 'quiz')" : "'quiz'"},
        ${hasCol("total_points") ? "COALESCE(total_points, 100)" : "100"},
        ${hasCol("passing_score") ? "COALESCE(passing_score, 75)" : "75"},
        ${hasCol("available_at") ? "available_at" : "NULL"},
        ${hasCol("deadline") ? "deadline" : hasCol("due_date") ? "due_date" : "NULL"},
        ${hasCol("time_limit") ? "time_limit" : "NULL"},
        ${hasCol("allow_retakes") ? "COALESCE(allow_retakes, 0)" : "0"},
        ${hasCol("max_attempts") ? "COALESCE(max_attempts, 1)" : "1"},
        CASE
          WHEN LOWER(TRIM(COALESCE(status, 'published'))) IN ('draft', 'published', 'closed', 'archived')
          THEN LOWER(TRIM(status))
          ELSE 'published'
        END,
        ${hasCol("created_by") ? "created_by" : "NULL"},
        ${hasCol("due_date") ? "due_date" : "NULL"},
        ${hasCol("created_at") ? "created_at" : "CURRENT_TIMESTAMP"},
        ${hasCol("updated_at") ? "updated_at" : "CURRENT_TIMESTAMP"}
      FROM assessments;

      DROP TABLE assessments;
      ALTER TABLE assessments_new RENAME TO assessments;

      CREATE INDEX IF NOT EXISTS idx_assessments_subject ON assessments(subject_id);
    `);

    db.exec(`PRAGMA foreign_keys = ON;`);
  });

  try {
    rebuildTx();
    console.log("[database] Rebuilt assessments table with 'archived' status support.");
  } finally {
    db.exec(`PRAGMA foreign_keys = ON;`);
  }
}

function migrateSchema(): void {
  ensureColumn("course_sections", "section", "TEXT");
  ensureColumn("course_sections", "section_name", "TEXT");
  ensureColumn("questions", "assessment_id", "INTEGER");
  ensureColumn("questions", "subject_id", "INTEGER");
  ensureColumn("questions", "subject", "TEXT");
  ensureColumn("questions", "question_type", "TEXT DEFAULT 'multiple_choice'");
  ensureColumn("questions", "question", "TEXT");
  ensureColumn("questions", "question_text", "TEXT");
  ensureColumn("questions", "options_json", "TEXT");
  ensureColumn("questions", "correct_answer", "TEXT");
  ensureColumn("questions", "difficulty", "TEXT");
  ensureColumn("questions", "explanation", "TEXT");
  ensureColumn("questions", "points", "REAL DEFAULT 1");
  ensureColumn("users", "department_id", "INTEGER");
  ensureColumn("users", "course_id", "INTEGER");

  if (tableExists("assessments")) {
    db.exec(`
      UPDATE assessments
      SET status = LOWER(TRIM(status))
      WHERE status IS NOT NULL
        AND LOWER(TRIM(status)) IN ('draft', 'published', 'closed', 'archived')
        AND status != LOWER(TRIM(status));

      UPDATE assessments
      SET status = 'published'
      WHERE status IS NULL
         OR LOWER(TRIM(status)) NOT IN ('draft', 'published', 'closed', 'archived');
    `);
  }

  if (tableExists("questions")) {
    db.exec(`
      UPDATE questions
      SET question_text = question
      WHERE (question_text IS NULL OR TRIM(CAST(question_text AS TEXT)) = '')
        AND question IS NOT NULL AND TRIM(CAST(question AS TEXT)) != '';

      UPDATE questions
      SET question = question_text
      WHERE (question IS NULL OR TRIM(CAST(question AS TEXT)) = '')
        AND question_text IS NOT NULL AND TRIM(CAST(question_text AS TEXT)) != '';

      UPDATE questions
      SET question_type = 'multiple_choice'
      WHERE question_type IS NULL OR TRIM(CAST(question_type AS TEXT)) = '';

      UPDATE questions
      SET points = 1
      WHERE points IS NULL;
    `);
  }

  rebuildQuestionsWithCascade();

  if (tableExists("course_sections")) {
    db.exec(`
      UPDATE course_sections
      SET section_name = section
      WHERE (section_name IS NULL OR TRIM(section_name) = '')
        AND section IS NOT NULL AND TRIM(section) != '';

      UPDATE course_sections
      SET section = section_name
      WHERE (section IS NULL OR TRIM(section) = '')
        AND section_name IS NOT NULL AND TRIM(section_name) != '';
    `);
  }

  if (tableExists("questions") && tableExists("assessments") && tableExists("subjects")) {
    db.exec(`
      UPDATE questions
      SET subject_id = (
        SELECT a.subject_id
        FROM assessments a
        WHERE a.id = questions.assessment_id
      )
      WHERE assessment_id IS NOT NULL
        AND subject_id IS NULL;

      UPDATE questions
      SET subject = (
        SELECT s.name
        FROM subjects s
        WHERE s.id = questions.subject_id
      )
      WHERE subject_id IS NOT NULL
        AND (subject IS NULL OR TRIM(subject) = '');
    `);
  }

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);
    CREATE INDEX IF NOT EXISTS idx_users_status ON users(status);
    CREATE INDEX IF NOT EXISTS idx_assignments_professor ON professor_assignments(professor_id);
    CREATE INDEX IF NOT EXISTS idx_enrollments_student ON class_enrollments(student_id);
    CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id);
    CREATE INDEX IF NOT EXISTS idx_questions_assessment ON questions(assessment_id);
    CREATE INDEX IF NOT EXISTS idx_questions_subject ON questions(subject_id);
    CREATE INDEX IF NOT EXISTS idx_assessments_subject ON assessments(subject_id);
  `);
}

function cleanupDatabase(): void {
  dropEmptyColumns("events", ["details"]);
  dropEmptyColumns("announcements", ["category"]);
  dropEmptyColumns("materials", ["content"]);
  db.exec("PRAGMA optimize");
}

function migrateLegacyAssessmentQuestions(): void {
  const version = Number(db.pragma("user_version", { simple: true }) ?? 0);
  if (version >= 1) return;

  const run = db.transaction(() => {
    const legacy = db
      .prepare(
        `SELECT q.* FROM questions q
         JOIN assessments a ON a.id = q.assessment_id
         WHERE q.assessment_id IS NOT NULL ORDER BY q.assessment_id, q.id`
      )
      .all() as any[];

    const byAssessment = new Map<number, any[]>();
    for (const q of legacy) {
      const list = byAssessment.get(Number(q.assessment_id)) ?? [];
      list.push(q);
      byAssessment.set(Number(q.assessment_id), list);
    }

    const insert = db.prepare(
      `INSERT INTO assessment_questions
         (assessment_id, question_text, question_type, points, correct_answer, answer_choices, sort_order, created_at)
       VALUES (?, ?, 'multiple_choice', ?, ?, ?, ?, ?)`
    );

    for (const [assessmentId, rows] of byAssessment) {
      const existing = db
        .prepare(`SELECT COUNT(*) AS n FROM assessment_questions WHERE assessment_id = ?`)
        .get(assessmentId) as any;
      if (Number(existing?.n) > 0) continue;

      const a = db.prepare(`SELECT total_points FROM assessments WHERE id = ?`).get(assessmentId) as any;
      const total = Number(a?.total_points) || rows.length;
      const each = Math.round((total / rows.length) * 100) / 100;
      let used = 0;

      rows.forEach((q, index) => {
        let options: string[] = [];
        try {
          const parsed = JSON.parse(String(q.options_json ?? "[]"));
          if (Array.isArray(parsed)) options = parsed.map(String);
        } catch {
          options = [];
        }
        if (options.length < 2) return;
        const rawCorrect = String(q.correct_answer ?? q.answer ?? "").trim();
        let idx = Number.isInteger(Number(rawCorrect)) && rawCorrect !== "" ? Number(rawCorrect) : -1;
        if (idx < 0 || idx >= options.length) {
          idx = options.findIndex(
            (o) => o.trim().toLowerCase().replace(/\s+/g, " ") === rawCorrect.toLowerCase().replace(/\s+/g, " ")
          );
        }
        if (idx < 0) idx = 0;
        const points = index === rows.length - 1 ? Math.round((total - used) * 100) / 100 : each;
        used = Math.round((used + points) * 100) / 100;
        insert.run(
          assessmentId,
          q.question ?? q.question_text ?? "Question",
          Math.max(points, 0.01),
          String(idx),
          JSON.stringify(options),
          index,
          new Date().toISOString()
        );
      });
    }
  });

  run();
  db.exec("PRAGMA user_version = 1");
}

export function migrateAssessmentSchema(): void {
  ensureColumn("assessments", "professor_id", "INTEGER REFERENCES users(id)");
  ensureColumn("assessments", "course_id", "INTEGER REFERENCES courses(id)");
  ensureColumn("assessments", "instructions", "TEXT");
  ensureColumn("assessments", "passing_score", "REAL DEFAULT 75");
  ensureColumn("assessments", "available_at", "TEXT");
  ensureColumn("assessments", "deadline", "TEXT");
  ensureColumn("assessments", "time_limit", "INTEGER");
  ensureColumn("assessments", "allow_retakes", "INTEGER DEFAULT 0");
  ensureColumn("assessments", "max_attempts", "INTEGER DEFAULT 1");
  ensureColumn("assessments", "created_at", "TEXT");
  ensureColumn("assessments", "updated_at", "TEXT");
  ensureColumn("results", "assessment_id", "INTEGER");
  ensureColumn("results", "assessment_title", "TEXT");

  db.exec(ASSESSMENT_SCHEMA);
  rebuildAssessmentsWithArchivedStatus();

  db.exec(`
    UPDATE assessments SET professor_id = created_by WHERE professor_id IS NULL AND created_by IS NOT NULL;
    UPDATE assessments SET course_id = (SELECT s.course_id FROM subjects s WHERE s.id = assessments.subject_id) WHERE course_id IS NULL;
    UPDATE assessments SET deadline = due_date WHERE deadline IS NULL AND due_date IS NOT NULL AND TRIM(due_date) != '';
    UPDATE assessments SET status = LOWER(status) WHERE status IS NOT NULL AND status != LOWER(status);
    UPDATE assessments SET allow_retakes = COALESCE(allow_retakes, 0),
                           max_attempts = COALESCE(max_attempts, 1),
                           passing_score = COALESCE(passing_score, 75),
                           created_at = COALESCE(created_at, strftime('%Y-%m-%dT%H:%M:%fZ','now')),
                           updated_at = COALESCE(updated_at, strftime('%Y-%m-%dT%H:%M:%fZ','now'));
  `);

  migrateLegacyAssessmentQuestions();
}

// =====================================================
// SAMPLE DATA SEEDER & VALUE UPDATER
// =====================================================

export async function seedSampleData(): Promise<void> {
  const defaultPasswordHash = await bcrypt.hash("EduTrack123!", 12);

  const seedTx = db.transaction(() => {
    db.prepare(
      `
      INSERT INTO departments (code, name, description, status)
      VALUES (?, ?, ?, 'Active')
      ON CONFLICT(code) DO UPDATE SET
        name = excluded.name,
        description = excluded.description,
        status = 'Active'
      `
    ).run("COENG", "College of Engineering", "Engineering and computing programs.");

    const coeng = db
      .prepare("SELECT id FROM departments WHERE code = 'COENG'")
      .get() as { id: number };

    db.prepare(
      `
      INSERT INTO users (
        username, password_hash, role, name, roll, email,
        department, status
      )
      VALUES (?, ?, 'admin', ?, ?, ?, ?, 'APPROVED')
      ON CONFLICT(username) DO UPDATE SET
        role = 'admin',
        name = excluded.name,
        roll = excluded.roll,
        email = excluded.email,
        department = excluded.department,
        status = 'APPROVED'
      `
    ).run(
      "admin",
      defaultPasswordHash,
      "EduTrack Administrator",
      "ADM-2026-01",
      "admin@edutrack.edu.ph",
      "College of Engineering"
    );

    db.prepare(
      `
      INSERT INTO courses (code, name, department_id, description, status)
      VALUES (?, ?, ?, ?, 'Active')
      ON CONFLICT(code) DO UPDATE SET
        name = excluded.name,
        department_id = excluded.department_id,
        description = excluded.description,
        status = 'Active'
      `
    ).run(
      "BSCpE",
      "Bachelor of Science in Computer Engineering",
      coeng.id,
      "Hardware, embedded systems, and software engineering."
    );

    const bscpe = db
      .prepare("SELECT id FROM courses WHERE code = 'BSCpE'")
      .get() as { id: number };

    const existingSection = db
      .prepare(
        `SELECT id FROM course_sections WHERE course_id = ? AND section = 'CpE-2A' LIMIT 1`
      )
      .get(bscpe.id) as { id: number } | undefined;

    if (existingSection) {
      db.prepare(
        `UPDATE course_sections SET year_level = '2', section_name = 'CpE-2A', status = 'Active' WHERE id = ?`
      ).run(existingSection.id);
    } else {
      db.prepare(
        `INSERT INTO course_sections (course_id, year_level, section, section_name, status) VALUES (?, '2', 'CpE-2A', 'CpE-2A', 'Active')`
      ).run(bscpe.id);
    }

    let subjDsa = db
      .prepare("SELECT id FROM subjects WHERE code = 'CPE-201' AND course_id = ? LIMIT 1")
      .get(bscpe.id) as { id: number } | undefined;

    if (!subjDsa) {
      const res = db
        .prepare(
          `INSERT INTO subjects (course_id, department, code, name, description, status) VALUES (?, ?, ?, ?, ?, 'Active')`
        )
        .run(
          bscpe.id,
          "College of Engineering",
          "CPE-201",
          "Data Structures and Algorithms",
          "Trees, graphs, sorting, hashing, and complexity."
        );
      subjDsa = { id: Number(res.lastInsertRowid) };
    } else {
      db.prepare(
        `
        UPDATE subjects
        SET department = ?, name = ?, description = ?, status = 'Active'
        WHERE id = ?
        `
      ).run(
        "College of Engineering",
        "Data Structures and Algorithms",
        "Trees, graphs, sorting, hashing, and complexity.",
        subjDsa.id
      );
    }

    const users = [
      {
        username: "prof.reyes",
        role: "professor",
        name: "Engr. Ramon Reyes",
        roll: "FAC-2026-01",
        email: "r.reyes@edutrack.edu.ph",
        department: "College of Engineering",
        course: "BSCpE",
        year_level: null,
        section: "CpE-2A",
        status: "APPROVED",
      },
      {
        username: "2025-1001",
        role: "student",
        name: "Sofia Villanueva",
        roll: "2025-1001",
        email: "sofia.villanueva@edutrack.edu.ph",
        department: "College of Engineering",
        course: "BSCpE",
        year_level: "2",
        section: "CpE-2A",
        status: "APPROVED",
      },
      {
        username: "2025-1002",
        role: "student",
        name: "Liam Santos",
        roll: "2025-1002",
        email: "liam.santos@edutrack.edu.ph",
        department: "College of Engineering",
        course: "BSCpE",
        year_level: "2",
        section: "CpE-2A",
        status: "APPROVED",
      },
    ];

    for (const u of users) {
      db.prepare(
        `
        INSERT INTO users (
          username, password_hash, role, name, roll, email,
          department, course, course_id, year_level, section, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(username) DO UPDATE SET
          role = excluded.role,
          name = excluded.name,
          roll = excluded.roll,
          email = excluded.email,
          department = excluded.department,
          course = excluded.course,
          course_id = excluded.course_id,
          year_level = excluded.year_level,
          section = excluded.section,
          status = excluded.status
        `
      ).run(
        u.username,
        defaultPasswordHash,
        u.role,
        u.name,
        u.roll,
        u.email,
        u.department,
        u.course,
        bscpe.id,
        u.year_level,
        u.section,
        u.status
      );
    }

    const profReyes = db
      .prepare("SELECT id, name FROM users WHERE LOWER(username) = 'prof.reyes'")
      .get() as { id: number; name: string };

    const stuSofia = db
      .prepare("SELECT id, name, roll FROM users WHERE LOWER(username) = '2025-1001'")
      .get() as { id: number; name: string; roll: string };

    let assignDsa = db
      .prepare(
        `SELECT id FROM professor_assignments WHERE professor_id = ? AND subject_id = ? AND section = 'CpE-2A' LIMIT 1`
      )
      .get(profReyes.id, subjDsa.id) as { id: number } | undefined;

    if (!assignDsa) {
      const res = db
        .prepare(
          `
          INSERT INTO professor_assignments (
            professor_id, subject_id, course_id, section, academic_year, semester, status
          ) VALUES (?, ?, ?, 'CpE-2A', '2026-2027', '1st Semester', 'Active')
          `
        )
        .run(profReyes.id, subjDsa.id, bscpe.id);
      assignDsa = { id: Number(res.lastInsertRowid) };
    } else {
      db.prepare(
        `
        UPDATE professor_assignments
        SET course_id = ?, academic_year = '2026-2027', semester = '1st Semester', status = 'Active'
        WHERE id = ?
        `
      ).run(bscpe.id, assignDsa.id);
    }

    const existingEnrollment = db
      .prepare(
        `SELECT id FROM class_enrollments WHERE student_id = ? AND subject_id = ? AND section = 'CpE-2A' LIMIT 1`
      )
      .get(stuSofia.id, subjDsa.id) as { id: number } | undefined;

    if (!existingEnrollment) {
      db.prepare(
        `
        INSERT INTO class_enrollments (
          student_id, assignment_id, offering_id, subject_id, course_id,
          section, academic_year, semester, status, enrolled_by, enrolled_by_name
        ) VALUES (?, ?, ?, ?, ?, 'CpE-2A', '2026-2027', '1st Semester', 'Enrolled', ?, ?)
        `
      ).run(
        stuSofia.id,
        assignDsa.id,
        assignDsa.id,
        subjDsa.id,
        bscpe.id,
        profReyes.id,
        profReyes.name
      );
    }

    const existingMat = db
      .prepare("SELECT id FROM materials WHERE title = 'Week 1: Arrays, Stacks & Queues' LIMIT 1")
      .get() as { id: number } | undefined;

    if (!existingMat) {
      db.prepare(
        `
        INSERT INTO materials (subject_id, title, subject, type, url, author, date)
        VALUES (?, 'Week 1: Arrays, Stacks & Queues', 'Data Structures and Algorithms', 'link', 'https://example.edu/dsa-w1', ?, '2026-12-01')
        `
      ).run(subjDsa.id, profReyes.name);
    } else {
      db.prepare(
        `
        UPDATE materials
        SET subject_id = ?, subject = 'Data Structures and Algorithms', type = 'link',
            url = 'https://example.edu/dsa-w1', author = ?, date = '2026-12-01'
        WHERE id = ?
        `
      ).run(subjDsa.id, profReyes.name, existingMat.id);
    }

    let quiz1 = db
      .prepare("SELECT id FROM assessments WHERE title = 'Quiz 1: Linear & Tree Structures' LIMIT 1")
      .get() as { id: number } | undefined;

    if (!quiz1) {
      const res = db
        .prepare(
          `
          INSERT INTO assessments (subject_id, title, description, assessment_type, total_points, status, created_by, due_date)
          VALUES (?, 'Quiz 1: Linear & Tree Structures', 'Covers arrays, stacks, and tree traversals.', 'quiz', 50, 'published', ?, '2026-12-10')
          `
        )
        .run(subjDsa.id, profReyes.id);
      quiz1 = { id: Number(res.lastInsertRowid) };
    } else {
      db.prepare(
        `
        UPDATE assessments
        SET subject_id = ?, description = 'Covers arrays, stacks, and tree traversals.',
            assessment_type = 'quiz', total_points = 50, status = 'published',
            created_by = ?, due_date = '2026-12-10'
        WHERE id = ?
        `
      ).run(subjDsa.id, profReyes.id, quiz1.id);
    }

    const sampleQuestion = "Average lookup time of a balanced BST?";
    const existingQ = db
      .prepare(
        `
        SELECT id FROM questions
        WHERE COALESCE(NULLIF(TRIM(question_text), ''), question) = ?
        LIMIT 1
        `
      )
      .get(sampleQuestion) as { id: number } | undefined;

    const bstOptions = JSON.stringify(["O(1)", "O(log n)", "O(n)", "O(n log n)"]);

    if (!existingQ) {
      db.prepare(
        `
        INSERT INTO questions (
          assessment_id, subject_id, subject, question_type,
          question, question_text, options_json, correct_answer,
          difficulty, explanation, points
        )
        VALUES (?, ?, 'Data Structures and Algorithms', 'multiple_choice', ?, ?, ?, 'O(log n)', 'Beginner', 'Tree height is O(log n).', 1)
        `
      ).run(quiz1.id, subjDsa.id, sampleQuestion, sampleQuestion, bstOptions);
    } else {
      db.prepare(
        `
        UPDATE questions
        SET assessment_id = ?, subject_id = ?, subject = 'Data Structures and Algorithms',
            question_type = 'multiple_choice', question = ?, question_text = ?,
            options_json = ?, correct_answer = 'O(log n)', difficulty = 'Beginner',
            explanation = 'Tree height is O(log n).', points = 1
        WHERE id = ?
        `
      ).run(quiz1.id, subjDsa.id, sampleQuestion, sampleQuestion, bstOptions, existingQ.id);
    }

    const existingEx = db
      .prepare("SELECT id FROM exercises WHERE title = 'Sum of Even Numbers' LIMIT 1")
      .get() as { id: number } | undefined;

    if (!existingEx) {
      db.prepare(
        `
        INSERT INTO exercises (title, prompt, starter, expected, subject, description, starter_code, total_points)
        VALUES ('Sum of Even Numbers', 'Print sum of even numbers in [2, 5, 8, 11, 14].', 'nums = [2, 5, 8, 11, 14]', '24', 'Data Structures and Algorithms', 'Filter even numbers and sum them.', 'nums = [2, 5, 8, 11, 14]', 100)
        `
      ).run();
    } else {
      db.prepare(
        `
        UPDATE exercises
        SET prompt = 'Print sum of even numbers in [2, 5, 8, 11, 14].',
            starter = 'nums = [2, 5, 8, 11, 14]', expected = '24',
            subject = 'Data Structures and Algorithms',
            description = 'Filter even numbers and sum them.',
            starter_code = 'nums = [2, 5, 8, 11, 14]', total_points = 100
        WHERE id = ?
        `
      ).run(existingEx.id);
    }

    const existingResult = db
      .prepare(
        "SELECT id FROM results WHERE student_id = ? AND subject_id = ? AND date = '2026-12-02' LIMIT 1"
      )
      .get(stuSofia.id, subjDsa.id) as { id: number } | undefined;

    if (!existingResult) {
      db.prepare(
        `
        INSERT INTO results (student_id, roll, student_name, subject, subject_id, score, total, percentage, date)
        VALUES (?, ?, ?, 'Data Structures and Algorithms', ?, 46, 50, 92, '2026-12-02')
        `
      ).run(stuSofia.id, stuSofia.roll, stuSofia.name, subjDsa.id);
    }

    const existingConsult = db
      .prepare(
        "SELECT id FROM consultations WHERE student_id = ? AND topic = 'Tree Traversal Review' LIMIT 1"
      )
      .get(stuSofia.id) as { id: number } | undefined;

    if (!existingConsult) {
      db.prepare(
        `
        INSERT INTO consultations (student_id, student_name, student_roll, professor_id, professor_name, consultation_date, consultation_time, topic, notes, status)
        VALUES (?, ?, ?, ?, ?, '2026-12-08', '14:00', 'Tree Traversal Review', 'Questions on DFS traversal.', 'PENDING')
        `
      ).run(stuSofia.id, stuSofia.name, stuSofia.roll, profReyes.id, profReyes.name);
    }

    const existingEvent = db
      .prepare("SELECT id FROM events WHERE title = 'CPE-201 Practical Exam' LIMIT 1")
      .get() as { id: number } | undefined;

    if (!existingEvent) {
      db.prepare(
        `
        INSERT INTO events (title, date, subject, type, description)
        VALUES ('CPE-201 Practical Exam', '2026-12-11', 'Data Structures and Algorithms', 'Exam', 'Lab 3 coding practical.')
        `
      ).run();
    }

    const existingAnn = db
      .prepare("SELECT id FROM announcements WHERE title = 'Finals Consultation Open' LIMIT 1")
      .get() as { id: number } | undefined;

    if (!existingAnn) {
      db.prepare(
        `
        INSERT INTO announcements (title, body, author, date)
        VALUES ('Finals Consultation Open', 'Consultation slots open for CpE-2A.', ?, '2026-12-04')
        `
      ).run(profReyes.name);
    }

    const existingNotif = db
      .prepare(
        "SELECT id FROM notifications WHERE user_id = ? AND title = 'New Material Posted' LIMIT 1"
      )
      .get(stuSofia.id) as { id: number } | undefined;

    if (!existingNotif) {
      db.prepare(
        `
        INSERT INTO notifications (user_id, target_role, title, message, type, is_read)
        VALUES (?, 'student', 'New Material Posted', 'Week 1 lecture notes are now available.', 'material', 0)
        `
      ).run(stuSofia.id);
    }

    const existingTask = db
      .prepare(
        "SELECT id FROM planner_tasks WHERE user_id = ? AND title = 'Review BST Traversal Notes' LIMIT 1"
      )
      .get(stuSofia.id) as { id: number } | undefined;

    if (!existingTask) {
      db.prepare(
        `
        INSERT INTO planner_tasks (user_id, title, description, due_date, priority, status)
        VALUES (?, 'Review BST Traversal Notes', 'Practice pre-order, in-order, and post-order.', '2026-12-07', 'High', 'PENDING')
        `
      ).run(stuSofia.id);
    }
  });

  seedTx();
  console.log("[database] Sample data seeded and updated.");
}

// =====================================================
// INIT & PROFILE QUERY
// =====================================================

export function initDB(): void {
  db.exec(SCHEMA);
  migrateSchema();
  migrateAssessmentSchema();
  cleanupDatabase();
}

export function getStudentProfileById(userId: number) {
  return db
    .prepare(
      `
      SELECT
        u.id,
        u.username,
        u.name,
        u.role,
        COALESCE(NULLIF(u.roll, ''), 'Not provided') AS student_id,
        COALESCE(
          NULLIF(c.name, ''),
          (SELECT c2.name FROM courses c2 WHERE LOWER(c2.code) = LOWER(u.course) LIMIT 1),
          NULLIF(u.course, ''),
          'Not provided'
        ) AS course_name,
        COALESCE(NULLIF(u.year_level, ''), 'Not provided') AS year_level,
        COALESCE(NULLIF(u.section, ''), 'Not provided') AS section
      FROM users u
      LEFT JOIN courses c ON c.id = u.course_id
      WHERE u.id = ? AND LOWER(u.role) = 'student'
      LIMIT 1
      `
    )
    .get(userId);
}

initDB();

const isMainModule =
  typeof process !== "undefined" &&
  Array.isArray(process.argv) &&
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMainModule) {
  await seedSampleData();
}

// =====================================================
// ASSESSMENT & QUIZ MANAGEMENT SYSTEM
// =====================================================

export type ServiceResult<T> =
  | { ok: true; value: T }
  | { ok: false; code: number; message: string };

class ServiceError extends Error {
  readonly code: number;
  constructor(code: number, message: string) {
    super(message);
    this.code = code;
  }
}

const ASSESSMENT_TYPES = ["quiz", "examination", "assignment", "practical"];
const QUESTION_TYPES = ["multiple_choice", "true_false", "identification", "short_answer"];
const ATTEMPT_GRACE_MS = 15_000;

function guarded<T>(fn: () => T): ServiceResult<T> {
  try {
    return { ok: true, value: fn() };
  } catch (error) {
    if (error instanceof ServiceError) {
      return { ok: false, code: error.code, message: error.message };
    }
    throw error;
  }
}

const nowIso = () => new Date().toISOString();
const round2 = (n: number) => Math.round(n * 100) / 100;
const positiveInt = (v: unknown): number | null => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
};

function parseTs(value: unknown, edge: "start" | "end" = "end"): number | null {
  const raw = String(value ?? "").trim();
  if (!raw) return null;
  let text = raw;
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    text = `${raw}T${edge === "start" ? "00:00:00" : "23:59:59"}`;
  } else if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(raw)) {
    text = raw.replace(" ", "T") + (/(Z|[+-]\d{2}:?\d{2})$/.test(raw) ? "" : "Z");
  }
  const t = new Date(text).getTime();
  return Number.isNaN(t) ? null : t;
}

function parseJsonArray(value: unknown): string[] {
  try {
    const parsed = JSON.parse(String(value ?? "[]"));
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

const normalizeAnswer = (v: unknown) =>
  String(v ?? "").trim().toLowerCase().replace(/\s+/g, " ");

function cleanDate(v: unknown, label: string): string | null {
  const raw = String(v ?? "").trim();
  if (!raw) return null;
  const t = parseTs(raw, "start");
  if (t === null) throw new ServiceError(400, `${label} is not a valid date.`);
  return raw.length === 10 ? raw : new Date(t).toISOString();
}

function notify(userId: number | null, role: string, title: string, message: string) {
  try {
    db.prepare(
      `INSERT INTO notifications (user_id, target_role, title, message, type)
       VALUES (?, ?, ?, ?, 'assessment')`
    ).run(userId, role, title, message);
  } catch {
    /* notifications are best-effort */
  }
}

const eligibleExists = (studentExpr: string) => `
  EXISTS (
    SELECT 1
    FROM class_enrollments ce
    JOIN professor_assignments pa
      ON pa.professor_id = a.professor_id
     AND pa.subject_id = a.subject_id
     AND pa.course_id = a.course_id
     AND LOWER(COALESCE(pa.status, 'active')) = 'active'
    JOIN users su ON su.id = ce.student_id
    WHERE ce.student_id = ${studentExpr}
      AND LOWER(su.role) = 'student'
      AND UPPER(COALESCE(su.status, '')) = 'APPROVED'
      AND LOWER(COALESCE(ce.status, 'enrolled')) = 'enrolled'
      AND ce.course_id = a.course_id
      AND ce.subject_id = a.subject_id
      AND (ce.offering_id IS NULL OR ce.offering_id = pa.id)
  )`;

const STUDENT_ASSESSMENT_SELECT = `
  SELECT a.*, s.name AS subject_name, s.code AS subject_code,
         c.code AS course_code, c.name AS course_name, p.name AS professor_name,
         (SELECT COUNT(*) FROM assessment_questions q WHERE q.assessment_id = a.id) AS question_count
  FROM assessments a
  LEFT JOIN subjects s ON s.id = a.subject_id
  LEFT JOIN courses c ON c.id = a.course_id
  LEFT JOIN users p ON p.id = a.professor_id`;

const deadlineOf = (a: any) => a.deadline ?? a.due_date ?? null;

function attemptExpiry(sub: any, a: any): number | null {
  const limits: number[] = [];
  const started = parseTs(sub.started_at, "start");
  const limit = Number(a.time_limit);
  if (started !== null && limit > 0) limits.push(started + limit * 60_000);
  const dl = parseTs(deadlineOf(a), "end");
  if (dl !== null) limits.push(dl);
  return limits.length ? Math.min(...limits) : null;
}

interface NormalizedQuestion {
  text: string;
  type: string;
  points: number;
  correct: string;
  choices: string[];
  accepted: string[];
  sortOrder: number;
}

function readAssessmentInput(body: Record<string, any>, professorId: number) {
  const subjectId = positiveInt(body.subject_id);
  if (!subjectId) throw new ServiceError(400, "Select one of your assigned subjects.");

  const assigned = db
    .prepare(
      `SELECT DISTINCT course_id FROM professor_assignments
       WHERE professor_id = ? AND subject_id = ? AND LOWER(COALESCE(status, 'active')) = 'active'`
    )
    .all(professorId, subjectId) as Array<{ course_id: number }>;
  if (!assigned.length) throw new ServiceError(403, "You are not assigned to teach this subject.");

  const courseId = positiveInt(body.course_id) ?? Number(assigned[0].course_id);
  if (!assigned.some((r) => Number(r.course_id) === courseId)) {
    throw new ServiceError(403, "You are not assigned to this subject for the selected course.");
  }

  const title = String(body.title ?? "").trim();
  if (!title) throw new ServiceError(400, "Enter the assessment title.");
  if (title.length > 150) throw new ServiceError(400, "Title must be 150 characters or fewer.");

  const description = String(body.description ?? "").trim();
  const instructions = String(body.instructions ?? "").trim();
  if (description.length > 2000 || instructions.length > 4000) {
    throw new ServiceError(400, "Description or instructions are too long.");
  }

  const rawType = String(body.assessment_type ?? "quiz").trim().toLowerCase();
  const aliases: Record<string, string> = {
    exam: "examination",
    "practical assessment": "practical",
    practical_assessment: "practical",
  };
  const assessmentType = aliases[rawType] ?? rawType;
  if (!ASSESSMENT_TYPES.includes(assessmentType)) {
    throw new ServiceError(400, "Choose Quiz, Examination, Assignment or Practical Assessment.");
  }

  const totalPoints = Number(body.total_points);
  if (!Number.isFinite(totalPoints) || totalPoints <= 0 || totalPoints > 10000) {
    throw new ServiceError(400, "Total points must be a number greater than 0.");
  }

  const rawPassing = body.passing_score;
  const passingScore =
    rawPassing === undefined || rawPassing === null || rawPassing === "" ? 75 : Number(rawPassing);
  if (!Number.isFinite(passingScore) || passingScore < 0 || passingScore > 100) {
    throw new ServiceError(400, "Passing score must be a percentage between 0 and 100.");
  }

  const availableAt = cleanDate(body.available_at, "Availability date");
  const deadline = cleanDate(body.deadline, "Deadline");
  const s = parseTs(availableAt, "start");
  const d = parseTs(deadline, "end");
  if (s !== null && d !== null && d <= s) {
    throw new ServiceError(400, "The deadline must be after the availability date.");
  }

  const rawLimit = body.time_limit;
  let timeLimit: number | null = null;
  if (rawLimit !== undefined && rawLimit !== null && rawLimit !== "" && Number(rawLimit) !== 0) {
    timeLimit = Number(rawLimit);
    if (!Number.isInteger(timeLimit) || timeLimit < 1 || timeLimit > 600) {
      throw new ServiceError(400, "Time limit must be between 1 and 600 minutes.");
    }
  }

  const allowRetakes = [true, 1, "1", "true"].includes(body.allow_retakes);
  let maxAttempts = 1;
  if (allowRetakes) {
    maxAttempts = Number(body.max_attempts) || 2;
    if (!Number.isInteger(maxAttempts) || maxAttempts < 2 || maxAttempts > 10) {
      throw new ServiceError(400, "Maximum attempts must be between 2 and 10 when retakes are allowed.");
    }
  }

  return {
    subjectId, courseId, title, description, instructions, assessmentType,
    totalPoints: round2(totalPoints), passingScore, availableAt, deadline,
    timeLimit, allowRetakes: allowRetakes ? 1 : 0, maxAttempts,
  };
}

function readQuestions(raw: unknown[]): NormalizedQuestion[] {
  if (raw.length > 200) throw new ServiceError(400, "An assessment can have at most 200 questions.");
  return raw.map((item: any, index) => {
    const n = index + 1;
    const type = String(item?.question_type ?? "").trim().toLowerCase();
    if (!QUESTION_TYPES.includes(type)) throw new ServiceError(400, `Question ${n}: choose a question type.`);

    const text = String(item?.question_text ?? "").trim();
    if (!text) throw new ServiceError(400, `Question ${n}: enter the question text.`);
    if (text.length > 2000) throw new ServiceError(400, `Question ${n}: the text is too long.`);

    const points = Number(item?.points);
    if (!Number.isFinite(points) || points <= 0 || points > 1000) {
      throw new ServiceError(400, `Question ${n}: points must be greater than 0.`);
    }

    let correct = "";
    let choices: string[] = [];
    let accepted: string[] = [];

    if (type === "multiple_choice") {
      choices = Array.isArray(item.answer_choices)
        ? item.answer_choices.map((c: unknown) => String(c ?? "").trim())
        : [];
      if (choices.length !== 4 || choices.some((c) => !c)) {
        throw new ServiceError(400, `Question ${n}: provide four answer choices.`);
      }
      const idx = Number(item.correct_answer);
      if (!Number.isInteger(idx) || idx < 0 || idx > 3) {
        throw new ServiceError(400, `Question ${n}: select the correct answer.`);
      }
      correct = String(idx);
    } else if (type === "true_false") {
      const v = String(item.correct_answer ?? "").trim().toLowerCase();
      if (v !== "true" && v !== "false") throw new ServiceError(400, `Question ${n}: select True or False.`);
      correct = v;
    } else {
      correct = String(item.correct_answer ?? "").trim();
      if (!correct) throw new ServiceError(400, `Question ${n}: enter the expected answer.`);
      accepted = (Array.isArray(item.accepted_answers) ? item.accepted_answers : [])
        .map((s: unknown) => String(s ?? "").trim())
        .filter(Boolean)
        .slice(0, 20);
    }

    return { text, type, points: round2(points), correct, choices, accepted, sortOrder: index };
  });
}

function insertQuestions(assessmentId: number, questions: NormalizedQuestion[]) {
  const stmt = db.prepare(
    `INSERT INTO assessment_questions
       (assessment_id, question_text, question_type, points, correct_answer, answer_choices, accepted_answers, sort_order, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const now = nowIso();
  for (const q of questions) {
    stmt.run(
      assessmentId, q.text, q.type, q.points, q.correct,
      q.type === "multiple_choice" ? JSON.stringify(q.choices) : null,
      q.accepted.length ? JSON.stringify(q.accepted) : null,
      q.sortOrder, now
    );
  }
}

const shapeQuestion = (q: any) => ({
  ...q,
  answer_choices: parseJsonArray(q.answer_choices),
  accepted_answers: parseJsonArray(q.accepted_answers),
});

function ownedAssessmentRow(professorId: number, id: number): any {
  const row = db.prepare(`SELECT * FROM assessments WHERE id = ?`).get(id) as any;
  if (!row) throw new ServiceError(404, "Assessment not found.");
  if (Number(row.professor_id) !== Number(professorId)) {
    throw new ServiceError(403, "You can only manage assessments you created.");
  }
  return row;
}

function countSubmissions(assessmentId: number): number {
  const r = db
    .prepare(`SELECT COUNT(*) AS n FROM assessment_submissions WHERE assessment_id = ?`)
    .get(assessmentId) as any;
  return Number(r?.n ?? 0);
}

function assertPublishable(assessmentId: number, requireFutureDeadline: boolean) {
  const a = db.prepare(`SELECT * FROM assessments WHERE id = ?`).get(assessmentId) as any;
  const qs = db.prepare(`SELECT points FROM assessment_questions WHERE assessment_id = ?`).all(assessmentId) as any[];
  if (!qs.length) throw new ServiceError(400, "Add at least one question before publishing.");
  const sum = round2(qs.reduce((t, q) => t + Number(q.points), 0));
  if (Math.abs(sum - Number(a.total_points)) > 0.001) {
    throw new ServiceError(400, `Question points add up to ${sum}, but total points is ${a.total_points}. Make them match.`);
  }
  const s = parseTs(a.available_at, "start");
  const d = parseTs(deadlineOf(a), "end");
  if (s !== null && d !== null && d <= s) throw new ServiceError(400, "The deadline must be after the availability date.");
  if (requireFutureDeadline && d !== null && d < Date.now()) {
    throw new ServiceError(400, "The deadline is already in the past.");
  }
}

function loadProfessorAssessment(id: number) {
  const a = db
    .prepare(
      `SELECT a.*, s.name AS subject_name, s.code AS subject_code, c.code AS course_code, c.name AS course_name,
              (SELECT COUNT(*) FROM assessment_submissions x WHERE x.assessment_id = a.id) AS attempt_count
       FROM assessments a
       LEFT JOIN subjects s ON s.id = a.subject_id
       LEFT JOIN courses c ON c.id = a.course_id
       WHERE a.id = ?`
    )
    .get(id) as any;
  const questions = (
    db.prepare(`SELECT * FROM assessment_questions WHERE assessment_id = ? ORDER BY sort_order, id`).all(id) as any[]
  ).map(shapeQuestion);
  return { ...a, deadline: deadlineOf(a), questions };
}

export function listProfessorSubjects(professorId: number): any[] {
  return db
    .prepare(
      `SELECT pa.id AS assignment_id, pa.subject_id, s.name AS subject_name, s.code AS subject_code,
              pa.course_id, c.code AS course_code, c.name AS course_name,
              pa.section, pa.academic_year, pa.semester
       FROM professor_assignments pa
       JOIN subjects s ON s.id = pa.subject_id
       JOIN courses c ON c.id = pa.course_id
       WHERE pa.professor_id = ? AND LOWER(COALESCE(pa.status, 'active')) = 'active'
       ORDER BY s.name, c.code, pa.section`
    )
    .all(professorId) as any[];
}

export function listProfessorAssessments(professorId: number): any[] {
  return db
    .prepare(
      `SELECT a.*, s.name AS subject_name, s.code AS subject_code, c.code AS course_code, c.name AS course_name,
              (SELECT COUNT(*) FROM assessment_questions q WHERE q.assessment_id = a.id) AS question_count,
              (SELECT COUNT(*) FROM assessment_submissions x WHERE x.assessment_id = a.id) AS attempt_count,
              (SELECT COUNT(*) FROM assessment_submissions x WHERE x.assessment_id = a.id AND x.submitted_at IS NOT NULL) AS submitted_count,
              (SELECT COUNT(*) FROM assessment_submissions x WHERE x.assessment_id = a.id AND x.grading_status = 'pending_review') AS pending_review_count,
              (SELECT COUNT(*) FROM users st WHERE LOWER(st.role) = 'student' AND ${eligibleExists("st.id")}) AS eligible_count
       FROM assessments a
       LEFT JOIN subjects s ON s.id = a.subject_id
       LEFT JOIN courses c ON c.id = a.course_id
       WHERE a.created_by = ?
       ORDER BY a.id DESC`
    )
    .all(professorId)
    .map((a: any) => ({ ...a, deadline: deadlineOf(a) }));
}

export function getProfessorAssessment(professorId: number, id: number): ServiceResult<{ assessment: any }> {
  return guarded(() => {
    ownedAssessmentRow(professorId, id);
    return { assessment: loadProfessorAssessment(id) };
  });
}

export function createAssessment(professorId: number, body: Record<string, any>): ServiceResult<{ assessment: any }> {
  const out = guarded(() =>
    db.transaction(() => {
      const input = readAssessmentInput(body, professorId);
      const questions = Array.isArray(body.questions) ? readQuestions(body.questions) : [];
      const now = nowIso();
      const info = db
        .prepare(
          `INSERT INTO assessments
             (professor_id, created_by, subject_id, course_id, title, description, instructions, assessment_type,
              total_points, passing_score, available_at, deadline, due_date, time_limit, allow_retakes, max_attempts,
              status, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?)`
        )
        .run(
          professorId, professorId, input.subjectId, input.courseId, input.title, input.description,
          input.instructions, input.assessmentType, input.totalPoints, input.passingScore,
          input.availableAt, input.deadline, input.deadline, input.timeLimit, input.allowRetakes,
          input.maxAttempts, now, now
        );
      const id = Number(info.lastInsertRowid);
      insertQuestions(id, questions);
      if (String(body.status ?? "").toLowerCase() === "published") {
        assertPublishable(id, true);
        db.prepare(`UPDATE assessments SET status = 'published' WHERE id = ?`).run(id);
      }
      return id;
    })()
  );
  if (!out.ok) return out;
  return { ok: true, value: { assessment: loadProfessorAssessment(out.value) } };
}

export function updateAssessment(professorId: number, id: number, body: Record<string, any>): ServiceResult<{ assessment: any }> {
  const out = guarded(() =>
    db.transaction(() => {
      const existing = ownedAssessmentRow(professorId, id);
      const locked = countSubmissions(id) > 0;
      const input = readAssessmentInput({ ...existing, ...body }, professorId);

      if (
        locked &&
        (input.subjectId !== Number(existing.subject_id) ||
          input.courseId !== Number(existing.course_id) ||
          input.totalPoints !== round2(Number(existing.total_points)) ||
          input.assessmentType !== existing.assessment_type)
      ) {
        throw new ServiceError(409, "Subject, type and total points cannot change after students have started.");
      }
      if (locked && body.questions !== undefined) {
        throw new ServiceError(409, "Questions cannot be changed after students have started.");
      }

      db.prepare(
        `UPDATE assessments SET subject_id = ?, course_id = ?, title = ?, description = ?, instructions = ?,
           assessment_type = ?, total_points = ?, passing_score = ?, available_at = ?, deadline = ?, due_date = ?,
           time_limit = ?, allow_retakes = ?, max_attempts = ?, updated_at = ?
         WHERE id = ?`
      ).run(
        input.subjectId, input.courseId, input.title, input.description, input.instructions,
        input.assessmentType, input.totalPoints, input.passingScore, input.availableAt, input.deadline,
        input.deadline, input.timeLimit, input.allowRetakes, input.maxAttempts, nowIso(), id
      );

      if (Array.isArray(body.questions)) {
        const questions = readQuestions(body.questions);
        db.prepare(`DELETE FROM assessment_questions WHERE assessment_id = ?`).run(id);
        insertQuestions(id, questions);
      }
      if (String(existing.status).toLowerCase() === "published") assertPublishable(id, false);
      return id;
    })()
  );
  if (!out.ok) return out;
  return { ok: true, value: { assessment: loadProfessorAssessment(out.value) } };
}

export function setAssessmentStatus(professorId: number, id: number, status: string): ServiceResult<{ assessment: any }> {
  const out = guarded(() =>
    db.transaction(() => {
      ownedAssessmentRow(professorId, id);
      const next = String(status ?? "published").trim().toLowerCase();
      if (!["draft", "published", "archived"].includes(next)) throw new ServiceError(400, "Invalid status.");
      if (next === "published") assertPublishable(id, true);
      if (next === "draft" && countSubmissions(id) > 0) {
        throw new ServiceError(409, "This assessment already has submissions. Archive it instead.");
      }
      db.prepare(`UPDATE assessments SET status = ?, updated_at = ? WHERE id = ?`).run(next, nowIso(), id);
      return id;
    })()
  );
  if (!out.ok) return out;
  return { ok: true, value: { assessment: loadProfessorAssessment(out.value) } };
}

export function deleteAssessment(professorId: number, id: number): ServiceResult<{ id: number }> {
  return guarded(() =>
    db.transaction(() => {
      ownedAssessmentRow(professorId, id);
      const n = countSubmissions(id);
      if (n > 0) {
        throw new ServiceError(409, `This assessment has ${n} submission(s) and cannot be deleted. Archive it instead.`);
      }
      db.prepare(`DELETE FROM assessment_questions WHERE assessment_id = ?`).run(id);
      db.prepare(`DELETE FROM questions WHERE assessment_id = ?`).run(id);
      db.prepare(`DELETE FROM assessments WHERE id = ?`).run(id);
      return { id };
    })()
  );
}

export function listAssessmentSubmissions(professorId: number, id: number): ServiceResult<{ assessment: any; submissions: any[]; stats: any }> {
  autoSubmitExpiredAttempts();
  return guarded(() => {
    ownedAssessmentRow(professorId, id);
    const assessment = loadProfessorAssessment(id);
    const submissions = db
      .prepare(
        `SELECT s.*, st.name AS student_name, st.username, st.roll AS student_number,
                st.course, st.section, st.year_level
         FROM assessment_submissions s
         JOIN users st ON st.id = s.student_id
         WHERE s.assessment_id = ?
         ORDER BY COALESCE(s.submitted_at, s.started_at) DESC, s.id DESC`
      )
      .all(id) as any[];

    const eligible = db
      .prepare(`SELECT COUNT(*) AS n FROM assessments a, users st WHERE a.id = ? AND LOWER(st.role) = 'student' AND ${eligibleExists("st.id")}`)
      .get(id) as any;
    const submittedStudents = db
      .prepare(`SELECT COUNT(DISTINCT student_id) AS n FROM assessment_submissions WHERE assessment_id = ? AND submitted_at IS NOT NULL`)
      .get(id) as any;

    const eligibleCount = Number(eligible?.n ?? 0);
    const submittedCount = Number(submittedStudents?.n ?? 0);
    return {
      assessment: { ...assessment, questions: undefined },
      submissions,
      stats: {
        eligible: eligibleCount,
        submitted: submittedCount,
        pending: Math.max(0, eligibleCount - submittedCount),
        needs_grading: submissions.filter((s) => s.grading_status === "pending_review").length,
      },
    };
  });
}

export function getSubmissionForProfessor(professorId: number, submissionId: number): ServiceResult<{ submission: any; assessment: any; answers: any[] }> {
  return guarded(() => {
    const sub = db
      .prepare(
        `SELECT s.*, st.name AS student_name, st.username, st.roll AS student_number, st.course, st.section
         FROM assessment_submissions s JOIN users st ON st.id = s.student_id WHERE s.id = ?`
      )
      .get(submissionId) as any;
    if (!sub) throw new ServiceError(404, "Submission not found.");
    ownedAssessmentRow(professorId, Number(sub.assessment_id));
    const a = loadProfessorAssessment(Number(sub.assessment_id));

    const rows = db
      .prepare(
        `SELECT q.id AS question_id, q.question_text, q.question_type, q.points, q.correct_answer,
                q.answer_choices, q.accepted_answers, q.sort_order,
                an.student_answer, an.is_correct, an.points_earned, an.feedback AS answer_feedback
         FROM assessment_questions q
         LEFT JOIN assessment_answers an ON an.question_id = q.id AND an.submission_id = ?
         WHERE q.assessment_id = ?
         ORDER BY q.sort_order, q.id`
      )
      .all(submissionId, sub.assessment_id) as any[];

    return {
      submission: sub,
      assessment: {
        id: a.id, title: a.title, subject_name: a.subject_name, subject_code: a.subject_code,
        total_points: a.total_points, passing_score: a.passing_score, assessment_type: a.assessment_type,
      },
      answers: rows.map((r) => ({
        ...r,
        answer_choices: parseJsonArray(r.answer_choices),
        accepted_answers: parseJsonArray(r.accepted_answers),
      })),
    };
  });
}

export function gradeSubmission(professorId: number, submissionId: number, body: Record<string, any>): ServiceResult<{ id: number }> {
  const out = guarded(() =>
    db.transaction(() => {
      const sub = db.prepare(`SELECT * FROM assessment_submissions WHERE id = ?`).get(submissionId) as any;
      if (!sub) throw new ServiceError(404, "Submission not found.");
      ownedAssessmentRow(professorId, Number(sub.assessment_id));
      if (!sub.submitted_at) throw new ServiceError(409, "This attempt has not been submitted yet.");

      const questions = new Map<number, any>(
        (db.prepare(`SELECT * FROM assessment_questions WHERE assessment_id = ?`).all(sub.assessment_id) as any[]).map((q) => [Number(q.id), q])
      );
      const items = Array.isArray(body.answers) ? body.answers : [];
      const now = nowIso();

      for (const item of items) {
        const qid = Number(item?.question_id);
        const q = questions.get(qid);
        if (!q) throw new ServiceError(400, "One of the graded questions does not belong to this assessment.");
        const pts = Number(item?.points_earned);
        if (!Number.isFinite(pts) || pts < 0 || pts > Number(q.points)) {
          throw new ServiceError(400, `Points must be between 0 and ${q.points}.`);
        }
        db.prepare(`INSERT OR IGNORE INTO assessment_answers (submission_id, question_id, student_answer) VALUES (?, ?, '')`).run(submissionId, qid);
        db.prepare(
          `UPDATE assessment_answers
           SET points_earned = ?, is_correct = ?, feedback = ?, graded_at = ?
           WHERE submission_id = ? AND question_id = ?`
        ).run(
          round2(pts), pts >= Number(q.points) ? 1 : 0,
          item.feedback === undefined ? null : String(item.feedback).trim().slice(0, 1000),
          now, submissionId, qid
        );
      }

      applySubmissionTotals(submissionId, professorId, body.feedback);
      return submissionId;
    })()
  );
  if (!out.ok) return out;
  const sub = db.prepare(`SELECT student_id, assessment_id, grading_status FROM assessment_submissions WHERE id = ?`).get(submissionId) as any;
  if (sub?.grading_status === "graded") {
    const a = db.prepare(`SELECT title FROM assessments WHERE id = ?`).get(sub.assessment_id) as any;
    notify(Number(sub.student_id), "student", "Assessment graded", `Your result for "${a?.title ?? "an assessment"}" is available.`);
  }
  return { ok: true, value: { id: submissionId } };
}

function gradeObjective(q: any, given: string): 0 | 1 | null {
  if (!given) return 0;
  if (q.question_type === "multiple_choice") return Number(given) === Number(q.correct_answer) ? 1 : 0;
  if (q.question_type === "true_false") return normalizeAnswer(given) === normalizeAnswer(q.correct_answer) ? 1 : 0;
  const accepted = [q.correct_answer, ...parseJsonArray(q.accepted_answers)].map(normalizeAnswer);
  return accepted.includes(normalizeAnswer(given)) ? 1 : null;
}

function applySubmissionTotals(submissionId: number, gradedBy: number | null, feedback?: unknown) {
  const sub = db.prepare(`SELECT * FROM assessment_submissions WHERE id = ?`).get(submissionId) as any;
  const a = db.prepare(`SELECT * FROM assessments WHERE id = ?`).get(sub.assessment_id) as any;
  const agg = db
    .prepare(
      `SELECT COALESCE(SUM(an.points_earned), 0) AS earned,
              COALESCE(SUM(CASE WHEN an.is_correct IS NULL THEN 1 ELSE 0 END), 0) AS pending
       FROM assessment_answers an
       JOIN assessment_questions q ON q.id = an.question_id
       WHERE an.submission_id = ?`
    )
    .get(submissionId) as any;

  const total = Number(a.total_points) || 0;
  const earned = Math.min(round2(Number(agg.earned)), total);
  const pct = total > 0 ? round2((earned / total) * 100) : 0;
  const pending = Number(agg.pending) > 0;
  const result = pending ? "pending" : pct >= Number(a.passing_score ?? 75) ? "passed" : "failed";
  const fb = feedback === undefined || feedback === null ? null : String(feedback).trim().slice(0, 2000);

  db.prepare(
    `UPDATE assessment_submissions
     SET total_score = ?, total_points = ?, percentage = ?, grading_status = ?, result_status = ?,
         graded_at = ?, graded_by = ?, feedback = COALESCE(?, feedback)
     WHERE id = ?`
  ).run(
    earned, total, pct, pending ? "pending_review" : "graded", result,
    pending ? null : nowIso(), pending ? null : gradedBy, fb, submissionId
  );

  refreshResultRow(Number(sub.student_id), Number(sub.assessment_id));
}

function refreshResultRow(studentId: number, assessmentId: number) {
  db.prepare(`DELETE FROM results WHERE student_id = ? AND assessment_id = ?`).run(studentId, assessmentId);
  const best = db
    .prepare(
      `SELECT s.*, a.title, a.subject_id, sub.name AS subject_name, u.roll, u.name AS student_name
       FROM assessment_submissions s
       JOIN assessments a ON a.id = s.assessment_id
       JOIN users u ON u.id = s.student_id
       LEFT JOIN subjects sub ON sub.id = a.subject_id
       WHERE s.assessment_id = ? AND s.student_id = ? AND s.grading_status = 'graded'
       ORDER BY s.percentage DESC, s.id DESC LIMIT 1`
    )
    .get(assessmentId, studentId) as any;
  if (!best) return;
  db.prepare(
    `INSERT INTO results (student_id, roll, student_name, subject, subject_id, score, total, percentage, date, assessment_id, assessment_title)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    studentId, best.roll, best.student_name, best.subject_name ?? "General", best.subject_id,
    best.total_score, best.total_points, best.percentage,
    String(best.submitted_at ?? nowIso()).slice(0, 10), assessmentId, best.title
  );
}

function finalizeSubmission(submissionId: number, submittedAt: string) {
  const sub = db.prepare(`SELECT * FROM assessment_submissions WHERE id = ?`).get(submissionId) as any;
  const questions = db.prepare(`SELECT * FROM assessment_questions WHERE assessment_id = ? ORDER BY sort_order, id`).all(sub.assessment_id) as any[];
  const answers = new Map<number, any>(
    (db.prepare(`SELECT * FROM assessment_answers WHERE submission_id = ?`).all(submissionId) as any[]).map((r) => [Number(r.question_id), r])
  );
  const upsert = db.prepare(
    `INSERT INTO assessment_answers (submission_id, question_id, student_answer, is_correct, points_earned, graded_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(submission_id, question_id) DO UPDATE SET
       is_correct = excluded.is_correct, points_earned = excluded.points_earned, graded_at = excluded.graded_at`
  );
  const now = nowIso();

  for (const q of questions) {
    const given = String(answers.get(Number(q.id))?.student_answer ?? "").trim();
    const verdict = gradeObjective(q, given);
    upsert.run(
      submissionId, q.id, given, verdict, verdict === 1 ? Number(q.points) : 0, verdict === null ? null : now
    );
  }

  db.prepare(`UPDATE assessment_submissions SET submitted_at = ? WHERE id = ?`).run(submittedAt, submissionId);
  applySubmissionTotals(submissionId, null);

  const after = db.prepare(`SELECT grading_status FROM assessment_submissions WHERE id = ?`).get(submissionId) as any;
  if (after?.grading_status === "pending_review") {
    const a = db.prepare(`SELECT professor_id, title FROM assessments WHERE id = ?`).get(sub.assessment_id) as any;
    if (a?.professor_id) notify(Number(a.professor_id), "professor", "Submission needs grading", `A student answer in "${a.title}" needs your review.`);
  }
}

export function autoSubmitExpiredAttempts(studentId?: number): void {
  const rows = db
    .prepare(
      `SELECT s.id, s.started_at, a.time_limit, a.deadline, a.due_date
       FROM assessment_submissions s JOIN assessments a ON a.id = s.assessment_id
       WHERE s.submitted_at IS NULL ${studentId ? "AND s.student_id = ?" : ""}`
    )
    .all(...(studentId ? [studentId] : [])) as any[];
  const now = Date.now();
  for (const r of rows) {
    const expiry = attemptExpiry(r, r);
    if (expiry !== null && now > expiry + ATTEMPT_GRACE_MS) {
      db.transaction(() => {
        const cur = db.prepare(`SELECT submitted_at FROM assessment_submissions WHERE id = ?`).get(r.id) as any;
        if (!cur?.submitted_at) finalizeSubmission(Number(r.id), new Date(expiry).toISOString());
      })();
    }
  }
}

function baseAssessmentFields(a: any) {
  return {
    id: a.id,
    title: a.title,
    description: a.description,
    instructions: a.instructions,
    assessment_type: a.assessment_type,
    total_points: a.total_points,
    passing_score: a.passing_score,
    available_at: a.available_at,
    deadline: deadlineOf(a),
    time_limit: a.time_limit,
    allow_retakes: Number(a.allow_retakes) ? 1 : 0,
    subject_id: a.subject_id,
    subject_name: a.subject_name,
    subject_code: a.subject_code,
    course_code: a.course_code,
    professor_name: a.professor_name,
    question_count: Number(a.question_count ?? 0),
    status_raw: a.status,
  };
}

function withStudentState(a: any, subs: any[]) {
  const now = Date.now();
  const start = parseTs(a.available_at, "start");
  const end = parseTs(deadlineOf(a), "end");
  const maxAttempts = Number(a.allow_retakes) ? Math.max(2, Number(a.max_attempts) || 2) : 1;
  const submitted = subs.filter((s) => s.submitted_at);
  const active = subs.find((s) => !s.submitted_at);
  const graded = submitted.filter((s) => s.grading_status === "graded");
  const inWindow = (start === null || now >= start) && (end === null || now <= end);

  let status = "Available";
  if (active) status = "In Progress";
  else if (graded.length) status = "Graded";
  else if (submitted.length) status = "Submitted";
  else if (start !== null && now < start) status = "Upcoming";
  else if (end !== null && now > end) status = "Overdue";

  const canStart =
    Number(a.question_count) > 0 && (active ? true : inWindow && submitted.length < maxAttempts);

  return {
    ...baseAssessmentFields(a),
    status,
    can_start: canStart,
    action: active ? "resume" : submitted.length ? "retake" : "start",
    attempts_used: submitted.length,
    max_attempts: maxAttempts,
    active_submission_id: active ? Number(active.id) : null,
    latest_submission_id: submitted.length ? Number(submitted[submitted.length - 1].id) : null,
    best_percentage: graded.length ? Math.max(...graded.map((s) => Number(s.percentage))) : null,
  };
}

function loadEligible(studentId: number, assessmentId: number): any | undefined {
  return db
    .prepare(
      `${STUDENT_ASSESSMENT_SELECT}
       WHERE a.id = ? AND LOWER(a.status) = 'published' AND a.professor_id IS NOT NULL AND ${eligibleExists("?")}`
    )
    .get(assessmentId, studentId) as any;
}

export function listStudentAssessments(studentId: number): any[] {
  autoSubmitExpiredAttempts(studentId);
  const rows = db
    .prepare(
      `${STUDENT_ASSESSMENT_SELECT}
       WHERE LOWER(a.status) = 'published' AND a.professor_id IS NOT NULL AND ${eligibleExists("?")}
       ORDER BY COALESCE(a.deadline, a.due_date, '9999-12-31') ASC, a.id DESC`
    )
    .all(studentId) as any[];
  const subs = db
    .prepare(`SELECT * FROM assessment_submissions WHERE student_id = ? ORDER BY attempt_number`)
    .all(studentId) as any[];
  return rows.map((a) => withStudentState(a, subs.filter((s) => Number(s.assessment_id) === Number(a.id))));
}

export function getStudentAssessment(studentId: number, id: number): ServiceResult<{ assessment: any }> {
  autoSubmitExpiredAttempts(studentId);
  return guarded(() => {
    const a = loadEligible(studentId, id);
    if (!a) throw new ServiceError(404, "Assessment not found or not available to you.");
    const subs = db
      .prepare(`SELECT * FROM assessment_submissions WHERE student_id = ? AND assessment_id = ? ORDER BY attempt_number`)
      .all(studentId, id) as any[];
    return { assessment: withStudentState(a, subs) };
  });
}

function attemptPayload(submissionId: number) {
  const sub = db.prepare(`SELECT * FROM assessment_submissions WHERE id = ?`).get(submissionId) as any;
  const a = db.prepare(`${STUDENT_ASSESSMENT_SELECT} WHERE a.id = ?`).get(sub.assessment_id) as any;
  const questions = db
    .prepare(
      `SELECT id, question_text, question_type, points, answer_choices, sort_order
       FROM assessment_questions WHERE assessment_id = ? ORDER BY sort_order, id`
    )
    .all(a.id) as any[];
  const saved = db
    .prepare(`SELECT question_id, student_answer FROM assessment_answers WHERE submission_id = ?`)
    .all(submissionId) as any[];
  const answers: Record<string, string> = {};
  for (const r of saved) answers[String(r.question_id)] = String(r.student_answer ?? "");
  const expiry = attemptExpiry(sub, a);

  return {
    submission: {
      id: sub.id, assessment_id: sub.assessment_id, attempt_number: sub.attempt_number, started_at: sub.started_at,
    },
    assessment: baseAssessmentFields(a),
    questions: questions.map((q) => ({
      id: q.id,
      question_text: q.question_text,
      question_type: q.question_type,
      points: q.points,
      answer_choices: q.question_type === "multiple_choice" ? parseJsonArray(q.answer_choices) : [],
      sort_order: q.sort_order,
    })),
    answers,
    expires_at: expiry !== null ? new Date(expiry).toISOString() : null,
    seconds_left: expiry !== null ? Math.max(0, Math.floor((expiry - Date.now()) / 1000)) : null,
  };
}

export function startAssessmentAttempt(studentId: number, assessmentId: number): ServiceResult<{ attempt: any }> {
  autoSubmitExpiredAttempts(studentId);
  const out = guarded(() =>
    db.transaction(() => {
      const a = loadEligible(studentId, assessmentId);
      if (!a) throw new ServiceError(404, "Assessment not found or not available to you.");
      if (!Number(a.question_count)) throw new ServiceError(409, "This assessment has no questions yet.");

      const active = db
        .prepare(`SELECT id FROM assessment_submissions WHERE assessment_id = ? AND student_id = ? AND submitted_at IS NULL`)
        .get(assessmentId, studentId) as any;
      if (active) return Number(active.id);

      const now = Date.now();
      const start = parseTs(a.available_at, "start");
      const end = parseTs(deadlineOf(a), "end");
      if (start !== null && now < start) throw new ServiceError(403, "This assessment is not available yet.");
      if (end !== null && now > end) throw new ServiceError(403, "The deadline for this assessment has passed.");

      const used = db
        .prepare(`SELECT COUNT(*) AS n FROM assessment_submissions WHERE assessment_id = ? AND student_id = ?`)
        .get(assessmentId, studentId) as any;
      const maxAttempts = Number(a.allow_retakes) ? Math.max(2, Number(a.max_attempts) || 2) : 1;
      if (Number(used.n) >= maxAttempts) {
        throw new ServiceError(409, "You have used all attempts for this assessment.");
      }

      const info = db
        .prepare(
          `INSERT INTO assessment_submissions (assessment_id, student_id, attempt_number, started_at, total_points)
           VALUES (?, ?, ?, ?, ?)`
        )
        .run(assessmentId, studentId, Number(used.n) + 1, nowIso(), Number(a.total_points));
      return Number(info.lastInsertRowid);
    })()
  );
  if (!out.ok) return out;
  return { ok: true, value: { attempt: attemptPayload(out.value) } };
}

function loadOwnSubmission(studentId: number, submissionId: number): any {
  const sub = db
    .prepare(`SELECT * FROM assessment_submissions WHERE id = ? AND student_id = ?`)
    .get(submissionId, studentId) as any;
  if (!sub) throw new ServiceError(404, "Submission not found.");
  return sub;
}

function writeAnswers(sub: any, answers: Record<string, unknown>): number {
  const questions = new Map<number, any>(
    (db.prepare(`SELECT id, question_type FROM assessment_questions WHERE assessment_id = ?`).all(sub.assessment_id) as any[]).map((q) => [Number(q.id), q])
  );
  const stmt = db.prepare(
    `INSERT INTO assessment_answers (submission_id, question_id, student_answer) VALUES (?, ?, ?)
     ON CONFLICT(submission_id, question_id) DO UPDATE SET student_answer = excluded.student_answer`
  );
  let saved = 0;
  for (const [key, raw] of Object.entries(answers ?? {})) {
    const q = questions.get(Number(key));
    if (!q) continue;
    const value = String(raw ?? "").trim().slice(0, 5000);
    if (q.question_type === "multiple_choice" && value !== "" && !["0", "1", "2", "3"].includes(value)) continue;
    if (q.question_type === "true_false" && value !== "" && !["true", "false"].includes(value)) continue;
    stmt.run(sub.id, q.id, value);
    saved += 1;
  }
  return saved;
}

export function saveAttemptAnswers(studentId: number, submissionId: number, answers: Record<string, unknown>): ServiceResult<{ saved: number; saved_at: string }> {
  autoSubmitExpiredAttempts(studentId);
  return guarded(() =>
    db.transaction(() => {
      const sub = loadOwnSubmission(studentId, submissionId);
      if (sub.submitted_at) throw new ServiceError(409, "This attempt has already been submitted.");
      return { saved: writeAnswers(sub, answers), saved_at: nowIso() };
    })()
  );
}

export function submitAttempt(studentId: number, submissionId: number, answers?: Record<string, unknown>): ServiceResult<{ result: any }> {
  autoSubmitExpiredAttempts(studentId);
  const out = guarded(() =>
    db.transaction(() => {
      const sub = loadOwnSubmission(studentId, submissionId);
      if (sub.submitted_at) throw new ServiceError(409, "This attempt has already been submitted.");
      const a = db.prepare(`SELECT * FROM assessments WHERE id = ?`).get(sub.assessment_id) as any;
      const expiry = attemptExpiry(sub, a);
      const now = Date.now();
      const expired = expiry !== null && now > expiry + ATTEMPT_GRACE_MS;
      if (!expired && answers && typeof answers === "object") writeAnswers(sub, answers);
      finalizeSubmission(sub.id, new Date(expired && expiry !== null ? expiry : now).toISOString());
      return sub.id as number;
    })()
  );
  if (!out.ok) return out;
  const s = db.prepare(`SELECT * FROM assessment_submissions WHERE id = ?`).get(out.value) as any;
  const graded = s.grading_status === "graded";
  return {
    ok: true,
    value: {
      result: {
        submission_id: s.id,
        submitted_at: s.submitted_at,
        grading_status: s.grading_status,
        result_status: graded ? s.result_status : "pending",
        total_score: graded ? s.total_score : null,
        total_points: s.total_points,
        percentage: graded ? s.percentage : null,
      },
    },
  };
}

function maskSubmission(r: any) {
  const graded = r.grading_status === "graded";
  return {
    id: r.id,
    assessment_id: r.assessment_id,
    assessment_title: r.assessment_title,
    assessment_type: r.assessment_type,
    subject_name: r.subject_name,
    subject_code: r.subject_code,
    professor_name: r.professor_name,
    attempt_number: r.attempt_number,
    started_at: r.started_at,
    submitted_at: r.submitted_at,
    grading_status: r.grading_status,
    result_status: graded ? r.result_status : "pending",
    total_points: r.total_points,
    passing_score: r.passing_score,
    total_score: graded ? r.total_score : null,
    percentage: graded ? r.percentage : null,
    feedback: graded ? r.feedback : null,
    graded_at: r.graded_at,
  };
}

const STUDENT_SUBMISSION_SELECT = `
  SELECT s.*, a.title AS assessment_title, a.assessment_type, a.passing_score,
         sub.name AS subject_name, sub.code AS subject_code, p.name AS professor_name
  FROM assessment_submissions s
  JOIN assessments a ON a.id = s.assessment_id
  LEFT JOIN subjects sub ON sub.id = a.subject_id
  LEFT JOIN users p ON p.id = a.created_by`;

export function listStudentSubmissions(studentId: number): any[] {
  autoSubmitExpiredAttempts(studentId);
  return (
    db.prepare(`${STUDENT_SUBMISSION_SELECT} WHERE s.student_id = ? ORDER BY COALESCE(s.submitted_at, s.started_at) DESC`).all(studentId) as any[]
  ).map(maskSubmission);
}

export function listStudentGrades(studentId: number) {
  autoSubmitExpiredAttempts(studentId);
  const rows = db
    .prepare(`${STUDENT_SUBMISSION_SELECT} WHERE s.student_id = ? AND s.submitted_at IS NOT NULL ORDER BY s.submitted_at DESC`)
    .all(studentId) as any[];

  const grades = rows.map(maskSubmission);
  const best = new Map<number, any>();
  for (const g of grades) {
    if (g.grading_status !== "graded") continue;
    const cur = best.get(g.assessment_id);
    if (!cur || Number(g.percentage) > Number(cur.percentage)) best.set(g.assessment_id, g);
  }
  const bestList = [...best.values()];
  return {
    grades,
    summary: {
      graded_count: bestList.length,
      pending_count: grades.filter((g) => g.grading_status !== "graded").length,
      average: bestList.length ? round2(bestList.reduce((t, g) => t + Number(g.percentage), 0) / bestList.length) : 0,
      passed: bestList.filter((g) => g.result_status === "passed").length,
      failed: bestList.filter((g) => g.result_status === "failed").length,
      best: bestList,
    },
  };
}

export default db;
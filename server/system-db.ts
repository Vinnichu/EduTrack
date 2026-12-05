import fs from 'fs';
import path from "path";
import { db, initDB, DB_PATH } from './db';

declare const process: {
  argv: string[];
  cwd(): string;
  exitCode?: number;
  exit(code?: number): never;
};

const TABLES = [
  'users',
  'departments',
  'courses',
  'subjects',
  'professor_assignments',
  'materials',
  'questions',
  'results',
  'events',
  'announcements',
  'exercises',
  'submissions',
  'consultations',
  'planner_tasks',
  'assessments',
  'notifications',
];

async function main() {
  initDB();
  const command = process.argv[2];

  switch (command) {
    case 'status': {
      const size = fs.statSync(DB_PATH).size;
      console.log(`Database file : ${DB_PATH}`);
      console.log(`Size          : ${(size / 1024).toFixed(1)} KB`);
      const journalMode = db.prepare('PRAGMA journal_mode').get() as { journal_mode: string };
      const foreignKeys = db.prepare('PRAGMA foreign_keys').get() as { foreign_keys: number };
      console.log(`Journal mode  : ${journalMode.journal_mode}`);
      console.log(`Foreign keys  : ${foreignKeys.foreign_keys ? 'ON' : 'OFF'}`);
      console.table(
        TABLES.map((t) => ({
          table: t,
          rows: (db.prepare(`SELECT COUNT(*) AS c FROM ${t}`).get() as { c: number }).c,
        }))
      );
      break;
    }

    case 'users': {
      const rows = db
        .prepare(
          `SELECT id, username, role, status, name, roll,
                  student_id_number, employee_id_number, course, department, created_at
           FROM users
           ORDER BY id`
        )
        .all();
      console.table(rows);
      break;
    }

    case 'assignments': {
      const rows = getAllSubjectAssignments();
      if (rows.length === 0) {
        console.log('No professor-subject assignments found.');
      } else {
        console.table(rows);
      }
      break;
    }

    case 'backup': {
      const dir = path.resolve(process.cwd(), 'backups');
      fs.mkdirSync(dir, { recursive: true });
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      const target = path.join(dir, `edutrack-${stamp}.db`);
      db.prepare('VACUUM INTO ?').run(target);
      console.log(`Backup written to ${target}`);
      break;
    }

    default:
      console.log('Usage: tsx server/system-db.ts <status|users|assignments|backup>');
      process.exitCode = 1;
  }

  db.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

function getAllSubjectAssignments() {
  return db
    .prepare('SELECT * FROM professor_assignments ORDER BY rowid')
    .all();
}

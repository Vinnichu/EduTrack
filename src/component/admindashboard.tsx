import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  BarChart3,
  BookOpen,
  Building2,
  CalendarCheck,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  Database,
  Download,
  Eye,
  EyeOff,
  FileText,
  GraduationCap,
  Layers,
  Megaphone,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Server,
  Settings,
  ShieldCheck,
  Terminal,
  Trash2,
  UserCheck,
  Users,
  X,
  XCircle,
} from "lucide-react";

type AccountStatus = "pending" | "approved" | "rejected";
type AcademicEntityKind = "course" | "department" | "subject";

interface Props {
  currentUser: any;
  activePage: string;
  setActivePage: (page: string) => void;
  dbData: any;
  syncDB: (payload: { action: string; payload?: any }) => Promise<any>;
  downloadCSV: (
    filename: string,
    headers: string[],
    rows: any[][]
  ) => void;
  showToast: (msg: string) => void;
  refreshData?: () => Promise<void>;
  refreshDatabase?: () => Promise<void>;
  apiRequest?: (endpoint: string, options?: RequestInit) => Promise<any>;
  saveAndRefresh?: (endpoint: string, options?: RequestInit) => Promise<any>;
  updateUserStatus?: (
    userId: number,
    status: AccountStatus
  ) => Promise<any>;
}

interface CommonProps {
  showToast: (msg: string) => void;
  refreshDatabase?: () => Promise<void>;
  syncDB?: (payload: { action: string; payload?: any }) => Promise<any>;
  students?: any[];
  courses?: any[];
}

type Role = "student" | "professor" | "admin";

interface SelectOption {
  value: string;
  label: string;
}

interface FieldDef {
  key: string;
  label: string;
  type?: "text" | "select" | "textarea";
  required?: boolean;
  placeholder?: string;
  full?: boolean;
  options?: (form: Record<string, string>) => SelectOption[];
  suggestions?: (form: Record<string, string>) => string[];
}

interface ColumnDef {
  header: string;
  render: (row: any) => React.ReactNode;
}

export interface AccessibleSubjectItem {
  subject: any;
  accessScope: "course-specific" | "general";
  isAssignedToCourse: boolean;
  assignedProfessors: string[];
  assignedTerms: string[];
}

const ACADEMIC_YEARS = ["2025–2026", "2026–2027", "2027–2028"];
const SEMESTERS = ["1st Semester", "2nd Semester", "Summer"];
const defaultYear = ACADEMIC_YEARS[1];

const ENTITY_ENDPOINT_MAP: Record<AcademicEntityKind, string> = {
  course: "/courses",
  department: "/departments",
  subject: "/subjects",
};

const ENTITY_LABEL_MAP: Record<AcademicEntityKind, string> = {
  course: "Course",
  department: "Department",
  subject: "Subject",
};

const safeArray = (value: any): any[] =>
  Array.isArray(value) ? value : [];

const normalizeKey = (value: any): string =>
  String(value ?? "").trim().toLowerCase();

const formatCourseLabel = (course: any): string => {
  if (!course) return "";
  if (course.code && course.name) return `${course.code} — ${course.name}`;
  return String(course.name || course.code || "");
};

const resolveCourseId = (rawValue: string, courses: any[]): number | null => {
  const trimmed = String(rawValue ?? "").trim();
  if (!trimmed) return null;

  const normalized = normalizeKey(trimmed);
  const matched = courses.find((c: any) => {
    const codeKey = normalizeKey(c.code);
    const nameKey = normalizeKey(c.name);
    const combinedEmDash = normalizeKey(`${c.code} — ${c.name}`);
    const combinedHyphen = normalizeKey(`${c.code} - ${c.name}`);
    return (
      String(c.id) === trimmed ||
      codeKey === normalized ||
      nameKey === normalized ||
      combinedEmDash === normalized ||
      combinedHyphen === normalized
    );
  });

  if (matched) return Number(matched.id);

  const numeric = Number(trimmed);
  if (!Number.isNaN(numeric) && numeric > 0) return numeric;

  return null;
};

const formatValue = (value: any): string => {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
};

const formatAnnouncementSchedule = (item: any): string => {
  const rawDate = item.event_date || item.date || item.created_at;
  const rawTime = item.event_time || item.time;

  if (!rawDate && !rawTime) return "—";

  let formattedTime = "";
  if (rawTime) {
    const [hoursStr, minutesStr] = String(rawTime).split(":");
    const hours = Number(hoursStr);
    if (!Number.isNaN(hours) && minutesStr !== undefined) {
      const period = hours >= 12 ? "PM" : "AM";
      const displayHour = hours % 12 || 12;
      formattedTime = `${displayHour}:${minutesStr.slice(0, 2)} ${period}`;
    } else {
      formattedTime = String(rawTime);
    }
  }

  return [rawDate, formattedTime].filter(Boolean).join(" • ");
};

const resolveAccountStatus = (status: unknown): AccountStatus => {
  const normalized = String(status || "approved").trim().toLowerCase();
  if (normalized === "pending") return "pending";
  if (normalized === "rejected") return "rejected";
  return "approved";
};

const resolveStudentCourseInfo = (
  student: any,
  courses: any[]
): { id: number | null; code: string; name: string } => {
  const rawCourseId = student?.course_id ?? student?.courseId ?? null;

  const rawCourseText = normalizeKey(
    student?.course_code || student?.course || student?.program || ""
  );

  const matchedCourse = courses.find((c: any) => {
    if (
      rawCourseId != null &&
      Number(rawCourseId) > 0 &&
      Number(c.id) === Number(rawCourseId)
    ) {
      return true;
    }
    if (!rawCourseText) return false;
    return (
      normalizeKey(c.code) === rawCourseText ||
      normalizeKey(c.name) === rawCourseText ||
      normalizeKey(`${c.code} — ${c.name}`) === rawCourseText ||
      normalizeKey(`${c.code} - ${c.name}`) === rawCourseText
    );
  });

  if (matchedCourse) {
    return {
      id: Number(matchedCourse.id),
      code: matchedCourse.code || "",
      name: matchedCourse.name || "",
    };
  }

  const fallbackLabel = student?.course || student?.program || "";

  return {
    id: rawCourseId != null && Number(rawCourseId) > 0 ? Number(rawCourseId) : null,
    code: student?.course_code || "",
    name: fallbackLabel,
  };
};

const studentMatchesCourseFilter = (
  student: any,
  courseFilterId: string,
  courses: any[]
): boolean => {
  if (courseFilterId === "all") return true;

  const info = resolveStudentCourseInfo(student, courses);
  if (info.id != null && String(info.id) === courseFilterId) {
    return true;
  }

  const targetCourse = courses.find(
    (c: any) => String(c.id) === courseFilterId
  );
  if (!targetCourse) return false;

  const targetKeys = new Set(
    [
      targetCourse.code,
      targetCourse.name,
      `${targetCourse.code} — ${targetCourse.name}`,
      `${targetCourse.code} - ${targetCourse.name}`,
    ]
      .map(normalizeKey)
      .filter(Boolean)
  );

  const studentKeys = [
    student?.course,
    student?.course_code,
    student?.program,
    info.code,
    info.name,
  ]
    .map(normalizeKey)
    .filter(Boolean);

  return studentKeys.some((k) => targetKeys.has(k));
};

// =====================================================
// COURSE-BASED SUBJECT ACCESS HELPERS
// =====================================================

export function resolveStudentCourseId(
  studentOrCourse: any,
  courses: any[]
): number | null {
  if (!studentOrCourse) return null;

  if (
    typeof studentOrCourse === "number" ||
    typeof studentOrCourse === "string"
  ) {
    return resolveCourseId(String(studentOrCourse), courses);
  }

  const info = resolveStudentCourseInfo(studentOrCourse, courses);
  if (info.id != null) return info.id;

  const fallback =
    studentOrCourse?.course_code ||
    studentOrCourse?.course ||
    studentOrCourse?.program ||
    "";
  return resolveCourseId(String(fallback), courses);
}

export function getAccessibleSubjectsForCourse(
  studentOrCourse: any,
  subjects: any[],
  courses: any[],
  assignments: any[] = [],
  filters?: { academicYear?: string; semester?: string }
): AccessibleSubjectItem[] {
  const courseId = resolveStudentCourseId(studentOrCourse, courses);
  const safeSubjects = safeArray(subjects);
  const safeAssignments = safeArray(assignments);

  const matchingAssignments = safeAssignments.filter((a: any) => {
    const matchesCourse =
      courseId != null && Number(a.course_id) === Number(courseId);
    const matchesYear =
      !filters?.academicYear ||
      filters.academicYear === "all" ||
      a.academic_year === filters.academicYear;
    const matchesSem =
      !filters?.semester ||
      filters.semester === "all" ||
      a.semester === filters.semester;
    return matchesCourse && matchesYear && matchesSem;
  });

  return safeSubjects
    .filter((subj: any) => {
      const subjCourseId =
        subj?.course_id !== undefined &&
        subj?.course_id !== null &&
        subj?.course_id !== ""
          ? Number(subj.course_id)
          : null;

      if (subjCourseId === null) return true;
      if (courseId === null) return false;
      return subjCourseId === courseId;
    })
    .map((subj: any) => {
      const subjCourseId =
        subj?.course_id !== undefined &&
        subj?.course_id !== null &&
        subj?.course_id !== ""
          ? Number(subj.course_id)
          : null;

      const subjAssignments = matchingAssignments.filter(
        (a: any) => Number(a.subject_id) === Number(subj.id)
      );

      const assignedProfessors = Array.from(
        new Set(
          subjAssignments.map((a: any) => a.professor_name).filter(Boolean)
        )
      );

      const assignedTerms = Array.from(
        new Set(
          subjAssignments
            .map((a: any) =>
              [a.semester, a.academic_year].filter(Boolean).join(" ")
            )
            .filter(Boolean)
        )
      );

      return {
        subject: subj,
        accessScope: subjCourseId !== null ? "course-specific" : "general",
        isAssignedToCourse: subjAssignments.length > 0,
        assignedProfessors,
        assignedTerms,
      };
    });
}

export function canStudentAccessSubject(
  student: any,
  subject: any,
  courses: any[],
  assignments: any[] = [],
  options?: {
    requireFacultyAssignment?: boolean;
    academicYear?: string;
    semester?: string;
  }
): boolean {
  if (!subject) return false;

  const accessible = getAccessibleSubjectsForCourse(
    student,
    [subject],
    courses,
    assignments,
    {
      academicYear: options?.academicYear,
      semester: options?.semester,
    }
  );

  if (accessible.length === 0) return false;

  if (options?.requireFacultyAssignment) {
    return accessible[0].isAssignedToCourse;
  }

  return true;
}

const includes = (values: any[], term: string): boolean => {
  if (!term) return true;
  return values.some((v) => String(v ?? "").toLowerCase().includes(term));
};

const cn = (...classes: Array<string | false | null | undefined>) =>
  classes.filter(Boolean).join(" ");

const panelClass =
  "panel !rounded-2xl !border !border-slate-200 !bg-white !text-slate-800 !shadow-sm " +
  "dark:!border-slate-800 dark:!bg-slate-900/95 dark:!text-slate-100 dark:!shadow-none";

const subCardClass =
  "rounded-xl border border-slate-200 bg-white p-4 transition " +
  "hover:border-[#c9a227] hover:bg-slate-50/70 " +
  "dark:border-slate-800 dark:bg-slate-950/60 dark:hover:border-[#c9a227] dark:hover:bg-slate-900";

const fieldClass =
  "field !min-h-[42px] !rounded-xl !border !border-slate-200 !bg-white !px-3 !py-2 " +
  "!text-sm !text-slate-800 placeholder:!text-slate-400 " +
  "focus:!border-[#1f3a6b] focus:!outline-none focus:!ring-2 focus:!ring-[#1f3a6b]/15 " +
  "dark:!border-slate-700 dark:!bg-slate-950 dark:!text-slate-100 " +
  "dark:placeholder:!text-slate-500 dark:[color-scheme:dark] " +
  "dark:focus:!border-[#c9a227] dark:focus:!ring-[#c9a227]/20";

const buttonClass =
  "inline-flex min-h-[39px] items-center justify-center gap-2 rounded-xl " +
  "border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 " +
  "transition hover:border-slate-300 hover:bg-slate-50 disabled:cursor-not-allowed " +
  "disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800/90 dark:text-slate-100 " +
  "dark:hover:border-slate-600 dark:hover:bg-slate-800";

const primaryButtonClass =
  "inline-flex min-h-[39px] items-center justify-center gap-2 rounded-xl " +
  "border border-[#1f3a6b] bg-[#1f3a6b] px-4 py-2 text-sm font-semibold text-white " +
  "transition hover:border-[#142850] hover:bg-[#142850] disabled:cursor-not-allowed " +
  "disabled:opacity-60 dark:border-[#c9a227] dark:bg-[#c9a227] dark:text-[#142850] " +
  "dark:hover:border-[#e5be3b] dark:hover:bg-[#e5be3b]";

const mutedText = "text-slate-500 dark:text-slate-400";

const tableWrapClass =
  "table-wrap min-w-0 overflow-x-auto rounded-xl border border-slate-200 bg-white " +
  "dark:border-slate-800 dark:bg-slate-950/50 [&_table]:w-full [&_table]:border-collapse " +
  "[&_th]:whitespace-nowrap [&_th]:bg-slate-50 [&_th]:px-4 [&_th]:py-3 " +
  "[&_th]:text-left [&_th]:text-[11px] [&_th]:font-bold [&_th]:uppercase " +
  "[&_th]:tracking-wide [&_th]:text-slate-500 dark:[&_th]:bg-slate-900 " +
  "dark:[&_th]:text-slate-300 [&_td]:border-t [&_td]:border-slate-100 " +
  "[&_td]:px-4 [&_td]:py-3 [&_td]:text-sm [&_td]:text-slate-700 " +
  "dark:[&_td]:border-slate-800 dark:[&_td]:text-slate-200 " +
  "[&_tbody_tr]:transition [&_tbody_tr:hover]:bg-slate-50 " +
  "dark:[&_tbody_tr:hover]:bg-slate-900/80";

const databaseTableConfig = [
  { id: "users", name: "User Accounts", icon: Users },
  { id: "subjects", name: "Academic Subjects", icon: BookOpen },
  { id: "materials", name: "Learning Materials", icon: Layers },
  { id: "assessments", name: "Assessments", icon: ClipboardList },
  { id: "questions", name: "Question Bank", icon: Database },
  { id: "exercises", name: "Lab Exercises", icon: Terminal },
  { id: "results", name: "Student Results", icon: Activity },
  { id: "consultations", name: "Consultations", icon: CalendarCheck },
  { id: "announcements", name: "Announcements", icon: Megaphone },
  { id: "events", name: "Calendar Events", icon: CalendarDays },
  { id: "submissions", name: "Student Submissions", icon: Download },
];

// =====================================================
// ACADEMIC API & DATA HOOK
// =====================================================

async function academicRequest(endpoint: string, init: RequestInit = {}) {
  const token =
    typeof window !== "undefined"
      ? window.sessionStorage.getItem("mpc_jwt_token") ||
        window.localStorage.getItem("mpc_jwt_token") ||
        window.localStorage.getItem("token")
      : null;
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(init.headers as Record<string, string> | undefined),
  };
  if (token && !headers.Authorization) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`/api/academic${endpoint}`, {
    ...init,
    credentials: "include",
    headers,
    cache: "no-store",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data?.success === false) {
    throw new Error(data?.message || `Request failed (${res.status})`);
  }
  return data;
}

async function runWithSyncFallback<T>(
  apiCall: () => Promise<T>,
  syncDB: ((payload: { action: string; payload?: any }) => Promise<any>) | undefined,
  syncAction: string,
  syncPayload: any
): Promise<T | any> {
  try {
    return await apiCall();
  } catch (apiError: any) {
    if (!syncDB || !syncAction) {
      throw apiError;
    }
    try {
      return await syncDB({ action: syncAction, payload: syncPayload });
    } catch (syncError: any) {
      const primaryMsg = apiError?.message || "API request failed";
      const fallbackMsg = syncError?.message || "Sync fallback failed";
      throw new Error(`${primaryMsg} (Sync fallback also failed: ${fallbackMsg})`);
    }
  }
}

async function saveAcademicEntity(
  kind: AcademicEntityKind,
  id: number | null,
  rawForm: Record<string, string>,
  syncDB?: (payload: { action: string; payload?: any }) => Promise<any>
) {
  const syncActionMap: Record<AcademicEntityKind, string> = {
    course: id ? "update_course" : "add_course",
    department: id ? "update_department" : "add_department",
    subject: id ? "update_subject" : "add_subject",
  };

  const label = ENTITY_LABEL_MAP[kind];
  const code = String(rawForm.code ?? "").trim();
  const name = String(rawForm.name ?? "").trim();
  const description = String(rawForm.description ?? "").trim();

  if (!name) {
    throw new Error(`${label} name is required.`);
  }
  if ((kind === "course" || kind === "department") && !code) {
    throw new Error(`${label} code is required.`);
  }

  const departmentId = rawForm.department_id
    ? Number(rawForm.department_id)
    : null;
  if (kind === "course" && (!departmentId || Number.isNaN(departmentId))) {
    throw new Error("Please select an assigned department before saving.");
  }

  const courseId = rawForm.course_id ? Number(rawForm.course_id) : null;
  const activeStatus =
    String(rawForm.status ?? "active").toLowerCase() === "inactive"
      ? "Inactive"
      : "Active";

  const payload =
    kind === "course"
      ? {
          code,
          name,
          department_id: departmentId,
          description,
          status: activeStatus,
        }
      : kind === "department"
      ? {
          code,
          name,
          description,
          status: activeStatus,
        }
      : {
          code: code || null,
          name,
          description,
          course_id: courseId && !Number.isNaN(courseId) ? courseId : null,
        };

  const endpoint = `${ENTITY_ENDPOINT_MAP[kind]}${id ? `/${id}` : ""}`;

  await runWithSyncFallback(
    () =>
      academicRequest(endpoint, {
        method: id ? "PUT" : "POST",
        body: JSON.stringify(payload),
      }),
    syncDB,
    syncActionMap[kind],
    id ? { id, ...payload } : payload
  );

  return `${label} ${id ? "updated" : "created"}.`;
}

async function deleteAcademicEntity(
  kind: AcademicEntityKind,
  id: number | string,
  syncDB?: (payload: { action: string; payload?: any }) => Promise<any>
) {
  const syncActionMap: Record<AcademicEntityKind, string> = {
    course: "delete_course",
    department: "delete_department",
    subject: "delete_subject",
  };

  await runWithSyncFallback(
    () =>
      academicRequest(`${ENTITY_ENDPOINT_MAP[kind]}/${id}`, {
        method: "DELETE",
      }),
    syncDB,
    syncActionMap[kind],
    { id }
  );

  const label = ENTITY_LABEL_MAP[kind];
  return `${label} deleted.`;
}

function useAcademicData<T>(endpoint: string, pollMs = 20000) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const activePromiseRef = useRef<Promise<T | null> | null>(null);

  const reload = useCallback(async (): Promise<T | null> => {
    if (activePromiseRef.current) {
      return activePromiseRef.current;
    }

    const promise = (async () => {
      try {
        const json = await academicRequest(endpoint);
        setData(json);
        setError(null);
        return json as T;
      } catch (err: any) {
        setError(err?.message || "Unable to load academic records.");
        return null;
      } finally {
        activePromiseRef.current = null;
        setLoading(false);
      }
    })();

    activePromiseRef.current = promise;
    return promise;
  }, [endpoint]);

  useEffect(() => {
    setLoading(true);
    void reload();
    if (!pollMs) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void reload();
      }
    }, pollMs);
    return () => window.clearInterval(timer);
  }, [reload, pollMs]);

  return { data, loading, error, reload };
}

// =====================================================
// SHARED UI PRIMITIVES
// =====================================================

function PageHeader({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow: string;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
      <div className="min-w-0">
        <span className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-[#b18a16] dark:text-[#e5be3b]">
          {eyebrow}
        </span>

        <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
          {title}
        </h2>

        <p className={cn("mt-1 text-sm", mutedText)}>{description}</p>
      </div>

      {action && (
        <div className="flex shrink-0 flex-wrap gap-2">{action}</div>
      )}
    </div>
  );
}

function RefreshActionButton({
  label = "Refresh",
  isRefreshing,
  onRefresh,
}: {
  label?: string;
  isRefreshing: boolean;
  onRefresh: () => void;
}) {
  return (
    <button
      type="button"
      className={buttonClass}
      onClick={onRefresh}
      disabled={isRefreshing}
    >
      <RefreshCw size={15} className={isRefreshing ? "animate-spin" : ""} />
      {isRefreshing ? "Refreshing..." : label}
    </button>
  );
}

function OpenDatabaseActionButton({
  table,
  label = "View Database",
  onOpenTable,
}: {
  table: string;
  label?: string;
  onOpenTable: (tableId: string) => void;
}) {
  return (
    <button
      type="button"
      className={buttonClass}
      onClick={() => onOpenTable(table)}
    >
      <Database size={15} />
      {label}
    </button>
  );
}

function StatCard({
  title,
  value,
  description,
  icon: Icon,
  color = "#1f3a6b",
  onClick,
}: {
  title: string;
  value: React.ReactNode;
  description: string;
  icon: React.ElementType;
  color?: string;
  onClick?: () => void;
}) {
  return (
    <div
      className={cn(
        panelClass,
        "relative overflow-hidden p-5 transition",
        onClick &&
          "cursor-pointer hover:-translate-y-0.5 hover:shadow-md dark:hover:border-slate-700"
      )}
      onClick={onClick}
      onKeyDown={(event) => {
        if (onClick && (event.key === "Enter" || event.key === " ")) {
          event.preventDefault();
          onClick();
        }
      }}
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
      style={{ borderTop: `3px solid ${color}` }}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-slate-500 dark:text-slate-400">
            {title}
          </p>

          <h3 className="mt-2 text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            {value}
          </h3>

          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            {description}
          </p>
        </div>

        <div
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl"
          style={{
            backgroundColor: `${color}22`,
            color,
          }}
        >
          <Icon size={23} />
        </div>
      </div>
    </div>
  );
}

function EmptyState({
  title,
  description,
  icon: Icon = Database,
}: {
  title: string;
  description: string;
  icon?: React.ElementType;
}) {
  return (
    <div className="px-4 py-12 text-center">
      <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-400 dark:bg-slate-800/90 dark:text-slate-400">
        <Icon size={27} />
      </div>

      <h3 className="font-bold text-slate-800 dark:text-slate-100">{title}</h3>

      <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
        {description}
      </p>
    </div>
  );
}

function SearchBox({
  value,
  onChange,
  placeholder = "Search records...",
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}) {
  return (
    <div className="relative w-full">
      <Search
        size={17}
        className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500"
      />

      <input
        className={cn(fieldClass, "w-full pl-10")}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
      />
    </div>
  );
}

function StatusBadge({
  children,
  status,
  tone = "blue",
}: {
  children?: React.ReactNode;
  status?: string;
  tone?: "blue" | "green" | "gold" | "purple" | "red" | "slate";
}) {
  const normalized = String(status || "").toLowerCase();
  const resolvedTone: typeof tone = status
    ? normalized === "active" ||
      normalized === "completed" ||
      normalized === "approved"
      ? "green"
      : normalized === "pending"
      ? "gold"
      : normalized === "rejected"
      ? "red"
      : normalized === "inactive"
      ? "slate"
      : tone
    : tone;

  const tones = {
    blue:
      "border border-blue-200/80 bg-blue-50 text-blue-700 dark:border-blue-800/70 dark:bg-blue-950/70 dark:text-blue-300",
    green:
      "border border-emerald-200/80 bg-emerald-50 text-emerald-700 dark:border-emerald-800/70 dark:bg-emerald-950/70 dark:text-emerald-300",
    gold:
      "border border-amber-200/80 bg-amber-50 text-amber-700 dark:border-amber-800/70 dark:bg-amber-950/70 dark:text-amber-300",
    purple:
      "border border-violet-200/80 bg-violet-50 text-violet-700 dark:border-violet-800/70 dark:bg-violet-950/70 dark:text-violet-300",
    red:
      "border border-red-200/80 bg-red-50 text-red-700 dark:border-red-800/70 dark:bg-red-950/70 dark:text-red-300",
    slate:
      "border border-slate-200/80 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300",
  };

  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-1 text-[10px] font-extrabold tracking-wide",
        tones[resolvedTone]
      )}
    >
      {children ?? String(status || "UNKNOWN").toUpperCase()}
    </span>
  );
}

function Badge({
  children,
  tone = "blue",
}: {
  children: React.ReactNode;
  tone?: "blue" | "green" | "gold" | "purple" | "red" | "slate";
}) {
  return <StatusBadge tone={tone}>{children}</StatusBadge>;
}

function SectionTitle({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <div>
        <h3 className="font-bold text-slate-900 dark:text-white">{title}</h3>

        {description && (
          <p className={cn("mt-1 text-xs", mutedText)}>{description}</p>
        )}
      </div>

      {action}
    </div>
  );
}

function Tabs<T extends string>({
  value,
  onChange,
  tabs,
}: {
  value: T;
  onChange: (id: T) => void;
  tabs: Array<{
    id: T;
    label: string;
    icon: React.ElementType;
    count: number;
  }>;
}) {
  return (
    <div className="flex flex-wrap gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
      {tabs.map((t) => {
        const Icon = t.icon;
        const active = value === t.id;
        return (
          <button
            key={t.id}
            type="button"
            onClick={() => onChange(t.id)}
            className={cn(
              "inline-flex min-h-[38px] items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold transition",
              active
                ? "bg-[#1f3a6b] text-white dark:bg-[#c9a227] dark:text-[#142850]"
                : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800/90 dark:text-slate-300 dark:hover:bg-slate-800"
            )}
          >
            <Icon size={15} />
            <span>{t.label}</span>
            <span
              className={cn(
                "rounded-full px-2 py-0.5 text-[10px]",
                active
                  ? "bg-white/20 text-white dark:bg-[#142850]/15 dark:text-[#142850]"
                  : "bg-white text-slate-700 dark:bg-slate-950 dark:text-slate-200"
              )}
            >
              {t.count}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function DataTable({
  rows,
  columns,
  emptyTitle,
  emptyText,
}: {
  rows: any[];
  columns: ColumnDef[];
  emptyTitle: string;
  emptyText: string;
}) {
  return (
    <div className={tableWrapClass}>
      <table>
        <thead>
          <tr>
            {columns.map((col) => (
              <th key={col.header}>{col.header}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, idx) => (
            <tr key={row.id ?? idx}>
              {columns.map((col) => (
                <td key={col.header}>{col.render(row)}</td>
              ))}
            </tr>
          ))}
          {rows.length === 0 && (
            <tr>
              <td colSpan={columns.length}>
                <EmptyState title={emptyTitle} description={emptyText} />
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

function RowActions({
  onEdit,
  onDelete,
  editLabel = "Edit",
}: {
  onEdit: () => void;
  onDelete: () => void;
  editLabel?: string;
}) {
  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={onEdit}
        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
      >
        <Pencil size={13} />
        {editLabel}
      </button>
      <button
        type="button"
        onClick={onDelete}
        className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-red-500 transition hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/50"
        title="Delete"
        aria-label="Delete record"
      >
        <Trash2 size={15} />
      </button>
    </div>
  );
}

function FormModal({
  title,
  fields,
  form,
  setField,
  saving,
  errorMessage,
  submitLabel,
  onSubmit,
  onClose,
}: {
  title: string;
  fields: FieldDef[];
  form: Record<string, string>;
  setField: (key: string, value: string) => void;
  saving: boolean;
  errorMessage?: string | null;
  submitLabel: string;
  onSubmit: () => void;
  onClose: () => void;
}) {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !saving) {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose, saving]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmit();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="form-modal-title"
    >
      <div
        className={cn(
          panelClass,
          "max-h-[90vh] w-full max-w-xl overflow-y-auto p-6 dark:!border-slate-700 dark:!bg-slate-900"
        )}
      >
        <div className="mb-4 flex items-center justify-between gap-3 border-b border-slate-100 pb-3 dark:border-slate-800">
          <h3
            id="form-modal-title"
            className="text-lg font-extrabold text-slate-900 dark:text-white"
          >
            {title}
          </h3>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            aria-label="Close modal"
          >
            <X size={18} />
          </button>
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700 dark:border-red-900/80 dark:bg-red-950/60 dark:text-red-300"
          >
            {errorMessage}
          </div>
        )}

        <form
          onSubmit={handleSubmit}
          className="grid grid-cols-1 gap-4 sm:grid-cols-2"
        >
          {fields.map((field) => {
            const listId = field.suggestions
              ? `suggest-${field.key}`
              : undefined;
            const suggestions = field.suggestions ? field.suggestions(form) : [];
            const value = form[field.key] ?? "";

            return (
              <div
                key={field.key}
                className={field.full ? "sm:col-span-2" : undefined}
              >
                <label className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  {field.label}
                  {field.required && (
                    <span className="ml-1 text-red-500">*</span>
                  )}
                </label>

                {field.type === "select" ? (
                  <select
                    value={value}
                    onChange={(e) => setField(field.key, e.target.value)}
                    required={field.required}
                    className={cn(fieldClass, "w-full")}
                  >
                    {field.placeholder && (
                      <option value="">{field.placeholder}</option>
                    )}
                    {(field.options ? field.options(form) : []).map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                ) : field.type === "textarea" ? (
                  <textarea
                    rows={3}
                    value={value}
                    onChange={(e) => setField(field.key, e.target.value)}
                    required={field.required}
                    placeholder={field.placeholder}
                    className={cn(fieldClass, "w-full")}
                  />
                ) : (
                  <>
                    <input
                      type="text"
                      list={listId}
                      value={value}
                      onChange={(e) => setField(field.key, e.target.value)}
                      required={field.required}
                      placeholder={field.placeholder}
                      className={cn(fieldClass, "w-full")}
                    />
                    {listId && suggestions.length > 0 && (
                      <datalist id={listId}>
                        {suggestions.map((s) => (
                          <option key={s} value={s} />
                        ))}
                      </datalist>
                    )}
                  </>
                )}
              </div>
            );
          })}

          <div className="mt-2 flex justify-end gap-2 border-t border-slate-100 pt-4 dark:border-slate-800 sm:col-span-2">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className={buttonClass}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className={primaryButtonClass}
            >
              {saving && <RefreshCw size={15} className="animate-spin" />}
              {saving ? "Saving..." : submitLabel}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function ConfirmDialog({
  title,
  message,
  busy,
  onConfirm,
  onCancel,
}: {
  title: string;
  message: string;
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) {
        event.preventDefault();
        onCancel();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [busy, onCancel]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
    >
      <div
        className={cn(
          panelClass,
          "w-full max-w-md p-6 dark:!border-slate-700 dark:!bg-slate-900"
        )}
      >
        <h3
          id="confirm-dialog-title"
          className="text-lg font-extrabold text-slate-900 dark:text-white"
        >
          {title}
        </h3>
        <p className={cn("mt-2 text-sm leading-6", mutedText)}>{message}</p>
        <div className="mt-6 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className={buttonClass}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className="inline-flex min-h-[39px] items-center justify-center gap-2 rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {busy && <RefreshCw size={15} className="animate-spin" />}
            {busy ? "Working..." : "Confirm"}
          </button>
        </div>
      </div>
    </div>
  );
}

// =====================================================
// REUSABLE CRUD HOOK FOR ACADEMIC SUB-VIEWS
// =====================================================

function useCrud(
  reload: () => Promise<any>,
  showToast: (m: string) => void,
  refreshDatabase?: () => Promise<void>,
  syncDB?: (payload: { action: string; payload?: any }) => Promise<any>
) {
  const [saving, setSaving] = useState(false);
  const [confirm, setConfirm] = useState<null | {
    title: string;
    message: string;
    run: () => Promise<any>;
  }>(null);
  const [confirming, setConfirming] = useState(false);

  const afterChange = useCallback(
    async (alsoGlobal: boolean) => {
      await reload();
      if (alsoGlobal && refreshDatabase) await refreshDatabase();
    },
    [reload, refreshDatabase]
  );

  const save = useCallback(
    async (
      endpoint: string,
      id: number | null,
      body: any,
      okMessage: string,
      alsoGlobal = false,
      syncFallback?: { action: string; payload: any }
    ) => {
      setSaving(true);
      try {
        await runWithSyncFallback(
          () =>
            academicRequest(id ? `${endpoint}/${id}` : endpoint, {
              method: id ? "PUT" : "POST",
              body: JSON.stringify(body),
            }),
          syncFallback ? syncDB : undefined,
          syncFallback?.action ?? "",
          syncFallback?.payload
        );
        showToast(okMessage);
        await afterChange(alsoGlobal);
        return true;
      } catch (err: any) {
        showToast(err?.message || "Unable to save changes.");
        return false;
      } finally {
        setSaving(false);
      }
    },
    [afterChange, showToast, syncDB]
  );

  const askDelete = useCallback(
    (
      title: string,
      message: string,
      endpoint: string,
      okMessage: string,
      alsoGlobal = false,
      syncFallback?: { action: string; payload: any }
    ) =>
      setConfirm({
        title,
        message,
        run: async () => {
          await runWithSyncFallback(
            () => academicRequest(endpoint, { method: "DELETE" }),
            syncFallback ? syncDB : undefined,
            syncFallback?.action ?? "",
            syncFallback?.payload
          );
          showToast(okMessage);
          await afterChange(alsoGlobal);
        },
      }),
    [afterChange, showToast, syncDB]
  );

  const runConfirm = useCallback(async () => {
    if (!confirm) return;
    setConfirming(true);
    try {
      await confirm.run();
    } catch (err: any) {
      showToast(err?.message || "Unable to complete the action.");
    } finally {
      setConfirming(false);
      setConfirm(null);
    }
  }, [confirm, showToast]);

  const cancelConfirm = useCallback(() => {
    if (!confirming) setConfirm(null);
  }, [confirming]);

  const dialog = confirm ? (
    <ConfirmDialog
      title={confirm.title}
      message={confirm.message}
      busy={confirming}
      onConfirm={runConfirm}
      onCancel={cancelConfirm}
    />
  ) : null;

  return { saving, save, askDelete, dialog };
}

// =====================================================
// COURSE-BASED SUBJECT ACCESS PANEL
// =====================================================

export function CourseSubjectAccessPanel({
  courses,
  subjects,
  students,
  assignments = [],
}: {
  courses: any[];
  subjects: any[];
  students: any[];
  assignments?: any[];
}) {
  const [selectedCourseId, setSelectedCourseId] = useState<string>(() =>
    courses[0]?.id ? String(courses[0].id) : ""
  );
  const [semesterFilter, setSemesterFilter] = useState<string>("all");
  const [yearFilter, setYearFilter] = useState<string>("all");
  const [query, setQuery] = useState<string>("");

  useEffect(() => {
    if (!selectedCourseId && courses[0]?.id) {
      setSelectedCourseId(String(courses[0].id));
    }
  }, [courses, selectedCourseId]);

  const selectedCourse = useMemo(
    () => courses.find((c: any) => String(c.id) === selectedCourseId) || null,
    [courses, selectedCourseId]
  );

  const enrolledStudentsCount = useMemo(() => {
    if (!selectedCourseId) return 0;
    return students.filter((s: any) =>
      studentMatchesCourseFilter(s, selectedCourseId, courses)
    ).length;
  }, [students, selectedCourseId, courses]);

  const accessibleItems = useMemo(() => {
    const base = getAccessibleSubjectsForCourse(
      selectedCourseId || null,
      subjects,
      courses,
      assignments,
      { academicYear: yearFilter, semester: semesterFilter }
    );

    const term = query.trim().toLowerCase();
    if (!term) return base;

    return base.filter(({ subject, assignedProfessors }) =>
      includes(
        [
          subject.code,
          subject.name,
          subject.description,
          ...assignedProfessors,
        ],
        term
      )
    );
  }, [
    selectedCourseId,
    subjects,
    courses,
    assignments,
    yearFilter,
    semesterFilter,
    query,
  ]);

  const courseSpecificCount = accessibleItems.filter(
    (i) => i.accessScope === "course-specific"
  ).length;

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="ADMINISTRATION / ACCESS CONTROL"
        title="Course-Based Subject Access"
        description="Verify which subjects students in a given course can access, including shared subjects and professor assignments."
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard
          title="Accessible Subjects"
          value={accessibleItems.length}
          description={
            selectedCourse
              ? `For ${selectedCourse.code}`
              : "General subjects only"
          }
          icon={BookOpen}
          color="#1f3a6b"
        />

        <StatCard
          title="Course-Specific Subjects"
          value={courseSpecificCount}
          description="Bound directly to selected course"
          icon={GraduationCap}
          color="#0d9488"
        />

        <StatCard
          title="Enrolled Students"
          value={enrolledStudentsCount}
          description="Matched to selected course"
          icon={Users}
          color="#7c3aed"
        />
      </div>

      <section className={cn(panelClass, "min-w-0 space-y-4 p-5")}>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
          <select
            className={cn(fieldClass, "w-full")}
            value={selectedCourseId}
            onChange={(e) => setSelectedCourseId(e.target.value)}
            aria-label="Select course for subject access"
          >
            {courses.length === 0 && (
              <option value="">No courses configured</option>
            )}
            {courses.map((c: any) => (
              <option key={c.id} value={String(c.id)}>
                {formatCourseLabel(c)}
              </option>
            ))}
          </select>

          <select
            className={cn(fieldClass, "w-full")}
            value={semesterFilter}
            onChange={(e) => setSemesterFilter(e.target.value)}
            aria-label="Filter by semester"
          >
            <option value="all">All semesters</option>
            {SEMESTERS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <select
            className={cn(fieldClass, "w-full")}
            value={yearFilter}
            onChange={(e) => setYearFilter(e.target.value)}
            aria-label="Filter by academic year"
          >
            <option value="all">All academic years</option>
            {ACADEMIC_YEARS.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>

          <SearchBox
            value={query}
            onChange={setQuery}
            placeholder="Search subject or professor..."
          />
        </div>

        <DataTable
          rows={accessibleItems}
          emptyTitle="No accessible subjects found"
          emptyText="Adjust the selected course, term filters, or search query."
          columns={[
            {
              header: "Code",
              render: (item: AccessibleSubjectItem) => (
                <b>{item.subject.code || "—"}</b>
              ),
            },
            {
              header: "Subject",
              render: (item: AccessibleSubjectItem) => (
                <>
                  <div className="font-semibold">{item.subject.name}</div>
                  {item.subject.description && (
                    <small className={mutedText}>{item.subject.description}</small>
                  )}
                </>
              ),
            },
            {
              header: "Access Scope",
              render: (item: AccessibleSubjectItem) =>
                item.accessScope === "course-specific" ? (
                  <Badge tone="blue">
                    {selectedCourse?.code || "COURSE"} ONLY
                  </Badge>
                ) : (
                  <Badge tone="slate">GENERAL / ALL COURSES</Badge>
                ),
            },
            {
              header: "Assigned Faculty",
              render: (item: AccessibleSubjectItem) =>
                item.assignedProfessors.length > 0 ? (
                  <>
                    <div className="font-medium">
                      {item.assignedProfessors.join(", ")}
                    </div>
                    {item.assignedTerms.length > 0 && (
                      <small className={mutedText}>
                        {item.assignedTerms.join(" • ")}
                      </small>
                    )}
                  </>
                ) : (
                  <span className={mutedText}>No faculty assigned</span>
                ),
            },
            {
              header: "Student Access",
              render: (item: AccessibleSubjectItem) => (
                <StatusBadge
                  tone={item.isAssignedToCourse ? "green" : "gold"}
                >
                  {item.isAssignedToCourse
                    ? "GRANTED (ACTIVE)"
                    : "GRANTED (UNASSIGNED)"}
                </StatusBadge>
              ),
            },
          ]}
        />
      </section>
    </div>
  );
}

// =====================================================
// COURSE TAB: Courses, Departments, Subjects
// =====================================================

type CourseTab = "courses" | "departments" | "subjects";
type CourseModal = {
  kind: AcademicEntityKind;
  id: number | null;
} | null;

export function CourseManagement({
  showToast,
  refreshDatabase,
  syncDB,
  courses: externalCourses = [],
  onAssignSubject,
}: CommonProps & {
  onAssignSubject?: (subjectRow: any) => void;
  onSelectCourseStudents?: (courseId: string) => void;
}) {
  const { data, loading, error, reload } = useAcademicData<any>(
    "/overview",
    20000
  );
  const crud = useCrud(reload, showToast, refreshDatabase, syncDB);

  const [tab, setTab] = useState<CourseTab>("courses");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [departmentFilter, setDepartmentFilter] = useState("all");
  const [modal, setModal] = useState<CourseModal>(null);
  const [form, setForm] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submittingForm, setSubmittingForm] = useState(false);

  const departments: any[] = data?.departments ?? [];
  const courses: any[] =
    Array.isArray(data?.courses) && data.courses.length > 0
      ? data.courses
      : externalCourses;
  const subjects: any[] = data?.subjects ?? [];

  const term = search.trim().toLowerCase();

  const filteredCourses = useMemo(
    () =>
      courses.filter(
        (c) =>
          includes([c.code, c.name, c.department_name, c.description], term) &&
          (statusFilter === "all" ||
            String(c.status || "").toLowerCase() === statusFilter) &&
          (departmentFilter === "all" ||
            String(c.department_id) === departmentFilter)
      ),
    [courses, term, statusFilter, departmentFilter]
  );

  const filteredDepartments = useMemo(
    () =>
      departments.filter(
        (d) =>
          includes([d.code, d.name, d.description], term) &&
          (statusFilter === "all" ||
            String(d.status || "").toLowerCase() === statusFilter)
      ),
    [departments, term, statusFilter]
  );

  const filteredSubjects = useMemo(
    () =>
      subjects.filter((s) =>
        includes(
          [s.code, s.name, s.course_code, s.course_name, s.description],
          term
        )
      ),
    [subjects, term]
  );

  const setField = (key: string, value: string) => {
    setFormError(null);
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const openModal = (kind: AcademicEntityKind, row?: any) => {
    setFormError(null);
    setModal({ kind, id: row?.id ?? null });
    if (kind === "department")
      setForm({
        code: row?.code ?? "",
        name: row?.name ?? "",
        description: row?.description ?? "",
        status: String(row?.status ?? "active").toLowerCase(),
      });
    if (kind === "course")
      setForm({
        code: row?.code ?? "",
        name: row?.name ?? "",
        department_id: row?.department_id
          ? String(row.department_id)
          : departments[0]?.id
          ? String(departments[0].id)
          : "",
        description: row?.description ?? "",
        status: String(row?.status ?? "active").toLowerCase(),
      });
    if (kind === "subject")
      setForm({
        code: row?.code ?? "",
        name: row?.name ?? "",
        course_id: row?.course_id ? String(row.course_id) : "",
        description: row?.description ?? "",
      });
  };

  const closeModal = useCallback(() => {
    if (!submittingForm && !crud.saving) {
      setFormError(null);
      setModal(null);
    }
  }, [submittingForm, crud.saving]);

  const statusOptions = () => [
    { value: "active", label: "Active" },
    { value: "inactive", label: "Inactive" },
  ];

  const fieldsFor = (kind: AcademicEntityKind): FieldDef[] => {
    if (kind === "department")
      return [
        {
          key: "code",
          label: "Department Code",
          required: true,
          placeholder: "e.g., COE",
        },
        {
          key: "name",
          label: "Department Name",
          required: true,
          placeholder: "e.g., Computer Engineering",
        },
        {
          key: "status",
          label: "Status",
          type: "select",
          options: statusOptions,
        },
        {
          key: "description",
          label: "Description",
          type: "textarea",
          full: true,
        },
      ];
    if (kind === "course")
      return [
        {
          key: "code",
          label: "Course Code",
          required: true,
          placeholder: "e.g., BSCpE",
        },
        {
          key: "name",
          label: "Course Name",
          required: true,
          placeholder: "e.g., Bachelor of Science in Computer Engineering",
        },
        {
          key: "department_id",
          label: "Assigned Department",
          type: "select",
          required: true,
          placeholder: "Select department...",
          options: () =>
            departments.map((d) => ({
              value: String(d.id),
              label: `${d.code} — ${d.name}`,
            })),
        },
        {
          key: "status",
          label: "Status",
          type: "select",
          options: statusOptions,
        },
        {
          key: "description",
          label: "Description",
          type: "textarea",
          full: true,
        },
      ];
    return [
      {
        key: "code",
        label: "Subject Code",
        placeholder: "e.g., CPE 101",
      },
      {
        key: "name",
        label: "Subject Name",
        required: true,
        placeholder: "e.g., Computer Programming 1",
      },
      {
        key: "course_id",
        label: "Course",
        type: "select",
        full: true,
        placeholder: "— Not tied to a specific course —",
        options: () =>
          courses.map((c) => ({
            value: String(c.id),
            label: `${c.code} — ${c.name}`,
          })),
      },
      {
        key: "description",
        label: "Description",
        type: "textarea",
        full: true,
      },
    ];
  };

  const submit = async () => {
    if (!modal || submittingForm) return;
    setSubmittingForm(true);
    setFormError(null);
    try {
      const message = await saveAcademicEntity(
        modal.kind,
        modal.id,
        form,
        syncDB
      );
      showToast(message);
      await reload();
      if (refreshDatabase) await refreshDatabase();
      setModal(null);
    } catch (err: any) {
      const msg = err?.message || "Unable to save changes.";
      setFormError(msg);
      showToast(msg);
    } finally {
      setSubmittingForm(false);
    }
  };

  const confirmDelete = (kind: AcademicEntityKind, row: any) => {
    const syncActionMap: Record<AcademicEntityKind, string> = {
      course: "delete_course",
      department: "delete_department",
      subject: "delete_subject",
    };
    const label = ENTITY_LABEL_MAP[kind].toLowerCase();
    crud.askDelete(
      `Delete ${label}?`,
      `Delete ${label} "${row.name}"? This cannot be undone. Records that still depend on it will block the deletion.`,
      `${ENTITY_ENDPOINT_MAP[kind]}/${row.id}`,
      `${ENTITY_LABEL_MAP[kind]} deleted.`,
      true,
      { action: syncActionMap[kind], payload: { id: row.id } }
    );
  };

  const addLabel = {
    courses: "Add Course",
    departments: "Add Department",
    subjects: "Add Subject",
  }[tab];
  const addKind: AcademicEntityKind = {
    courses: "course",
    departments: "department",
    subjects: "subject",
  }[tab] as AcademicEntityKind;

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="ADMINISTRATION / ACADEMICS"
        title="Course Management"
        description="Manage courses, departments, and subjects."
        action={
          <>
            <button
              type="button"
              className={buttonClass}
              onClick={() => {
                void reload();
                if (refreshDatabase) void refreshDatabase();
              }}
            >
              <RefreshCw size={15} /> Refresh
            </button>
            <button
              type="button"
              className={primaryButtonClass}
              onClick={() => openModal(addKind)}
              disabled={loading}
            >
              <Plus size={16} /> {addLabel}
            </button>
          </>
        }
      />

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900/80 dark:bg-red-950/60 dark:text-red-300">
          {error}
        </div>
      )}

      <section className={cn(panelClass, "min-w-0 space-y-4 p-5")}>
        <Tabs
          value={tab}
          onChange={(id) => {
            setTab(id);
            setSearch("");
            setStatusFilter("all");
          }}
          tabs={[
            {
              id: "courses",
              label: "Courses",
              icon: GraduationCap,
              count: courses.length,
            },
            {
              id: "departments",
              label: "Departments",
              icon: Building2,
              count: departments.length,
            },
            {
              id: "subjects",
              label: "Subjects",
              icon: BookOpen,
              count: subjects.length,
            },
          ]}
        />

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div
            className={tab === "subjects" ? "sm:col-span-3" : "sm:col-span-1"}
          >
            <SearchBox
              value={search}
              onChange={setSearch}
              placeholder={`Search ${tab}...`}
            />
          </div>
          {tab !== "subjects" && (
            <select
              className={cn(fieldClass, "w-full")}
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter by status"
            >
              <option value="all">All statuses</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          )}
          {tab === "courses" && (
            <select
              className={cn(fieldClass, "w-full")}
              value={departmentFilter}
              onChange={(e) => setDepartmentFilter(e.target.value)}
              aria-label="Filter by department"
            >
              <option value="all">All departments</option>
              {departments.map((d) => (
                <option key={d.id} value={String(d.id)}>
                  {d.name}
                </option>
              ))}
            </select>
          )}
        </div>

        {loading && !courses.length ? (
          <p className={cn("py-10 text-center text-sm", mutedText)}>
            Loading academic records...
          </p>
        ) : tab === "courses" ? (
          <DataTable
            rows={filteredCourses}
            emptyTitle="No courses found"
            emptyText="Add a course or change your filters."
            columns={[
              { header: "Code", render: (c) => <b>{c.code}</b> },
              {
                header: "Course Name",
                render: (c) => (
                  <>
                    <div className="font-semibold">{c.name}</div>
                    {c.description && (
                      <small className={mutedText}>{c.description}</small>
                    )}
                  </>
                ),
              },
              { header: "Department", render: (c) => c.department_name },
              { header: "Subjects", render: (c) => c.subject_count ?? 0 },
              {
                header: "Status",
                render: (c) => <StatusBadge status={c.status} />,
              },
              {
                header: "Actions",
                render: (c) => (
                  <RowActions
                    onEdit={() => openModal("course", c)}
                    onDelete={() => confirmDelete("course", c)}
                  />
                ),
              },
            ]}
          />
        ) : tab === "departments" ? (
          <DataTable
            rows={filteredDepartments}
            emptyTitle="No departments found"
            emptyText="Add a department or change your filters."
            columns={[
              { header: "Code", render: (d) => <b>{d.code}</b> },
              {
                header: "Department Name",
                render: (d) => (
                  <>
                    <div className="font-semibold">{d.name}</div>
                    {d.description && (
                      <small className={mutedText}>{d.description}</small>
                    )}
                  </>
                ),
              },
              { header: "Courses", render: (d) => d.course_count ?? 0 },
              {
                header: "Status",
                render: (d) => <StatusBadge status={d.status} />,
              },
              {
                header: "Actions",
                render: (d) => (
                  <RowActions
                    onEdit={() => openModal("department", d)}
                    onDelete={() => confirmDelete("department", d)}
                  />
                ),
              },
            ]}
          />
        ) : (
          <DataTable
            rows={filteredSubjects}
            emptyTitle="No subjects found"
            emptyText="Add a subject or change your search."
            columns={[
              { header: "Code", render: (s) => <b>{s.code || "—"}</b> },
              {
                header: "Subject Name",
                render: (s) => (
                  <>
                    <div className="font-semibold">{s.name}</div>
                    {s.description && (
                      <small className={mutedText}>{s.description}</small>
                    )}
                  </>
                ),
              },
              {
                header: "Course",
                render: (s) =>
                  s.course_code ? (
                    <Badge>{s.course_code}</Badge>
                  ) : (
                    <span className={mutedText}>Any course</span>
                  ),
              },
              { header: "Department", render: (s) => s.department || "—" },
              {
                header: "Actions",
                render: (s) => (
                  <div className="flex items-center gap-2">
                    {onAssignSubject && (
                      <button
                        type="button"
                        onClick={() => onAssignSubject(s)}
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 text-xs font-semibold text-blue-700 transition hover:bg-blue-100 dark:border-blue-800/80 dark:bg-blue-950/70 dark:text-blue-300 dark:hover:bg-blue-900/70"
                      >
                        <UserCheck size={13} /> Assign
                      </button>
                    )}
                    <RowActions
                      onEdit={() => openModal("subject", s)}
                      onDelete={() => confirmDelete("subject", s)}
                    />
                  </div>
                ),
              },
            ]}
          />
        )}
      </section>

      {modal && (
        <FormModal
          title={`${modal.id ? "Edit" : "Add"} ${ENTITY_LABEL_MAP[modal.kind]}`}
          fields={fieldsFor(modal.kind)}
          form={form}
          setField={setField}
          saving={submittingForm || crud.saving}
          errorMessage={formError}
          submitLabel={modal.id ? "Save Changes" : "Create"}
          onSubmit={submit}
          onClose={closeModal}
        />
      )}
      {crud.dialog}
    </div>
  );
}

// =====================================================
// PROFESSOR TAB: Course Subject Assignments & Faculty
// =====================================================

type ProfTab = "assignments" | "faculty";

export function ProfessorAssignmentManagement({
  showToast,
  refreshDatabase,
  syncDB,
  onManageAccounts,
  initialSubject,
  onClearInitialSubject,
}: CommonProps & {
  onManageAccounts?: () => void;
  initialSubject?: any;
  onClearInitialSubject?: () => void;
}) {
  const { data, loading, error, reload } = useAcademicData<any>(
    "/overview",
    20000
  );
  const crud = useCrud(reload, showToast, refreshDatabase, syncDB);

  const [tab, setTab] = useState<ProfTab>("assignments");
  const [search, setSearch] = useState("");
  const [courseFilter, setCourseFilter] = useState("all");
  const [semesterFilter, setSemesterFilter] = useState("all");
  const [yearFilter, setYearFilter] = useState("all");
  const [assignmentModalId, setAssignmentModalId] = useState<
    number | "new" | null
  >(null);
  const [form, setForm] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const courses: any[] = data?.courses ?? [];
  const subjects: any[] = data?.subjects ?? [];
  const professors: any[] = data?.professors ?? [];
  const assignments: any[] = data?.assignments ?? [];

  useEffect(() => {
    if (!initialSubject) return;
    const matchedCourse = courses.find(
      (c) => Number(c.id) === Number(initialSubject.course_id)
    );
    setTab("assignments");
    setFormError(null);
    setAssignmentModalId("new");
    setForm({
      professor_id: "",
      subject_id: initialSubject.id ? String(initialSubject.id) : "",
      course_id: matchedCourse
        ? formatCourseLabel(matchedCourse)
        : initialSubject.course_id
        ? String(initialSubject.course_id)
        : "",
      academic_year: defaultYear,
      semester: SEMESTERS[0],
    });
    onClearInitialSubject?.();
  }, [initialSubject, onClearInitialSubject, courses]);

  const term = search.trim().toLowerCase();

  const matchesFilters = useCallback(
    (row: any) =>
      (courseFilter === "all" || String(row.course_id) === courseFilter) &&
      (semesterFilter === "all" || row.semester === semesterFilter) &&
      (yearFilter === "all" || row.academic_year === yearFilter),
    [courseFilter, semesterFilter, yearFilter]
  );

  const filteredAssignments = useMemo(
    () =>
      assignments.filter(
        (a) =>
          matchesFilters(a) &&
          includes(
            [
              a.professor_name,
              a.subject_name,
              a.subject_code,
              a.course_code,
              a.course_name,
              a.department_name,
            ],
            term
          )
      ),
    [assignments, term, matchesFilters]
  );

  const filteredProfessors = useMemo(
    () =>
      professors.filter((p) =>
        includes([p.name, p.username, p.email, p.department], term)
      ),
    [professors, term]
  );

  const academicYears = useMemo(
    () =>
      Array.from(
        new Set([
          ...ACADEMIC_YEARS,
          ...assignments.map((a) => a.academic_year),
        ])
      )
        .filter(Boolean)
        .sort((a, b) => {
          const yearA = parseInt(String(a), 10);
          const yearB = parseInt(String(b), 10);
          if (!Number.isNaN(yearA) && !Number.isNaN(yearB) && yearA !== yearB) {
            return yearB - yearA;
          }
          return String(b).localeCompare(String(a));
        }),
    [assignments]
  );

  const setField = (key: string, value: string) => {
    setFormError(null);
    setForm((prev) => {
      const next = { ...prev, [key]: value };
      if (key === "course_id" && next.subject_id) {
        const resolvedCourseId = resolveCourseId(value, courses);
        const subject = subjects.find((s) => String(s.id) === next.subject_id);
        if (
          subject?.course_id &&
          resolvedCourseId != null &&
          Number(subject.course_id) !== resolvedCourseId
        ) {
          next.subject_id = "";
        }
      }
      return next;
    });
  };

  const openAssignment = (row?: any, professorId?: number) => {
    const matchedCourse = courses.find(
      (c) => Number(c.id) === Number(row?.course_id)
    );
    setFormError(null);
    setAssignmentModalId(row?.id ?? "new");
    setForm({
      professor_id: String(row?.professor_id ?? professorId ?? ""),
      subject_id: row?.subject_id ? String(row.subject_id) : "",
      course_id: matchedCourse
        ? formatCourseLabel(matchedCourse)
        : row?.course_id
        ? String(row.course_id)
        : "",
      academic_year: row?.academic_year ?? defaultYear,
      semester: row?.semester ?? SEMESTERS[0],
    });
  };

  const closeAssignmentModal = useCallback(() => {
    if (!crud.saving) {
      setFormError(null);
      setAssignmentModalId(null);
    }
  }, [crud.saving]);

  const courseSuggestions = () =>
    courses.map((c) => formatCourseLabel(c)).filter(Boolean);

  const yearOptions = () =>
    ACADEMIC_YEARS.map((y) => ({ value: y, label: y }));
  const semesterOptions = () =>
    SEMESTERS.map((s) => ({ value: s, label: s }));

  const assignmentFields: FieldDef[] = [
    {
      key: "professor_id",
      label: "Professor",
      type: "select",
      required: true,
      placeholder: "Select professor...",
      full: true,
      options: () =>
        professors.map((p) => ({
          value: String(p.id),
          label: `${p.name}${p.department ? ` (${p.department})` : ""}`,
        })),
    },
    {
      key: "course_id",
      label: "Course",
      type: "text",
      required: true,
      placeholder: "e.g., BSCpE",
      suggestions: courseSuggestions,
    },
    {
      key: "subject_id",
      label: "Subject",
      type: "select",
      required: true,
      placeholder: "Select subject...",
      options: (f) => {
        const resolvedCourseId = resolveCourseId(f.course_id || "", courses);
        return subjects
          .filter(
            (s) =>
              !s.course_id ||
              resolvedCourseId == null ||
              Number(s.course_id) === resolvedCourseId
          )
          .map((s) => ({
            value: String(s.id),
            label: `${s.code ? `${s.code} — ` : ""}${s.name}`,
          }));
      },
    },
    {
      key: "academic_year",
      label: "Academic Year",
      type: "select",
      required: true,
      options: yearOptions,
    },
    {
      key: "semester",
      label: "Semester",
      type: "select",
      required: true,
      options: semesterOptions,
    },
  ];

  const submit = async () => {
    if (assignmentModalId === null) return;
    setFormError(null);
    const editId =
      typeof assignmentModalId === "number" ? assignmentModalId : null;
    const resolvedCourseId = resolveCourseId(form.course_id || "", courses);

    if (!form.professor_id || resolvedCourseId == null || !form.subject_id) {
      setFormError(
        "Please select a professor and subject, and enter a valid course."
      );
      return;
    }

    const payload = {
  professor_id: Number(form.professor_id),
  course_id: Number(resolvedCourseId),
  subject_id: Number(form.subject_id),
  academic_year: form.academic_year,
  semester: form.semester,
};
    const ok = await crud.save(
      "/assignments",
      editId,
      payload,
      editId
        ? "Course subject assignment updated."
        : "Subject assigned to course.",
      true,
      {
        action: editId ? "update_assignment" : "add_assignment",
        payload: editId ? { id: editId, ...payload } : payload,
      }
    );
    if (ok) setAssignmentModalId(null);
  };

  const removeAssignment = (a: any) =>
    crud.askDelete(
      "Remove subject assignment?",
      `Remove ${a.professor_name} from ${a.subject_name} under ${a.course_code || "course"} (${a.semester} ${a.academic_year})?`,
      `/assignments/${a.id}`,
      "Assignment removed.",
      true,
      { action: "delete_assignment", payload: { id: a.id } }
    );

  const assignedSubjectIds = new Set(
    assignments
      .map((a) => a.subject_id)
      .filter((id) => id !== null && id !== undefined && Number(id) > 0)
  );
  const unassignedSubjects = subjects.length - assignedSubjectIds.size;

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="ADMINISTRATION / FACULTY"
        title="Professor Management"
        description="Assign subjects to courses and faculty by semester and academic year."
        action={
          <>
            {onManageAccounts && (
              <button
                type="button"
                className={buttonClass}
                onClick={onManageAccounts}
              >
                <Users size={16} /> Manage Accounts
              </button>
            )}
            <button
              type="button"
              className={primaryButtonClass}
              onClick={() => openAssignment()}
              disabled={loading}
            >
              <UserCheck size={16} /> Assign Subject to Course
            </button>
          </>
        }
      />

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900/80 dark:bg-red-950/60 dark:text-red-300">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {[
          ["Professors", professors.length, Users],
          ["Course Assignments", assignments.length, Layers],
          [
            "Subjects Without Professor",
            Math.max(unassignedSubjects, 0),
            BookOpen,
          ],
        ].map(([label, value, Icon]: any) => (
          <div
            key={String(label)}
            className={cn(panelClass, "flex items-center justify-between p-4")}
          >
            <div>
              <p className={cn("text-xs font-semibold", mutedText)}>{label}</p>
              <strong className="mt-2 block text-2xl font-extrabold text-slate-900 dark:text-white">
                {value}
              </strong>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-[#1f3a6b] dark:bg-blue-950/70 dark:text-[#e5be3b]">
              <Icon size={20} />
            </div>
          </div>
        ))}
      </div>

      <section className={cn(panelClass, "min-w-0 space-y-4 p-5")}>
        <Tabs
          value={tab}
          onChange={(id) => {
            setTab(id);
            setSearch("");
          }}
          tabs={[
            {
              id: "assignments",
              label: "Course Subject Assignments",
              icon: UserCheck,
              count: assignments.length,
            },
            {
              id: "faculty",
              label: "Faculty Directory",
              icon: Users,
              count: professors.length,
            },
          ]}
        />

        <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
          <div
            className={tab === "faculty" ? "md:col-span-4" : "md:col-span-1"}
          >
            <SearchBox
              value={search}
              onChange={setSearch}
              placeholder="Search..."
            />
          </div>
          {tab === "assignments" && (
            <>
              <select
                className={cn(fieldClass, "w-full")}
                value={courseFilter}
                onChange={(e) => setCourseFilter(e.target.value)}
                aria-label="Filter by course"
              >
                <option value="all">All courses</option>
                {courses.map((c) => (
                  <option key={c.id} value={String(c.id)}>
                    {c.code}
                  </option>
                ))}
              </select>
              <select
                className={cn(fieldClass, "w-full")}
                value={semesterFilter}
                onChange={(e) => setSemesterFilter(e.target.value)}
                aria-label="Filter by semester"
              >
                <option value="all">All semesters</option>
                {SEMESTERS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
              <select
                className={cn(fieldClass, "w-full")}
                value={yearFilter}
                onChange={(e) => setYearFilter(e.target.value)}
                aria-label="Filter by academic year"
              >
                <option value="all">All academic years</option>
                {academicYears.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </>
          )}
        </div>

        {loading ? (
          <p className={cn("py-10 text-center text-sm", mutedText)}>
            Loading records...
          </p>
        ) : tab === "assignments" ? (
          <DataTable
            rows={filteredAssignments}
            emptyTitle="No course assignments found"
            emptyText="Use “Assign Subject to Course” to link a subject and professor to a course."
            columns={[
              {
                header: "Professor",
                render: (a) => (
                  <>
                    <div className="font-semibold">{a.professor_name}</div>
                    {a.professor_email && (
                      <small className={mutedText}>{a.professor_email}</small>
                    )}
                  </>
                ),
              },
              {
                header: "Subject",
                render: (a) => (
                  <>
                    <div className="font-semibold">{a.subject_name}</div>
                    {a.subject_code && (
                      <small className={mutedText}>{a.subject_code}</small>
                    )}
                  </>
                ),
              },
              {
                header: "Course",
                render: (a) => (
                  <>
                    <Badge>{a.course_code || "COURSE"}</Badge>
                    {(a.course_name || a.department_name) && (
                      <div className={cn("mt-1 text-xs", mutedText)}>
                        {a.course_name || a.department_name}
                      </div>
                    )}
                  </>
                ),
              },
              {
                header: "Term",
                render: (a) => (
                  <>
                    <div>{a.academic_year}</div>
                    <small className={mutedText}>{a.semester}</small>
                  </>
                ),
              },
              {
                header: "Actions",
                render: (a) => (
                  <RowActions
                    editLabel="Change"
                    onEdit={() => openAssignment(a)}
                    onDelete={() => removeAssignment(a)}
                  />
                ),
              },
            ]}
          />
        ) : (
          <DataTable
            rows={filteredProfessors}
            emptyTitle="No professors found"
            emptyText="Create professor accounts in User Management first."
            columns={[
              { header: "Full Name", render: (p) => <b>{p.name}</b> },
              { header: "Username", render: (p) => p.username },
              { header: "Department", render: (p) => p.department || "—" },
              {
                header: "Assignments",
                render: (p) => <Badge tone="purple">{p.assignment_count}</Badge>,
              },
              {
                header: "Action",
                render: (p) => (
                  <button
                    type="button"
                    className={buttonClass}
                    onClick={() => openAssignment(undefined, p.id)}
                  >
                    Assign Subject <ChevronRight size={14} />
                  </button>
                ),
              },
            ]}
          />
        )}
      </section>

      {assignmentModalId !== null && (
        <FormModal
          title={
            typeof assignmentModalId === "number"
              ? "Change Course Subject Assignment"
              : "Assign Subject to Course"
          }
          fields={assignmentFields}
          form={form}
          setField={setField}
          saving={crud.saving}
          errorMessage={formError}
          submitLabel={
            typeof assignmentModalId === "number"
              ? "Save Changes"
              : "Assign to Course"
          }
          onSubmit={submit}
          onClose={closeAssignmentModal}
        />
      )}
      {crud.dialog}
    </div>
  );
}

// =====================================================
// MAIN ADMIN DASHBOARD
// =====================================================

export function AdminDashboard({
  currentUser,
  activePage,
  setActivePage,
  dbData,
  syncDB,
  downloadCSV,
  showToast,
  refreshData,
  refreshDatabase,
  apiRequest,
  saveAndRefresh,
  updateUserStatus,
}: Props) {
  const rawReloadDb = refreshDatabase || refreshData;
  const reloadInFlightRef = useRef<Promise<void> | null>(null);
  const refreshingRef = useRef(false);

  const reloadDb = useCallback(async (): Promise<void> => {
    if (!rawReloadDb) return;
    if (reloadInFlightRef.current) {
      return reloadInFlightRef.current;
    }
    const promise = (async () => {
      try {
        await rawReloadDb();
      } finally {
        reloadInFlightRef.current = null;
      }
    })();
    reloadInFlightRef.current = promise;
    return promise;
  }, [rawReloadDb]);

  const [selectedSubjectForAssign, setSelectedSubjectForAssign] =
    useState<any>(null);

  const clearSelectedSubject = useCallback(() => {
    setSelectedSubjectForAssign(null);
  }, []);

  useEffect(() => {
    if (!rawReloadDb) return;

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void reloadDb();
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [rawReloadDb, reloadDb]);

  // =====================================================
  // STATE
  // =====================================================

  const [newRole, setNewRole] = useState<Role>("student");
  const [newUsername, setNewUsername] = useState("");
  const [newRoll, setNewRoll] = useState("");
  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newDepartment, setNewDepartment] = useState("Computer Engineering");
  const [newCourseId, setNewCourseId] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [subjectModal, setSubjectModal] = useState<{
    open: boolean;
    id: number | null;
  } | null>(null);
  const [subjectForm, setSubjectForm] = useState<Record<string, string>>({
    code: "",
    name: "",
    course_id: "",
    description: "",
  });
  const [subjectFormError, setSubjectFormError] = useState<string | null>(null);
  const [savingSubjectModal, setSavingSubjectModal] = useState(false);

  const [showAnnouncementForm, setShowAnnouncementForm] = useState(false);
  const [announcementTitle, setAnnouncementTitle] = useState("");
  const [announcementDate, setAnnouncementDate] = useState(
    () => new Date().toISOString().split("T")[0]
  );
  const [announcementTime, setAnnouncementTime] = useState("08:00");
  const [announcementContent, setAnnouncementContent] = useState("");
  const [savingAnnouncement, setSavingAnnouncement] = useState(false);

  const [searchTerm, setSearchTerm] = useState("");
  const [studentSearch, setStudentSearch] = useState("");
  const [studentCourseFilter, setStudentCourseFilter] = useState("all");
  const [professorSearch, setProfessorSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [accountStatusFilter, setAccountStatusFilter] = useState("all");
  const [announcementSearch, setAnnouncementSearch] = useState("");

  const [isCreating, setIsCreating] = useState(false);
  const [statusUpdatingId, setStatusUpdatingId] = useState<
    string | number | null
  >(null);
  const [deletingUserIds, setDeletingUserIds] = useState<Set<string | number>>(
    () => new Set()
  );
  const [deletingSubjectIds, setDeletingSubjectIds] = useState<
    Set<string | number>
  >(() => new Set());
  const [deletingAnnIds, setDeletingAnnIds] = useState<Set<string | number>>(
    () => new Set()
  );
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [selectedTable, setSelectedTable] = useState("users");
  const [showAccountForm, setShowAccountForm] = useState(true);
  const [pendingAction, setPendingAction] = useState<null | {
    title: string;
    message: string;
    run: () => Promise<void>;
  }>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  // =====================================================
  // DATABASE DATA
  // =====================================================

  const users = useMemo(() => safeArray(dbData?.users), [dbData?.users]);
  const courses = useMemo(() => safeArray(dbData?.courses), [dbData?.courses]);
  const subjects = useMemo(
    () => safeArray(dbData?.subjects),
    [dbData?.subjects]
  );
  const assignments = useMemo(
    () => safeArray(dbData?.assignments),
    [dbData?.assignments]
  );
  const materials = useMemo(
    () => safeArray(dbData?.materials),
    [dbData?.materials]
  );
  const assessments = useMemo(
    () => safeArray(dbData?.assessments),
    [dbData?.assessments]
  );
  const questions = useMemo(
    () => safeArray(dbData?.questions),
    [dbData?.questions]
  );
  const exercises = useMemo(
    () => safeArray(dbData?.exercises),
    [dbData?.exercises]
  );
  const results = useMemo(
    () => safeArray(dbData?.results),
    [dbData?.results]
  );
  const events = useMemo(() => safeArray(dbData?.events), [dbData?.events]);
  const consultations = useMemo(
    () => safeArray(dbData?.consultations),
    [dbData?.consultations]
  );
  const announcements = useMemo(
    () => safeArray(dbData?.announcements),
    [dbData?.announcements]
  );
  const submissions = useMemo(
    () => safeArray(dbData?.submissions),
    [dbData?.submissions]
  );

  useEffect(() => {
    if (!newCourseId && courses.length > 0) {
      const first = courses[0];
      setNewCourseId(
        first?.code && first?.name
          ? `${first.code} — ${first.name}`
          : String(first?.name || first?.code || first?.id || "")
      );
    }
  }, [courses, newCourseId]);

  const students = useMemo(
    () =>
      users.filter(
        (user: any) => String(user.role || "").toLowerCase() === "student"
      ),
    [users]
  );

  const professors = useMemo(
    () =>
      users.filter(
        (user: any) => String(user.role || "").toLowerCase() === "professor"
      ),
    [users]
  );

  const admins = useMemo(
    () =>
      users.filter(
        (user: any) => String(user.role || "").toLowerCase() === "admin"
      ),
    [users]
  );

  const pendingUsers = useMemo(
    () =>
      users.filter(
        (user: any) => resolveAccountStatus(user.status) === "pending"
      ),
    [users]
  );

  const totalAccounts = users.length;

  const totalRecords =
    users.length +
    subjects.length +
    materials.length +
    assessments.length +
    questions.length +
    exercises.length +
    results.length +
    consultations.length +
    announcements.length +
    events.length +
    submissions.length;

  const databaseTables = useMemo(
    () => [
      { ...databaseTableConfig[0], records: users },
      { ...databaseTableConfig[1], records: subjects },
      { ...databaseTableConfig[2], records: materials },
      { ...databaseTableConfig[3], records: assessments },
      { ...databaseTableConfig[4], records: questions },
      { ...databaseTableConfig[5], records: exercises },
      { ...databaseTableConfig[6], records: results },
      { ...databaseTableConfig[7], records: consultations },
      { ...databaseTableConfig[8], records: announcements },
      { ...databaseTableConfig[9], records: events },
      { ...databaseTableConfig[10], records: submissions },
    ],
    [
      users,
      subjects,
      materials,
      assessments,
      questions,
      exercises,
      results,
      consultations,
      announcements,
      events,
      submissions,
    ]
  );

  const activeTable =
    databaseTables.find((table) => table.id === selectedTable) ||
    databaseTables[0];

  // =====================================================
  // FILTERING
  // =====================================================

  const filteredUsers = useMemo(() => {
    const search = searchTerm.toLowerCase().trim();

    return users.filter((user: any) => {
      const courseInfo = resolveStudentCourseInfo(user, courses);
      const matchesSearch =
        String(user.username || "").toLowerCase().includes(search) ||
        String(user.name || "").toLowerCase().includes(search) ||
        String(user.roll || "").toLowerCase().includes(search) ||
        String(user.roll_number || "").toLowerCase().includes(search) ||
        String(user.employee_id || "").toLowerCase().includes(search) ||
        String(user.email || "").toLowerCase().includes(search) ||
        String(courseInfo.code || "").toLowerCase().includes(search) ||
        String(courseInfo.name || "").toLowerCase().includes(search);

      const matchesRole =
        roleFilter === "all" ||
        String(user.role || "").toLowerCase() === roleFilter;

      const matchesStatus =
        accountStatusFilter === "all" ||
        resolveAccountStatus(user.status) === accountStatusFilter;

      return matchesSearch && matchesRole && matchesStatus;
    });
  }, [users, searchTerm, roleFilter, accountStatusFilter, courses]);

  const filteredStudents = useMemo(() => {
    const search = studentSearch.toLowerCase().trim();

    return students.filter((user: any) => {
      const courseInfo = resolveStudentCourseInfo(user, courses);
      const matchesCourse = studentMatchesCourseFilter(
        user,
        studentCourseFilter,
        courses
      );
      if (!matchesCourse) return false;

      return [
        user.name,
        user.username,
        user.roll,
        user.roll_number,
        user.email,
        courseInfo.code,
        courseInfo.name,
      ].some((value) => String(value || "").toLowerCase().includes(search));
    });
  }, [students, studentSearch, studentCourseFilter, courses]);

  const filteredProfessors = useMemo(() => {
    const search = professorSearch.toLowerCase().trim();

    return professors.filter((user: any) =>
      [
        user.name,
        user.username,
        user.email,
        user.department,
        user.employee_id,
      ].some((value) => String(value || "").toLowerCase().includes(search))
    );
  }, [professors, professorSearch]);

  const filteredAnnouncements = useMemo(() => {
    const search = announcementSearch.toLowerCase().trim();

    return announcements.filter((item: any) =>
      [
        item.title,
        item.message,
        item.content,
        item.event_date,
        item.event_time,
        item.date,
      ].some((value) => String(value || "").toLowerCase().includes(search))
    );
  }, [announcements, announcementSearch]);

  // =====================================================
  // REFRESH
  // =====================================================

  const handleRefresh = useCallback(
    async (silent = false) => {
      if (!rawReloadDb) {
        if (!silent) showToast("Refresh function is not connected.");
        return;
      }

      if (refreshingRef.current) return;
      refreshingRef.current = true;
      setIsRefreshing(true);

      try {
        await reloadDb();
        if (!silent) showToast("Database snapshot refreshed.");
      } catch (error) {
        console.error("Dashboard refresh error:", error);
        if (!silent) showToast("Unable to refresh dashboard data.");
      } finally {
        refreshingRef.current = false;
        setIsRefreshing(false);
      }
    },
    [rawReloadDb, reloadDb, showToast]
  );

  // =====================================================
  // CONFIRM MODAL RUNNER
  // =====================================================

  const runPendingAction = async () => {
    if (!pendingAction || confirmBusy) return;
    setConfirmBusy(true);
    try {
      await pendingAction.run();
    } catch (error: any) {
      showToast(error?.message || "Unable to complete action.");
    } finally {
      setConfirmBusy(false);
      setPendingAction(null);
    }
  };

  const cancelPendingAction = useCallback(() => {
    if (!confirmBusy) setPendingAction(null);
  }, [confirmBusy]);

  const closeSubjectModal = useCallback(() => {
    if (!savingSubjectModal) {
      setSubjectFormError(null);
      setSubjectModal(null);
    }
  }, [savingSubjectModal]);

  const openDatabaseTable = useCallback(
    (tableId: string) => {
      setSelectedTable(tableId);
      setActivePage("database");
    },
    [setActivePage]
  );

  // =====================================================
  // APPROVE / REJECT USER ACCOUNT (SQLITE PERSISTED)
  // =====================================================

  const handleUpdateUserStatus = useCallback(
    async (
      user: any,
      nextStatus: Extract<AccountStatus, "approved" | "rejected">
    ) => {
      const numericId = Number(user?.id);
      if (!numericId || statusUpdatingId !== null) return;

      if (
        String(user.id) === String(currentUser?.id) &&
        nextStatus !== "approved"
      ) {
        showToast("You cannot reject your own administrator account.");
        return;
      }

      setStatusUpdatingId(user.id);
      const statusLabel = nextStatus === "approved" ? "approved" : "rejected";

      try {
        if (typeof updateUserStatus === "function") {
          await updateUserStatus(numericId, nextStatus);
        } else if (typeof saveAndRefresh === "function") {
          await saveAndRefresh(`/api/admin/users/${numericId}/status`, {
            method: "PATCH",
            body: JSON.stringify({ status: nextStatus }),
          });
        } else if (typeof apiRequest === "function") {
          await apiRequest(`/api/admin/users/${numericId}/status`, {
            method: "PATCH",
            body: JSON.stringify({ status: nextStatus }),
          });
        } else {
          await syncDB({
            action: "update_user_status",
            payload: {
              id: numericId,
              status: nextStatus === "approved" ? "APPROVED" : "REJECTED",
            },
          });
        }

        if (rawReloadDb) {
          await reloadDb();
        }

        showToast(`Account ${statusLabel}.`);
      } catch (error: any) {
        console.error("Update user status error:", error);
        showToast(error?.message || "Unable to update account status.");
      } finally {
        setStatusUpdatingId(null);
      }
    },
    [
      apiRequest,
      currentUser?.id,
      rawReloadDb,
      reloadDb,
      saveAndRefresh,
      showToast,
      statusUpdatingId,
      syncDB,
      updateUserStatus,
    ]
  );

  // =====================================================
  // CREATE / DELETE USER ACCOUNT (SQLITE PERSISTED)
  // =====================================================

  const handleCreateUser = async (
    event: React.FormEvent<HTMLFormElement>
  ) => {
    event.preventDefault();
    if (isCreating) return;

    const normalizedRoleInput = String(newRole || "")
      .trim()
      .toLowerCase();
    if (
      normalizedRoleInput !== "student" &&
      normalizedRoleInput !== "professor" &&
      normalizedRoleInput !== "admin"
    ) {
      showToast("Role must be student, professor, or admin.");
      return;
    }
    const resolvedRole = normalizedRoleInput as Role;

    if (!newUsername.trim() || !newName.trim() || !newPassword) {
      showToast("Please complete all required fields.");
      return;
    }

    if (newPassword.length < 8) {
      showToast("Password must contain at least 8 characters.");
      return;
    }

    setIsCreating(true);

    const resolvedRoll =
      resolvedRole === "student"
        ? newRoll.trim() || newUsername.trim()
        : null;

    const rawCourseInput = newCourseId.trim();
    const normalizedCourseInput = normalizeKey(rawCourseInput);
    const selectedCourseObj =
      resolvedRole === "student" && normalizedCourseInput
        ? courses.find((c: any) => {
            const codeKey = normalizeKey(c.code);
            const nameKey = normalizeKey(c.name);
            const combinedEmDash = normalizeKey(`${c.code} — ${c.name}`);
            const combinedHyphen = normalizeKey(`${c.code} - ${c.name}`);
            return (
              String(c.id) === rawCourseInput ||
              codeKey === normalizedCourseInput ||
              nameKey === normalizedCourseInput ||
              combinedEmDash === normalizedCourseInput ||
              combinedHyphen === normalizedCourseInput
            );
          })
        : null;

    try {
      await syncDB({
        action: "add_user",
        payload: {
          username: newUsername.trim(),
          roll: resolvedRoll,
          name: newName.trim(),
          email: newEmail.trim() || null,
          department:
            resolvedRole === "professor"
              ? newDepartment.trim() || "Computer Engineering"
              : null,
          course_id: selectedCourseObj ? Number(selectedCourseObj.id) : null,
          course_code: selectedCourseObj?.code || null,
          course:
            resolvedRole === "student"
              ? selectedCourseObj?.name ||
                rawCourseInput ||
                "Bachelor of Science in Computer Engineering"
              : null,
          password: newPassword,
          role: resolvedRole,
          status: "APPROVED",
        },
      });

      setNewUsername("");
      setNewRoll("");
      setNewName("");
      setNewEmail("");
      setNewPassword("");
      if (rawReloadDb) await reloadDb();
      showToast("Account saved and approved in SQLite database.");
    } catch (error: any) {
      console.error("Create account error:", error);
      showToast(error?.message || "Unable to create account.");
    } finally {
      setIsCreating(false);
    }
  };

  const handleDeleteUser = (user: any) => {
    if (String(user.id) === String(currentUser?.id)) {
      showToast("You cannot delete your own administrator account.");
      return;
    }

    if (deletingUserIds.has(user.id)) return;

    const targetId = user.id;
    const targetLabel = user.name || user.username;

    setPendingAction({
      title: "Delete User Account?",
      message: `Delete the account of ${targetLabel}? This cannot be undone.`,
      run: async () => {
        setDeletingUserIds((prev) => new Set(prev).add(targetId));
        try {
          await syncDB({
            action: "delete_user",
            payload: { id: targetId },
          });
          if (rawReloadDb) await reloadDb();
          showToast("Account deleted from database.");
        } finally {
          setDeletingUserIds((prev) => {
            const next = new Set(prev);
            next.delete(targetId);
            return next;
          });
        }
      },
    });
  };

  // =====================================================
  // CREATE / EDIT / DELETE SUBJECT (UNIFIED VIA SHARED HELPERS)
  // =====================================================

  const setSubjectField = (key: string, value: string) => {
    setSubjectFormError(null);
    setSubjectForm((prev) => ({ ...prev, [key]: value }));
  };

  const openSubjectModal = (subject?: any) => {
    setSubjectFormError(null);
    setSubjectForm({
      code: subject?.code ?? "",
      name: subject?.name ?? subject?.title ?? "",
      course_id:
        subject?.course_id !== undefined && subject?.course_id !== null
          ? String(subject.course_id)
          : "",
      description: subject?.description ?? "",
    });
    setSubjectModal({
      open: true,
      id: subject?.id ? Number(subject.id) : null,
    });
  };

  const handleSaveSubjectModal = async () => {
    if (!subjectModal || savingSubjectModal) return;

    const name = String(subjectForm.name ?? "").trim();
    if (!name) {
      setSubjectFormError("Subject name is required.");
      showToast("Subject name is required.");
      return;
    }

    setSavingSubjectModal(true);
    setSubjectFormError(null);

    try {
      const message = await saveAcademicEntity(
        "subject",
        subjectModal.id,
        subjectForm,
        syncDB
      );
      if (rawReloadDb) await reloadDb();
      showToast(message);
      setSubjectModal(null);
    } catch (err: any) {
      const msg = err?.message || "Unable to save subject.";
      setSubjectFormError(msg);
      showToast(msg);
    } finally {
      setSavingSubjectModal(false);
    }
  };

  const subjectModalFields: FieldDef[] = [
    {
      key: "code",
      label: "Subject Code",
      placeholder: "e.g., CPE 201",
    },
    {
      key: "name",
      label: "Subject Name",
      required: true,
      placeholder: "e.g., Data Structures & Algorithms",
    },
    {
      key: "course_id",
      label: "Course",
      type: "select",
      full: true,
      placeholder: "— Not tied to a specific course —",
      options: () =>
        courses.map((c: any) => ({
          value: String(c.id),
          label: `${c.code} — ${c.name}`,
        })),
    },
    {
      key: "description",
      label: "Description",
      type: "textarea",
      full: true,
      placeholder: "Course overview or syllabus summary",
    },
  ];

  const handleDeleteSubject = (subject: any) => {
    if (deletingSubjectIds.has(subject.id)) return;

    const targetId = subject.id;
    const targetName = subject.name || subject.title || "Untitled Subject";

    setPendingAction({
      title: "Delete Subject?",
      message: `Delete subject "${targetName}"? This cannot be undone.`,
      run: async () => {
        setDeletingSubjectIds((prev) => new Set(prev).add(targetId));
        try {
          const message = await deleteAcademicEntity(
            "subject",
            targetId,
            syncDB
          );
          if (rawReloadDb) await reloadDb();
          showToast(message);
        } finally {
          setDeletingSubjectIds((prev) => {
            const next = new Set(prev);
            next.delete(targetId);
            return next;
          });
        }
      },
    });
  };

  // =====================================================
  // CREATE / DELETE ANNOUNCEMENT (SQLITE PERSISTED)
  // =====================================================

  const handleCreateAnnouncement = async (
    event: React.FormEvent<HTMLFormElement>
  ) => {
    event.preventDefault();
    if (savingAnnouncement) return;

    if (
      !announcementTitle.trim() ||
      !announcementContent.trim() ||
      !announcementDate ||
      !announcementTime
    ) {
      showToast("Please complete the title, date, time, and message.");
      return;
    }

    setSavingAnnouncement(true);

    const scheduledAt = `${announcementDate} ${announcementTime}`;

    try {
      await syncDB({
        action: "add_announcement",
        payload: {
          title: announcementTitle.trim(),
          content: announcementContent.trim(),
          message: announcementContent.trim(),
          event_date: announcementDate,
          event_time: announcementTime,
          scheduled_at: scheduledAt,
          date: announcementDate,
          author: currentUser?.name || "Administrator",
        },
      });

      setAnnouncementTitle("");
      setAnnouncementContent("");
      setAnnouncementDate(new Date().toISOString().split("T")[0]);
      setAnnouncementTime("08:00");
      setShowAnnouncementForm(false);
      if (rawReloadDb) await reloadDb();
      showToast("Announcement published and saved.");
    } catch (error: any) {
      showToast(error?.message || "Unable to publish announcement.");
    } finally {
      setSavingAnnouncement(false);
    }
  };

  const handleDeleteAnnouncement = (item: any) => {
    if (deletingAnnIds.has(item.id)) return;

    const targetId = item.id;
    const targetTitle = item.title || "Untitled Announcement";

    setPendingAction({
      title: "Delete Announcement?",
      message: `Delete announcement "${targetTitle}"?`,
      run: async () => {
        setDeletingAnnIds((prev) => new Set(prev).add(targetId));
        try {
          await syncDB({
            action: "delete_announcement",
            payload: { id: targetId },
          });
          if (rawReloadDb) await reloadDb();
          showToast("Announcement deleted.");
        } finally {
          setDeletingAnnIds((prev) => {
            const next = new Set(prev);
            next.delete(targetId);
            return next;
          });
        }
      },
    });
  };

  // =====================================================
  // CSV EXPORTS
  // =====================================================

  const exportUsers = () => {
    const headers = [
      "User ID",
      "Username",
      "Roll ID",
      "Full Name",
      "Course",
      "Email",
      "Role",
      "Status",
    ];
    const rows = filteredUsers.map((user: any) => {
      const courseInfo = resolveStudentCourseInfo(user, courses);
      return [
        user.id,
        user.username,
        user.roll || user.roll_number || "",
        user.name,
        courseInfo.code
          ? `${courseInfo.code} - ${courseInfo.name}`
          : courseInfo.name || "",
        user.email || "",
        user.role,
        resolveAccountStatus(user.status),
      ];
    });

    if (!rows.length) {
      showToast("No accounts available to export.");
      return;
    }

    downloadCSV("edutrack_accounts.csv", headers, rows);
    showToast("Account report exported.");
  };

  const exportTable = () => {
    if (!activeTable.records.length) {
      showToast("No records available to export.");
      return;
    }

    const headers = Object.keys(activeTable.records[0]);
    const rows = activeTable.records.map((record: any) =>
      headers.map((header) => formatValue(record[header]))
    );

    downloadCSV(`edutrack_${activeTable.id}.csv`, headers, rows);
    showToast(`${activeTable.name} exported successfully.`);
  };

  const exportResults = () => {
    if (!results.length) {
      showToast("No student results available.");
      return;
    }

    const headers = Object.keys(results[0]);
    const rows = results.map((record: any) =>
      headers.map((header) => formatValue(record[header]))
    );

    downloadCSV("edutrack_student_results.csv", headers, rows);
    showToast("Student performance report exported.");
  };

  // =====================================================
  // REUSABLE PAGE ELEMENTS
  // =====================================================

  const confirmModalNode = pendingAction ? (
    <ConfirmDialog
      title={pendingAction.title}
      message={pendingAction.message}
      busy={confirmBusy}
      onConfirm={runPendingAction}
      onCancel={cancelPendingAction}
    />
  ) : null;

  const subjectFormModalNode = subjectModal?.open ? (
    <FormModal
      title={subjectModal.id ? "Edit Subject" : "Add Subject"}
      fields={subjectModalFields}
      form={subjectForm}
      setField={setSubjectField}
      saving={savingSubjectModal}
      errorMessage={subjectFormError}
      submitLabel={subjectModal.id ? "Save Changes" : "Create Subject"}
      onSubmit={handleSaveSubjectModal}
      onClose={closeSubjectModal}
    />
  ) : null;

  const renderRefreshButton = (label = "Refresh") => (
    <RefreshActionButton
      label={label}
      isRefreshing={isRefreshing}
      onRefresh={() => void handleRefresh(false)}
    />
  );

  const renderOpenDatabaseButton = (
    table: string,
    label = "View Database"
  ) => (
    <OpenDatabaseActionButton
      table={table}
      label={label}
      onOpenTable={openDatabaseTable}
    />
  );

  // =====================================================
  // ACADEMIC SUB-PAGES
  // =====================================================

  if (activePage === "courses" || activePage === "course_management") {
    return (
      <CourseManagement
        showToast={showToast}
        refreshDatabase={rawReloadDb ? reloadDb : undefined}
        syncDB={syncDB}
        students={students}
        courses={courses}
        onAssignSubject={(subjectRow) => {
          setSelectedSubjectForAssign(subjectRow);
          setActivePage("assignments");
        }}
        onSelectCourseStudents={(courseId) => {
          setStudentCourseFilter(courseId);
          setActivePage("students");
        }}
      />
    );
  }

  if (
    activePage === "assignments" ||
    activePage === "professor_assignments"
  ) {
    return (
      <ProfessorAssignmentManagement
        showToast={showToast}
        refreshDatabase={rawReloadDb ? reloadDb : undefined}
        syncDB={syncDB}
        onManageAccounts={() => setActivePage("users")}
        initialSubject={selectedSubjectForAssign}
        onClearInitialSubject={clearSelectedSubject}
      />
    );
  }

  if (activePage === "subject_access" || activePage === "course_access") {
    return (
      <CourseSubjectAccessPanel
        courses={courses}
        subjects={subjects}
        students={students}
        assignments={assignments}
      />
    );
  }

  // =====================================================
  // OVERVIEW
  // =====================================================

  if (activePage === "overview") {
    const distribution = [
      { name: "Students", count: students.length, color: "#0d9488" },
      { name: "Professors", count: professors.length, color: "#7c3aed" },
      { name: "Administrators", count: admins.length, color: "#d97706" },
    ];

    const recordSummary = [
      ["User Accounts", users.length, Users],
      ["Academic Subjects", subjects.length, BookOpen],
      ["Learning Materials", materials.length, Layers],
      ["Question Bank", questions.length, Database],
      ["Lab Exercises", exercises.length, Terminal],
      ["Student Results", results.length, Activity],
    ] as const;

    const quickActions = [
      {
        label: "Pending Approvals",
        description: `${pendingUsers.length} account(s) waiting for review`,
        icon: UserCheck,
        page: "users",
      },
      {
        label: "Courses & Departments",
        description: "Add, edit, or delete departments & courses",
        icon: GraduationCap,
        page: "courses",
      },
      {
        label: "System Reports",
        description: "View academic statistics",
        icon: BarChart3,
        page: "reports",
      },
    ];

    return (
      <div className="space-y-6">
        <section className="student-welcome admin-welcome relative overflow-hidden rounded-2xl border border-[#263f6b] bg-gradient-to-br from-[#1f3a6b] via-[#192f57] to-[#142850] p-6 text-white shadow-sm dark:border-[#c9a227]/30 dark:from-[#16294d] dark:via-[#11203d] dark:to-[#0c172e] sm:p-8">
          <div className="pointer-events-none absolute -right-12 -top-16 h-64 w-64 rounded-full border-[28px] border-white/5" />
          <div className="pointer-events-none absolute -bottom-28 right-32 h-64 w-64 rounded-full border-[24px] border-[#c9a227]/15" />

          <div className="relative z-10 flex flex-col justify-between gap-6 lg:flex-row lg:items-start">
            <div className="max-w-2xl">
              <span className="student-eyebrow inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[10px] font-extrabold tracking-[0.16em] text-[#f2d77c]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#c9a227]" />
                MARIKINA POLYTECHNIC COLLEGE
              </span>

              <h1 className="mt-4 text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
                Welcome back,{" "}
                {String(currentUser?.name || "Administrator").split(" ")[0]}!
              </h1>

              <p className="mt-2 max-w-xl text-sm leading-6 text-blue-100/85">
                Manage institutional accounts, approve registrations, monitor
                academic resources, and maintain the MPC EduTrack platform.
              </p>

              <div className="overview-academic-year mt-4 inline-flex items-center gap-2 text-xs font-semibold text-[#f2d77c]">
                <CalendarDays size={15} />
                Academic Year 2026–2027
              </div>

              <div className="mt-6 flex flex-wrap gap-2">
                <button
                  type="button"
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-[#c9a227] px-4 py-2 text-sm font-bold text-[#142850] transition hover:bg-[#dfb83c]"
                  onClick={() => {
                    setAccountStatusFilter("pending");
                    setActivePage("users");
                  }}
                >
                  <UserCheck size={16} />
                  Pending Approvals ({pendingUsers.length})
                </button>

                <button
                  type="button"
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 py-2 text-sm font-semibold text-white transition hover:bg-white/15"
                  onClick={() => setActivePage("courses")}
                >
                  <GraduationCap size={16} />
                  Courses &amp; Depts
                </button>

                <button
                  type="button"
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 py-2 text-sm font-semibold text-white transition hover:bg-white/15"
                  onClick={() => setActivePage("users")}
                >
                  <Users size={16} />
                  Manage Accounts
                </button>

                <button
                  type="button"
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 py-2 text-sm font-semibold text-white transition hover:bg-white/15 disabled:cursor-not-allowed disabled:opacity-60"
                  onClick={() => void handleRefresh(false)}
                  disabled={isRefreshing}
                >
                  <RefreshCw
                    size={16}
                    className={isRefreshing ? "animate-spin" : ""}
                  />
                  {isRefreshing ? "Refreshing..." : "Refresh Data"}
                </button>
              </div>
            </div>

            <div className="hidden h-20 w-20 shrink-0 items-center justify-center rounded-3xl border border-white/15 bg-white/10 text-[#e2c35e] lg:flex">
              <ShieldCheck size={43} />
            </div>
          </div>
        </section>

        <section>
          <SectionTitle
            title="System Overview"
            description="Summary of registered EduTrack accounts."
          />

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              title="Pending Approvals"
              value={pendingUsers.length}
              description="Awaiting admin review"
              icon={UserCheck}
              color="#d97706"
              onClick={() => {
                setAccountStatusFilter("pending");
                setActivePage("users");
              }}
            />

            <StatCard
              title="Total Accounts"
              value={totalAccounts}
              description="All registered users"
              icon={Users}
              color="#2563eb"
              onClick={() => {
                setAccountStatusFilter("all");
                setActivePage("users");
              }}
            />

            <StatCard
              title="Students"
              value={students.length}
              description="Student accounts"
              icon={GraduationCap}
              color="#0d9488"
              onClick={() => setActivePage("students")}
            />

            <StatCard
              title="Professors"
              value={professors.length}
              description="Faculty accounts"
              icon={BookOpen}
              color="#7c3aed"
              onClick={() => setActivePage("professors")}
            />
          </div>
        </section>

        <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
          <section className={cn(panelClass, "p-5")}>
            <SectionTitle
              title="Account Distribution"
              description="Breakdown of registered accounts by role."
            />

            <div className="space-y-6">
              {distribution.map((item) => {
                const percentage =
                  totalAccounts > 0
                    ? Math.round((item.count / totalAccounts) * 100)
                    : 0;

                return (
                  <div key={item.name}>
                    <div className="mb-2 flex justify-between gap-3 text-sm">
                      <span className="font-semibold text-slate-700 dark:text-slate-200">
                        {item.name}
                      </span>

                      <span className={mutedText}>
                        {item.count} ({percentage}%)
                      </span>
                    </div>

                    <div className="h-2.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{
                          width: `${percentage}%`,
                          backgroundColor: item.color,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <section className={cn(panelClass, "p-5")}>
            <SectionTitle
              title="Database Overview"
              description="Current records loaded by the application."
            />

            <div className="space-y-3">
              {recordSummary.map(([label, value, Icon]) => (
                <div
                  key={label}
                  className="flex items-center justify-between gap-3 border-b border-slate-100 pb-3 last:border-0 last:pb-0 dark:border-slate-800"
                >
                  <div className="flex items-center gap-3">
                    <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-300">
                      <Icon size={17} />
                    </div>

                    <span className="text-sm font-medium text-slate-700 dark:text-slate-200">
                      {label}
                    </span>
                  </div>

                  <strong className="text-sm text-slate-900 dark:text-white">
                    {value}
                  </strong>
                </div>
              ))}
            </div>

            <button
              className={cn(buttonClass, "mt-5 w-full")}
              onClick={() => setActivePage("database")}
            >
              Open Database <ChevronRight size={16} />
            </button>
          </section>
        </div>

        <section className={cn(panelClass, "p-5")}>
          <SectionTitle
            title="Administrative Quick Actions"
            description="Quick access to frequently used management pages."
          />

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {quickActions.map((item) => (
              <button
                key={item.page}
                className={cn(
                  subCardClass,
                  "group flex items-center gap-3 text-left"
                )}
                onClick={() => {
                  if (item.page === "users") {
                    setAccountStatusFilter("pending");
                  }
                  setActivePage(item.page);
                }}
              >
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-[#1f3a6b] dark:bg-blue-950/70 dark:text-[#e5be3b]">
                  <item.icon size={22} />
                </div>

                <div className="min-w-0 flex-1">
                  <b className="block text-sm text-slate-800 dark:text-slate-100">
                    {item.label}
                  </b>

                  <span className="mt-1 block text-xs text-slate-500 dark:text-slate-400">
                    {item.description}
                  </span>
                </div>

                <ChevronRight
                  size={17}
                  className="text-slate-400 transition group-hover:translate-x-1 group-hover:text-[#c9a227]"
                />
              </button>
            ))}
          </div>
        </section>
      </div>
    );
  }

  // =====================================================
  // PROFILE
  // =====================================================

  if (activePage === "profile") {
    const profileFields = [
      ["Full Name", currentUser?.name],
      ["Username", currentUser?.username],
      ["User ID", currentUser?.id],
      ["Account Role", currentUser?.role],
      ["Account Status", resolveAccountStatus(currentUser?.status)],
      ["Email Address", currentUser?.email],
    ];

    return (
      <div className="space-y-5">
        <PageHeader
          eyebrow="ADMINISTRATION / PROFILE"
          title="Administrator Profile"
          description="View your administrator account information."
        />

        <section className={cn(panelClass, "max-w-3xl p-5 sm:p-7")}>
          <div className="mb-6 flex items-center gap-4">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-blue-50 text-[#1f3a6b] dark:bg-blue-950/70 dark:text-[#e5be3b]">
              <ShieldCheck size={32} />
            </div>

            <div className="min-w-0">
              <h3 className="text-xl font-extrabold text-slate-900 dark:text-white">
                {currentUser?.name || "Administrator"}
              </h3>

              <p className={cn("mt-1 text-sm", mutedText)}>
                System Administrator
              </p>

              <div className="mt-2">
                <StatusBadge tone="gold">ADMINISTRATOR</StatusBadge>
              </div>
            </div>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {profileFields.map(([label, value]) => (
              <div
                key={String(label)}
                className="flex flex-col justify-between gap-1 py-4 text-sm sm:flex-row sm:gap-4"
              >
                <span className={mutedText}>{label}</span>

                <strong className="break-all text-slate-800 dark:text-slate-100 sm:text-right">
                  {formatValue(value)}
                </strong>
              </div>
            ))}
          </div>
        </section>
      </div>
    );
  }

  // =====================================================
  // USER MANAGEMENT (APPROVAL, REJECTION, CREATE, DELETE)
  // =====================================================

  if (activePage === "users") {
    const accountStats = [
      ["Pending Approval", pendingUsers.length],
      ["All Accounts", totalAccounts],
      ["Students", students.length],
      ["Professors", professors.length],
    ];

    return (
      <div className="space-y-5">
        <PageHeader
          eyebrow="ADMINISTRATION / USERS"
          title="User Management"
          description="Approve or reject registrations for students, professors, and administrators, or create accounts directly."
          action={renderRefreshButton()}
        />

        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          {accountStats.map(([label, value]) => (
            <div key={String(label)} className={cn(panelClass, "p-4")}>
              <p className={cn("text-xs font-semibold", mutedText)}>{label}</p>

              <strong className="mt-2 block text-2xl font-extrabold text-slate-900 dark:text-white">
                {value}
              </strong>
            </div>
          ))}
        </div>

        <section className={cn(panelClass, "p-5")}>
          <button
            type="button"
            className="flex w-full items-center justify-between gap-3 text-left"
            onClick={() => setShowAccountForm((previous) => !previous)}
            aria-expanded={showAccountForm}
          >
            <div>
              <h3 className="font-bold text-slate-900 dark:text-white">
                Create New Account
              </h3>

              <p className={cn("mt-1 text-xs", mutedText)}>
                Register a pre-approved student, professor, or administrator account.
              </p>
            </div>

            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              {showAccountForm ? <X size={18} /> : <Plus size={18} />}
            </span>
          </button>

          {showAccountForm && (
            <form
              onSubmit={handleCreateUser}
              className="mt-5 grid grid-cols-1 gap-4 border-t border-slate-100 pt-5 dark:border-slate-800 md:grid-cols-2"
            >
              <div>
                <label className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Account Role
                </label>

                <input
                  type="text"
                  list="create-account-role-options"
                  value={newRole}
                  onChange={(event) => {
                    const raw = event.target.value;
                    const normalized = raw.trim().toLowerCase();
                    if (
                      normalized === "student" ||
                      normalized === "professor" ||
                      normalized === "admin"
                    ) {
                      setNewRole(normalized);
                    } else {
                      setNewRole(raw as Role);
                    }
                  }}
                  onBlur={(event) => {
                    const normalized = event.target.value.trim().toLowerCase();
                    if (
                      normalized === "student" ||
                      normalized === "professor" ||
                      normalized === "admin"
                    ) {
                      setNewRole(normalized);
                    }
                  }}
                  className={cn(fieldClass, "w-full")}
                  placeholder="Type role: student, professor, or admin"
                  required
                />
                <datalist id="create-account-role-options">
                  <option value="student" />
                  <option value="professor" />
                  <option value="admin" />
                </datalist>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Username / Login ID
                </label>

                <input
                  value={newUsername}
                  onChange={(event) => setNewUsername(event.target.value)}
                  className={cn(fieldClass, "w-full")}
                  placeholder="Enter username or student ID"
                  autoComplete="off"
                  required
                />
              </div>

              {newRole === "student" && (
                <>
                  <div>
                    <label className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      Student Roll Number (Optional)
                    </label>

                    <input
                      value={newRoll}
                      onChange={(event) => setNewRoll(event.target.value)}
                      className={cn(fieldClass, "w-full")}
                      placeholder="Defaults to username if blank"
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      Course
                    </label>

                    <input
                      type="text"
                      list="create-account-course-options"
                      value={newCourseId}
                      onChange={(event) => setNewCourseId(event.target.value)}
                      className={cn(fieldClass, "w-full")}
                      placeholder="Enter course code or name (e.g., BSCpE)"
                    />
                    <datalist id="create-account-course-options">
                      {courses.length > 0 ? (
                        courses.map((course: any) => (
                          <option
                            key={course.id}
                            value={`${course.code} — ${course.name}`}
                          />
                        ))
                      ) : (
                        <option value="Bachelor of Science in Computer Engineering" />
                      )}
                    </datalist>
                  </div>
                </>
              )}

              <div>
                <label className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Full Name
                </label>

                <input
                  value={newName}
                  onChange={(event) => setNewName(event.target.value)}
                  className={cn(fieldClass, "w-full")}
                  placeholder="Enter full name"
                  autoComplete="name"
                  required
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Email Address (Optional)
                </label>

                <input
                  type="email"
                  value={newEmail}
                  onChange={(event) => setNewEmail(event.target.value)}
                  className={cn(fieldClass, "w-full")}
                  placeholder="user@mpc.edu.ph"
                  autoComplete="email"
                />
              </div>

              {newRole === "professor" && (
                <div>
                  <label className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Department
                  </label>

                  <input
                    value={newDepartment}
                    onChange={(event) => setNewDepartment(event.target.value)}
                    className={cn(fieldClass, "w-full")}
                    placeholder="Computer Engineering"
                  />
                </div>
              )}

              <div className={newRole === "admin" ? "md:col-span-2" : ""}>
                <label className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Initial Password
                </label>

                <div className="relative">
                  <input
                    type={showPassword ? "text" : "password"}
                    value={newPassword}
                    onChange={(event) => setNewPassword(event.target.value)}
                    className={cn(fieldClass, "w-full pr-12")}
                    placeholder="Minimum 8 characters"
                    minLength={8}
                    autoComplete="new-password"
                    required
                  />

                  <button
                    type="button"
                    className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 transition hover:text-slate-700 dark:hover:text-slate-200"
                    onClick={() => setShowPassword((previous) => !previous)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </div>
              </div>

              <div className="md:col-span-2">
                <button
                  className={cn(primaryButtonClass, "w-full")}
                  type="submit"
                  disabled={isCreating}
                >
                  {isCreating ? (
                    <RefreshCw size={16} className="animate-spin" />
                  ) : (
                    <Plus size={16} />
                  )}

                  {isCreating ? "Creating Account..." : "Create Account"}
                </button>
              </div>
            </form>
          )}
        </section>

        <section className={cn(panelClass, "min-w-0 p-5")}>
          <div className="mb-5 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <h3 className="font-bold text-slate-900 dark:text-white">
                System Account Directory
              </h3>

              <p className={cn("mt-1 text-xs", mutedText)}>
                Showing {filteredUsers.length} of {totalAccounts} accounts (
                {pendingUsers.length} pending approval).
              </p>
            </div>

            <button className={buttonClass} onClick={exportUsers}>
              <Download size={15} />
              Export CSV
            </button>
          </div>

          <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-4">
            <div className="sm:col-span-2">
              <SearchBox
                value={searchTerm}
                onChange={setSearchTerm}
                placeholder="Search name, username, course, email, or ID..."
              />
            </div>

            <select
              value={roleFilter}
              onChange={(event) => setRoleFilter(event.target.value)}
              className={cn(fieldClass, "w-full")}
              aria-label="Filter accounts by role"
            >
              <option value="all">All Roles</option>
              <option value="student">Students</option>
              <option value="professor">Professors</option>
              <option value="admin">Administrators</option>
            </select>

            <select
              value={accountStatusFilter}
              onChange={(event) => setAccountStatusFilter(event.target.value)}
              className={cn(fieldClass, "w-full")}
              aria-label="Filter accounts by approval status"
            >
              <option value="all">All Statuses</option>
              <option value="pending">Pending ({pendingUsers.length})</option>
              <option value="approved">Approved</option>
              <option value="rejected">Rejected</option>
            </select>
          </div>

          <div className={tableWrapClass}>
            <table>
              <thead>
                <tr>
                  <th>Username</th>
                  <th>Full Name</th>
                  <th>Course</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th>Approval &amp; Actions</th>
                </tr>
              </thead>

              <tbody>
                {filteredUsers.map((user: any) => {
                  const status = resolveAccountStatus(user.status);
                  const courseInfo = resolveStudentCourseInfo(user, courses);
                  const isBusy = statusUpdatingId === user.id;
                  const isSelf = String(user.id) === String(currentUser?.id);
                  const isDeletingRow = deletingUserIds.has(user.id);

                  return (
                    <tr
                      key={user.id}
                      className={
                        status === "pending"
                          ? "bg-amber-50/40 dark:bg-amber-950/25"
                          : undefined
                      }
                    >
                      <td className="font-semibold">
                        <div>{user.username || "—"}</div>
                        {(user.roll || user.roll_number || user.employee_id) && (
                          <small className={mutedText}>
                            ID:{" "}
                            {user.roll || user.roll_number || user.employee_id}
                          </small>
                        )}
                      </td>

                      <td>
                        <div>{user.name || "—"}</div>
                        {user.email && (
                          <small className={mutedText}>{user.email}</small>
                        )}
                      </td>

                      <td>
                        {String(user.role || "").toLowerCase() === "student" ? (
                          courseInfo.code || courseInfo.name ? (
                            <>
                              <Badge>{courseInfo.code || "COURSE"}</Badge>
                              {courseInfo.name && (
                                <div className={cn("mt-1 text-xs", mutedText)}>
                                  {courseInfo.name}
                                </div>
                              )}
                            </>
                          ) : (
                            <span className={mutedText}>—</span>
                          )
                        ) : (
                          <span className={mutedText}>—</span>
                        )}
                      </td>

                      <td>
                        <StatusBadge
                          tone={
                            user.role === "student"
                              ? "green"
                              : user.role === "professor"
                              ? "purple"
                              : "gold"
                          }
                        >
                          {String(user.role || "unknown").toUpperCase()}
                        </StatusBadge>
                      </td>

                      <td>
                        <StatusBadge status={status}>
                          {status.toUpperCase()}
                        </StatusBadge>
                      </td>

                      <td>
                        <div className="flex flex-wrap items-center gap-2">
                          {status !== "approved" && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                handleUpdateUserStatus(user, "approved")
                              }
                              className="inline-flex h-8 items-center gap-1 rounded-lg bg-emerald-600 px-2.5 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              {isBusy ? (
                                <RefreshCw size={13} className="animate-spin" />
                              ) : (
                                <CheckCircle2 size={13} />
                              )}
                              Approve
                            </button>
                          )}

                          {status !== "rejected" && !isSelf && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                handleUpdateUserStatus(user, "rejected")
                              }
                              className="inline-flex h-8 items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 text-xs font-semibold text-red-700 transition hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-red-800/80 dark:bg-red-950/60 dark:text-red-300 dark:hover:bg-red-900/60"
                            >
                              {isBusy ? (
                                <RefreshCw size={13} className="animate-spin" />
                              ) : (
                                <XCircle size={13} />
                              )}
                              Reject
                            </button>
                          )}

                          {isSelf ? (
                            <span className="text-xs font-medium text-slate-400 dark:text-slate-500">
                              Current Account
                            </span>
                          ) : (
                            <button
                              type="button"
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-red-500 transition hover:bg-red-50 disabled:opacity-50 dark:text-red-400 dark:hover:bg-red-950/50"
                              disabled={isDeletingRow}
                              onClick={() => handleDeleteUser(user)}
                              title="Delete account"
                              aria-label={`Delete ${user.name || user.username}`}
                            >
                              {isDeletingRow ? (
                                <RefreshCw
                                  size={15}
                                  className="animate-spin"
                                />
                              ) : (
                                <Trash2 size={15} />
                              )}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}

                {filteredUsers.length === 0 && (
                  <tr>
                    <td colSpan={6}>
                      <EmptyState
                        title="No accounts found"
                        description="Try changing your search, role, or status filter."
                        icon={Users}
                      />
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        {confirmModalNode}
      </div>
    );
  }

  // =====================================================
  // STUDENTS (COURSE GROUPING & FILTERING REFLECTED)
  // =====================================================

  if (activePage === "students") {
    const selectedCourseObj =
      studentCourseFilter !== "all"
        ? courses.find((c: any) => String(c.id) === studentCourseFilter)
        : null;

    return (
      <div className="space-y-5">
        <PageHeader
          eyebrow="ADMINISTRATION / STUDENTS"
          title="Student Management"
          description="View registered students grouped and filtered by their academic course."
          action={
            <>
              {renderRefreshButton()}
              <button
                className={buttonClass}
                onClick={() => setActivePage("users")}
              >
                <Users size={16} />
                Manage Accounts
              </button>
            </>
          }
        />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            title="Registered Students"
            value={students.length}
            description="Student accounts in EduTrack"
            icon={GraduationCap}
            color="#0d9488"
          />

          <StatCard
            title={
              selectedCourseObj
                ? `${selectedCourseObj.code} Students`
                : "Filtered Students"
            }
            value={filteredStudents.length}
            description={
              selectedCourseObj
                ? `In ${selectedCourseObj.name}`
                : "Across selected course filter"
            }
            icon={Users}
            color="#2563eb"
          />
        </div>

        <section className={cn(panelClass, "min-w-0 p-5")}>
          <SectionTitle
            title="Student Directory"
            description={`${filteredStudents.length} matching student accounts.`}
          />

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <SearchBox
                value={studentSearch}
                onChange={setStudentSearch}
                placeholder="Search student name, roll ID, username, or course..."
              />
            </div>

            <select
              value={studentCourseFilter}
              onChange={(event) => setStudentCourseFilter(event.target.value)}
              className={cn(fieldClass, "w-full")}
              aria-label="Filter students by course"
            >
              <option value="all">All Courses</option>
              {courses.map((course: any) => (
                <option key={course.id} value={String(course.id)}>
                  {course.code} — {course.name}
                </option>
              ))}
            </select>
          </div>

          <div className={cn(tableWrapClass, "mt-4")}>
            <table>
              <thead>
                <tr>
                  <th>Student ID / Roll</th>
                  <th>Full Name</th>
                  <th>Course</th>
                  <th>Username</th>
                  <th>Status</th>
                </tr>
              </thead>

              <tbody>
                {filteredStudents.map((student: any) => {
                  const status = resolveAccountStatus(student.status);
                  const courseInfo = resolveStudentCourseInfo(student, courses);
                  return (
                    <tr key={student.id}>
                      <td className="font-semibold">
                        {student.roll ||
                          student.roll_number ||
                          student.username ||
                          "—"}
                      </td>

                      <td>{student.name || "—"}</td>

                      <td>
                        {courseInfo.code || courseInfo.name ? (
                          <>
                            <Badge>{courseInfo.code || "COURSE"}</Badge>
                            {courseInfo.name && (
                              <div className={cn("mt-1 text-xs", mutedText)}>
                                {courseInfo.name}
                              </div>
                            )}
                          </>
                        ) : (
                          <span className={mutedText}>Not assigned</span>
                        )}
                      </td>

                      <td>{student.username || "—"}</td>

                      <td>
                        <StatusBadge status={status}>
                          {status.toUpperCase()}
                        </StatusBadge>
                      </td>
                    </tr>
                  );
                })}

                {!filteredStudents.length && (
                  <tr>
                    <td colSpan={5}>
                      <EmptyState
                        title="No students found"
                        description="There are no matching student accounts for this course or filter."
                        icon={GraduationCap}
                      />
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    );
  }

  // =====================================================
  // PROFESSORS
  // =====================================================

  if (activePage === "professors") {
    return (
      <div className="space-y-5">
        <PageHeader
          eyebrow="ADMINISTRATION / FACULTY"
          title="Professor Management"
          description="View registered faculty and professor accounts."
          action={
            <button
              className={buttonClass}
              onClick={() => setActivePage("users")}
            >
              <Users size={16} />
              Manage Accounts
            </button>
          }
        />

        <StatCard
          title="Registered Professors"
          value={professors.length}
          description="Faculty accounts in EduTrack"
          icon={BookOpen}
          color="#7c3aed"
        />

        <section className={cn(panelClass, "min-w-0 p-5")}>
          <SectionTitle
            title="Faculty Directory"
            description={`${filteredProfessors.length} matching professor accounts.`}
          />

          <SearchBox
            value={professorSearch}
            onChange={setProfessorSearch}
            placeholder="Search professor name or username..."
          />

          <div className={cn(tableWrapClass, "mt-4")}>
            <table>
              <thead>
                <tr>
                  <th>Full Name</th>
                  <th>Username</th>
                  <th>Department</th>
                  <th>Status</th>
                </tr>
              </thead>

              <tbody>
                {filteredProfessors.map((professor: any) => {
                  const status = resolveAccountStatus(professor.status);
                  return (
                    <tr key={professor.id}>
                      <td className="font-semibold">
                        {professor.name || "—"}
                      </td>

                      <td>{professor.username || "—"}</td>
                      <td>{professor.department || "Computer Engineering"}</td>

                      <td>
                        <StatusBadge status={status}>
                          {status.toUpperCase()}
                        </StatusBadge>
                      </td>
                    </tr>
                  );
                })}

                {!filteredProfessors.length && (
                  <tr>
                    <td colSpan={4}>
                      <EmptyState
                        title="No professors found"
                        description="There are no matching professor accounts."
                        icon={BookOpen}
                      />
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    );
  }

  // =====================================================
  // SUBJECTS (SHARED MODAL & DELETE PERSISTED WITH FALLBACK)
  // =====================================================

  if (activePage === "subjects") {
    return (
      <div className="space-y-5">
        <PageHeader
          eyebrow="ADMINISTRATION / ACADEMICS"
          title="Academic Subjects"
          description="Create, edit, and manage subjects and their linked courses in the EduTrack database."
          action={
            <button
              type="button"
              className={primaryButtonClass}
              onClick={() => openSubjectModal()}
            >
              <Plus size={16} />
              Add Subject
            </button>
          }
        />

        <StatCard
          title="Total Subjects"
          value={subjects.length}
          description="Registered academic subjects"
          icon={BookOpen}
          color="#0d9488"
        />

        <section className={cn(panelClass, "p-5")}>
          <SectionTitle
            title="Subject Directory"
            description={`${subjects.length} registered subject records.`}
            action={renderOpenDatabaseButton("subjects", "View Database")}
          />

          {subjects.length ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {subjects.map((subject: any, index: number) => {
                const linkedCourse = courses.find(
                  (c: any) => Number(c.id) === Number(subject.course_id)
                );
                const isDeletingSubj = deletingSubjectIds.has(subject.id);

                return (
                  <article className={subCardClass} key={subject.id ?? index}>
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-[#1f3a6b] dark:bg-blue-950/70 dark:text-[#e5be3b]">
                        <BookOpen size={22} />
                      </div>

                      <div className="flex items-center gap-1.5">
                        <StatusBadge tone="blue">
                          {subject.code || "SUBJECT"}
                        </StatusBadge>
                        <button
                          type="button"
                          onClick={() => openSubjectModal(subject)}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 dark:text-slate-300 dark:hover:bg-slate-800"
                          title="Edit subject"
                          aria-label={`Edit ${subject.name || "subject"}`}
                        >
                          <Pencil size={15} />
                        </button>
                        <button
                          type="button"
                          disabled={isDeletingSubj}
                          onClick={() => handleDeleteSubject(subject)}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-red-500 transition hover:bg-red-50 disabled:opacity-50 dark:text-red-400 dark:hover:bg-red-950/50"
                          title="Delete subject"
                          aria-label={`Delete ${subject.name || "subject"}`}
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </div>

                    <h3 className="mt-4 font-bold text-slate-900 dark:text-white">
                      {subject.name || subject.title || "Untitled Subject"}
                    </h3>

                    <p className="mt-1.5 text-xs font-medium text-blue-700 dark:text-[#e5be3b]">
                      Course:{" "}
                      {linkedCourse
                        ? `${linkedCourse.code} — ${linkedCourse.name}`
                        : "Any course"}
                    </p>

                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      Subject Code: {formatValue(subject.code || subject.id)}
                    </p>

                    <p className="mt-3 text-sm leading-6 text-slate-600 dark:text-slate-300">
                      {subject.description || "No description available."}
                    </p>
                  </article>
                );
              })}
            </div>
          ) : (
            <EmptyState
              title="No subjects available"
              description="No subject records were returned by the database."
              icon={BookOpen}
            />
          )}
        </section>

        {subjectFormModalNode}
        {confirmModalNode}
      </div>
    );
  }

  // =====================================================
  // ASSESSMENTS
  // =====================================================

  if (activePage === "assessments") {
    const assessmentSections = [
      {
        title: "Question Bank",
        records: questions,
        table: "questions",
        icon: ClipboardList,
        color: "#2563eb",
      },
      {
        title: "Lab Exercises",
        records: exercises,
        table: "exercises",
        icon: Terminal,
        color: "#7c3aed",
      },
    ];

    return (
      <div className="space-y-5">
        <PageHeader
          eyebrow="ADMINISTRATION / ASSESSMENTS"
          title="Assessment Overview"
          description="Inspect question bank records, lab exercises, and student results."
        />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <StatCard
            title="Questions"
            value={questions.length}
            description="Question bank records"
            icon={ClipboardList}
            color="#2563eb"
          />

          <StatCard
            title="Lab Exercises"
            value={exercises.length}
            description="Available exercises"
            icon={Terminal}
            color="#7c3aed"
          />

          <StatCard
            title="Student Results"
            value={results.length}
            description="Recorded assessment results"
            icon={Activity}
            color="#0d9488"
          />
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {assessmentSections.map((item) => (
            <section key={item.table} className={cn(panelClass, "p-5")}>
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="font-bold text-slate-900 dark:text-white">
                    {item.title}
                  </h3>

                  <p className={cn("mt-1 text-sm", mutedText)}>
                    {item.records.length} records
                  </p>
                </div>

                <div
                  className="flex h-11 w-11 items-center justify-center rounded-xl"
                  style={{
                    backgroundColor: `${item.color}22`,
                    color: item.color,
                  }}
                >
                  <item.icon size={23} />
                </div>
              </div>

              <button
                className={cn(buttonClass, "mt-5 w-full")}
                onClick={() => openDatabaseTable(item.table)}
              >
                Inspect Records <ChevronRight size={15} />
              </button>
            </section>
          ))}
        </div>

        <section className={cn(panelClass, "min-w-0 p-5")}>
          <SectionTitle
            title="Recent Assessment Results"
            description="Latest 10 results currently loaded by the application."
            action={
              <button className={buttonClass} onClick={exportResults}>
                <Download size={15} />
                Export Results
              </button>
            }
          />

          <div className={tableWrapClass}>
            <table>
              <thead>
                <tr>
                  <th>Student</th>
                  <th>Subject</th>
                  <th>Score</th>
                  <th>Date</th>
                </tr>
              </thead>

              <tbody>
                {results.slice(0, 10).map((result: any, index: number) => (
                  <tr key={result.id ?? index}>
                    <td>
                      {result.student_name ||
                        result.roll_number ||
                        result.roll ||
                        result.student_id ||
                        "—"}
                    </td>

                    <td>{result.subject_name || result.subject || "—"}</td>

                    <td className="font-semibold">
                      {formatValue(result.score ?? result.grade)}
                      {result.total ? ` / ${result.total}` : ""}
                    </td>

                    <td>{formatValue(result.date || result.created_at)}</td>
                  </tr>
                ))}

                {!results.length && (
                  <tr>
                    <td colSpan={4}>
                      <EmptyState
                        title="No assessment results"
                        description="Student results will appear here when available."
                        icon={Activity}
                      />
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    );
  }

  // =====================================================
  // ANNOUNCEMENTS (CREATE & DELETE PERSISTED TO SQLITE)
  // =====================================================

  if (activePage === "announcements") {
    return (
      <div className="space-y-5">
        <PageHeader
          eyebrow="ADMINISTRATION / COMMUNICATION"
          title="Announcements"
          description="Publish and manage institutional announcements in EduTrack."
          action={
            <button
              type="button"
              className={primaryButtonClass}
              onClick={() => setShowAnnouncementForm((prev) => !prev)}
            >
              {showAnnouncementForm ? <X size={16} /> : <Plus size={16} />}
              {showAnnouncementForm ? "Cancel" : "New Announcement"}
            </button>
          }
        />

        {showAnnouncementForm && (
          <section className={cn(panelClass, "p-5")}>
            <h3 className="font-bold text-slate-900 dark:text-white">
              Publish Announcement
            </h3>

            <form
              onSubmit={handleCreateAnnouncement}
              className="mt-4 space-y-4"
            >
              <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
                <div className="md:col-span-2">
                  <label className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Announcement Title
                  </label>
                  <input
                    value={announcementTitle}
                    onChange={(e) => setAnnouncementTitle(e.target.value)}
                    className={cn(fieldClass, "w-full")}
                    placeholder="Enter announcement title"
                    required
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Event Date
                  </label>
                  <input
                    type="date"
                    value={announcementDate}
                    onChange={(e) => setAnnouncementDate(e.target.value)}
                    className={cn(fieldClass, "w-full")}
                    required
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Event Time
                  </label>
                  <input
                    type="time"
                    value={announcementTime}
                    onChange={(e) => setAnnouncementTime(e.target.value)}
                    className={cn(fieldClass, "w-full")}
                    required
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Message
                </label>
                <textarea
                  value={announcementContent}
                  onChange={(e) => setAnnouncementContent(e.target.value)}
                  className={cn(fieldClass, "w-full")}
                  rows={4}
                  placeholder="Write announcement details..."
                  required
                />
              </div>

              <button
                type="submit"
                className={cn(primaryButtonClass, "w-full")}
                disabled={savingAnnouncement}
              >
                <Megaphone size={16} />
                {savingAnnouncement
                  ? "Publishing..."
                  : "Publish Announcement"}
              </button>
            </form>
          </section>
        )}

        <StatCard
          title="Total Announcements"
          value={announcements.length}
          description="Stored announcement records"
          icon={Megaphone}
          color="#d97706"
        />

        <section className={cn(panelClass, "p-5")}>
          <SectionTitle
            title="Announcement Directory"
            description={`${filteredAnnouncements.length} matching announcements.`}
            action={renderOpenDatabaseButton("announcements", "View Records")}
          />

          <div className="mb-4">
            <SearchBox
              value={announcementSearch}
              onChange={setAnnouncementSearch}
              placeholder="Search announcements..."
            />
          </div>

          <div className="space-y-3">
            {filteredAnnouncements.map((item: any, index: number) => {
              const isDeletingAnn = deletingAnnIds.has(item.id);
              return (
                <article
                  key={item.id ?? index}
                  className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-950/60"
                >
                  <div className="flex items-start gap-3">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-300">
                      <Megaphone size={20} />
                    </div>

                    <div className="min-w-0 flex-1">
                      <h3 className="font-bold text-slate-900 dark:text-white">
                        {item.title || "Untitled Announcement"}
                      </h3>

                      <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-600 dark:text-slate-300">
                        {item.message ||
                          item.content ||
                          "No announcement content."}
                      </p>

                      <p className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
                        <CalendarDays
                          size={13}
                          className="text-[#b18a16] dark:text-[#e5be3b]"
                        />
                        Schedule: {formatAnnouncementSchedule(item)}
                      </p>
                    </div>

                    <button
                      type="button"
                      disabled={isDeletingAnn}
                      onClick={() => handleDeleteAnnouncement(item)}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-red-500 transition hover:bg-red-50 disabled:opacity-50 dark:text-red-400 dark:hover:bg-red-950/50"
                      title="Delete announcement"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </article>
              );
            })}

            {!filteredAnnouncements.length && (
              <EmptyState
                title="No announcements found"
                description="No matching announcement records are available."
                icon={Megaphone}
              />
            )}
          </div>
        </section>

        {confirmModalNode}
      </div>
    );
  }

  // =====================================================
  // REPORTS
  // =====================================================

  if (activePage === "reports") {
    const accountTotal = Math.max(totalAccounts, 1);
    const percentage = (count: number) =>
      Math.round((count / accountTotal) * 100);

    const reportDistribution = [
      { label: "Students", value: students.length, color: "#0d9488" },
      { label: "Professors", value: professors.length, color: "#7c3aed" },
      { label: "Administrators", value: admins.length, color: "#d97706" },
    ];

    const academicSummary = [
      ["Subjects", subjects.length],
      ["Learning Materials", materials.length],
      ["Assessments", assessments.length],
      ["Questions", questions.length],
      ["Lab Exercises", exercises.length],
      ["Student Results", results.length],
      ["Student Submissions", submissions.length],
      ["Consultations", consultations.length],
      ["Announcements", announcements.length],
      ["Calendar Events", events.length],
    ];

    return (
      <div className="space-y-5">
        <PageHeader
          eyebrow="ADMINISTRATION / ANALYTICS"
          title="System Reports"
          description="View account distribution and available academic record totals."
          action={
            <button className={primaryButtonClass} onClick={exportResults}>
              <Download size={15} />
              Export Results
            </button>
          }
        />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            title="Total Accounts"
            value={totalAccounts}
            description="All registered users"
            icon={Users}
            color="#2563eb"
          />

          <StatCard
            title="Subjects"
            value={subjects.length}
            description="Academic subjects"
            icon={BookOpen}
            color="#0d9488"
          />

          <StatCard
            title="Submissions"
            value={submissions.length}
            description="Student submissions"
            icon={FileText}
            color="#7c3aed"
          />

          <StatCard
            title="Results"
            value={results.length}
            description="Student assessment results"
            icon={BarChart3}
            color="#d97706"
          />
        </div>

        <section className={cn(panelClass, "p-5")}>
          <SectionTitle
            title="Account Distribution Report"
            description="Percentage of each account role."
          />

          <div className="space-y-6">
            {reportDistribution.map((item) => (
              <div key={item.label}>
                <div className="mb-2 flex justify-between gap-3 text-sm">
                  <span className="font-semibold text-slate-700 dark:text-slate-200">
                    {item.label}
                  </span>

                  <strong className="text-slate-600 dark:text-slate-300">
                    {item.value} ({percentage(item.value)}%)
                  </strong>
                </div>

                <div className="h-3 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{
                      width: `${percentage(item.value)}%`,
                      backgroundColor: item.color,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className={cn(panelClass, "min-w-0 p-5")}>
          <SectionTitle
            title="Academic Records Summary"
            description="Record counts from the currently loaded database snapshot."
          />

          <div className={tableWrapClass}>
            <table>
              <thead>
                <tr>
                  <th>Record Category</th>
                  <th>Total Records</th>
                </tr>
              </thead>

              <tbody>
                {academicSummary.map(([label, value]) => (
                  <tr key={String(label)}>
                    <td>{label}</td>
                    <td className="font-bold">{value}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    );
  }

  // =====================================================
  // DATABASE
  // =====================================================

  if (activePage === "database") {
    const columns = activeTable.records.length
      ? Object.keys(activeTable.records[0]).slice(0, 6)
      : [];

    return (
      <div className="space-y-5">
        <PageHeader
          eyebrow="ADMINISTRATION / DATABASE"
          title="Database Management"
          description="Inspect database tables and monitor stored records."
          action={
            <>
              {renderRefreshButton()}

              <button className={primaryButtonClass} onClick={exportTable}>
                <Download size={15} />
                Export
              </button>
            </>
          }
        />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            title="Total Users"
            value={users.length}
            description="Registered accounts"
            icon={Users}
            color="#2563eb"
          />

          <StatCard
            title="Subjects"
            value={subjects.length}
            description="Academic subjects"
            icon={BookOpen}
            color="#0d9488"
          />

          <StatCard
            title="Learning Resources"
            value={materials.length + questions.length + exercises.length}
            description="Materials and activities"
            icon={Layers}
            color="#7c3aed"
          />

          <StatCard
            title="Academic Records"
            value={results.length + submissions.length}
            description="Results and submissions"
            icon={Activity}
            color="#d97706"
          />
        </div>

        <section className={cn(panelClass, "p-5")}>
          <SectionTitle
            title="Database Tables"
            description="Select a table to inspect its loaded records."
            action={
              <Database
                size={21}
                className="text-[#1f3a6b] dark:text-[#e5be3b]"
              />
            }
          />

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {databaseTables.map((table) => {
              const Icon = table.icon;
              const selected = selectedTable === table.id;

              return (
                <button
                  key={table.id}
                  type="button"
                  onClick={() => setSelectedTable(table.id)}
                  className={cn(
                    "flex items-center gap-3 rounded-xl border p-4 text-left transition",
                    selected
                      ? "border-[#1f3a6b] bg-blue-50 ring-1 ring-[#1f3a6b]/10 dark:border-[#c9a227] dark:bg-[#c9a227]/15 dark:ring-[#c9a227]/20"
                      : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-950/60 dark:hover:border-slate-700 dark:hover:bg-slate-900"
                  )}
                >
                  <div
                    className={cn(
                      "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl",
                      selected
                        ? "bg-[#1f3a6b] text-white dark:bg-[#c9a227] dark:text-[#142850]"
                        : "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-300"
                    )}
                  >
                    <Icon size={19} />
                  </div>

                  <div className="min-w-0 flex-1">
                    <b className="block text-sm text-slate-800 dark:text-slate-100">
                      {table.name}
                    </b>

                    <span className="mt-1 block text-xs text-slate-500 dark:text-slate-400">
                      {table.records.length} records
                    </span>
                  </div>

                  <ChevronRight
                    size={16}
                    className="shrink-0 text-slate-400"
                  />
                </button>
              );
            })}
          </div>
        </section>

        <section className={cn(panelClass, "min-w-0 p-5")}>
          <SectionTitle
            title={activeTable.name}
            description={`${activeTable.records.length} records available`}
            action={<StatusBadge tone="green">SQLITE CONNECTED</StatusBadge>}
          />

          {activeTable.records.length ? (
            <div className={tableWrapClass}>
              <table>
                <thead>
                  <tr>
                    {columns.map((column) => (
                      <th key={column}>
                        {column.replace(/_/g, " ").toUpperCase()}
                      </th>
                    ))}
                  </tr>
                </thead>

                <tbody>
                  {activeTable.records.map((record: any, index: number) => (
                    <tr key={record.id ?? index}>
                      {columns.map((column) => (
                        <td
                          key={column}
                          className="max-w-[240px] break-words"
                        >
                          {formatValue(record[column])}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState
              title="No records found"
              description="This table currently has no loaded records."
            />
          )}
        </section>

        <section className={cn(panelClass, "p-5")}>
          <SectionTitle
            title="Database Information"
            description="Application database connection information."
            action={<Server size={20} className="text-slate-400" />}
          />

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {[
              ["Database Engine", "SQLite (WAL Mode)"],
              ["API Endpoint", "/api/db"],
              ["Synchronization", "/api/sync"],
              ["Available Tables", databaseTables.length],
              ["Total Loaded Records", totalRecords],
            ].map(([label, value]) => (
              <div
                key={String(label)}
                className="flex flex-col justify-between gap-1 py-3 text-sm sm:flex-row sm:gap-4"
              >
                <span className={mutedText}>{label}</span>

                <b className="break-all text-slate-800 dark:text-slate-100 sm:text-right">
                  {value}
                </b>
              </div>
            ))}
          </div>
        </section>
      </div>
    );
  }

  // =====================================================
  // SYSTEM LOGS
  // =====================================================

  if (activePage === "system_logs") {
    const diagnostics = [
      ["Database Engine", "SQLite (WAL Mode)"],
      ["REST Endpoint", "/api/sync"],
      ["Total Users", totalAccounts],
      ["Pending Approvals", pendingUsers.length],
      ["Total Subjects", subjects.length],
      ["Total Questions", questions.length],
      ["Total Exercises", exercises.length],
      ["Total Results", results.length],
    ];

    const diagnosticOutput = [
      "[EDUTRACK] Administration Dashboard",
      `[DATABASE] Loaded user records: ${totalAccounts} (${pendingUsers.length} pending)`,
      `[DATABASE] Loaded subjects: ${subjects.length}`,
      `[DATABASE] Loaded questions: ${questions.length}`,
      `[DATABASE] Loaded exercises: ${exercises.length}`,
      `[DATABASE] Loaded results: ${results.length}`,
      "[API] Connected endpoint: /api/sync",
      `[ADMIN] Current administrator: ${currentUser?.username || "Unknown"}`,
      "[SYSTEM] Diagnostics generated from live SQLite snapshot.",
    ].join("\n");

    return (
      <div className="space-y-5">
        <PageHeader
          eyebrow="ADMINISTRATION / SYSTEM"
          title="System Monitoring & Diagnostics"
          description="Review application data and system configuration."
          action={renderRefreshButton()}
        />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <StatCard
            title="Loaded Records"
            value={totalRecords}
            description="Combined database records"
            icon={Database}
          />

          <StatCard
            title="User Accounts"
            value={totalAccounts}
            description="Current user records"
            icon={Users}
            color="#0d9488"
          />

          <StatCard
            title="Academic Subjects"
            value={subjects.length}
            description="Current subject records"
            icon={BookOpen}
            color="#7c3aed"
          />
        </div>

        <section className={cn(panelClass, "p-5")}>
          <SectionTitle
            title="Database Diagnostics"
            description="Current application configuration and record counts."
            action={<StatusBadge tone="blue">SQLITE LIVE</StatusBadge>}
          />

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {diagnostics.map(([label, value]) => (
              <div
                key={String(label)}
                className="flex flex-col justify-between gap-1 py-3 text-sm sm:flex-row sm:gap-4"
              >
                <span className={mutedText}>{label}</span>

                <b className="break-all text-slate-800 dark:text-slate-100 sm:text-right">
                  {value}
                </b>
              </div>
            ))}
          </div>
        </section>

        <section className={cn(panelClass, "p-5")}>
          <SectionTitle
            title="Application Diagnostic Output"
            description="Diagnostic information generated from frontend data."
            action={<Terminal size={20} className="text-slate-400" />}
          />

          <pre className="min-h-[220px] overflow-x-auto whitespace-pre-wrap break-words rounded-xl border border-slate-200 bg-slate-950 p-5 font-mono text-xs leading-6 text-emerald-300 dark:border-slate-800 dark:bg-[#070d19]">
            {diagnosticOutput}
          </pre>
        </section>
      </div>
    );
  }

  // =====================================================
  // SETTINGS
  // =====================================================

  if (activePage === "settings") {
    const applicationInfo = [
      ["Application Name", "MPC EduTrack"],
      ["Institution", "Marikina Polytechnic College"],
      ["Portal Type", "Student and Faculty Portal"],
      ["User Roles", "Student, Professor, Administrator"],
      ["User Accounts", totalAccounts],
      ["Pending Approvals", pendingUsers.length],
      ["Database Records", totalRecords],
      ["Synchronization API", "/api/sync"],
    ];

    return (
      <div className="space-y-5">
        <PageHeader
          eyebrow="ADMINISTRATION / CONFIGURATION"
          title="System Settings"
          description="View current application configuration and administrative options."
        />

        <section className={cn(panelClass, "p-5")}>
          <SectionTitle
            title="Application Information"
            description="General information about the MPC EduTrack portal."
            action={
              <Settings
                size={21}
                className="text-[#1f3a6b] dark:text-[#e5be3b]"
              />
            }
          />

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {applicationInfo.map(([label, value]) => (
              <div
                key={String(label)}
                className="flex flex-col justify-between gap-1 py-4 text-sm sm:flex-row sm:gap-4"
              >
                <span className={mutedText}>{label}</span>

                <b className="break-all text-slate-800 dark:text-slate-100 sm:text-right">
                  {value}
                </b>
              </div>
            ))}
          </div>
        </section>

        <section className={cn(panelClass, "p-5")}>
          <h3 className="font-bold text-slate-900 dark:text-white">
            Database &amp; System Tools
          </h3>

          <p className={cn("mb-4 mt-1 text-sm", mutedText)}>
            Reload the live SQLite snapshot or inspect tables and diagnostics.
          </p>

          <div className="flex flex-wrap gap-2">
            <button
              className={primaryButtonClass}
              onClick={() => void handleRefresh(false)}
              disabled={isRefreshing}
            >
              <RefreshCw
                size={16}
                className={isRefreshing ? "animate-spin" : ""}
              />

              {isRefreshing ? "Refreshing..." : "Refresh Database"}
            </button>

            <button
              type="button"
              className={buttonClass}
              onClick={() => openDatabaseTable("users")}
            >
              <Database size={16} />
              Inspect SQLite Tables
            </button>

            <button
              type="button"
              className={buttonClass}
              onClick={() => setActivePage("system_logs")}
            >
              <Terminal size={16} />
              System Diagnostics
            </button>
          </div>
        </section>
      </div>
    );
  }

  // =====================================================
  // FALLBACK
  // =====================================================

  return (
    <section className={cn(panelClass, "p-8")}>
      <EmptyState
        title="Page Not Available"
        description="The selected administration page is not recognized."
        icon={Database}
      />

      <div className="flex justify-center">
        <button
          className={primaryButtonClass}
          onClick={() => setActivePage("overview")}
        >
          Return to Admin Overview
        </button>
      </div>
    </section>
  );
}

export default AdminDashboard;
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Users,
  BookOpen,
  CalendarDays,
  ClipboardList,
  Megaphone,
  BarChart3,
  Search,
  Plus,
  Clock,
  CheckCircle2,
  AlertCircle,
  TrendingUp,
  Download,
  FileText,
  Trash2,
  X,
  Eye,
  Save,
  GraduationCap,
  Mail,
  Hash,
  ShieldCheck,
  CalendarCheck,
  ChevronRight,
  Bell,
  User,
  Target,
  Check,
  XCircle,
  Terminal,
  CheckCheck,
  RefreshCw,
  UserPlus,
  ArrowLeft,
  AlertTriangle,
  Pencil,
} from "lucide-react";

interface Props {
  currentUser?: any;
  activePage?: string;
  setActivePage?: (page: string) => void;
  dbData?: any;
  students?: any[];
  setStudents?: React.Dispatch<React.SetStateAction<any[]>>;
  consultations?: any[];
  setConsultations?: React.Dispatch<React.SetStateAction<any[]>>;
  announcements?: any[];
  setAnnouncements?: React.Dispatch<React.SetStateAction<any[]>>;
  results?: any[];
  notifications?: any[];
  markAllNotificationsRead?: () => Promise<void>;
  downloadCSV?: (
    filename: string,
    headers: string[],
    rows: any[][]
  ) => void;
  showToast?: (message: string) => void;
  apiRequest?: (endpoint: string, options?: RequestInit) => Promise<any>;
  saveAndRefresh?: (endpoint: string, options?: RequestInit) => Promise<any>;
  syncDB?: (payload: { action: string; payload?: any }) => Promise<any>;
  refreshDatabase?: () => Promise<void>;
}

const normalizeText = (value: any) => String(value ?? "").trim().toLowerCase();

const normalizeCourseKey = (value: any): string =>
  normalizeText(value).replace(/[^a-z0-9]/g, "");

const normalizeYearLevelKey = (value: any): string => {
  const raw = normalizeText(value);
  if (!raw) return "";
  const digitMatch = raw.match(/\b([1-4])\b/) || raw.match(/^([1-4])/);
  return digitMatch ? digitMatch[1] : raw;
};

const isApprovedEnrollment = (enrollment: any): boolean => {
  if (!enrollment || typeof enrollment !== "object") return false;
  const rawStatus =
    enrollment.status ??
    enrollment.approval_status ??
    enrollment.enrollment_status;
  if (
    rawStatus === undefined ||
    rawStatus === null ||
    String(rawStatus).trim() === ""
  ) {
    return true;
  }
  const normalized = normalizeText(rawStatus);
  return normalized === "approved" || normalized === "enrolled";
};

const getToday = () => {
  const date = new Date();
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
};

const formatDate = (date: string) => {
  if (!date) return "No date";
  const cleanDate = String(date).split("T")[0];
  const parsed = new Date(`${cleanDate}T00:00:00`);

  return Number.isNaN(parsed.getTime())
    ? date
    : parsed.toLocaleDateString("en-PH", {
        month: "short",
        day: "numeric",
        year: "numeric",
      });
};

const formatDateTime = (value?: string) => {
  if (!value) return "Recorded";
  const parsed = new Date(
    value.includes("T") || value.includes("Z") ? value : `${value}Z`
  );
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleString("en-PH", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};

const formatStatusLabel = (status?: string) => {
  const raw = String(status || "pending").trim();
  return raw.charAt(0).toUpperCase() + raw.slice(1).toLowerCase();
};

const getInitials = (name = "Professor") =>
  name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");

const parseOptionsArray = (q: any): string[] => {
  if (Array.isArray(q?.options)) {
    return q.options.map((o: any) =>
      typeof o === "string" ? o : o?.text || o?.option || String(o ?? "")
    );
  }
  if (typeof q?.options_json === "string" && q.options_json.trim()) {
    try {
      const parsed = JSON.parse(q.options_json);
      if (Array.isArray(parsed)) {
        return parsed.map((o: any) =>
          typeof o === "string" ? o : o?.text || o?.option || String(o ?? "")
        );
      }
    } catch {
      return [];
    }
  }
  return [];
};

interface ContentBuilderProps {
  subjects: any[];
  assessments?: any[];
  selectedAssessmentId?: number | string | null;
  onSelectAssessment?: (id: string) => void;
  syncDB?: (payload: { action: string; payload?: any }) => Promise<any>;
  refreshDatabase?: () => Promise<void>;
  showToast: (msg: string) => void;
}

const ProfessorContentBuilder: React.FC<ContentBuilderProps> = ({
  subjects,
  assessments = [],
  selectedAssessmentId = null,
  onSelectAssessment,
  syncDB,
  refreshDatabase,
  showToast,
}) => {
  const [tab, setTab] = useState<"question" | "exercise">("question");
  const [submitting, setSubmitting] = useState(false);

  const [targetAssessmentId, setTargetAssessmentId] = useState<string>(
    selectedAssessmentId != null ? String(selectedAssessmentId) : ""
  );

  useEffect(() => {
    if (selectedAssessmentId != null && String(selectedAssessmentId) !== "") {
      setTargetAssessmentId(String(selectedAssessmentId));
    } else if (!targetAssessmentId && assessments.length > 0) {
      const firstId = String(assessments[0].id);
      setTargetAssessmentId(firstId);
      onSelectAssessment?.(firstId);
    }
  }, [selectedAssessmentId, assessments, targetAssessmentId, onSelectAssessment]);

  const handleTargetChange = (nextId: string) => {
    setTargetAssessmentId(nextId);
    onSelectAssessment?.(nextId);
  };

  const defaultSubjectName = subjects[0]?.name || "General Engineering";
  const [qSubject, setQSubject] = useState(defaultSubjectName);
  const [questionText, setQuestionText] = useState("");
  const [optA, setOptA] = useState("");
  const [optB, setOptB] = useState("");
  const [optC, setOptC] = useState("");
  const [optD, setOptD] = useState("");
  const [correctIdx, setCorrectIdx] = useState(0);

  const [exTitle, setExTitle] = useState("");
  const [exSubject, setExSubject] = useState(defaultSubjectName);
  const [exDifficulty, setExDifficulty] = useState("Beginner");
  const [exDesc, setExDesc] = useState("");
  const [exStarter, setExStarter] = useState(
    "# Write your Python solution below\ndef solve():\n    pass\n"
  );
  const [exExpected, setExExpected] = useState("");

  useEffect(() => {
    if (!subjects.length) return;
    const names = new Set(subjects.map((s: any) => normalizeText(s.name)));
    if (!qSubject || !names.has(normalizeText(qSubject))) {
      setQSubject(subjects[0].name);
    }
    if (!exSubject || !names.has(normalizeText(exSubject))) {
      setExSubject(subjects[0].name);
    }
  }, [subjects, qSubject, exSubject]);

  const resolveAssessmentContext = (
    preferredSubject: string,
    fallbackSubjectName: string
  ) => {
    const matchedAssessment = assessments.find(
      (a: any) => String(a.id) === String(targetAssessmentId)
    );

    const chosenSubjectName =
      matchedAssessment?.subject_name ||
      preferredSubject ||
      fallbackSubjectName;

    const matchedSub =
      subjects.find(
        (s: any) =>
          matchedAssessment?.subject_id != null &&
          Number(s.id) === Number(matchedAssessment.subject_id)
      ) ||
      subjects.find(
        (s: any) =>
          normalizeText(s.name) === normalizeText(chosenSubjectName)
      );

    return {
      assessmentId: matchedAssessment?.id ?? null,
      assessmentTitle: matchedAssessment?.title ?? "",
      chosenSubjectName,
      matchedSub,
      matchedAssessment,
    };
  };

  const handleAddQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!questionText.trim() || !optA.trim() || !optB.trim()) {
      showToast("Please complete the question and at least two options.");
      return;
    }
    if (!targetAssessmentId) {
      showToast("Select or create a target assessment before adding a question.");
      return;
    }
    if (!syncDB) {
      showToast("Database sync is unavailable.");
      return;
    }

    const {
      assessmentId,
      assessmentTitle,
      chosenSubjectName,
      matchedSub,
      matchedAssessment,
    } = resolveAssessmentContext(
      qSubject,
      subjects[0]?.name || "General Engineering"
    );

    if (!matchedAssessment || !assessmentId) {
      showToast(
        "The selected assessment could not be found. Please select the assessment again."
      );
      return;
    }

    const trimmedOptions = [optA, optB, optC, optD]
      .map((o) => o.trim())
      .filter((o) => o !== "");

    if (trimmedOptions.length < 2) {
      showToast("Provide at least two non-empty answer options.");
      return;
    }

    const safeCorrectIdx =
      correctIdx >= 0 && correctIdx < trimmedOptions.length ? correctIdx : 0;

    setSubmitting(true);
    try {
      await syncDB({
        action: "add_question",
        payload: {
          assessment_id: assessmentId,
          assessmentId,
          assessment_title: assessmentTitle,
          subject_id: matchedSub?.id ?? null,
          subject_name: chosenSubjectName,
          subject: chosenSubjectName,
          course_id: matchedSub?.course_id ?? null,
          course_code: matchedSub?.course_code ?? "",
          course: matchedSub?.course ?? matchedSub?.course_name ?? "",
          question: questionText.trim(),
          options: trimmedOptions,
          options_json: JSON.stringify(trimmedOptions),
          correct_answer: safeCorrectIdx,
        },
      });
      if (refreshDatabase) {
        await refreshDatabase();
      }
      setQuestionText("");
      setOptA("");
      setOptB("");
      setOptC("");
      setOptD("");
      setCorrectIdx(0);
      showToast(
        assessmentTitle
          ? `Quiz question added to "${assessmentTitle}".`
          : "Quiz question added."
      );
    } catch (err: any) {
      showToast(err?.message || "Failed to add question.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddExercise = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!exTitle.trim() || !exDesc.trim()) {
      showToast("Exercise title and instructions are required.");
      return;
    }
    if (!targetAssessmentId) {
      showToast("Select or create a target assessment before adding a lab exercise.");
      return;
    }
    if (!syncDB) {
      showToast("Database sync is unavailable.");
      return;
    }

    const { assessmentId, assessmentTitle, chosenSubjectName, matchedSub } =
      resolveAssessmentContext(
        exSubject,
        subjects[0]?.name || "Computer Programming"
      );

    setSubmitting(true);
    try {
      await syncDB({
        action: "add_exercise",
        payload: {
          assessment_id: assessmentId,
          assessmentId,
          assessment_title: assessmentTitle,
          title: exTitle.trim(),
          subject_id: matchedSub?.id ?? null,
          subject_name: chosenSubjectName,
          subject: chosenSubjectName,
          course_id: matchedSub?.course_id ?? null,
          course_code: matchedSub?.course_code ?? "",
          course: matchedSub?.course ?? matchedSub?.course_name ?? "",
          difficulty: exDifficulty,
          description: exDesc.trim(),
          prompt: exDesc.trim(),
          starter_code: exStarter,
          starter: exStarter,
          expected_output: exExpected.trim(),
          expected: exExpected.trim(),
        },
      });
      if (refreshDatabase) {
        await refreshDatabase();
      }
      setExTitle("");
      setExDesc("");
      setExExpected("");
      showToast(
        assessmentTitle
          ? `Python exercise attached to "${assessmentTitle}".`
          : "Python lab exercise published."
      );
    } catch (err: any) {
      showToast(err?.message || "Failed to save exercise.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="student-task-form" style={{ marginTop: 20 }}>
      <div className="student-heading-row" style={{ marginBottom: 14 }}>
        <div>
          <h3 style={{ margin: 0 }}>Quiz & Lab Content Builder</h3>
          <small className="muted">
            Attach multiple-choice quiz questions or Python lab challenges to a
            target assessment.
          </small>
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button
            type="button"
            onClick={() => setTab("question")}
            className={`btn ${tab === "question" ? "primary" : "secondary"}`}
          >
            <Plus size={15} /> Quiz Question
          </button>
          <button
            type="button"
            onClick={() => setTab("exercise")}
            className={`btn ${tab === "exercise" ? "primary" : "secondary"}`}
          >
            <Terminal size={15} /> Python Lab Exercise
          </button>
        </div>
      </div>

      <div className="field">
        <label>Target Assessment / Quiz</label>
        <select
          value={targetAssessmentId}
          onChange={(e) => handleTargetChange(e.target.value)}
          required
        >
          <option value="">
            {assessments.length
              ? "Select an assessment or quiz..."
              : "Create an assessment or quiz above first"}
          </option>
          {assessments.map((a: any) => (
            <option key={a.id} value={String(a.id)}>
              {a.title}
              {a.subject_name ? ` (${a.subject_name})` : ""}
            </option>
          ))}
        </select>
      </div>

      {tab === "question" ? (
        <form onSubmit={handleAddQuestion}>
          <div className="grid two-col">
            <div className="field">
              <label>Subject</label>
              <select
                value={qSubject}
                onChange={(e) => setQSubject(e.target.value)}
              >
                {subjects.length ? (
                  subjects.map((s: any) => (
                    <option key={s.id} value={s.name}>
                      {s.code ? `${s.code} — ${s.name}` : s.name}
                    </option>
                  ))
                ) : (
                  <option value="General Engineering">
                    General Engineering
                  </option>
                )}
              </select>
            </div>

            <div className="field">
              <label>Correct Option</label>
              <select
                value={correctIdx}
                onChange={(e) => setCorrectIdx(Number(e.target.value))}
              >
                <option value={0}>Option A</option>
                <option value={1}>Option B</option>
                {optC.trim() && <option value={2}>Option C</option>}
                {optD.trim() && <option value={3}>Option D</option>}
              </select>
            </div>
          </div>

          <div className="field">
            <label>Quiz Question Prompt</label>
            <input
              value={questionText}
              onChange={(e) => setQuestionText(e.target.value)}
              placeholder="Enter multiple-choice quiz question..."
              required
            />
          </div>

          <div className="grid two-col">
            <div className="field">
              <label>Option A (Required)</label>
              <input
                value={optA}
                onChange={(e) => setOptA(e.target.value)}
                placeholder="Option A"
                required
              />
            </div>
            <div className="field">
              <label>Option B (Required)</label>
              <input
                value={optB}
                onChange={(e) => setOptB(e.target.value)}
                placeholder="Option B"
                required
              />
            </div>
            <div className="field">
              <label>Option C</label>
              <input
                value={optC}
                onChange={(e) => setOptC(e.target.value)}
                placeholder="Option C (Optional)"
              />
            </div>
            <div className="field">
              <label>Option D</label>
              <input
                value={optD}
                onChange={(e) => setOptD(e.target.value)}
                placeholder="Option D (Optional)"
              />
            </div>
          </div>

          <button type="submit" disabled={submitting} className="btn primary">
            <Save size={16} />{" "}
            {submitting ? "Saving Question..." : "Save Quiz Question"}
          </button>
        </form>
      ) : (
        <form onSubmit={handleAddExercise}>
          <div className="grid two-col">
            <div className="field">
              <label>Exercise Title</label>
              <input
                value={exTitle}
                onChange={(e) => setExTitle(e.target.value)}
                placeholder="e.g., Binary Search Tree Traversal"
                required
              />
            </div>

            <div className="field">
              <label>Subject</label>
              <select
                value={exSubject}
                onChange={(e) => setExSubject(e.target.value)}
              >
                {subjects.length ? (
                  subjects.map((s: any) => (
                    <option key={s.id} value={s.name}>
                      {s.code ? `${s.code} — ${s.name}` : s.name}
                    </option>
                  ))
                ) : (
                  <option value="Computer Programming">
                    Computer Programming
                  </option>
                )}
              </select>
            </div>

            <div className="field">
              <label>Difficulty</label>
              <select
                value={exDifficulty}
                onChange={(e) => setExDifficulty(e.target.value)}
              >
                <option value="Beginner">Beginner</option>
                <option value="Intermediate">Intermediate</option>
                <option value="Advanced">Advanced</option>
              </select>
            </div>
          </div>

          <div className="field">
            <label>Problem Instructions</label>
            <textarea
              value={exDesc}
              onChange={(e) => setExDesc(e.target.value)}
              rows={2}
              placeholder="Describe the problem requirements and sample input/output..."
              required
            />
          </div>

          <div className="grid two-col">
            <div className="field">
              <label>Starter Code (Python)</label>
              <textarea
                value={exStarter}
                onChange={(e) => setExStarter(e.target.value)}
                rows={4}
                style={{ fontFamily: "monospace" }}
              />
            </div>

            <div className="field">
              <label>Expected Output (for Auto-Grading)</label>
              <textarea
                value={exExpected}
                onChange={(e) => setExExpected(e.target.value)}
                rows={4}
                placeholder="Exact stdout expected from student script..."
                style={{ fontFamily: "monospace" }}
              />
            </div>
          </div>

          <button type="submit" disabled={submitting} className="btn primary">
            <Save size={16} />{" "}
            {submitting
              ? "Publishing Exercise..."
              : "Attach Lab Exercise to Assessment"}
          </button>
        </form>
      )}
    </div>
  );
};

const ProfessorDashboard: React.FC<Props> = ({
  currentUser,
  activePage = "overview",
  setActivePage = () => {},
  dbData = {},
  students: externalStudents,
  consultations: externalConsultations,
  setConsultations,
  announcements: externalAnnouncements,
  setAnnouncements,
  results: externalResults,
  notifications: externalNotifications,
  markAllNotificationsRead,
  downloadCSV = () => {},
  showToast = (message) => console.log(message),
  apiRequest,
  saveAndRefresh,
  syncDB,
  refreshDatabase,
}) => {
  const [isRefreshing, setIsRefreshing] = useState(false);
  const refreshInFlightRef = useRef(false);

  const runGuardedRefresh = useMemo(() => {
    if (!refreshDatabase) return undefined;
    return async () => {
      if (refreshInFlightRef.current) return;
      refreshInFlightRef.current = true;
      try {
        await refreshDatabase();
      } finally {
        refreshInFlightRef.current = false;
      }
    };
  }, [refreshDatabase]);

  useEffect(() => {
    if (!runGuardedRefresh) return;

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === "visible") {
        void runGuardedRefresh();
      }
    };

    window.addEventListener("focus", handleVisibilityOrFocus);
    document.addEventListener("visibilitychange", handleVisibilityOrFocus);

    return () => {
      window.removeEventListener("focus", handleVisibilityOrFocus);
      document.removeEventListener(
        "visibilitychange",
        handleVisibilityOrFocus
      );
    };
  }, [runGuardedRefresh]);

  useEffect(() => {
    if (!runGuardedRefresh) return;
    void runGuardedRefresh();
  }, [activePage, runGuardedRefresh]);

  const handleManualRefresh = async () => {
    if (!refreshDatabase || isRefreshing) return;
    setIsRefreshing(true);
    try {
      await refreshDatabase();
      showToast("Database synchronized.");
    } catch {
      showToast("Unable to refresh database.");
    } finally {
      setIsRefreshing(false);
    }
  };

  const [studentSearch, setStudentSearch] = useState("");
  const [filterStudentCourse, setFilterStudentCourse] = useState("");
  const [filterStudentYear, setFilterStudentYear] = useState("");
  const [filterStudentSection, setFilterStudentSection] = useState("");
  const [subjectSearch, setSubjectSearch] = useState("");

  const [activeOfferingId, setActiveOfferingId] = useState<
    number | string | null
  >(null);
  const [enrollmentSearch, setEnrollmentSearch] = useState("");
  const [enrollCourseFilter, setEnrollCourseFilter] = useState("");
  const [enrollYearFilter, setEnrollYearFilter] = useState("");
  const [enrollSectionFilter, setEnrollSectionFilter] = useState("");
  const [enrollingStudentKey, setEnrollingStudentKey] = useState<string | null>(
    null
  );
  const [localEnrollments, setLocalEnrollments] = useState<any[]>([]);
  const [removedEnrollmentKeys, setRemovedEnrollmentKeys] = useState<
    Set<string>
  >(() => new Set());
  const [pendingRemoval, setPendingRemoval] = useState<{
    offeringId: number | string;
    studentId: number | string;
    studentName: string;
    enrollmentId?: number | string;
  } | null>(null);
  const [removingEnrollment, setRemovingEnrollment] = useState(false);

  const [announcementTitle, setAnnouncementTitle] = useState("");
  const [announcementMessage, setAnnouncementMessage] = useState("");
  const [showAnnouncementForm, setShowAnnouncementForm] = useState(false);
  const [savingAnnouncement, setSavingAnnouncement] = useState(false);

  const [showAssessmentForm, setShowAssessmentForm] = useState(false);
  const [assessmentTitle, setAssessmentTitle] = useState("");
  const [assessmentSubject, setAssessmentSubject] = useState("");
  const [assessmentType, setAssessmentType] = useState<
    "quiz" | "exam" | "activity"
  >("quiz");
  const [assessmentPoints, setAssessmentPoints] = useState<number>(50);
  const [assessmentDescription, setAssessmentDescription] = useState("");
  const [savingAssessment, setSavingAssessment] = useState(false);
  const [publishingAssessmentId, setPublishingAssessmentId] = useState<
    string | null
  >(null);
  const [selectedTargetAssessmentId, setSelectedTargetAssessmentId] =
    useState<string>("");
  const [expandedAssessmentId, setExpandedAssessmentId] = useState<
    string | null
  >(null);

  const [showMaterialForm, setShowMaterialForm] = useState(false);
  const [materialSubjectId, setMaterialSubjectId] = useState("");
  const [materialTitle, setMaterialTitle] = useState("");
  const [materialType, setMaterialType] = useState<
    "link" | "image" | "video" | "file"
  >("link");
  const [materialUrl, setMaterialUrl] = useState("");
  const [materialFileName, setMaterialFileName] = useState("");
  const [materialMimeType, setMaterialMimeType] = useState("");
  const [materialFileData, setMaterialFileData] = useState("");
  const [savingMaterial, setSavingMaterial] = useState(false);

  const [editingMaterialId, setEditingMaterialId] = useState<
    number | string | null
  >(null);
  const [editMaterialTitle, setEditMaterialTitle] = useState("");
  const [editMaterialUrl, setEditMaterialUrl] = useState("");
  const [editMaterialType, setEditMaterialType] = useState<
    "link" | "image" | "video" | "file"
  >("link");
  const [editMaterialSubjectId, setEditMaterialSubjectId] = useState<
    string | number
  >("");
  const [updatingMaterial, setUpdatingMaterial] = useState(false);
  const [deletingMaterialId, setDeletingMaterialId] = useState<
    number | string | null
  >(null);

  const [selectedStudent, setSelectedStudent] = useState<any>(null);
  const [selectedSubject, setSelectedSubject] = useState<any>(null);
  const [statusFilter, setStatusFilter] = useState("All");
  const [updatingConsultId, setUpdatingConsultId] = useState<number | null>(
    null
  );

  const departmentsList = useMemo(
    () => (Array.isArray(dbData?.departments) ? dbData.departments : []),
    [dbData?.departments]
  );

  const coursesList = useMemo(
    () => (Array.isArray(dbData?.courses) ? dbData.courses : []),
    [dbData?.courses]
  );

  const getEnrollmentStudentKey = (enroll: any) =>
    normalizeText(
      enroll.student_id ??
        enroll.studentId ??
        enroll.user_id ??
        enroll.student_roll ??
        enroll.student_number ??
        enroll.roll
    );

  const getStudentCanonicalKey = (student: any) =>
    normalizeText(
      student.id ??
        student.user_id ??
        student.student_id ??
        student.roll ??
        student.student_number ??
        student.username
    );

  useEffect(() => {
    setLocalEnrollments([]);
    setRemovedEnrollmentKeys(new Set());
  }, [dbData?.class_enrollments, dbData?.enrollments]);

  const approvedEnrollments = useMemo(() => {
    const rawEnrollments = Array.isArray(dbData?.class_enrollments)
      ? dbData.class_enrollments
      : Array.isArray(dbData?.enrollments)
      ? dbData.enrollments
      : [];
    return rawEnrollments.filter((en: any) => isApprovedEnrollment(en));
  }, [dbData?.class_enrollments, dbData?.enrollments]);

  const effectiveEnrollments = useMemo(() => {
    const merged = [...approvedEnrollments, ...localEnrollments].filter(
      (en: any) => {
        const offeringKey = String(en.offering_id ?? en.offeringId ?? "");
        const studentKey = getEnrollmentStudentKey(en);
        return !removedEnrollmentKeys.has(`${offeringKey}::${studentKey}`);
      }
    );

    const deduped = new Map<string, any>();
    for (const en of merged) {
      const offeringKey = String(en.offering_id ?? en.offeringId ?? "");
      const studentKey = getEnrollmentStudentKey(en);
      const compositeKey = `${offeringKey}::${studentKey}`;
      if (!deduped.has(compositeKey)) {
        deduped.set(compositeKey, en);
      }
    }

    return Array.from(deduped.values());
  }, [approvedEnrollments, localEnrollments, removedEnrollmentKeys]);

  const resolveDepartment = (record: any) => {
    const deptId = record?.department_id ?? record?.departmentId;
    if (
      deptId !== undefined &&
      deptId !== null &&
      String(deptId).trim() !== ""
    ) {
      const matched = departmentsList.find(
        (d: any) => String(d.id) === String(deptId)
      );
      if (matched) return matched;
    }

    const deptNameOrCode = normalizeText(
      record?.department_name ?? record?.department
    );
    if (deptNameOrCode) {
      return (
        departmentsList.find(
          (d: any) =>
            normalizeText(d.name) === deptNameOrCode ||
            normalizeText(d.code) === deptNameOrCode
        ) || null
      );
    }

    return null;
  };

  const resolveCourse = (record: any) => {
    const courseId = record?.course_id ?? record?.courseId;
    if (
      courseId !== undefined &&
      courseId !== null &&
      String(courseId).trim() !== ""
    ) {
      const matched = coursesList.find(
        (c: any) => String(c.id) === String(courseId)
      );
      if (matched) return matched;
    }

    const rawCourseVal =
      record?.course_code ??
      record?.course_name ??
      record?.course ??
      record?.program;
    const canon = normalizeCourseKey(rawCourseVal);
    if (canon) {
      return (
        coursesList.find(
          (c: any) =>
            normalizeCourseKey(c.code) === canon ||
            normalizeCourseKey(c.name) === canon ||
            normalizeCourseKey(c.title) === canon
        ) || null
      );
    }

    return null;
  };

  const getDepartmentDisplay = (record: any, fallback = "General") => {
    const matched = resolveDepartment(record);
    return (
      matched?.name ||
      matched?.code ||
      record?.department_name ||
      record?.department ||
      fallback
    );
  };

  const getCourseDisplay = (record: any, fallback = "Unassigned Course") => {
    const matched = resolveCourse(record);
    return (
      matched?.code ||
      matched?.name ||
      matched?.title ||
      record?.course_code ||
      record?.course_name ||
      record?.course ||
      record?.program ||
      fallback
    );
  };

  const professorName =
    currentUser?.name ||
    currentUser?.full_name ||
    currentUser?.username ||
    "Professor";
  const professorEmail = currentUser?.email || "Not provided";
  const professorId =
    currentUser?.employee_id ||
    currentUser?.employeeId ||
    currentUser?.username ||
    "Not provided";
  const professorDepartment = getDepartmentDisplay(
    currentUser,
    "Computer Engineering"
  );
  const professorPosition = currentUser?.position || "Faculty Member";

  const professorIdentitySet = useMemo(() => {
    const keys = [
      currentUser?.id,
      currentUser?.user_id,
      currentUser?.employee_id,
      currentUser?.employeeId,
      currentUser?.username,
      currentUser?.email,
      currentUser?.name,
      currentUser?.full_name,
    ]
      .map(normalizeText)
      .filter(Boolean);
    return new Set(keys);
  }, [currentUser]);

  const ownerFieldKeys = [
    "professor_id",
    "professorId",
    "assigned_professor_id",
    "instructor_id",
    "teacher_id",
    "faculty_id",
    "professor_username",
    "professor_email",
    "professor_name",
    "professor",
  ];

  const isOwnedByCurrentProfessor = (record: any): boolean => {
    if (!record || typeof record !== "object") return false;

    const hasExplicitOwnerField = ownerFieldKeys.some((key) => {
      const val = record[key];
      return val !== undefined && val !== null && String(val).trim() !== "";
    });

    if (!hasExplicitOwnerField) {
      return false;
    }

    const ownerCandidates = ownerFieldKeys
      .map((key) => normalizeText(record[key]))
      .filter(Boolean);

    return ownerCandidates.some((key) => professorIdentitySet.has(key));
  };

  const rawSubjects = Array.isArray(dbData?.subjects) ? dbData.subjects : [];

  const rawOfferings = Array.isArray(dbData?.course_offerings)
    ? dbData.course_offerings
    : Array.isArray(dbData?.offerings)
    ? dbData.offerings
    : Array.isArray(dbData?.professor_assignments)
    ? dbData.professor_assignments
    : Array.isArray(dbData?.assignments)
    ? dbData.assignments
    : [];

  const assignedOfferings = useMemo(() => {
    return rawOfferings
      .filter((o: any) => isOwnedByCurrentProfessor(o))
      .map((o: any) => {
        const matchedCourse = resolveCourse(o);
        const matchedDept =
          resolveDepartment(o) || resolveDepartment(matchedCourse);
        return {
          id: o.id,
          professor_id: o.professor_id ?? o.professorId ?? currentUser?.id,
          department_id:
            o.department_id ??
            matchedCourse?.department_id ??
            matchedDept?.id ??
            null,
          department_name: getDepartmentDisplay(
            { ...o, department_id: matchedDept?.id ?? o.department_id },
            professorDepartment
          ),
          course_id: o.course_id ?? o.courseId ?? matchedCourse?.id ?? null,
          course_code: matchedCourse?.code ?? o.course_code ?? "",
          course_name:
            matchedCourse?.name ||
            matchedCourse?.title ||
            o.course_name ||
            o.course ||
            "Assigned Course",
          subject_id: o.subject_id ?? o.subjectId ?? null,
          subject_code: o.subject_code || o.code || "SUBJ",
          subject_title:
            o.subject_title || o.subject_name || o.name || "Untitled Subject",
          academic_year: o.academic_year || o.academicYear || "2026-2027",
          semester: o.semester || "1st Semester",
          section: o.section || "",
        };
      });
  }, [
    rawOfferings,
    currentUser,
    coursesList,
    departmentsList,
    professorDepartment,
    professorIdentitySet,
  ]);

  const subjects = useMemo(() => {
    const bySubject = new Map<string, any>();
    for (const o of assignedOfferings) {
      if (o.subject_id == null) continue;
      const key = String(o.subject_id);
      if (bySubject.has(key)) continue;
      const full = rawSubjects.find((s: any) => String(s.id) === key);
      bySubject.set(key, {
        ...(full || {}),
        id: o.subject_id,
        code: o.subject_code,
        name: o.subject_title,
        course_id: o.course_id,
        course_code: o.course_code,
        course_name: o.course_name,
        professor_id: o.professor_id,
      });
    }
    return Array.from(bySubject.values());
  }, [assignedOfferings, rawSubjects]);

  useEffect(() => {
    if (!subjects.length) return;
    const validIds = new Set(subjects.map((s: any) => String(s.id)));
    if (!assessmentSubject || !validIds.has(String(assessmentSubject))) {
      setAssessmentSubject(String(subjects[0].id));
    }
    if (!materialSubjectId || !validIds.has(String(materialSubjectId))) {
      setMaterialSubjectId(String(subjects[0].id));
    }
  }, [subjects, assessmentSubject, materialSubjectId]);

  const { allowedCourseIds, allowedCourseKeys, allowedDepartmentIds } =
    useMemo(() => {
      const courseIds = new Set<string>();
      const courseKeys = new Set<string>();
      const deptIds = new Set<string>();

      const addCourseRef = (record: any) => {
        if (!record) return;
        const matched = resolveCourse(record);
        const cId = record?.course_id ?? record?.courseId ?? matched?.id;
        if (cId !== undefined && cId !== null && String(cId).trim() !== "") {
          courseIds.add(String(cId));
        }
        for (const val of [
          matched?.id,
          matched?.code,
          matched?.name,
          matched?.title,
          record?.course_code,
          record?.course_name,
          record?.course,
          record?.program,
        ]) {
          const key = normalizeCourseKey(val);
          if (key) courseKeys.add(key);
        }

        const matchedDept =
          resolveDepartment(record) || resolveDepartment(matched);
        const dId =
          record?.department_id ??
          record?.departmentId ??
          matched?.department_id ??
          matchedDept?.id;
        if (dId !== undefined && dId !== null && String(dId).trim() !== "") {
          deptIds.add(String(dId));
        }
      };

      addCourseRef(currentUser);
      for (const offering of assignedOfferings) {
        addCourseRef(offering);
      }
      for (const subj of subjects) {
        addCourseRef(subj);
      }

      return {
        allowedCourseIds: courseIds,
        allowedCourseKeys: courseKeys,
        allowedDepartmentIds: deptIds,
      };
    }, [
      currentUser,
      assignedOfferings,
      subjects,
      coursesList,
      departmentsList,
    ]);

  const safeStudents = useMemo(() => {
    const rawList =
      Array.isArray(externalStudents) && externalStudents.length > 0
        ? externalStudents
        : Array.isArray(dbData?.students) && dbData.students.length > 0
        ? dbData.students
        : Array.isArray(dbData?.users)
        ? dbData.users.filter(
            (u: any) => normalizeText(u.role) === "student"
          )
        : [];

    const assignedOfferingIds = new Set(
      assignedOfferings.map((o: any) => String(o.id))
    );
    const assignedCourseIds = new Set(
      assignedOfferings
        .map((o: any) => o.course_id)
        .filter((id: any) => id !== null && id !== undefined)
        .map(String)
    );

    return rawList
      .filter((student: any) => {
        const isApprovedByAdmin =
          normalizeText(student.status) === "approved" ||
          effectiveEnrollments.some((en: any) => {
            const enStudentId = String(
              en.student_id ?? en.studentId ?? en.user_id ?? ""
            );
            const stId = String(student.id ?? student.user_id ?? "");
            if (!enStudentId || !stId || enStudentId !== stId) return false;
            const enOfferingId = String(en.offering_id ?? en.offeringId ?? "");
            const enCourseId = String(en.course_id ?? en.courseId ?? "");
            return (
              (enOfferingId && assignedOfferingIds.has(enOfferingId)) ||
              (enCourseId && assignedCourseIds.has(enCourseId))
            );
          });

        if (!isApprovedByAdmin) return false;

        const studentIdStr = String(student.id ?? student.user_id ?? "");
        const hasApprovedAssignedEnrollment = effectiveEnrollments.some(
          (en: any) => {
            const enStudentId = String(
              en.student_id ?? en.studentId ?? en.user_id ?? ""
            );
            if (!studentIdStr || enStudentId !== studentIdStr) return false;
            const enOfferingId = String(en.offering_id ?? en.offeringId ?? "");
            const enCourseId = String(en.course_id ?? en.courseId ?? "");
            return (
              (enOfferingId && assignedOfferingIds.has(enOfferingId)) ||
              (enCourseId && assignedCourseIds.has(enCourseId))
            );
          }
        );

        if (hasApprovedAssignedEnrollment) return true;

        const matchedCourse = resolveCourse(student);
        const studentCourseId = String(
          student.course_id ?? student.courseId ?? matchedCourse?.id ?? ""
        );
        const studentCourseKey = normalizeCourseKey(
          matchedCourse?.code ||
            matchedCourse?.name ||
            student.course ||
            student.program ||
            student.course_name
        );

        if (studentCourseId && allowedCourseIds.has(studentCourseId)) {
          return true;
        }
        if (studentCourseKey && allowedCourseKeys.has(studentCourseKey)) {
          return true;
        }

        const matchedDept =
          resolveDepartment(student) || resolveDepartment(matchedCourse);
        const studentDeptId = String(
          student.department_id ??
            student.departmentId ??
            matchedDept?.id ??
            ""
        );
        if (
          allowedCourseIds.size === 0 &&
          allowedCourseKeys.size === 0 &&
          studentDeptId &&
          allowedDepartmentIds.has(studentDeptId)
        ) {
          return true;
        }

        return (
          allowedCourseIds.size === 0 &&
          allowedCourseKeys.size === 0 &&
          allowedDepartmentIds.size === 0
        );
      })
      .map((student: any) => {
        const matchedCourse = resolveCourse(student);
        const matchedDept =
          resolveDepartment(student) || resolveDepartment(matchedCourse);
        return {
          ...student,
          course_id:
            student.course_id ?? student.courseId ?? matchedCourse?.id ?? null,
          course: getCourseDisplay(student, "Unassigned Course"),
          department_id:
            student.department_id ??
            student.departmentId ??
            matchedDept?.id ??
            null,
          department_name: getDepartmentDisplay(student, "General"),
        };
      });
  }, [
    externalStudents,
    dbData?.students,
    dbData?.users,
    effectiveEnrollments,
    allowedCourseIds,
    allowedCourseKeys,
    allowedDepartmentIds,
    assignedOfferings,
    coursesList,
    departmentsList,
  ]);

  const sameCourseProfessors = useMemo(() => {
    const rawUsers = Array.isArray(dbData?.users) ? dbData.users : [];
    const allOfferings = Array.isArray(dbData?.course_offerings)
      ? dbData.course_offerings
      : Array.isArray(dbData?.offerings)
      ? dbData.offerings
      : Array.isArray(dbData?.professor_assignments)
      ? dbData.professor_assignments
      : Array.isArray(dbData?.assignments)
      ? dbData.assignments
      : [];

    const facultyFromUsers = rawUsers.filter(
      (u: any) => normalizeText(u.role) === "professor"
    );

    const byKey = new Map<string, any>();

    for (const prof of facultyFromUsers) {
      const matchedCourse = resolveCourse(prof);
      const profCourseId = String(
        prof.course_id ?? prof.courseId ?? matchedCourse?.id ?? ""
      );
      const profCourseKey = normalizeCourseKey(
        matchedCourse?.code ||
          matchedCourse?.name ||
          prof.course ||
          prof.course_name ||
          prof.program
      );
      const matchedDept =
        resolveDepartment(prof) || resolveDepartment(matchedCourse);
      const profDeptId = String(
        prof.department_id ?? prof.departmentId ?? matchedDept?.id ?? ""
      );

      const offeringMatch = allOfferings.some((o: any) => {
        const sameProf =
          (prof.id != null &&
            o.professor_id != null &&
            String(prof.id) === String(o.professor_id)) ||
          (prof.name &&
            o.professor_name &&
            normalizeText(prof.name) === normalizeText(o.professor_name));
        if (!sameProf) return false;
        const oCourseId = String(o.course_id ?? o.courseId ?? "");
        const oCourseKey = normalizeCourseKey(
          o.course_code || o.course_name || o.course
        );
        return (
          (oCourseId && allowedCourseIds.has(oCourseId)) ||
          (oCourseKey && allowedCourseKeys.has(oCourseKey))
        );
      });

      const matchesCourse =
        offeringMatch ||
        (profCourseId && allowedCourseIds.has(profCourseId)) ||
        (profCourseKey && allowedCourseKeys.has(profCourseKey)) ||
        (allowedCourseIds.size === 0 &&
          allowedCourseKeys.size === 0 &&
          profDeptId &&
          allowedDepartmentIds.has(profDeptId));

      if (matchesCourse) {
        const key = normalizeText(
          prof.id ?? prof.employee_id ?? prof.email ?? prof.name
        );
        if (key && !byKey.has(key)) {
          byKey.set(key, {
            ...prof,
            displayName:
              prof.name || prof.full_name || prof.username || "Faculty",
            courseLabel: getCourseDisplay(prof, professorDepartment),
            departmentLabel: getDepartmentDisplay(prof, professorDepartment),
            isCurrentUser:
              professorIdentitySet.has(normalizeText(prof.id)) ||
              professorIdentitySet.has(normalizeText(prof.email)) ||
              professorIdentitySet.has(normalizeText(prof.name)),
          });
        }
      }
    }

    return Array.from(byKey.values());
  }, [
    dbData?.users,
    dbData?.course_offerings,
    dbData?.offerings,
    dbData?.professor_assignments,
    dbData?.assignments,
    allowedCourseIds,
    allowedCourseKeys,
    allowedDepartmentIds,
    professorDepartment,
    professorIdentitySet,
    coursesList,
    departmentsList,
  ]);

  const approvedStudentLookup = useMemo(() => {
    const ids = new Set<string>();
    const names = new Set<string>();

    for (const student of safeStudents) {
      const idCandidates = [
        student.id,
        student.user_id,
        student.student_id,
        student.roll,
        student.roll_number,
        student.student_number,
        student.username,
        student.email,
      ]
        .map(normalizeText)
        .filter(Boolean);

      for (const candidate of idCandidates) {
        ids.add(candidate);
      }

      const nameCandidate = normalizeText(student.name || student.full_name);
      if (nameCandidate) {
        names.add(nameCandidate);
      }
    }

    return { ids, names };
  }, [safeStudents]);

  const isApprovedCourseStudentRecord = (record: any): boolean => {
    if (!record || typeof record !== "object") return false;

    const recordStatus = normalizeText(
      record.student_status ?? record.studentStatus ?? record.user_status
    );
    if (recordStatus && recordStatus !== "approved") {
      return false;
    }

    const matchedCourse = resolveCourse(record);
    const recordCourseId = String(
      record.course_id ?? record.courseId ?? matchedCourse?.id ?? ""
    );
    const recordCourseKey = normalizeCourseKey(
      matchedCourse?.code ||
        matchedCourse?.name ||
        record.course ||
        record.student_course ||
        record.program
    );

    if (
      allowedCourseIds.size > 0 &&
      recordCourseId &&
      !allowedCourseIds.has(recordCourseId)
    ) {
      return false;
    }
    if (
      allowedCourseKeys.size > 0 &&
      recordCourseKey &&
      !allowedCourseKeys.has(recordCourseKey)
    ) {
      return false;
    }

    const recordIdCandidates = [
      record.student_id,
      record.studentId,
      record.user_id,
      record.student_roll,
      record.studentRoll,
      record.roll_number,
      record.student_number,
      record.roll,
      record.username,
      record.email,
    ]
      .map(normalizeText)
      .filter(Boolean);

    if (recordIdCandidates.some((key) => approvedStudentLookup.ids.has(key))) {
      return true;
    }

    const recordName = normalizeText(
      record.student_name ?? record.studentName ?? record.name
    );
    return Boolean(recordName && approvedStudentLookup.names.has(recordName));
  };

  const activeOffering = useMemo(() => {
    if (activeOfferingId === null || activeOfferingId === undefined) return null;
    const found = assignedOfferings.find(
      (o: any) => String(o.id) === String(activeOfferingId)
    );
    if (!found || !isOwnedByCurrentProfessor(found)) return null;
    return found;
  }, [activeOfferingId, assignedOfferings, professorIdentitySet]);

  useEffect(() => {
    if (activeOfferingId !== null && !activeOffering) {
      setActiveOfferingId(null);
      showToast(
        "Access denied: You can only open and manage your assigned classes."
      );
    }
  }, [activeOfferingId, activeOffering, showToast]);

  const getOfferingEnrollmentsCount = (offering: any) =>
    effectiveEnrollments.filter((e: any) => {
      const sameOffering =
        String(e.offering_id ?? e.offeringId) === String(offering.id);
      const matchedCourse = resolveCourse(e);
      const enrollCourseId =
        e.course_id ?? e.courseId ?? matchedCourse?.id ?? null;
      const sameCourseSection =
        offering.course_id &&
        enrollCourseId !== null &&
        Number(enrollCourseId) === Number(offering.course_id) &&
        normalizeText(e.section) === normalizeText(offering.section);
      return sameOffering || sameCourseSection;
    }).length;

  const activeOfferingEnrollments = useMemo(() => {
    if (!activeOffering) return [];
    return effectiveEnrollments
      .filter((e: any) => {
        const sameOffering =
          String(e.offering_id ?? e.offeringId) === String(activeOffering.id);
        const matchedCourse = resolveCourse(e);
        const enrollCourseId =
          e.course_id ?? e.courseId ?? matchedCourse?.id ?? null;
        const sameCourseSection =
          activeOffering.course_id &&
          enrollCourseId !== null &&
          Number(enrollCourseId) === Number(activeOffering.course_id) &&
          normalizeText(e.section) === normalizeText(activeOffering.section);
        return sameOffering || sameCourseSection;
      })
      .map((e: any) => {
        const matchedStudent = safeStudents.find(
          (st: any) =>
            getStudentCanonicalKey(st) === getEnrollmentStudentKey(e)
        );
        return {
          ...e,
          studentName:
            e.student_name ||
            e.studentName ||
            matchedStudent?.name ||
            matchedStudent?.full_name ||
            "Approved Student",
          studentNumber:
            e.student_number ||
            e.student_roll ||
            matchedStudent?.roll ||
            matchedStudent?.student_number ||
            matchedStudent?.username ||
            "N/A",
          course: getCourseDisplay(
            e,
            matchedStudent?.course || activeOffering.course_name
          ),
          departmentName: getDepartmentDisplay(
            e,
            matchedStudent?.department_name || activeOffering.department_name
          ),
          yearLevel:
            e.year_level ||
            e.yearLevel ||
            matchedStudent?.year_level ||
            matchedStudent?.yearLevel ||
            "—",
          section: e.section || matchedStudent?.section || "—",
          enrolledByName:
            e.enrolled_by_name ||
            e.enrolledByName ||
            e.enrolled_by ||
            professorName,
          enrolledAt: e.enrolled_at || e.enrolledAt || e.created_at || "",
        };
      });
  }, [
    activeOffering,
    effectiveEnrollments,
    safeStudents,
    professorName,
    coursesList,
    departmentsList,
  ]);

  const handleOpenOffering = (offering: any) => {
    if (!isOwnedByCurrentProfessor(offering)) {
      showToast(
        "Access denied: Professors cannot access or modify courses assigned to other professors."
      );
      return;
    }
    setActiveOfferingId(offering.id);
    setEnrollmentSearch("");
    setEnrollCourseFilter("");
    setEnrollYearFilter("");
    setEnrollSectionFilter("");
    setActivePage("students");
  };

  const handleEnrollStudent = async (student: any) => {
    if (!activeOffering) {
      showToast("Select an assigned course offering first.");
      return;
    }
    if (!isOwnedByCurrentProfessor(activeOffering)) {
      showToast(
        "Unauthorized: You cannot enroll students into courses assigned to other professors."
      );
      return;
    }
    if (normalizeText(student.status) !== "approved") {
      showToast("Only admin-approved students can be enrolled.");
      return;
    }

    const studentKey = getStudentCanonicalKey(student);
    const alreadyEnrolled = activeOfferingEnrollments.some(
      (en: any) => getEnrollmentStudentKey(en) === studentKey
    );
    if (alreadyEnrolled) {
      showToast("Student is already enrolled in this course offering.");
      return;
    }

    if (enrollingStudentKey === studentKey) return;
    setEnrollingStudentKey(studentKey);

    const resolvedStudentId = student.id ?? student.user_id ?? studentKey;
    const payload = {
      offering_id: activeOffering.id,
      offeringId: activeOffering.id,
      course_id: activeOffering.course_id ?? student.course_id ?? null,
      department_id:
        activeOffering.department_id ?? student.department_id ?? null,
      student_id: resolvedStudentId,
      studentId: resolvedStudentId,
      student_name: student.name || student.full_name,
      student_number:
        student.roll || student.student_number || student.username,
      course: student.course || student.program || activeOffering.course_name,
      year_level: student.year_level || student.yearLevel || "",
      section: student.section || activeOffering.section,
      status: "approved",
      enrolled_by: currentUser?.id ?? professorId,
      enrolled_by_name: professorName,
      enrolled_at: new Date().toISOString(),
    };

    try {
      if (syncDB) {
        await syncDB({
          action: "enroll_student",
          payload,
        });
      } else if (saveAndRefresh) {
        await saveAndRefresh(
          `/api/professor/offerings/${activeOffering.id}/enroll`,
          {
            method: "POST",
            body: JSON.stringify(payload),
          }
        );
      } else {
        showToast("Enrollment requires database sync or API handler.");
        return;
      }

      const optimisticRecord = {
        id: `temp-${Date.now()}-${studentKey}`,
        ...payload,
        studentName: student.name || student.full_name || "Approved Student",
        studentNumber:
          student.roll || student.student_number || student.username || "N/A",
      };

      setRemovedEnrollmentKeys((prev) => {
        const next = new Set(prev);
        next.delete(`${String(activeOffering.id)}::${studentKey}`);
        return next;
      });
      setLocalEnrollments((prev) => [...prev, optimisticRecord]);

      if (refreshDatabase) {
        await refreshDatabase();
      }
      showToast(
        `Enrolled ${student.name || "student"} into ${
          activeOffering.subject_code
        } (${activeOffering.section}).`
      );
    } catch (err: any) {
      showToast(err?.message || "Failed to enroll student.");
    } finally {
      setEnrollingStudentKey(null);
    }
  };

  const handleConfirmRemoveEnrollment = async () => {
    if (!pendingRemoval) return;
    const targetOffering = assignedOfferings.find(
      (o: any) => String(o.id) === String(pendingRemoval.offeringId)
    );
    if (!targetOffering || !isOwnedByCurrentProfessor(targetOffering)) {
      showToast("Unauthorized: Cannot modify another professor's class.");
      setPendingRemoval(null);
      return;
    }

    if (removingEnrollment) return;
    setRemovingEnrollment(true);

    try {
      if (syncDB) {
        await syncDB({
          action: "unenroll_student",
          payload: {
            enrollment_id: pendingRemoval.enrollmentId,
            offering_id: pendingRemoval.offeringId,
            student_id: pendingRemoval.studentId,
          },
        });
      } else if (saveAndRefresh) {
        await saveAndRefresh(
          `/api/professor/offerings/${pendingRemoval.offeringId}/enroll/${pendingRemoval.studentId}`,
          { method: "DELETE" }
        );
      } else {
        showToast("Removal requires database sync or API handler.");
        return;
      }

      const targetKey = `${String(pendingRemoval.offeringId)}::${normalizeText(
        pendingRemoval.studentId
      )}`;
      setRemovedEnrollmentKeys((prev) => new Set(prev).add(targetKey));
      setLocalEnrollments((prev) =>
        prev.filter(
          (item: any) =>
            `${String(
              item.offering_id ?? item.offeringId
            )}::${getEnrollmentStudentKey(item)}` !== targetKey
        )
      );

      if (refreshDatabase) {
        await refreshDatabase();
      }
      showToast(`Removed ${pendingRemoval.studentName} from class.`);
      setPendingRemoval(null);
    } catch (err: any) {
      showToast(err?.message || "Failed to remove student from class.");
    } finally {
      setRemovingEnrollment(false);
    }
  };

  const materials = Array.isArray(dbData?.materials) ? dbData.materials : [];
  const events = Array.isArray(dbData?.events) ? dbData.events : [];
  const assessments = Array.isArray(dbData?.assessments)
    ? dbData.assessments
    : [];

  const questionsList = useMemo(() => {
    const questions = Array.isArray(dbData?.questions)
      ? dbData.questions
      : [];

    const quizQuestions = Array.isArray(dbData?.quiz_questions)
      ? dbData.quiz_questions
      : [];

    return questions.length > 0 ? questions : quizQuestions;
  }, [dbData?.questions, dbData?.quiz_questions]);

  const exercisesList = useMemo(() => {
    if (Array.isArray(dbData?.exercises)) return dbData.exercises;
    if (Array.isArray(dbData?.lab_exercises)) return dbData.lab_exercises;
    if (Array.isArray(dbData?.python_exercises)) return dbData.python_exercises;
    return [];
  }, [dbData?.exercises, dbData?.lab_exercises, dbData?.python_exercises]);

  const notifications = Array.isArray(externalNotifications)
    ? externalNotifications
    : Array.isArray(dbData?.notifications)
    ? dbData.notifications
    : [];

  const safeConsultations = useMemo(() => {
    const raw = Array.isArray(externalConsultations)
      ? externalConsultations
      : Array.isArray(dbData?.consultations)
      ? dbData.consultations
      : [];

    return raw
      .filter((c: any) => {
        if (!isApprovedCourseStudentRecord(c)) return false;
        const hasProfField = Boolean(
          c.professor_id ||
            c.professorId ||
            c.professor_name ||
            c.professor
        );
        return hasProfField ? isOwnedByCurrentProfessor(c) : true;
      })
      .map((c: any) => ({
        ...c,
        studentName: c.student_name ?? c.studentName ?? "Student",
        studentRoll: c.student_roll ?? c.studentRoll ?? "",
        professorName: c.professor_name ?? c.professor ?? "",
        date: String(c.consultation_date ?? c.date ?? "").split("T")[0],
        time: c.consultation_time ?? c.time ?? "",
        status: formatStatusLabel(c.status),
      }));
  }, [
    externalConsultations,
    dbData?.consultations,
    approvedStudentLookup,
    allowedCourseIds,
    allowedCourseKeys,
    professorIdentitySet,
  ]);

  const safeAnnouncements = useMemo(() => {
    const raw = Array.isArray(externalAnnouncements)
      ? externalAnnouncements
      : Array.isArray(dbData?.announcements)
      ? dbData.announcements
      : [];

    return raw.map((a: any) => ({
      ...a,
      message: a.body ?? a.message ?? a.content ?? a.description ?? "",
      date: a.date ?? a.created_at ?? "",
    }));
  }, [externalAnnouncements, dbData?.announcements]);

  const results = useMemo(() => {
    const rawResults = Array.isArray(externalResults)
      ? externalResults
      : Array.isArray(dbData?.results)
      ? dbData.results
      : [];

    return rawResults.filter((r: any) => isApprovedCourseStudentRecord(r));
  }, [
    externalResults,
    dbData?.results,
    approvedStudentLookup,
    allowedCourseIds,
    allowedCourseKeys,
  ]);

  const today = getToday();

  const activeStudents = safeStudents.filter((student: any) =>
    ["approved", "active"].includes(normalizeText(student.status))
  );

  const inactiveStudents = safeStudents.filter(
    (student: any) =>
      !["approved", "active"].includes(normalizeText(student.status))
  );

  const getPercentage = (result: any) => {
    const total = Number(result?.total || 0);
    const score = Number(result?.score || 0);
    return total > 0 ? Math.min(100, Math.max(0, (score / total) * 100)) : 0;
  };

  const averageGrade = results.length
    ? Math.round(
        results.reduce(
          (sum: number, result: any) => sum + getPercentage(result),
          0
        ) / results.length
      )
    : 0;

  const passingResults = results.filter(
    (result: any) => getPercentage(result) >= 75
  );

  const failingResults = results.filter(
    (result: any) => getPercentage(result) < 75
  );

  const passRate = results.length
    ? Math.round((passingResults.length / results.length) * 100)
    : 0;

  const studentNeedsAttention = safeStudents.filter((student: any) => {
    const studentKeys = new Set(
      [student.roll, student.username, student.name]
        .map(normalizeText)
        .filter(Boolean)
    );

    const studentResults = results.filter((result: any) => {
      const resultKeys = [
        result.studentRoll,
        result.student_roll,
        result.roll_number,
        result.roll,
        result.studentName,
        result.student_name,
      ]
        .map(normalizeText)
        .filter(Boolean);

      return resultKeys.some((key) => studentKeys.has(key));
    });

    return studentResults.some((result: any) => getPercentage(result) < 75);
  });

  const pendingConsultations = safeConsultations.filter(
    (item: any) => normalizeText(item.status) === "pending"
  );

  const approvedConsultations = safeConsultations.filter(
    (item: any) => normalizeText(item.status) === "approved"
  );

  const upcomingConsultations = safeConsultations
    .filter(
      (item: any) =>
        item.date >= today &&
        ["approved", "pending"].includes(normalizeText(item.status))
    )
    .sort((a: any, b: any) => String(a.date).localeCompare(String(b.date)))
    .slice(0, 5);

  const myAnnouncements = safeAnnouncements;

  const myNotifications = useMemo(
    () =>
      notifications.filter((item: any) => {
        const targetRole = normalizeText(item.target_role);
        const roleMatches =
          !targetRole || targetRole === "professor" || targetRole === "all";
        const targetUser = normalizeText(
          item.target_user_id ?? item.professor_id ?? item.recipient_id
        );
        const userMatches =
          !targetUser || professorIdentitySet.has(targetUser);
        return (
          (roleMatches && userMatches) ||
          Boolean(targetUser && professorIdentitySet.has(targetUser))
        );
      }),
    [notifications, professorIdentitySet]
  );

  const unreadNotifications = myNotifications.filter(
    (item: any) => !item.read_at && !item.read && !item.is_read
  );

  const getSubjectResults = (subjectName: string) => {
    const target = normalizeText(subjectName);
    return results.filter(
      (result: any) =>
        normalizeText(result.subject || result.subject_name) === target
    );
  };

  const getSubjectAverage = (subjectName: string) => {
    const subjectResults = getSubjectResults(subjectName);
    if (!subjectResults.length) return 0;

    return Math.round(
      subjectResults.reduce(
        (sum: number, result: any) => sum + getPercentage(result),
        0
      ) / subjectResults.length
    );
  };

  const filteredStudents = safeStudents.filter((student: any) => {
    const search = normalizeText(studentSearch);

    const matchesSearch =
      !search ||
      [
        student.name,
        student.full_name,
        student.username,
        student.roll,
        student.student_number,
        student.email,
        student.course,
        student.department_name,
        student.section,
      ].some((value) => normalizeText(value).includes(search));

    const matchesCourse =
      !filterStudentCourse.trim() ||
      normalizeText(student.course || student.program).includes(
        normalizeText(filterStudentCourse)
      );

    const matchesYear =
      !filterStudentYear ||
      normalizeYearLevelKey(student.year_level || student.yearLevel || "") ===
        normalizeYearLevelKey(filterStudentYear);

    const matchesSection =
      !filterStudentSection.trim() ||
      normalizeText(student.section).includes(
        normalizeText(filterStudentSection)
      );

    const statusLabel = formatStatusLabel(student.status);

    const matchesStatus =
      statusFilter === "All" ||
      normalizeText(statusLabel) === normalizeText(statusFilter);

    return (
      matchesSearch &&
      matchesCourse &&
      matchesYear &&
      matchesSection &&
      matchesStatus
    );
  });

  const eligibleEnrollmentStudents = useMemo(() => {
    const q = normalizeText(enrollmentSearch);
    return safeStudents.filter((st: any) => {
      const matchesQ =
        !q ||
        [
          st.name,
          st.full_name,
          st.roll,
          st.student_number,
          st.username,
          st.course,
          st.department_name,
          st.section,
        ].some((val) => normalizeText(val).includes(q));

      const matchesCourse =
        !enrollCourseFilter.trim() ||
        normalizeText(st.course || st.program).includes(
          normalizeText(enrollCourseFilter)
        );

      const matchesYear =
        !enrollYearFilter ||
        normalizeYearLevelKey(st.year_level || st.yearLevel || "") ===
          normalizeYearLevelKey(enrollYearFilter);

      const matchesSection =
        !enrollSectionFilter.trim() ||
        normalizeText(st.section).includes(normalizeText(enrollSectionFilter));

      return matchesQ && matchesCourse && matchesYear && matchesSection;
    });
  }, [
    safeStudents,
    enrollmentSearch,
    enrollCourseFilter,
    enrollYearFilter,
    enrollSectionFilter,
  ]);

  const filteredSubjects = subjects.filter((subject: any) =>
    normalizeText(subject.name).includes(normalizeText(subjectSearch))
  );

  const panel = (title: string, description?: string) => (
    <div className="page-heading">
      <div>
        <h2>{title}</h2>
        {description && <p>{description}</p>}
      </div>
    </div>
  );

  const metric = (
    title: string,
    value: string | number,
    description: string,
    Icon: any
  ) => (
    <div className="stat-card">
      <div className="stat-icon">
        <Icon size={22} />
      </div>

      <div>
        <span>{title}</span>
        <h2>{value}</h2>
        <small>{description}</small>
      </div>
    </div>
  );

  const emptyState = (Icon: any, title: string, description: string) => (
    <div className="overview-empty">
      <Icon size={30} />
      <strong>{title}</strong>
      <p>{description}</p>
    </div>
  );

  const renderSameCourseFacultyBlock = () => {
    if (!sameCourseProfessors.length) return null;

    return (
      <div className="student-subsection" style={{ marginBottom: 20 }}>
        <h3>Course Faculty ({sameCourseProfessors.length})</h3>
        <div className="grid two-col">
          {sameCourseProfessors.map((prof: any, idx: number) => (
            <div className="student-simple-row" key={prof.id || idx}>
              <GraduationCap size={19} />
              <div style={{ flex: 1 }}>
                <strong>
                  {prof.displayName} {prof.isCurrentUser ? "(You)" : ""}
                </strong>
                <small>
                  {prof.courseLabel} · {prof.departmentLabel}
                </small>
              </div>
              <span className="badge">Faculty</span>
            </div>
          ))}
        </div>
      </div>
    );
  };

  const addAnnouncement = async () => {
    const trimmedTitle = announcementTitle.trim();
    const trimmedMessage = announcementMessage.trim();

    if (!trimmedTitle || !trimmedMessage) {
      showToast("Complete all announcement fields.");
      return;
    }

    if (savingAnnouncement) return;
    setSavingAnnouncement(true);

    const primaryCourse =
      assignedOfferings[0]?.course_code ||
      assignedOfferings[0]?.course_name ||
      getCourseDisplay(currentUser, "");
    const primaryCourseId =
      assignedOfferings[0]?.course_id ?? currentUser?.course_id ?? null;

    try {
      if (syncDB) {
        await syncDB({
          action: "add_announcement",
          payload: {
            title: trimmedTitle,
            body: trimmedMessage,
            content: trimmedMessage,
            message: trimmedMessage,
            author: professorName,
            professor_id: currentUser?.id ?? null,
            course_id: primaryCourseId,
            course: primaryCourse,
            category: "General",
            date: today,
          },
        });
      } else if (saveAndRefresh) {
        await saveAndRefresh("/api/announcements", {
          method: "POST",
          body: JSON.stringify({
            title: trimmedTitle,
            body: trimmedMessage,
            message: trimmedMessage,
            author: professorName,
            professor_id: currentUser?.id ?? null,
            course_id: primaryCourseId,
            course: primaryCourse,
            category: "General",
            date: today,
          }),
        });
      } else if (setAnnouncements) {
        setAnnouncements((previous) => [
          ...previous,
          {
            id: Date.now(),
            title: trimmedTitle,
            body: trimmedMessage,
            message: trimmedMessage,
            date: today,
          },
        ]);
      }

      if (refreshDatabase) {
        await refreshDatabase();
      }
      setAnnouncementTitle("");
      setAnnouncementMessage("");
      setShowAnnouncementForm(false);
      showToast("Announcement published to database.");
    } catch (error: any) {
      showToast(error?.message || "Failed to publish announcement.");
    } finally {
      setSavingAnnouncement(false);
    }
  };

  const deleteAnnouncement = async (id: number) => {
    try {
      if (syncDB) {
        await syncDB({
          action: "delete_announcement",
          payload: { id },
        });
      } else if (saveAndRefresh) {
        await saveAndRefresh(`/api/announcements/${id}`, {
          method: "DELETE",
        });
      } else if (setAnnouncements) {
        setAnnouncements((previous) =>
          previous.filter((item: any) => item.id !== id)
        );
      }
      if (refreshDatabase) {
        await refreshDatabase();
      }
      showToast("Announcement removed.");
    } catch (error: any) {
      showToast(error?.message || "Failed to delete announcement.");
    }
  };

  const updateConsultation = async (id: number, status: string) => {
    if (updatingConsultId === id) return;
    setUpdatingConsultId(id);

    const normalizedStatus = status.toLowerCase();

    try {
      if (syncDB) {
        await syncDB({
          action: "update_consultation",
          payload: { id, status: normalizedStatus },
        });
      } else if (saveAndRefresh) {
        await saveAndRefresh(`/api/consultations/${id}/status`, {
          method: "PATCH",
          body: JSON.stringify({ status: normalizedStatus }),
        });
      } else if (setConsultations) {
        setConsultations((previous) =>
          previous.map((item: any) =>
            item.id === id ? { ...item, status: normalizedStatus } : item
          )
        );
      }

      if (refreshDatabase) {
        await refreshDatabase();
      }
      showToast(`Consultation ${normalizedStatus} and saved.`);
    } catch (error: any) {
      showToast(error?.message || "Unable to update consultation status.");
    } finally {
      setUpdatingConsultId(null);
    }
  };

  const acceptByType: Record<"link" | "image" | "video" | "file", string> = {
    link: "*/*",
    image: "image/*",
    video: "video/*",
    file: ".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.csv,.txt,.zip,.py,.c,.cpp,.java",
  };

  const handleMaterialTypeChange = (
    nextType: "link" | "image" | "video" | "file"
  ) => {
    setMaterialType(nextType);
    if (nextType === "link") {
      setMaterialFileName("");
      setMaterialMimeType("");
      setMaterialFileData("");
    } else {
      setMaterialUrl("");
    }
  };

  const handleMaterialFileChange = (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) {
      setMaterialFileName("");
      setMaterialMimeType("");
      setMaterialFileData("");
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      showToast("File is too large. Please select a file under 10 MB.");
      e.target.value = "";
      return;
    }

    setMaterialFileName(file.name);
    setMaterialMimeType(file.type || "application/octet-stream");

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setMaterialFileData(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const resetMaterialForm = () => {
    setMaterialSubjectId(subjects[0]?.id ? String(subjects[0].id) : "");
    setMaterialTitle("");
    setMaterialType("link");
    setMaterialUrl("");
    setMaterialFileName("");
    setMaterialMimeType("");
    setMaterialFileData("");
    setShowMaterialForm(false);
  };

  const addMaterial = async () => {
    const resolvedSource =
      materialType === "link" ? materialUrl.trim() : materialFileData;

    if (!materialSubjectId || !materialTitle.trim()) {
      showToast("Select a subject and enter a material title.");
      return;
    }

    if (materialType === "link" && !resolvedSource) {
      showToast("Enter a resource link URL.");
      return;
    }

    if (materialType !== "link" && !resolvedSource) {
      showToast("Please upload a file for the selected material type.");
      return;
    }

    if (savingMaterial) return;
    setSavingMaterial(true);

    const matchedSubject = subjects.find(
      (s: any) => Number(s.id) === Number(materialSubjectId)
    );

    const payload = {
      subject_id: Number(materialSubjectId),
      subject_name: matchedSubject?.name || "General",
      subject: matchedSubject?.name || "General",
      course_id: matchedSubject?.course_id ?? null,
      course: matchedSubject?.course ?? matchedSubject?.course_name ?? "",
      title: materialTitle.trim(),
      type: materialType,
      url: resolvedSource,
      file_name: materialType === "link" ? null : materialFileName || null,
      mime_type: materialType === "link" ? null : materialMimeType || null,
    };

    try {
      if (syncDB) {
        await syncDB({
          action: "add_material",
          payload,
        });
      } else if (saveAndRefresh) {
        await saveAndRefresh("/api/materials", {
          method: "POST",
          body: JSON.stringify(payload),
        });
      }

      if (refreshDatabase) {
        await refreshDatabase();
      }
      resetMaterialForm();
      showToast("Learning material saved.");
    } catch (error: any) {
      showToast(error?.message || "Unable to save learning material.");
    } finally {
      setSavingMaterial(false);
    }
  };

  const startEditMaterial = (material: any, fallbackSubjectId?: any) => {
    const rawKind = normalizeText(material.type);
    const normalizedKind: "link" | "image" | "video" | "file" =
      rawKind === "image" || rawKind === "video" || rawKind === "file"
        ? rawKind
        : "link";

    setEditingMaterialId(material.id);
    setEditMaterialTitle(material.title || material.name || "");
    setEditMaterialUrl(material.url || material.file_url || "");
    setEditMaterialType(normalizedKind);
    setEditMaterialSubjectId(
      material.subject_id ?? material.subjectId ?? fallbackSubjectId ?? ""
    );
  };

  const cancelEditMaterial = () => {
    setEditingMaterialId(null);
    setEditMaterialTitle("");
    setEditMaterialUrl("");
    setEditMaterialType("link");
    setEditMaterialSubjectId("");
  };

  const saveEditedMaterial = async (material: any) => {
    if (!editMaterialTitle.trim()) {
      showToast("Material title is required.");
      return;
    }

    const trimmedUrl = editMaterialUrl.trim();
    if (editMaterialType === "link" && !trimmedUrl) {
      showToast("Resource link URL is required for link materials.");
      return;
    }

    if (updatingMaterial) return;
    setUpdatingMaterial(true);

    const targetSubjectId =
      editMaterialSubjectId !== ""
        ? Number(editMaterialSubjectId)
        : material.subject_id ?? material.subjectId ?? null;

    const matchedSubject = subjects.find(
      (s: any) => Number(s.id) === Number(targetSubjectId)
    );

    const payload = {
      id: material.id,
      subject_id: targetSubjectId,
      subject_name:
        matchedSubject?.name ||
        material.subject_name ||
        material.subject ||
        "General",
      subject:
        matchedSubject?.name ||
        material.subject ||
        material.subject_name ||
        "General",
      title: editMaterialTitle.trim(),
      name: editMaterialTitle.trim(),
      type: editMaterialType,
      url: trimmedUrl || material.url || material.file_url || "",
    };

    try {
      if (syncDB) {
        await syncDB({
          action: "update_material",
          payload,
        });
      } else if (saveAndRefresh) {
        await saveAndRefresh(`/api/materials/${material.id}`, {
          method: "PUT",
          body: JSON.stringify(payload),
        });
      } else if (refreshDatabase) {
        await refreshDatabase();
      }

      showToast("Learning material updated.");
      cancelEditMaterial();
    } catch (error: any) {
      showToast(error?.message || "Unable to update learning material.");
    } finally {
      setUpdatingMaterial(false);
    }
  };

  const deleteMaterial = async (material: any) => {
    const materialId = material?.id;
    if (materialId == null || deletingMaterialId !== null) return;

    const materialTitle =
      material?.title || material?.name || "this learning material";
    const confirmed = window.confirm(`Delete "${materialTitle}"?`);
    if (!confirmed) return;

    setDeletingMaterialId(materialId);

    try {
      if (syncDB) {
        await syncDB({
          action: "delete_material",
          payload: { id: materialId },
        });
      } else if (saveAndRefresh) {
        await saveAndRefresh(`/api/materials/${materialId}`, {
          method: "DELETE",
        });
      } else if (refreshDatabase) {
        await refreshDatabase();
      }

      showToast("Learning material deleted.");
      if (editingMaterialId === materialId) {
        cancelEditMaterial();
      }
    } catch (error: any) {
      showToast(error?.message || "Unable to delete learning material.");
    } finally {
      setDeletingMaterialId(null);
    }
  };

  const getStoredAuthToken = () => {
    const direct =
      currentUser?.token ||
      currentUser?.accessToken ||
      currentUser?.jwt ||
      localStorage.getItem("token") ||
      localStorage.getItem("authToken") ||
      localStorage.getItem("access_token") ||
      localStorage.getItem("jwt") ||
      sessionStorage.getItem("token") ||
      sessionStorage.getItem("authToken") ||
      sessionStorage.getItem("access_token") ||
      "";
    if (direct) return String(direct).trim();

    for (const key of ["currentUser", "user", "auth", "mpc_user"]) {
      const raw =
        localStorage.getItem(key) || sessionStorage.getItem(key) || "";
      if (!raw) continue;
      try {
        const parsed = JSON.parse(raw);
        const nested =
          parsed?.token || parsed?.accessToken || parsed?.jwt || "";
        if (nested) return String(nested).trim();
      } catch {
        // Ignore non-JSON storage entries
      }
    }
    return "";
  };

  const requestJson = async (url: string, options: RequestInit = {}) => {
    if (apiRequest) {
      return await apiRequest(url, options);
    }

    const storedToken = getStoredAuthToken();

    const response = await fetch(url, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        ...(storedToken ? { Authorization: `Bearer ${storedToken}` } : {}),
        ...(options.headers || {}),
      },
      credentials: "include",
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(data?.error || data?.message || "Request failed.");
    }

    return data;
  };

  const addAssessment = async () => {
    const trimmedTitle = assessmentTitle.trim();
    const effectiveSubjectId =
      assessmentSubject || (subjects[0]?.id ? String(subjects[0].id) : "");

    if (!trimmedTitle) {
      showToast("Enter an assessment or quiz title.");
      return;
    }

    if (!effectiveSubjectId) {
      showToast("No subject available. Assign a subject first.");
      return;
    }

    if (savingAssessment) return;
    setSavingAssessment(true);

    try {
      const matchedSub = subjects.find(
        (s: any) => Number(s.id) === Number(effectiveSubjectId)
      );

      const matchedOffering = assignedOfferings.find(
        (o: any) => String(o.subject_id) === String(effectiveSubjectId)
      );

      const resolvedPoints = Math.max(1, Number(assessmentPoints) || 50);

      // Save as draft first so questions can be attached before publishing
      const payload = {
        title: trimmedTitle,
        subject_id: Number(effectiveSubjectId),
        subject_name:
          matchedSub?.name || matchedOffering?.subject_title || "",
        course_id:
          matchedSub?.course_id ??
          matchedOffering?.course_id ??
          currentUser?.course_id ??
          null,
        offering_id: matchedOffering?.id ?? null,
        section: matchedOffering?.section ?? "",
        professor_id: currentUser?.id ?? null,
        created_by: currentUser?.id ?? null,
        assessment_type: assessmentType,
        total_points: resolvedPoints,
        description: assessmentDescription.trim(),
        status: "draft",
        is_published: 0,
      };

      const response: any = await requestJson("/api/assessments", {
        method: "POST",
        body: JSON.stringify(payload),
      });

      const createdRecord =
        response?.assessment ??
        response?.data?.assessment ??
        response?.data ??
        response;

      const createdId =
        createdRecord?.id ??
        createdRecord?.lastInsertRowid ??
        response?.id ??
        response?.lastInsertRowid;

      if (!createdId) {
        throw new Error(
          "Assessment saved, but the server did not return its ID."
        );
      }

      setSelectedTargetAssessmentId(String(createdId));

      if (refreshDatabase) {
        await refreshDatabase();
      }

      setAssessmentTitle("");
      setAssessmentDescription("");
      setAssessmentPoints(50);
      setAssessmentType("quiz");
      setShowAssessmentForm(false);

      showToast(
        `Saved draft "${trimmedTitle}". Add quiz questions below, then click Publish.`
      );
    } catch (error: any) {
      console.error("Add assessment error:", error);
      showToast(error?.message || "Unable to save assessment.");
    } finally {
      setSavingAssessment(false);
    }
  };

  const publishAssessment = async (assessment: any) => {
    const assessmentId = String(assessment?.id ?? "");
    if (!assessmentId || publishingAssessmentId) return;

    setPublishingAssessmentId(assessmentId);
    try {
      await requestJson(`/api/assessments/${assessmentId}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status: "published" }),
      });

      if (refreshDatabase) {
        await refreshDatabase();
      }

      showToast(`Published "${assessment.title || "assessment"}".`);
    } catch (error: any) {
      console.error("Publish assessment error:", error);
      showToast(error?.message || "Unable to publish assessment.");
    } finally {
      setPublishingAssessmentId(null);
    }
  };

  const deleteAssessment = async (id: number) => {
    try {
      if (syncDB) {
        await syncDB({
          action: "delete_assessment",
          payload: { id },
        });
      } else if (saveAndRefresh) {
        await saveAndRefresh(`/api/assessments/${id}`, {
          method: "DELETE",
        });
      }
      if (refreshDatabase) {
        await refreshDatabase();
      }
      if (String(selectedTargetAssessmentId) === String(id)) {
        setSelectedTargetAssessmentId("");
      }
      if (String(expandedAssessmentId) === String(id)) {
        setExpandedAssessmentId(null);
      }
      showToast("Assessment removed.");
    } catch (error: any) {
      showToast(error?.message || "Unable to delete assessment.");
    }
  };

  const exportStudents = () => {
    downloadCSV(
      "professor-student-records.csv",
      [
        "Name",
        "Student Number",
        "Email",
        "Department",
        "Course",
        "Year Level",
        "Section",
        "Status",
      ],
      safeStudents.map((student: any) => [
        student.name || "",
        student.roll || student.student_number || student.username || "",
        student.email || "",
        student.department_name || getDepartmentDisplay(student, ""),
        student.course || getCourseDisplay(student, ""),
        student.yearLevel || student.year_level || "",
        student.section || "",
        formatStatusLabel(student.status),
      ])
    );
  };

  const exportResults = () => {
    downloadCSV(
      "professor-academic-results.csv",
      ["Student", "Subject", "Score", "Total", "Percentage", "Date"],
      results.map((result: any) => [
        result.studentName ||
          result.student_name ||
          result.studentRoll ||
          result.roll_number ||
          "",
        result.subject || result.subject_name || "",
        result.score || 0,
        result.total || 0,
        `${Math.round(getPercentage(result))}%`,
        result.date || "",
      ])
    );
  };

  const renderOverview = () => {
    const recentResults = [...results].slice(-5).reverse();

    return (
      <div className="section-dashboard professor-overview">
        <div className="student-welcome">
          <div>
            <span className="student-eyebrow">
              MARIKINA POLYTECHNIC COLLEGE
            </span>

            <h1>Welcome back, {professorName.split(" ")[0]}!</h1>

            <p>
              Manage your assigned classes, enroll approved students, and
              monitor academic performance.
            </p>

            <div className="overview-academic-year">
              <CalendarDays size={15} />
              Academic Year 2026–2027
            </div>
          </div>

          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "flex-end",
              gap: 12,
            }}
          >
            <div className="student-welcome-symbol">
              <GraduationCap size={48} />
            </div>

            {refreshDatabase && (
              <button
                type="button"
                className="btn secondary"
                onClick={handleManualRefresh}
                disabled={isRefreshing}
              >
                <RefreshCw
                  size={15}
                  className={isRefreshing ? "animate-spin" : ""}
                />
                {isRefreshing ? "Syncing..." : "Refresh Data"}
              </button>
            )}
          </div>
        </div>

        <div className="grid stats">
          {metric(
            "Approved Students",
            safeStudents.length,
            "Eligible in your course",
            Users
          )}

          {metric(
            "Assigned Offerings",
            assignedOfferings.length,
            "Your courses & sections",
            BookOpen
          )}

          {metric(
            "Pending Consultations",
            pendingConsultations.length,
            "Awaiting your response",
            CalendarCheck
          )}

          {metric(
            "Assessment Records",
            results.length,
            "Recorded student results",
            ClipboardList
          )}
        </div>

        <section className="panel">
          {panel(
            "My Assigned Courses & Classes",
            "Open any assigned course, subject, and section to manage approved enrollments."
          )}

          {assignedOfferings.length ? (
            <div className="grid two-col">
              {assignedOfferings.map((offering: any) => {
                const count = getOfferingEnrollmentsCount(offering);

                return (
                  <article className="student-subject-card" key={offering.id}>
                    <div className="student-heading-row">
                      <span className="badge">{offering.subject_code}</span>
                      <small className="muted">
                        {offering.department_name} · {offering.semester}
                      </small>
                    </div>

                    <h3>{offering.subject_title}</h3>
                    <p className="muted">
                      {offering.course_name} · Section{" "}
                      <strong>{offering.section}</strong>
                    </p>

                    <div className="student-heading-row">
                      <span className="muted">
                        {count} Approved Enrolled
                      </span>
                      <button
                        type="button"
                        className="btn secondary"
                        onClick={() => handleOpenOffering(offering)}
                      >
                        Manage Class <ChevronRight size={15} />
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            emptyState(
              BookOpen,
              "No assigned courses yet",
              "Courses assigned to your faculty account will appear here."
            )
          )}
        </section>

        <div className="grid two-col">
          <section className="panel">
            {panel(
              "Academic Performance",
              "Overall performance across approved course assessments."
            )}

            <div className="overview-average-container">
              <div>
                <span className="muted">Class Average</span>
                <h2 className="overview-average-value">{averageGrade}%</h2>

                <span className="overview-rank">
                  <TrendingUp size={15} />
                  {passRate}% Passing Rate
                </span>
              </div>

              <div className="overview-performance-icon">
                <BarChart3 size={30} />
              </div>
            </div>

            <div className="student-heading-row">
              <span className="muted">Passing Rate</span>
              <strong>{passRate}%</strong>
            </div>

            <div className="progress-track">
              <div
                className="progress-fill"
                style={{ width: `${passRate}%` }}
              />
            </div>

            <div className="overview-performance-details">
              <div>
                <strong>{passingResults.length}</strong>
                <small>Passing</small>
              </div>

              <div>
                <strong>{failingResults.length}</strong>
                <small>Needs Improvement</small>
              </div>

              <div>
                <strong>{studentNeedsAttention.length}</strong>
                <small>Students to Monitor</small>
              </div>
            </div>

            <button
              className="btn secondary"
              onClick={() => setActivePage("reports")}
            >
              View Reports <ChevronRight size={16} />
            </button>
          </section>

          <section className="panel">
            {panel(
              "Consultation Requests",
              "Approved student requests awaiting your attention."
            )}

            {pendingConsultations.length ? (
              pendingConsultations.slice(0, 4).map((item: any) => (
                <div className="student-simple-row" key={item.id}>
                  <div className="overview-activity-icon">
                    <CalendarCheck size={19} />
                  </div>

                  <div>
                    <strong>{item.studentName || "Student"}</strong>
                    <small>
                      {formatDate(item.date)} · {item.topic}
                    </small>
                  </div>

                  <span className="badge warning">Pending</span>
                </div>
              ))
            ) : (
              emptyState(
                CheckCircle2,
                "No pending requests",
                "Your consultation requests are up to date."
              )
            )}

            <button
              className="btn secondary"
              onClick={() => setActivePage("consultations")}
            >
              Manage Consultations <ChevronRight size={16} />
            </button>
          </section>
        </div>

        <section className="panel">
          {panel(
            "Subject Performance",
            "Assessment averages across your assigned subjects."
          )}

          {subjects.length ? (
            subjects.slice(0, 4).map((subject: any) => {
              const percentage = getSubjectAverage(subject.name);

              return (
                <div className="student-subject-progress" key={subject.id}>
                  <div className="student-heading-row">
                    <strong>{subject.name}</strong>
                    <strong>{percentage}%</strong>
                  </div>

                  <div className="progress-track">
                    <div
                      className="progress-fill"
                      style={{ width: `${percentage}%` }}
                    />
                  </div>
                </div>
              );
            })
          ) : (
            <p className="muted">No subjects available.</p>
          )}
        </section>

        <div className="grid two-col">
          <section className="panel">
            {panel(
              "Recent Assessment Results",
              "Latest approved student assessment records."
            )}

            {recentResults.length ? (
              recentResults.map((result: any, index: number) => (
                <div
                  className="overview-result-row"
                  key={result.id || index}
                >
                  <div className="overview-result-icon">
                    <FileText size={18} />
                  </div>

                  <div className="overview-result-info">
                    <strong>
                      {result.studentName ||
                        result.student_name ||
                        result.studentRoll ||
                        result.roll_number ||
                        "Student"}
                    </strong>
                    <small>
                      {result.subject || result.subject_name || "Assessment"}
                    </small>
                  </div>

                  <div className="overview-result-score">
                    <strong>{Math.round(getPercentage(result))}%</strong>
                    <small>
                      {result.score}/{result.total}
                    </small>
                  </div>
                </div>
              ))
            ) : (
              emptyState(
                ClipboardList,
                "No assessment records",
                "Student results will appear here."
              )
            )}

            <button
              className="btn secondary"
              onClick={() => setActivePage("assessments")}
            >
              View All Results <ChevronRight size={16} />
            </button>
          </section>

          <section className="panel">
            {panel(
              "Latest Announcements",
              "Your recently published updates."
            )}

            {myAnnouncements.length ? (
              myAnnouncements.slice(0, 4).map((item: any) => (
                <div className="overview-announcement" key={item.id}>
                  <div className="overview-announcement-icon">
                    <Megaphone size={18} />
                  </div>

                  <div>
                    <strong>{item.title}</strong>
                    <p>{item.message}</p>
                    <small>{formatDate(item.date)}</small>
                  </div>
                </div>
              ))
            ) : (
              emptyState(
                Bell,
                "No announcements yet",
                "Your published announcements will appear here."
              )
            )}

            <button
              className="btn secondary"
              onClick={() => setActivePage("announcements")}
            >
              Manage Announcements <ChevronRight size={16} />
            </button>
          </section>
        </div>

        <section className="panel">
          {panel("Quick Access", "Quickly navigate to your faculty tools.")}

          <div className="hub-grid">
            {[
              {
                page: "students",
                label: "Manage Classes & Enrollment",
                description: "Open assigned classes & enroll students",
                Icon: Users,
              },
              {
                page: "subjects",
                label: "My Subjects",
                description: "Manage assigned subjects & materials",
                Icon: BookOpen,
              },
              {
                page: "assessments",
                label: "Assessments",
                description: "Build quizzes & lab tasks",
                Icon: ClipboardList,
              },
              {
                page: "consultations",
                label: "Consultations",
                description: "Review student requests",
                Icon: CalendarCheck,
              },
              {
                page: "announcements",
                label: "Announcements",
                description: "Publish academic updates",
                Icon: Megaphone,
              },
              {
                page: "reports",
                label: "Reports & Analytics",
                description: "Review academic statistics",
                Icon: BarChart3,
              },
            ].map(({ page, label, description, Icon }) => (
              <button
                key={page}
                className="hub-card overview-quick-card"
                onClick={() => setActivePage(page)}
              >
                <div className="overview-quick-icon">
                  <Icon size={22} />
                </div>

                <div>
                  <strong>{label}</strong>
                  <small>{description}</small>
                </div>

                <ChevronRight size={17} />
              </button>
            ))}
          </div>
        </section>
      </div>
    );
  };

  const renderProfile = () => (
    <section className="panel">
      {panel(
        "My Faculty Profile",
        "View your personal and professional information."
      )}

      <div className="student-profile-header">
        <div className="student-avatar">{getInitials(professorName)}</div>

        <div>
          <h2>{professorName}</h2>
          <p className="muted">{professorPosition}</p>
          <span className="badge success">Active Faculty</span>
        </div>
      </div>

      <div className="grid two-col student-profile-grid">
        {[
          { label: "Full Name", value: professorName, Icon: User },
          { label: "Employee ID", value: professorId, Icon: Hash },
          { label: "Email Address", value: professorEmail, Icon: Mail },
          {
            label: "Department",
            value: professorDepartment,
            Icon: GraduationCap,
          },
          {
            label: "Account Type",
            value: "Professor",
            Icon: ShieldCheck,
          },
          {
            label: "Assigned Offerings",
            value: assignedOfferings.length,
            Icon: BookOpen,
          },
        ].map(({ label, value, Icon }) => (
          <div className="student-profile-item" key={label}>
            <Icon size={19} />
            <div>
              <small>{label}</small>
              <strong>{value}</strong>
            </div>
          </div>
        ))}
      </div>
    </section>
  );

  const renderStudents = () => (
    <section className="panel">
      <div className="student-heading-row">
        {panel(
          activeOffering
            ? `${activeOffering.subject_code} — ${activeOffering.subject_title}`
            : "Assigned Classes & Student Enrollment",
          activeOffering
            ? `${activeOffering.department_name} · ${activeOffering.course_name} · Section ${activeOffering.section} · ${activeOffering.semester}`
            : "Select an assigned course offering to manage approved enrollments, or browse approved students and same-course faculty below."
        )}

        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          {activeOffering ? (
            <button
              type="button"
              className="btn secondary"
              onClick={() => setActiveOfferingId(null)}
            >
              <ArrowLeft size={16} /> All Assigned Classes
            </button>
          ) : (
            <button className="btn secondary" onClick={exportStudents}>
              <Download size={16} /> Export CSV
            </button>
          )}
        </div>
      </div>

      {!activeOffering && renderSameCourseFacultyBlock()}

      {!activeOffering && assignedOfferings.length > 0 && (
        <div className="student-subsection" style={{ marginBottom: 20 }}>
          <h3>My Assigned Courses & Sections</h3>
          <div className="grid two-col">
            {assignedOfferings.map((offering: any) => {
              const enrolledCount = getOfferingEnrollmentsCount(offering);

              return (
                <article className="student-subject-card" key={offering.id}>
                  <div className="student-heading-row">
                    <span className="badge">{offering.subject_code}</span>
                    <small className="muted">
                      {offering.department_name} · {offering.semester}
                    </small>
                  </div>
                  <h3>{offering.subject_title}</h3>
                  <p className="muted">
                    {offering.course_name} · Section{" "}
                    <strong>{offering.section}</strong>
                  </p>
                  <div className="student-heading-row">
                    <span className="muted">
                      {enrolledCount} Approved Enrolled
                    </span>
                    <button
                      type="button"
                      className="btn primary"
                      onClick={() => handleOpenOffering(offering)}
                    >
                      Open & Manage Class
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      )}

      {activeOffering ? (
        <div className="space-y-6">
          <div className="grid stats">
            {metric(
              "Enrolled Students",
              activeOfferingEnrollments.length,
              `In ${activeOffering.section}`,
              Users
            )}
            {metric(
              "Eligible Approved",
              safeStudents.length,
              "Approved course students",
              CheckCircle2
            )}
            {metric(
              "Academic Term",
              activeOffering.semester,
              `AY ${activeOffering.academic_year}`,
              CalendarDays
            )}
            {metric(
              "Access Scope",
              "Assigned Only",
              "Other classes blocked",
              ShieldCheck
            )}
          </div>

          <div className="grid two-col">
            <div className="student-task-form" style={{ marginTop: 0 }}>
              <h3>
                <UserPlus size={17} style={{ verticalAlign: "middle" }} />{" "}
                Enroll Approved Students
              </h3>
              <p className="muted" style={{ marginBottom: 12 }}>
                Search by name, student ID, department, course, year level, or
                section.
              </p>

              <div className="field">
                <label>Search Name or Student ID</label>
                <div className="student-search">
                  <Search size={16} />
                  <input
                    value={enrollmentSearch}
                    onChange={(e) => setEnrollmentSearch(e.target.value)}
                    placeholder="Search student name or ID..."
                  />
                </div>
              </div>

              <div className="grid two-col">
                <div className="field">
                  <label>Course</label>
                  <input
                    value={enrollCourseFilter}
                    onChange={(e) => setEnrollCourseFilter(e.target.value)}
                    placeholder="Filter by course..."
                  />
                </div>
                <div className="field">
                  <label>Year Level</label>
                  <select
                    value={enrollYearFilter}
                    onChange={(e) => setEnrollYearFilter(e.target.value)}
                  >
                    <option value="">All Years</option>
                    <option value="1">1st Year</option>
                    <option value="2">2nd Year</option>
                    <option value="3">3rd Year</option>
                    <option value="4">4th Year</option>
                  </select>
                </div>
              </div>

              <div className="field">
                <label>Section</label>
                <input
                  value={enrollSectionFilter}
                  onChange={(e) => setEnrollSectionFilter(e.target.value)}
                  placeholder="Filter by section..."
                />
              </div>

              {eligibleEnrollmentStudents.length ? (
                eligibleEnrollmentStudents.map((st: any, idx: number) => {
                  const stKey = getStudentCanonicalKey(st);
                  const isEnrolled = activeOfferingEnrollments.some(
                    (en: any) => getEnrollmentStudentKey(en) === stKey
                  );
                  const isBusy = enrollingStudentKey === stKey;

                  return (
                    <div className="student-simple-row" key={st.id || idx}>
                      <div style={{ flex: 1 }}>
                        <strong>
                          {st.name || st.full_name || "Student"}
                        </strong>
                        <small>
                          {st.roll ||
                            st.student_number ||
                            st.username ||
                            "N/A"}{" "}
                          · {st.department_name} · {st.course} · Yr{" "}
                          {st.year_level || st.yearLevel || "—"} ·{" "}
                          {st.section || "—"}
                        </small>
                      </div>

                      {isEnrolled ? (
                        <span className="badge success">Enrolled</span>
                      ) : (
                        <button
                          type="button"
                          className="btn primary"
                          disabled={isBusy}
                          onClick={() => void handleEnrollStudent(st)}
                        >
                          {isBusy ? "Enrolling..." : "Enroll"}
                        </button>
                      )}
                    </div>
                  );
                })
              ) : (
                <p className="muted">
                  No approved students match your search filters.
                </p>
              )}
            </div>

            <div className="student-task-form" style={{ marginTop: 0 }}>
              <h3>
                Currently Enrolled ({activeOfferingEnrollments.length})
              </h3>

              {activeOfferingEnrollments.length ? (
                activeOfferingEnrollments.map((en: any, idx: number) => (
                  <div className="student-simple-row" key={en.id || idx}>
                    <div style={{ flex: 1 }}>
                      <strong>{en.studentName}</strong>
                      <small>
                        {en.studentNumber} · {en.departmentName} ·{" "}
                        {en.course} · Yr {en.yearLevel} · {en.section}
                      </small>
                      <br />
                      <small className="muted">
                        Enrolled by <strong>{en.enrolledByName}</strong> on{" "}
                        {formatDateTime(en.enrolledAt)}
                      </small>
                    </div>

                    <button
                      type="button"
                      className="icon-btn"
                      title="Remove student from class"
                      onClick={() =>
                        setPendingRemoval({
                          offeringId: activeOffering.id,
                          studentId:
                            en.student_id ??
                            en.studentId ??
                            en.user_id ??
                            en.studentNumber,
                          studentName: en.studentName,
                          enrollmentId: en.id,
                        })
                      }
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                ))
              ) : (
                emptyState(
                  Users,
                  "No enrolled students yet",
                  "Enroll approved students from the left panel into this class."
                )
              )}
            </div>
          </div>
        </div>
      ) : (
        <>
          <div className="grid stats">
            {metric(
              "Approved Students",
              safeStudents.length,
              "In your course",
              Users
            )}
            {metric(
              "Active Students",
              activeStudents.length,
              "Approved accounts",
              CheckCircle2
            )}
            {metric(
              "Other Status",
              inactiveStudents.length,
              "Non-active approved records",
              AlertCircle
            )}
            {metric(
              "Needs Attention",
              studentNeedsAttention.length,
              "Low assessment scores",
              Target
            )}
          </div>

          <div className="student-heading-row">
            <div className="student-search">
              <Search size={16} />
              <input
                value={studentSearch}
                onChange={(e) => setStudentSearch(e.target.value)}
                placeholder="Search by name, student ID, department, course, or section..."
              />
            </div>

            <input
              value={filterStudentCourse}
              onChange={(e) => setFilterStudentCourse(e.target.value)}
              placeholder="Course filter..."
              style={{ maxWidth: 160 }}
            />

            <select
              value={filterStudentYear}
              onChange={(e) => setFilterStudentYear(e.target.value)}
            >
              <option value="">All Years</option>
              <option value="1">1st Year</option>
              <option value="2">2nd Year</option>
              <option value="3">3rd Year</option>
              <option value="4">4th Year</option>
            </select>

            <input
              value={filterStudentSection}
              onChange={(e) => setFilterStudentSection(e.target.value)}
              placeholder="Section"
              style={{ maxWidth: 140 }}
            />

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="All">All Approved</option>
              <option value="Approved">Approved</option>
              <option value="Active">Active</option>
            </select>
          </div>

          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Student</th>
                  <th>Student Number</th>
                  <th>Department</th>
                  <th>Program / Course</th>
                  <th>Year Level</th>
                  <th>Section</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>

              <tbody>
                {filteredStudents.map((student: any, index: number) => (
                  <tr key={student.id || index}>
                    <td>
                      <strong>{student.name || "Student"}</strong>
                      <br />
                      <small>{student.email || "No email"}</small>
                    </td>

                    <td>
                      {student.roll ||
                        student.student_number ||
                        student.username ||
                        "N/A"}
                    </td>
                    <td>{student.department_name || "General"}</td>
                    <td>{student.course || "Unassigned Course"}</td>
                    <td>
                      {student.yearLevel ||
                        student.year_level ||
                        "Undergraduate"}
                    </td>
                    <td>{student.section || "—"}</td>

                    <td>
                      <span className="badge approved">
                        {formatStatusLabel(student.status)}
                      </span>
                    </td>

                    <td>
                      <button
                        className="icon-btn"
                        title="View student"
                        onClick={() => setSelectedStudent(student)}
                      >
                        <Eye size={16} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {!filteredStudents.length &&
            emptyState(
              Users,
              "No approved students found",
              "Only admin-approved students in your course appear here."
            )}
        </>
      )}

      {pendingRemoval && (
        <div className="student-task-form" style={{ marginTop: 20 }}>
          <div className="student-heading-row">
            <h3 style={{ margin: 0 }}>
              <AlertTriangle
                size={18}
                style={{ verticalAlign: "middle", marginRight: 6 }}
              />
              Confirm Student Removal
            </h3>
            <button
              type="button"
              className="icon-btn"
              onClick={() => setPendingRemoval(null)}
            >
              <X size={18} />
            </button>
          </div>
          <p>
            Remove <strong>{pendingRemoval.studentName}</strong> from{" "}
            <strong>
              {activeOffering?.subject_code} ({activeOffering?.section})
            </strong>
            ?
          </p>
          <div className="student-heading-row">
            <button
              type="button"
              className="btn secondary"
              onClick={() => setPendingRemoval(null)}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn primary"
              disabled={removingEnrollment}
              onClick={() => void handleConfirmRemoveEnrollment()}
            >
              {removingEnrollment ? "Removing..." : "Confirm Removal"}
            </button>
          </div>
        </div>
      )}

      {selectedStudent && (
        <div className="student-task-form">
          <div className="student-heading-row">
            <h3>Student Information</h3>
            <button
              className="icon-btn"
              onClick={() => setSelectedStudent(null)}
            >
              <X size={18} />
            </button>
          </div>

          <div className="student-profile-header">
            <div className="student-avatar">
              {getInitials(selectedStudent.name)}
            </div>

            <div>
              <h2>{selectedStudent.name}</h2>
              <p className="muted">
                {selectedStudent.email || "No email provided"}
              </p>
            </div>
          </div>

          <p>
            <strong>Student Number:</strong>{" "}
            {selectedStudent.roll ||
              selectedStudent.student_number ||
              selectedStudent.username}
          </p>
          <p>
            <strong>Department:</strong>{" "}
            {selectedStudent.department_name ||
              getDepartmentDisplay(selectedStudent, "General")}
          </p>
          <p>
            <strong>Program / Course:</strong>{" "}
            {selectedStudent.course ||
              getCourseDisplay(selectedStudent, "Unassigned Course")}
          </p>
          <p>
            <strong>Year Level:</strong>{" "}
            {selectedStudent.yearLevel ||
              selectedStudent.year_level ||
              "Undergraduate"}
          </p>
          <p>
            <strong>Section:</strong> {selectedStudent.section || "—"}
          </p>
          <p>
            <strong>Status:</strong> {formatStatusLabel(selectedStudent.status)}
          </p>
        </div>
      )}
    </section>
  );

  const renderSubjects = () => (
    <section className="panel">
      <div className="student-heading-row">
        {panel(
          "My Subjects",
          "View assigned subjects, manage learning materials, and upload resources."
        )}

        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <div className="student-search">
            <Search size={16} />
            <input
              value={subjectSearch}
              onChange={(e) => setSubjectSearch(e.target.value)}
              placeholder="Search subjects..."
            />
          </div>

          <button
            className="btn primary"
            onClick={() => setShowMaterialForm(!showMaterialForm)}
          >
            <Plus size={16} /> Add Material
          </button>
        </div>
      </div>

      {showMaterialForm && (
        <div className="student-task-form">
          <h3>Upload Learning Material</h3>

          <div className="grid two-col">
            <div className="field">
              <label>Subject</label>
              <select
                value={materialSubjectId}
                onChange={(e) => setMaterialSubjectId(e.target.value)}
              >
                <option value="">Select subject</option>
                {subjects.map((subject: any) => (
                  <option key={subject.id} value={subject.id}>
                    {subject.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label>Material Title</label>
              <input
                value={materialTitle}
                onChange={(e) => setMaterialTitle(e.target.value)}
                placeholder="e.g., Week 3 Lecture Notes"
              />
            </div>

            <div className="field">
              <label>Material Type</label>
              <select
                value={materialType}
                onChange={(e) =>
                  handleMaterialTypeChange(
                    e.target.value as "link" | "image" | "video" | "file"
                  )
                }
              >
                <option value="link">Link / URL</option>
                <option value="image">Image</option>
                <option value="video">Video</option>
                <option value="file">Document / File</option>
              </select>
            </div>

            {materialType === "link" ? (
              <div className="field">
                <label>Resource Link (URL)</label>
                <input
                  value={materialUrl}
                  onChange={(e) => setMaterialUrl(e.target.value)}
                  placeholder="https://..."
                />
              </div>
            ) : (
              <div className="field">
                <label>
                  Upload{" "}
                  {materialType === "image"
                    ? "Image"
                    : materialType === "video"
                    ? "Video"
                    : "Document / File"}
                </label>
                <input
                  type="file"
                  accept={acceptByType[materialType]}
                  onChange={handleMaterialFileChange}
                />
                {materialFileName && (
                  <small className="muted">Selected: {materialFileName}</small>
                )}
              </div>
            )}
          </div>

          <div className="student-heading-row">
            <button className="btn secondary" onClick={resetMaterialForm}>
              Cancel
            </button>

            <button
              className="btn primary"
              onClick={addMaterial}
              disabled={savingMaterial}
            >
              <Save size={16} />{" "}
              {savingMaterial ? "Saving..." : "Save Material"}
            </button>
          </div>
        </div>
      )}

      <div className="grid two-col">
        {filteredSubjects.map((subject: any) => {
          const subjectMaterials = materials.filter(
            (material: any) =>
              Number(material.subjectId ?? material.subject_id) ===
                Number(subject.id) ||
              normalizeText(material.subject || material.subject_name) ===
                normalizeText(subject.name)
          );

          return (
            <article className="student-subject-card" key={subject.id}>
              <div className="student-heading-row">
                <BookOpen size={23} />
                <span className="badge">{subject.code || "Subject"}</span>
              </div>

              <h3>{subject.name}</h3>
              <p className="muted">
                {subject.description || "Academic subject"}
              </p>

              <div className="student-heading-row">
                <span className="muted">
                  {subjectMaterials.length} Learning Materials
                </span>

                <button
                  className="btn secondary"
                  onClick={() =>
                    setSelectedSubject(
                      selectedSubject === subject.id ? null : subject.id
                    )
                  }
                >
                  {selectedSubject === subject.id ? "Hide" : "View"}
                </button>
              </div>

              {selectedSubject === subject.id && (
                <div className="student-material-list">
                  {subjectMaterials.length ? (
                    subjectMaterials.map((material: any, index: number) => {
                      const kind = normalizeText(material.type);
                      const href = material.url || material.file_url;
                      const isEditing =
                        material.id != null &&
                        editingMaterialId === material.id;

                      return (
                        <div
                          className="student-material-row"
                          key={material.id || index}
                          style={{
                            flexDirection: "column",
                            alignItems: "stretch",
                            gap: 8,
                          }}
                        >
                          {isEditing ? (
                            <div
                              style={{
                                display: "flex",
                                flexDirection: "column",
                                gap: 8,
                              }}
                            >
                              <div className="field" style={{ margin: 0 }}>
                                <label>Material Title</label>
                                <input
                                  value={editMaterialTitle}
                                  onChange={(e) =>
                                    setEditMaterialTitle(e.target.value)
                                  }
                                />
                              </div>

                              <div className="grid two-col">
                                <div className="field" style={{ margin: 0 }}>
                                  <label>Type</label>
                                  <select
                                    value={editMaterialType}
                                    onChange={(e) =>
                                      setEditMaterialType(
                                        e.target.value as
                                          | "link"
                                          | "image"
                                          | "video"
                                          | "file"
                                      )
                                    }
                                  >
                                    <option value="link">Link / URL</option>
                                    <option value="image">Image</option>
                                    <option value="video">Video</option>
                                    <option value="file">
                                      Document / File
                                    </option>
                                  </select>
                                </div>

                                <div className="field" style={{ margin: 0 }}>
                                  <label>Subject</label>
                                  <select
                                    value={editMaterialSubjectId}
                                    onChange={(e) =>
                                      setEditMaterialSubjectId(e.target.value)
                                    }
                                  >
                                    {subjects.map((subj: any) => (
                                      <option key={subj.id} value={subj.id}>
                                        {subj.name}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              </div>

                              {editMaterialType === "link" && (
                                <div className="field" style={{ margin: 0 }}>
                                  <label>Resource Link (URL)</label>
                                  <input
                                    value={editMaterialUrl}
                                    onChange={(e) =>
                                      setEditMaterialUrl(e.target.value)
                                    }
                                  />
                                </div>
                              )}

                              <div
                                style={{
                                  display: "flex",
                                  gap: 8,
                                  justifyContent: "flex-end",
                                }}
                              >
                                <button
                                  type="button"
                                  className="btn secondary"
                                  onClick={cancelEditMaterial}
                                  disabled={updatingMaterial}
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  className="btn primary"
                                  onClick={() =>
                                    void saveEditedMaterial(material)
                                  }
                                  disabled={updatingMaterial}
                                >
                                  <Save size={15} />
                                  {updatingMaterial ? "Saving..." : "Save"}
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div
                              style={{
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "space-between",
                                gap: 10,
                              }}
                            >
                              <div
                                style={{
                                  display: "flex",
                                  alignItems: "center",
                                  gap: 8,
                                  flex: 1,
                                  minWidth: 0,
                                }}
                              >
                                <FileText size={17} />
                                <strong>
                                  {material.title || material.name}
                                </strong>
                                <span className="badge">
                                  {kind || "resource"}
                                </span>
                              </div>

                              <div
                                style={{
                                  display: "flex",
                                  alignItems: "center",
                                  gap: 6,
                                }}
                              >
                                {href && (
                                  <a
                                    href={href}
                                    download={material.file_name || undefined}
                                    target="_blank"
                                    rel="noreferrer"
                                  >
                                    {kind === "file" ? "Download" : "Open"}
                                  </a>
                                )}

                                {material.id != null && (
                                  <>
                                    <button
                                      type="button"
                                      className="icon-btn"
                                      title="Edit material"
                                      onClick={() =>
                                        startEditMaterial(material, subject.id)
                                      }
                                    >
                                      <Pencil size={15} />
                                    </button>

                                    <button
                                      type="button"
                                      className="icon-btn"
                                      title="Delete material"
                                      disabled={
                                        deletingMaterialId === material.id
                                      }
                                      onClick={() =>
                                        void deleteMaterial(material)
                                      }
                                    >
                                      <Trash2 size={15} />
                                    </button>
                                  </>
                                )}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })
                  ) : (
                    <p className="muted">No materials uploaded.</p>
                  )}
                </div>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );

  const renderAssessments = () => (
    <section className="panel">
      <div className="student-heading-row">
        {panel(
          "Assessments & Quizzes",
          "Save draft assessments or quizzes first, attach questions or lab exercises, then publish."
        )}

        <button
          type="button"
          className="btn primary"
          onClick={() => {
            if (!assessmentSubject && subjects[0]?.id != null) {
              setAssessmentSubject(String(subjects[0].id));
            }
            setShowAssessmentForm((prev) => !prev);
          }}
        >
          <Plus size={16} />{" "}
          {showAssessmentForm ? "Close Form" : "Create Draft Assessment"}
        </button>
      </div>

      {showAssessmentForm && (
        <div className="student-task-form">
          <h3>Create Draft Assessment or Quiz</h3>

          <div className="grid two-col">
            <div className="field">
              <label>Assessment / Quiz Title</label>
              <input
                value={assessmentTitle}
                onChange={(e) => setAssessmentTitle(e.target.value)}
                placeholder="e.g., Quiz 2: Stacks, Queues & Trees"
              />
            </div>

            <div className="field">
              <label>Subject</label>
              <select
                value={assessmentSubject}
                onChange={(e) => setAssessmentSubject(e.target.value)}
              >
                {subjects.length ? (
                  subjects.map((subject: any) => (
                    <option key={subject.id} value={String(subject.id)}>
                      {subject.code
                        ? `${subject.code} — ${subject.name}`
                        : subject.name}
                    </option>
                  ))
                ) : (
                  <option value="">No subjects available</option>
                )}
              </select>
            </div>

            <div className="field">
              <label>Type</label>
              <select
                value={assessmentType}
                onChange={(e) =>
                  setAssessmentType(
                    e.target.value as "quiz" | "exam" | "activity"
                  )
                }
              >
                <option value="quiz">Quiz</option>
                <option value="exam">Exam</option>
                <option value="activity">Activity</option>
              </select>
            </div>

            <div className="field">
              <label>Total Points</label>
              <input
                type="number"
                min={1}
                value={assessmentPoints}
                onChange={(e) =>
                  setAssessmentPoints(Math.max(1, Number(e.target.value) || 1))
                }
              />
            </div>
          </div>

          <div className="field">
            <label>Description & Instructions</label>
            <input
              value={assessmentDescription}
              onChange={(e) => setAssessmentDescription(e.target.value)}
              placeholder="Topics covered, rules, or instructions"
            />
          </div>

          <div className="student-heading-row">
            <button
              type="button"
              className="btn secondary"
              onClick={() => setShowAssessmentForm(false)}
            >
              Cancel
            </button>

            <button
              type="button"
              className="btn primary"
              onClick={() => void addAssessment()}
              disabled={savingAssessment}
            >
              <Save size={16} />{" "}
              {savingAssessment ? "Saving Draft..." : "Save as Draft"}
            </button>
          </div>
        </div>
      )}

      <ProfessorContentBuilder
        subjects={subjects}
        assessments={assessments}
        selectedAssessmentId={selectedTargetAssessmentId || null}
        onSelectAssessment={(id) => setSelectedTargetAssessmentId(id)}
        syncDB={syncDB}
        refreshDatabase={refreshDatabase}
        showToast={showToast}
      />

      {assessments.length > 0 && (
        <div className="student-subsection">
          <h3>Assessments & Quizzes ({assessments.length})</h3>
          {assessments.map((a: any) => {
            const sub = subjects.find(
              (s: any) => Number(s.id) === Number(a.subject_id ?? a.subjectId)
            );

            const attachedQuestions = questionsList.filter((q: any) => {
              const questionAssessmentId =
                q.assessment_id ??
                q.assessmentId ??
                q.assessment ??
                q.parent_assessment_id;

              return (
                questionAssessmentId != null &&
                String(questionAssessmentId) === String(a.id)
              );
            });

            const attachedExercisesCount = exercisesList.filter((ex: any) =>
              ex.assessment_id != null || ex.assessmentId != null
                ? String(ex.assessment_id ?? ex.assessmentId) === String(a.id)
                : false
            ).length;

            const isPublished = normalizeText(a.status) === "published";
            const isPublishing = publishingAssessmentId === String(a.id);
            const isSelectedTarget =
              String(selectedTargetAssessmentId) === String(a.id);
            const isExpanded = String(expandedAssessmentId) === String(a.id);

            return (
              <div
                className="student-simple-row"
                key={a.id}
                onClick={() => setSelectedTargetAssessmentId(String(a.id))}
                style={{
                  cursor: "pointer",
                  flexDirection: "column",
                  alignItems: "stretch",
                  outline: isSelectedTarget
                    ? "2px solid currentColor"
                    : undefined,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 12,
                  }}
                >
                  <ClipboardList size={18} />
                  <div style={{ flex: 1 }}>
                    <strong>{a.title}</strong>
                    <small style={{ display: "block" }}>
                      {sub?.name || a.subject_name || "General Subject"}
                      {a.assessment_type
                        ? ` · ${String(a.assessment_type).toUpperCase()}`
                        : ""}
                      {a.total_points ? ` · ${a.total_points} pts` : ""}
                      {a.section ? ` · Section ${a.section}` : ""}
                      {a.description ? ` — ${a.description}` : ""}
                    </small>
                    <div
                      style={{
                        display: "flex",
                        gap: 8,
                        flexWrap: "wrap",
                        marginTop: 6,
                      }}
                    >
                      <span
                        className={`badge ${
                          isPublished ? "success" : "warning"
                        }`}
                      >
                        {formatStatusLabel(a.status || "draft")}
                      </span>
                      <span className="badge">
                        {attachedQuestions.length}{" "}
                        {attachedQuestions.length === 1
                          ? "Question"
                          : "Questions"}
                      </span>
                      <span className="badge">
                        {attachedExercisesCount}{" "}
                        {attachedExercisesCount === 1
                          ? "Lab Exercise"
                          : "Lab Exercises"}
                      </span>
                      {isSelectedTarget && (
                        <span className="badge success">Active Target</span>
                      )}
                    </div>
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    {!isPublished && a.id != null && (
                      <button
                        type="button"
                        className="btn primary"
                        disabled={isPublishing}
                        onClick={(e) => {
                          e.stopPropagation();
                          void publishAssessment(a);
                        }}
                      >
                        {isPublishing ? "Publishing..." : "Publish"}
                      </button>
                    )}

                    <button
                      type="button"
                      className="btn secondary"
                      onClick={(e) => {
                        e.stopPropagation();
                        setExpandedAssessmentId(isExpanded ? null : String(a.id));
                      }}
                    >
                      {isExpanded ? "Hide Questions" : "View Questions"}
                    </button>

                    {(syncDB || saveAndRefresh) && a.id != null && (
                      <button
                        type="button"
                        className="icon-btn"
                        title="Delete assessment"
                        onClick={(e) => {
                          e.stopPropagation();
                          void deleteAssessment(Number(a.id));
                        }}
                      >
                        <Trash2 size={15} />
                      </button>
                    )}
                  </div>
                </div>

                {isExpanded && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    style={{
                      marginTop: 12,
                      paddingTop: 12,
                      borderTop: "1px solid rgba(148, 163, 184, 0.25)",
                    }}
                  >
                    {attachedQuestions.length === 0 ? (
                      <p className="muted" style={{ margin: 0 }}>
                        No quiz questions attached yet. Use the Quiz & Lab Content
                        Builder above while this assessment is selected.
                      </p>
                    ) : (
                      attachedQuestions.map((q: any, qIdx: number) => {
                        const opts = parseOptionsArray(q);
                        const ansIdx = Number(q.correct_answer);
                        const correctLabel =
                          Number.isInteger(ansIdx) &&
                          ansIdx >= 0 &&
                          ansIdx < opts.length
                            ? `${String.fromCharCode(65 + ansIdx)}. ${opts[ansIdx]}`
                            : String(q.correct_answer ?? "");

                        return (
                          <div
                            key={q.id || qIdx}
                            style={{
                              padding: "8px 0",
                              borderBottom:
                                qIdx < attachedQuestions.length - 1
                                  ? "1px dashed rgba(148, 163, 184, 0.2)"
                                  : undefined,
                            }}
                          >
                            <strong>
                              Q{qIdx + 1}: {q.question}
                            </strong>
                            {opts.length > 0 && (
                              <div style={{ marginTop: 4 }}>
                                <small className="muted">
                                  {opts
                                    .map(
                                      (opt, i) =>
                                        `${String.fromCharCode(65 + i)}) ${opt}`
                                    )
                                    .join("  |  ")}
                                </small>
                              </div>
                            )}
                            {correctLabel && (
                              <small
                                className="muted"
                                style={{ display: "block" }}
                              >
                                Answer: <strong>{correctLabel}</strong>
                              </small>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <h3 style={{ marginTop: 24 }}>Assessment Results (Approved Students)</h3>

      {results.length ? (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Student</th>
                <th>Subject</th>
                <th>Score</th>
                <th>Percentage</th>
                <th>Status</th>
              </tr>
            </thead>

            <tbody>
              {results.map((result: any, index: number) => {
                const percentage = Math.round(getPercentage(result));

                return (
                  <tr key={result.id || index}>
                    <td>
                      {result.studentName ||
                        result.student_name ||
                        result.studentRoll ||
                        result.roll_number ||
                        "Student"}
                    </td>
                    <td>{result.subject || result.subject_name || "N/A"}</td>
                    <td>
                      {result.score}/{result.total}
                    </td>
                    <td>{percentage}%</td>
                    <td>
                      <span
                        className={`badge ${
                          percentage >= 75 ? "success" : "danger"
                        }`}
                      >
                        {percentage >= 75 ? "Passed" : "Needs Improvement"}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="muted">
          No assessment results for approved students in your course.
        </p>
      )}
    </section>
  );

  const renderConsultations = () => (
    <section className="panel">
      {panel(
        "Consultation Schedule",
        "Review and manage consultation requests from approved students in your course."
      )}

      <div className="grid stats">
        {metric(
          "Total Requests",
          safeConsultations.length,
          "Approved student requests",
          CalendarCheck
        )}
        {metric(
          "Pending",
          pendingConsultations.length,
          "Awaiting approval",
          Clock
        )}
        {metric(
          "Approved",
          approvedConsultations.length,
          "Confirmed requests",
          CheckCircle2
        )}
        {metric(
          "Upcoming",
          upcomingConsultations.length,
          "Future appointments",
          CalendarDays
        )}
      </div>

      {safeConsultations.length ? (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Student</th>
                <th>Topic</th>
                <th>Date</th>
                <th>Time</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>

            <tbody>
              {safeConsultations.map((item: any) => (
                <tr key={item.id}>
                  <td>
                    <strong>{item.studentName || "Student"}</strong>
                    <br />
                    <small>{item.studentRoll || ""}</small>
                  </td>

                  <td>{item.topic || "Academic Consultation"}</td>
                  <td>{formatDate(item.date)}</td>
                  <td>{item.time || "N/A"}</td>

                  <td>
                    <span
                      className={`badge ${normalizeText(
                        item.status || "pending"
                      )}`}
                    >
                      {item.status || "Pending"}
                    </span>
                  </td>

                  <td>
                    {normalizeText(item.status) === "pending" ? (
                      <div className="student-heading-row">
                        <button
                          className="icon-btn"
                          title="Approve"
                          disabled={updatingConsultId === item.id}
                          onClick={() =>
                            updateConsultation(item.id, "approved")
                          }
                        >
                          <Check size={17} />
                        </button>

                        <button
                          className="icon-btn"
                          title="Reject"
                          disabled={updatingConsultId === item.id}
                          onClick={() =>
                            updateConsultation(item.id, "rejected")
                          }
                        >
                          <XCircle size={17} />
                        </button>
                      </div>
                    ) : (
                      <span className="muted">Updated</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        emptyState(
          CalendarCheck,
          "No consultation requests",
          "Consultation requests from approved students in your course will appear here."
        )
      )}
    </section>
  );

  const renderAnnouncements = () => (
    <section className="panel">
      <div className="student-heading-row">
        {panel(
          "Announcements",
          "Publish important academic information to students in your course."
        )}

        <button
          className="btn primary"
          onClick={() => setShowAnnouncementForm(!showAnnouncementForm)}
        >
          <Plus size={16} /> New Announcement
        </button>
      </div>

      {showAnnouncementForm && (
        <div className="student-task-form">
          <h3>Create Announcement</h3>

          <div className="field">
            <label>Announcement Title</label>
            <input
              value={announcementTitle}
              onChange={(e) => setAnnouncementTitle(e.target.value)}
              placeholder="Enter announcement title"
            />
          </div>

          <div className="field">
            <label>Message</label>
            <textarea
              value={announcementMessage}
              onChange={(e) => setAnnouncementMessage(e.target.value)}
              placeholder="Write your announcement..."
              rows={5}
            />
          </div>

          <div className="student-heading-row">
            <button
              className="btn secondary"
              onClick={() => setShowAnnouncementForm(false)}
            >
              Cancel
            </button>

            <button
              className="btn primary"
              onClick={addAnnouncement}
              disabled={savingAnnouncement}
            >
              <Megaphone size={16} />{" "}
              {savingAnnouncement ? "Publishing..." : "Publish"}
            </button>
          </div>
        </div>
      )}

      {myAnnouncements.length ? (
        myAnnouncements.map((item: any) => (
          <article className="overview-announcement" key={item.id}>
            <div className="overview-announcement-icon">
              <Megaphone size={20} />
            </div>

            <div style={{ flex: 1 }}>
              <strong>{item.title}</strong>
              <p>{item.message}</p>
              <small>{formatDate(item.date)}</small>
            </div>

            <button
              className="icon-btn"
              title="Delete announcement"
              onClick={() => deleteAnnouncement(item.id)}
            >
              <Trash2 size={16} />
            </button>
          </article>
        ))
      ) : (
        emptyState(
          Megaphone,
          "No announcements yet",
          "Create your first announcement."
        )
      )}
    </section>
  );

  const renderReports = () => {
    const gradeDistribution = [
      {
        label: "Excellent (90–100%)",
        count: results.filter((r: any) => getPercentage(r) >= 90).length,
      },
      {
        label: "Good (80–89%)",
        count: results.filter(
          (r: any) => getPercentage(r) >= 80 && getPercentage(r) < 90
        ).length,
      },
      {
        label: "Passing (75–79%)",
        count: results.filter(
          (r: any) => getPercentage(r) >= 75 && getPercentage(r) < 80
        ).length,
      },
      {
        label: "Below Passing",
        count: failingResults.length,
      },
    ];

    return (
      <>
        <div className="grid stats">
          {metric(
            "Class Average",
            `${averageGrade}%`,
            "Approved student performance",
            BarChart3
          )}
          {metric(
            "Passing Rate",
            `${passRate}%`,
            "Passing assessment records",
            TrendingUp
          )}
          {metric(
            "Passing Results",
            passingResults.length,
            "Assessment records",
            CheckCircle2
          )}
          {metric(
            "Needs Improvement",
            failingResults.length,
            "Below 75%",
            AlertCircle
          )}
        </div>

        <section className="panel">
          <div className="student-heading-row">
            {panel(
              "Academic Reports",
              "Review approved student class performance and grade distribution."
            )}

            <button className="btn secondary" onClick={exportResults}>
              <Download size={16} /> Export Report
            </button>
          </div>

          <h3>Grade Distribution</h3>

          {gradeDistribution.map((item) => {
            const percentage = results.length
              ? (item.count / results.length) * 100
              : 0;

            return (
              <div className="student-subject-progress" key={item.label}>
                <div className="student-heading-row">
                  <span>{item.label}</span>
                  <strong>{item.count}</strong>
                </div>

                <div className="progress-track">
                  <div
                    className="progress-fill"
                    style={{ width: `${percentage}%` }}
                  />
                </div>
              </div>
            );
          })}
        </section>
      </>
    );
  };

  const renderCalendar = () => {
    const upcomingEvents = events
      .filter((event: any) => {
        const date = String(
          event.date || event.event_date || ""
        ).split("T")[0];
        return date && date >= today;
      })
      .sort((a: any, b: any) =>
        String(a.date || a.event_date).localeCompare(
          String(b.date || b.event_date)
        )
      );

    return (
      <section className="panel">
        {panel(
          "Academic Calendar",
          "View upcoming academic events and schedules."
        )}

        {upcomingEvents.length ? (
          upcomingEvents.map((event: any, index: number) => (
            <div className="student-simple-row" key={event.id || index}>
              <div className="overview-activity-icon">
                <CalendarDays size={20} />
              </div>

              <div>
                <strong>
                  {event.title || event.name || "Academic Event"}
                </strong>
                <small>
                  {formatDate(event.date || event.event_date)}
                  {event.description ? ` · ${event.description}` : ""}
                </small>
              </div>

              <span className="badge">Upcoming</span>
            </div>
          ))
        ) : (
          emptyState(
            CalendarDays,
            "No upcoming events",
            "Academic events will appear here."
          )
        )}
      </section>
    );
  };

  const renderNotifications = () => (
    <section className="panel">
      <div className="student-heading-row">
        {panel(
          "Notifications",
          "Stay updated with important faculty activities."
        )}

        {markAllNotificationsRead && unreadNotifications.length > 0 && (
          <button className="btn secondary" onClick={markAllNotificationsRead}>
            <CheckCheck size={16} /> Mark All Read
          </button>
        )}
      </div>

      {myNotifications.length ? (
        myNotifications.map((notification: any, index: number) => {
          const isRead = Boolean(
            notification.read_at || notification.read || notification.is_read
          );

          return (
            <div className="student-simple-row" key={notification.id || index}>
              <div className="overview-activity-icon">
                <Bell size={19} />
              </div>

              <div style={{ flex: 1 }}>
                <strong>
                  {notification.title || notification.message || "Notification"}
                </strong>

                {notification.message && notification.title && (
                  <p style={{ margin: "2px 0" }}>{notification.message}</p>
                )}

                <small>
                  {formatDate(notification.date || notification.created_at)}
                </small>
              </div>

              <span className={`badge ${isRead ? "success" : "warning"}`}>
                {isRead ? "Read" : "Unread"}
              </span>
            </div>
          );
        })
      ) : (
        emptyState(
          Bell,
          "You're all caught up",
          "New faculty notifications will appear here."
        )
      )}
    </section>
  );

  switch (activePage) {
    case "overview":
      return renderOverview();
    case "profile":
      return renderProfile();
    case "students":
      return renderStudents();
    case "subjects":
      return renderSubjects();
    case "assessments":
    case "assessment":
      return renderAssessments();
    case "consultations":
      return renderConsultations();
    case "announcements":
      return renderAnnouncements();
    case "reports":
      return renderReports();
    case "calendar":
      return renderCalendar();
    case "notifications":
      return renderNotifications();
    default:
      return renderOverview();
  }
};

export default ProfessorDashboard;
import React, { useEffect, useMemo, useState } from "react";
import {
  Award, BookOpen, Calendar, CheckCircle2, Clock, Code2, Download,
  ExternalLink, FileText, HelpCircle, Loader2, Megaphone, Play, Plus,
  Send, Sparkles, Trash2, UserCheck, UserRound, GraduationCap,
  ClipboardList, Bell, BarChart3, X, RefreshCw,
} from "lucide-react";

interface StudentDashboardProps {
  user?: any;
  currentUser: any;
  token?: string | null;
  darkMode: boolean;
  activePage: string;
  setActivePage: (page: string) => void;
  dbData: {
    subjects?: any[]; materials?: any[]; questions?: any[]; results?: any[];
    events?: any[]; announcements?: any[]; exercises?: any[]; submissions?: any[];
    users?: any[]; consultations?: any[]; assessments?: any[];
    notifications?: any[]; plannerTasks?: any[];
  };
  downloadCSV: (filename: string, data: any[]) => void;
  showToast: (message: string, type?: string) => void;
  refreshDatabase: () => Promise<any>;
  syncDB: (data: any) => Promise<any>;
  apiRequest: (url: string, options?: any) => Promise<any>;
  myResults: any[];
  myAvg: number;
  getRank: (average: number) => string;
  plannerTasks: any[];
  setPlannerTasks: (tasks: any[]) => void;
  consultations: any[];
  setConsultations: (consultations: any[]) => void;
  quizState: any;
  setQuizState: (state: any) => void;
  startQuiz: (subjectId?: any) => void;
  handleQuizAnswer: (answer: any) => void;
  nextQuizQuestion: () => void;
  selectedExercise: any;
  setSelectedExercise: (exercise: any) => void;
  labCode: string;
  setLabCode: (code: string) => void;
  labOutput: string;
  setLabOutput: (output: string) => void;
  isRunning: boolean;
  runStatus: string;
  runPythonCode: () => Promise<any>;
  selectedSubjectId: string;
  setSelectedSubjectId: (id: string) => void;
}

const StudentDashboard: React.FC<StudentDashboardProps> = ({
  currentUser, darkMode, activePage, setActivePage, dbData, downloadCSV,
  showToast, refreshDatabase, syncDB, apiRequest, myResults, myAvg, getRank,
  plannerTasks, setPlannerTasks, consultations, quizState, setQuizState,
  startQuiz, handleQuizAnswer, nextQuizQuestion, selectedExercise,
  setSelectedExercise, labCode, setLabCode, labOutput, setLabOutput,
  isRunning, runStatus, runPythonCode, selectedSubjectId, setSelectedSubjectId,
}) => {
  const subjects = Array.isArray(dbData?.subjects) ? dbData.subjects : [];
  const materials = Array.isArray(dbData?.materials) ? dbData.materials : [];
  const allQuestions = Array.isArray(dbData?.questions) ? dbData.questions : [];
  const results = Array.isArray(myResults) ? myResults : [];
  const announcements = Array.isArray(dbData?.announcements) ? dbData.announcements : [];
  const exercises = Array.isArray(dbData?.exercises) ? dbData.exercises : [];
  const assessments = Array.isArray(dbData?.assessments) ? dbData.assessments : [];
  const tasks = Array.isArray(plannerTasks) ? plannerTasks : [];
  const consultationList = Array.isArray(consultations) ? consultations : [];
  const notifications = Array.isArray(dbData?.notifications) ? dbData.notifications : [];
  const databaseUsers = Array.isArray(dbData?.users) ? dbData.users : [];
  const rawUser = currentUser || {};

  const matchedDbUser = useMemo(() => databaseUsers.find((u: any) =>
    (rawUser.id != null && u?.id != null && Number(u.id) === Number(rawUser.id)) ||
    (rawUser.student_id && u?.student_id && String(u.student_id).toLowerCase() === String(rawUser.student_id).toLowerCase()) ||
    (rawUser.email && u?.email && String(u.email).toLowerCase() === String(rawUser.email).toLowerCase())
  ) || {}, [databaseUsers, rawUser.id, rawUser.student_id, rawUser.email]);

  const user = useMemo(() => {
    const merged: Record<string, any> = { ...matchedDbUser };
    Object.entries(rawUser).forEach(([key, value]) => {
      if (value != null && !(typeof value === "string" && !value.trim())) merged[key] = value;
    });
    return merged;
  }, [matchedDbUser, rawUser]);

  const [plannerTitle, setPlannerTitle] = useState("");
  const [plannerDate, setPlannerDate] = useState("");
  const [plannerDescription, setPlannerDescription] = useState("");
  const [savingTask, setSavingTask] = useState(false);
  const [consultationProfessors, setConsultationProfessors] = useState<any[]>([]);
  const [selectedProfId, setSelectedProfId] = useState("");
  const [consultationDate, setConsultationDate] = useState("");
  const [consultationTime, setConsultationTime] = useState("");
  const [consultationTopic, setConsultationTopic] = useState("");
  const [consultationNotes, setConsultationNotes] = useState("");
  const [submittingConsultation, setSubmittingConsultation] = useState(false);
  const [materialSearch, setMaterialSearch] = useState("");
  const [assessmentSubjectFilter, setAssessmentSubjectFilter] = useState("");
  const [submittingLab, setSubmittingLab] = useState(false);

  const [activeAssessment, setActiveAssessment] = useState<any>(null);
  const [assessmentQuestions, setAssessmentQuestions] = useState<any[]>([]);
  const [questionIndex, setQuestionIndex] = useState(0);
  const [answersByQuestion, setAnswersByQuestion] = useState<Record<string, any>>({});
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const [loadingQuestions, setLoadingQuestions] = useState(false);
  const [submittingAssessment, setSubmittingAssessment] = useState(false);
  const [lastSubmissionSummary, setLastSubmissionSummary] = useState<{
    title: string; score: number; total: number; percentage: number;
  } | null>(null);

  const palette = {
    primary: "#1f3a6b", primaryDark: "#142850", gold: "#c9a227",
    background: darkMode ? "#101827" : "#f4f6fa",
    card: darkMode ? "#1b2638" : "#fff",
    subtleBg: darkMode ? "#263449" : "#f5f7fb",
    textPrimary: darkMode ? "#f1f5f9" : "#1e293b",
    textMuted: darkMode ? "#a8b5c8" : "#64748b",
    cardBorder: darkMode ? "#34445c" : "#e2e8f0",
    success: "#16a34a", danger: "#dc2626", warning: "#d97706",
  };
  const cardStyle: React.CSSProperties = {
    background: palette.card, border: `1px solid ${palette.cardBorder}`,
    borderRadius: 14, padding: 20, color: palette.textPrimary, minWidth: 0,
  };
  const inputStyle: React.CSSProperties = {
    width: "100%", boxSizing: "border-box", padding: "11px 13px",
    borderRadius: 9, border: `1px solid ${palette.cardBorder}`,
    background: palette.subtleBg, color: palette.textPrimary, outline: "none", fontSize: 13,
  };
  const primaryButton: React.CSSProperties = {
    background: palette.primary, color: "#fff", border: 0, borderRadius: 9,
    padding: "11px 16px", fontSize: 13, fontWeight: 700, cursor: "pointer",
    display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8,
  };
  const secondaryButton: React.CSSProperties = {
    background: palette.subtleBg, color: palette.textPrimary,
    border: `1px solid ${palette.cardBorder}`, borderRadius: 9,
    padding: "10px 14px", fontSize: 13, fontWeight: 600, cursor: "pointer",
    display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 7,
  };
  const sectionTitle: React.CSSProperties = { fontSize: 18, fontWeight: 800, margin: "0 0 5px", color: palette.textPrimary };
  const mutedText: React.CSSProperties = { fontSize: 12, color: palette.textMuted, margin: 0 };

  const pick = (...values: any[]): string => {
    for (const value of values) {
      if (typeof value === "string" && value.trim()) return value.trim();
      if (typeof value === "number" && Number.isFinite(value)) return String(value);
    }
    return "Not provided";
  };
  const profile = user?.profile || user?.student || {};
  const studentName = pick(user.name, user.full_name, profile.name, profile.full_name, "Student");
  const studentId = pick(user.student_id, user.roll_number, user.roll, user.student_number, profile.student_id, profile.student_number);
  const studentCourse = pick(user.course_name, user.courseName, user.course, user.course_code, user.courseCode, user.program, profile.course_name, profile.course, profile.course_code);
  const studentYear = pick(user.year_level, user.yearLevel, user.year, profile.year_level, profile.year);
  const studentSection = pick(user.section, user.section_name, user.sectionName, profile.section, profile.section_name);
  const studentDetails = [
    { label: "Student ID", value: studentId, icon: GraduationCap },
    { label: "Course", value: studentCourse, icon: BookOpen },
    { label: "Year Level", value: studentYear, icon: Award },
    { label: "Section", value: studentSection, icon: UserCheck },
  ];

  useEffect(() => {
    let mounted = true;
    const loadProfessors = async () => {
      try {
        if (!user.id) return;
        const response = await apiRequest(`/api/student/${user.id}/professors`);
        const data = Array.isArray(response) ? response : response?.professors || response?.data || [];
        if (mounted && Array.isArray(data)) {
          setConsultationProfessors(data.filter((p: any, i: number, a: any[]) =>
            i === a.findIndex((x) => Number(x.id) === Number(p.id))
          ));
        }
      } catch {
        if (mounted) setConsultationProfessors(databaseUsers.filter((u: any) =>
          ["professor", "faculty"].includes(String(u.role || "").toLowerCase())
        ));
      }
    };
    void loadProfessors();
    return () => { mounted = false; };
  }, [user.id, apiRequest, databaseUsers]);

  const filteredMaterials = useMemo(() => materials.filter((m: any) => {
    const matchesSubject = !selectedSubjectId || String(m.subject_id) === String(selectedSubjectId);
    const term = materialSearch.trim().toLowerCase();
    return matchesSubject && (!term ||
      [m.title, m.subject_name, m.description].some((v) => String(v || "").toLowerCase().includes(term)));
  }), [materials, selectedSubjectId, materialSearch]);

  const isPublishedAssessment = (item: any) =>
    !!item && item.is_published !== 0 && item.is_published !== false &&
    !["draft", "archived"].includes(String(item.status || "").trim().toLowerCase());

  const getAssessmentSubjectLabel = (item: any) => {
    if (item?.subject_name || item?.subject) return item.subject_name || item.subject;
    const id = item?.subject_id ?? item?.subjectId;
    const found = subjects.find((s: any) => Number(s.id) === Number(id));
    return found ? found.subject_name || found.name || found.code || "Subject" : "Subject";
  };
  const visibleAssessments = useMemo(() => assessments.filter((item: any) => {
    if (!isPublishedAssessment(item)) return false;
    if (!assessmentSubjectFilter) return true;
    const sub = subjects.find((s: any) => String(s.id) === String(assessmentSubjectFilter));
    return String(item.subject_id ?? item.subjectId ?? "") === String(assessmentSubjectFilter) ||
      (sub && getAssessmentSubjectLabel(item).toLowerCase() === String(sub.subject_name || sub.name || "").toLowerCase());
  }), [assessments, assessmentSubjectFilter, subjects]);

  const attachedExercises = useMemo(() => !activeAssessment?.id ? [] : exercises.filter((e: any) =>
    String(e.assessment_id ?? e.assessmentId ?? "") === String(activeAssessment.id)
  ), [exercises, activeAssessment]);

  const closeAssessmentRunner = () => {
    setActiveAssessment(null); setAssessmentQuestions([]); setQuestionIndex(0);
    setAnswersByQuestion({}); setSecondsLeft(null);
  };
  const openExerciseInLab = (exercise: any) => {
    setSelectedExercise(exercise);
    setLabCode(exercise.starter_code || exercise.starter || exercise.initial_code || "# Write your Python code here\n");
    setLabOutput(""); closeAssessmentRunner(); setActivePage("lab");
  };
  const getQuestionKey = (q: any, i: number) => String(q?.id ?? q?.question_id ?? `q_${i}`);
  const getOptionLabel = (option: any, i: number) => typeof option === "string"
    ? option : option?.text || option?.option || option?.label || option?.value || `Option ${i + 1}`;
  const getQuestionOptions = (q: any): any[] => {
    if (Array.isArray(q?.options)) return q.options;
    if (Array.isArray(q?.choices)) return q.choices;
    if (typeof q?.options_json === "string" && q.options_json.trim()) {
      try { const parsed = JSON.parse(q.options_json); return Array.isArray(parsed) ? parsed : []; }
      catch { return []; }
    }
    return [];
  };
  const isAssessmentCompleted = (assessment: any) => results.some((r: any) =>
    (assessment?.id != null && String(r.assessment_id ?? "") === String(assessment.id)) ||
    ((assessment?.title || assessment?.assessment_name) &&
      (r.assessment_title === (assessment.title || assessment.assessment_name) || r.title === (assessment.title || assessment.assessment_name)))
  );

  const openAssessmentRunner = async (assessment: any) => {
    const title = assessment?.title || assessment?.assessment_name || "Assessment";
    if (!assessment?.id) {
      showToast("Invalid assessment. Please refresh and try again.", "error");
      return;
    }
    setLastSubmissionSummary(null); setActiveAssessment(assessment);
    setAssessmentQuestions([]); setQuestionIndex(0); setAnswersByQuestion({});
    setLoadingQuestions(true);
    const minutes = Number(assessment.time_limit ?? assessment.duration_minutes ?? assessment.duration ?? 0) || 0;
    setSecondsLeft(minutes > 0 ? minutes * 60 : null);
    try {
      const response = await apiRequest(`/api/assessments/${Number(assessment.id)}/questions`);
      const questions = Array.isArray(response) ? response :
        Array.isArray(response?.questions) ? response.questions :
        Array.isArray(response?.data) ? response.data : [];
      setAssessmentQuestions(questions);
      const linkedLabs = exercises.filter((e: any) =>
        String(e.assessment_id ?? e.assessmentId ?? "") === String(assessment.id)
      );
      if (!questions.length && !linkedLabs.length) showToast(`No questions or lab exercises found for "${title}".`, "error");
    } catch (error: any) {
      setAssessmentQuestions([]);
      showToast(error?.message || "Unable to load assessment questions.", "error");
    } finally { setLoadingQuestions(false); }
  };

  const selectQuestionAnswer = (key: string, value: any) =>
    setAnswersByQuestion((prev) => ({ ...prev, [key]: value }));

  const submitAssessment = async (autoSubmitted = false) => {
    if (!activeAssessment || submittingAssessment) return;
    try {
      setSubmittingAssessment(true);
      const answers = assessmentQuestions.map((q: any, index: number) => ({
        question_id: Number(q.id ?? q.question_id),
        answer: String(answersByQuestion[getQuestionKey(q, index)] ?? "").trim(),
      }));
      const response = await apiRequest(`/api/assessments/${Number(activeAssessment.id)}/submit`, {
        method: "POST", body: { answers, auto_submitted: autoSubmitted },
      });
      if (response?.success === false) throw new Error(response.message || "Assessment submission failed.");
      const result = response?.result ?? response?.submission ?? response;
      const score = Number(result?.score ?? 0);
      const total = Number(result?.total ?? result?.total_score ?? 0);
      const percentage = Number(result?.percentage ?? (total > 0 ? score / total * 100 : 0));
      const title = activeAssessment.title || activeAssessment.assessment_name || "Assessment";
      setLastSubmissionSummary({ title, score, total, percentage: Number(percentage.toFixed(1)) });
      closeAssessmentRunner();
      await refreshDatabase();
      showToast(autoSubmitted ? "Time expired. Your assessment was submitted." : "Assessment submitted successfully.", "success");
    } catch (error: any) {
      showToast(error?.message || "Unable to submit assessment.", "error");
    } finally { setSubmittingAssessment(false); }
  };

  useEffect(() => {
    if (!activeAssessment || secondsLeft === null || submittingAssessment) return;
    if (secondsLeft <= 0) { void submitAssessment(true); return; }
    const timer = window.setInterval(() => setSecondsLeft((prev) => prev !== null && prev > 0 ? prev - 1 : 0), 1000);
    return () => window.clearInterval(timer);
  }, [activeAssessment, secondsLeft, submittingAssessment]);

  const formatTimer = (seconds: number) =>
    `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;

  const addPlannerTask = async () => {
    if (!plannerTitle.trim() || !plannerDate) {
      showToast(!plannerTitle.trim() ? "Please enter a task title." : "Please select a due date.", "error");
      return;
    }
    try {
      setSavingTask(true);
      await syncDB({ action: "add_planner_task", payload: {
        student_id: user.id, title: plannerTitle.trim(), description: plannerDescription.trim(),
        due_date: plannerDate, status: "PENDING",
      }});
      setPlannerTitle(""); setPlannerDate(""); setPlannerDescription("");
      await refreshDatabase(); showToast("Study task added successfully.", "success");
    } catch (e: any) { showToast(e?.message || "Unable to add study task.", "error"); }
    finally { setSavingTask(false); }
  };
  const togglePlannerTask = async (task: any) => {
    const status = String(task.status || "").toUpperCase() === "COMPLETED" ? "PENDING" : "COMPLETED";
    try {
      await syncDB({ action: "update_planner_task", payload: { id: task.id, status } });
      setPlannerTasks(tasks.map((t: any) => t.id === task.id ? { ...t, status } : t));
      await refreshDatabase(); showToast("Study task updated.", "success");
    } catch (e: any) { showToast(e?.message || "Unable to update task.", "error"); }
  };
  const deletePlannerTask = async (id: number) => {
    try {
      await syncDB({ action: "delete_planner_task", payload: { id } });
      setPlannerTasks(tasks.filter((t: any) => t.id !== id));
      await refreshDatabase(); showToast("Study task deleted.", "success");
    } catch (e: any) { showToast(e?.message || "Unable to delete task.", "error"); }
  };
  const submitConsultation = async () => {
    if (!consultationTopic.trim() || !consultationDate || !consultationTime) {
      showToast("Enter a topic and select a date and time.", "error"); return;
    }
    try {
      setSubmittingConsultation(true);
      await apiRequest("/api/consultations", { method: "POST", body: {
        student_id: user.id, professor_id: selectedProfId || null, topic: consultationTopic.trim(),
        notes: consultationNotes.trim(), consultation_date: consultationDate,
        consultation_time: consultationTime, status: "PENDING",
      }});
      setConsultationTopic(""); setConsultationNotes(""); setSelectedProfId("");
      setConsultationDate(""); setConsultationTime("");
      await refreshDatabase(); showToast("Consultation request submitted successfully.", "success");
    } catch (e: any) { showToast(e?.message || "Unable to submit consultation.", "error"); }
    finally { setSubmittingConsultation(false); }
  };
  const submitLabExercise = async () => {
    if (!selectedExercise) { showToast("Please select an exercise first.", "error"); return; }
    if (!labCode.trim()) { showToast("Please write your Python code.", "error"); return; }
    try {
      setSubmittingLab(true);
      await apiRequest("/api/submissions", { method: "POST", body: {
        student_id: user.id, exercise_id: selectedExercise.id,
        assessment_id: selectedExercise.assessment_id ?? selectedExercise.assessmentId ?? null,
        exercise_title: selectedExercise.title, subject_id: selectedExercise.subject_id,
        code: labCode, output: labOutput, status: "SUBMITTED",
      }});
      await refreshDatabase(); showToast("Python exercise submitted.", "success");
    } catch (e: any) { showToast(e?.message || "Unable to submit exercise.", "error"); }
    finally { setSubmittingLab(false); }
  };
  const exportGrades = () => {
    if (!results.length) { showToast("No grades available to export.", "error"); return; }
    downloadCSV("student-academic-results.csv", results.map((r: any) => ({
      Subject: r.subject_name || r.subject || "", Assessment: r.assessment_title || r.title || "",
      Score: r.score ?? "", Total: r.total ?? r.total_score ?? "",
      Percentage: r.percentage ?? "", Date: r.created_at || r.date || "",
    })));
  };

  const average = Number(myAvg) || 0;
  const rankLabel = typeof getRank === "function" ? getRank(average) : "Student";
  const pendingTasks = tasks.filter((t: any) => String(t.status || "PENDING").toUpperCase() !== "COMPLETED").length;
  const completedTasks = tasks.length - pendingTasks;
  const pendingConsultations = consultationList.filter((c: any) => String(c.status || "").toUpperCase() === "PENDING").length;
  const isAssessmentPage = activePage === "assessment" || activePage === "assessments";

  const PageHeader = ({ title, description, icon: Icon }: { title: string; description: string; icon: any }) => (
    <div style={{ display: "flex", alignItems: "center", gap: 13, marginBottom: 20 }}>
      <div style={{ width: 46, height: 46, borderRadius: 12, background: palette.primary, color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
        <Icon size={22} />
      </div>
      <div><h2 style={sectionTitle}>{title}</h2><p style={mutedText}>{description}</p></div>
    </div>
  );
  const EmptyState = ({ icon: Icon, title, description }: { icon: any; title: string; description: string }) => (
    <div style={{ textAlign: "center", padding: 35, color: palette.textMuted }}>
      <Icon size={36} style={{ marginBottom: 12, opacity: .65 }} />
      <h3 style={{ color: palette.textPrimary, fontSize: 15, margin: "0 0 6px" }}>{title}</h3>
      <p style={mutedText}>{description}</p>
    </div>
  );
  const StatCard = ({ title, value, subtitle, icon: Icon }: { title: string; value: string | number; subtitle: string; icon: any }) => (
    <div style={cardStyle}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
        <div><p style={mutedText}>{title}</p><h2 style={{ fontSize: 27, fontWeight: 800, margin: "9px 0 5px" }}>{value}</h2><p style={mutedText}>{subtitle}</p></div>
        <div style={{ width: 45, height: 45, borderRadius: 12, background: darkMode ? "#34445c" : "#edf2fa", color: palette.gold, display: "flex", alignItems: "center", justifyContent: "center" }}><Icon size={23} /></div>
      </div>
    </div>
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20, width: "100%", minWidth: 0, color: palette.textPrimary }}>
      <div style={{ background: "linear-gradient(120deg,#1f3a6b 0%,#142850 100%)", color: "#fff", borderRadius: 16, padding: "25px 24px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 20, flexWrap: "wrap" }}>
        <div>
          <div style={{ color: "#e5c65c", fontSize: 11, fontWeight: 800, letterSpacing: 1.3, marginBottom: 8 }}>MPC EDUTRACK STUDENT PORTAL</div>
          <h2 style={{ margin: "0 0 7px", fontSize: 24, fontWeight: 800 }}>Welcome, {studentName}!</h2>
          <p style={{ margin: 0, color: "#dbe5f5", fontSize: 13 }}>Manage your academic activities and track your progress.</p>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 13, fontSize: 12, color: "#e5e7eb" }}>
            <span><GraduationCap size={14} style={{ display: "inline", verticalAlign: "middle" }} /> {studentCourse}</span>
            <span>{studentYear} · {studentSection}</span>
          </div>
        </div>
        <div style={{ display: "flex", gap: 9, flexWrap: "wrap" }}>
          <button style={{ ...secondaryButton, background: "#fff", color: palette.primary, border: 0 }} onClick={() => setActivePage("assessment")}><HelpCircle size={15} />Take Quiz</button>
          <button style={{ ...secondaryButton, background: palette.gold, color: palette.primaryDark, border: 0 }} onClick={() => setActivePage("lab")}><Code2 size={15} />Python Lab</button>
        </div>
      </div>

      {activePage === "overview" && <>
        <div>
          <PageHeader title="Student Dashboard" description="Your academic overview and learning activities." icon={BarChart3} />
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(190px,1fr))", gap: 15 }}>
            <StatCard title="Academic Average" value={`${average.toFixed(1)}%`} subtitle="Your current performance" icon={Award} />
            <StatCard title="Academic Rank" value={rankLabel} subtitle="Based on your average" icon={Sparkles} />
            <StatCard title="Pending Tasks" value={pendingTasks} subtitle="Tasks to complete" icon={Calendar} />
            <StatCard title="Learning Materials" value={materials.length} subtitle="Available resources" icon={BookOpen} />
          </div>
        </div>
        <div style={cardStyle}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 17 }}>
            <div><h3 style={sectionTitle}>Recent Academic Results</h3><p style={mutedText}>Review your latest assessment results.</p></div>
            <button style={secondaryButton} onClick={exportGrades}><Download size={15} />Export CSV</button>
          </div>
          {!results.length ? <EmptyState icon={FileText} title="No academic results yet" description="Your assessment results will appear here." /> :
            <div style={{ overflowX: "auto" }}><table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, minWidth: 480 }}>
              <thead><tr style={{ background: palette.subtleBg, textAlign: "left" }}>{["Subject","Assessment","Score","Percentage"].map((h) => <th key={h} style={{ padding: 12, color: palette.textMuted }}>{h}</th>)}</tr></thead>
              <tbody>{results.slice(0,5).map((r: any,i: number) => <tr key={r.id || i} style={{ borderBottom: `1px solid ${palette.cardBorder}` }}>
                <td style={{ padding: 12 }}>{r.subject_name || r.subject || "—"}</td><td style={{ padding: 12 }}>{r.assessment_title || r.title || "Assessment"}</td>
                <td style={{ padding: 12 }}>{r.score ?? "—"} / {r.total ?? r.total_score ?? "—"}</td><td style={{ padding: 12, fontWeight: 700 }}>{r.percentage != null ? `${r.percentage}%` : "—"}</td>
              </tr>)}</tbody>
            </table></div>}
        </div>
        <div style={cardStyle}><h3 style={sectionTitle}>Latest Announcements</h3><p style={{ ...mutedText, marginBottom: 15 }}>Updates and important notices.</p>
          {!announcements.length ? <EmptyState icon={Megaphone} title="No announcements" description="New announcements will appear here." /> :
            <div style={{ display: "grid", gap: 12 }}>{announcements.slice(0,4).map((a: any,i: number) => <div key={a.id || i} style={{ padding: 14, borderRadius: 10, background: palette.subtleBg, border: `1px solid ${palette.cardBorder}` }}>
              <h4 style={{ margin: "0 0 7px", fontSize: 14 }}>{a.title || "Announcement"}</h4><p style={{ color: palette.textMuted, fontSize: 12, margin: 0, lineHeight: 1.6 }}>{a.message || a.content || a.description}</p>
            </div>)}</div>}
        </div>
      </>}

      {activePage === "profile" && <>
        <PageHeader title="My Student Profile" description="View your registered student and academic information." icon={UserRound} />
        <div style={{ ...cardStyle, background: "linear-gradient(135deg,#1f3a6b,#142850)", color: "#fff", border: 0, display: "flex", alignItems: "center", gap: 18, flexWrap: "wrap" }}>
          <div style={{ width: 75, height: 75, borderRadius: "50%", background: "#fff", color: palette.primary, border: `3px solid ${palette.gold}`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 30, fontWeight: 800 }}>{String(studentName).charAt(0).toUpperCase()}</div>
          <div style={{ flex: 1 }}><h2 style={{ fontSize: 22, fontWeight: 800, margin: "0 0 7px" }}>{studentName}</h2><p style={{ margin: 0, fontSize: 13, color: "#dbe5f5" }}>MPC EduTrack Student Profile</p></div>
          <span style={{ background: palette.gold, color: palette.primaryDark, borderRadius: 20, padding: "7px 14px", fontSize: 11, fontWeight: 800 }}>STUDENT</span>
        </div>
        <div style={cardStyle}><div style={{ display: "flex", alignItems: "center", gap: 11, marginBottom: 20 }}><GraduationCap color={palette.gold} size={25} /><div><h3 style={sectionTitle}>Academic Information</h3><p style={mutedText}>Your current enrollment information.</p></div></div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(190px,1fr))", gap: 15 }}>{studentDetails.map((item) => { const Icon = item.icon; return <div key={item.label} style={{ padding: 17, borderRadius: 11, background: palette.subtleBg, border: `1px solid ${palette.cardBorder}` }}>
            <div style={{ display: "flex", alignItems: "center", gap: 9, marginBottom: 12 }}><Icon size={19} color={palette.gold} /><span style={{ color: palette.textMuted, fontSize: 12, fontWeight: 700 }}>{item.label}</span></div>
            <div style={{ fontSize: 15, fontWeight: 800, overflowWrap: "anywhere" }}>{item.value}</div>
          </div>; })}</div>
        </div>
        <div style={{ padding: 14, borderRadius: 10, background: palette.subtleBg, border: `1px solid ${palette.cardBorder}`, color: palette.textMuted, fontSize: 12, lineHeight: 1.6 }}><strong style={{ color: palette.textPrimary }}>Profile Information</strong><p style={{ margin: "6px 0 0" }}>This page displays your student ID, course, year level, and section. Account credentials are not displayed.</p></div>
      </>}

      {(activePage === "subjects" || activePage === "materials") && <>
        <PageHeader title="My Subjects & Learning Materials" description="Access your enrolled subjects and learning resources." icon={BookOpen} />
        <div style={cardStyle}><div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", gap: 12 }}>
          <select style={inputStyle} value={selectedSubjectId || ""} onChange={(e) => setSelectedSubjectId(e.target.value)}><option value="">All Subjects</option>{subjects.map((s: any) => <option key={s.id} value={String(s.id)}>{s.subject_name || s.name || s.code}</option>)}</select>
          <input style={inputStyle} placeholder="Search learning materials..." value={materialSearch} onChange={(e) => setMaterialSearch(e.target.value)} />
        </div></div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: 14 }}>{subjects.map((s: any) => <div key={s.id} style={{ ...cardStyle, borderTop: `4px solid ${palette.gold}` }}>
          <BookOpen color={palette.gold} size={24} /><h3 style={{ fontSize: 15, margin: "12px 0 6px" }}>{s.subject_name || s.name || "Subject"}</h3><p style={mutedText}>{s.subject_code || s.code || "Subject Code"}</p>
          <button style={{ ...secondaryButton, marginTop: 14, width: "100%" }} onClick={() => setSelectedSubjectId(String(s.id))}>View Materials</button>
        </div>)}</div>
        <div style={cardStyle}><h3 style={sectionTitle}>Available Learning Materials</h3><p style={{ ...mutedText, marginBottom: 16 }}>Resources uploaded for your subjects.</p>
          {!filteredMaterials.length ? <EmptyState icon={FileText} title="No learning materials found" description="Try another subject or search term." /> :
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(240px,1fr))", gap: 13 }}>{filteredMaterials.map((m: any,i: number) => <div key={m.id || i} style={{ padding: 16, background: palette.subtleBg, border: `1px solid ${palette.cardBorder}`, borderRadius: 11 }}>
              <FileText color={palette.gold} size={22} /><h4 style={{ fontSize: 14, margin: "10px 0 5px" }}>{m.title || "Learning Material"}</h4><p style={mutedText}>{m.subject_name || m.subject || "Subject"}</p>
              {m.description && <p style={{ color: palette.textMuted, fontSize: 12, lineHeight: 1.5 }}>{m.description}</p>}
              {m.file_url || m.url ? <a href={m.file_url || m.url} target="_blank" rel="noopener noreferrer" style={{ ...primaryButton, textDecoration: "none", marginTop: 10 }}><ExternalLink size={14} />Open Material</a> : <span style={mutedText}>No resource link available.</span>}
            </div>)}</div>}
        </div>
      </>}

      {isAssessmentPage && <>
        <PageHeader title="Assessments & Quizzes" description="Take professor-created assessments, complete linked Python lab exercises, and submit your answers." icon={ClipboardList} />
        {lastSubmissionSummary && !activeAssessment && <div style={{ ...cardStyle, borderLeft: `4px solid ${palette.success}`, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
          <div><strong style={{ fontSize: 14 }}>Submitted: {lastSubmissionSummary.title}</strong><p style={{ ...mutedText, marginTop: 4 }}>Score: {lastSubmissionSummary.score} / {lastSubmissionSummary.total} ({lastSubmissionSummary.percentage}%)</p></div>
          <button style={secondaryButton} onClick={() => setLastSubmissionSummary(null)}>Dismiss</button>
        </div>}
        {activeAssessment ? <div style={cardStyle}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", paddingBottom: 14, borderBottom: `1px solid ${palette.cardBorder}` }}>
            <div><div style={{ fontSize: 11, fontWeight: 800, color: palette.gold, letterSpacing: .8, marginBottom: 4 }}>PROFESSOR ASSESSMENT</div>
              <h3 style={sectionTitle}>{activeAssessment.title || activeAssessment.assessment_name || "Assessment"}</h3>
              <p style={mutedText}>{getAssessmentSubjectLabel(activeAssessment)}{assessmentQuestions.length ? ` · ${assessmentQuestions.length} Question(s)` : ""}{attachedExercises.length ? ` · ${attachedExercises.length} Python Lab Exercise(s)` : ""}</p>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              {secondsLeft !== null && <div style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "8px 12px", borderRadius: 9, background: secondsLeft <= 60 ? "rgba(220,38,38,.14)" : palette.subtleBg, border: `1px solid ${secondsLeft <= 60 ? palette.danger : palette.cardBorder}`, color: secondsLeft <= 60 ? palette.danger : palette.textPrimary, fontWeight: 800, fontSize: 13 }}><Clock size={15} />{formatTimer(secondsLeft)}</div>}
              <button style={secondaryButton} onClick={closeAssessmentRunner} disabled={submittingAssessment}><X size={14} />Exit</button>
            </div>
          </div>
          {attachedExercises.length > 0 && <div style={{ marginTop: 16, padding: 14, borderRadius: 11, background: palette.subtleBg, border: `1px solid ${palette.cardBorder}` }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}><Code2 size={17} color={palette.gold} /><strong style={{ fontSize: 13 }}>Linked Python Lab Exercises ({attachedExercises.length})</strong></div>
            <div style={{ display: "grid", gap: 8 }}>{attachedExercises.map((ex: any,i: number) => <div key={ex.id || i} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", padding: "10px 12px", borderRadius: 9, background: palette.card, border: `1px solid ${palette.cardBorder}` }}>
              <div><strong style={{ fontSize: 13 }}>{ex.title || "Python Lab Exercise"}</strong>{ex.difficulty && <span style={{ marginLeft: 8, fontSize: 11, color: palette.gold, fontWeight: 700 }}>{ex.difficulty}</span>}{(ex.description || ex.prompt) && <p style={{ ...mutedText, marginTop: 4 }}>{ex.description || ex.prompt}</p>}</div>
              <button type="button" style={secondaryButton} onClick={() => openExerciseInLab(ex)}><Code2 size={14} />Open in Python Lab</button>
            </div>)}</div>
          </div>}
          {loadingQuestions ? <div style={{ padding: 36, textAlign: "center", color: palette.textMuted }}><Loader2 size={26} /><p style={mutedText}>Loading assessment questions...</p></div> :
            assessmentQuestions.length === 0 ? <EmptyState icon={ClipboardList} title="No multiple-choice questions in this assessment" description={attachedExercises.length ? "Use the linked Python Lab Exercise above or submit your assessment." : "This assessment has no questions loaded yet."} /> :
            <>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 16 }}>{assessmentQuestions.map((q: any,i: number) => {
                const key = getQuestionKey(q,i), current = i === questionIndex;
                const answered = answersByQuestion[key] !== undefined && String(answersByQuestion[key]).trim() !== "";
                return <button key={key} type="button" onClick={() => setQuestionIndex(i)} style={{ width: 36, height: 36, borderRadius: 8, border: `1px solid ${current ? palette.gold : answered ? palette.success : palette.cardBorder}`, background: current ? palette.primary : answered ? "rgba(22,163,74,.14)" : palette.subtleBg, color: current ? "#fff" : palette.textPrimary, fontWeight: 800, fontSize: 12, cursor: "pointer" }}>{i + 1}</button>;
              })}</div>
              {(() => {
                const q = assessmentQuestions[questionIndex], key = getQuestionKey(q,questionIndex);
                const options = getQuestionOptions(q), answer = answersByQuestion[key] ?? "";
                return <div style={{ marginTop: 18, padding: 18, borderRadius: 11, background: palette.subtleBg, border: `1px solid ${palette.cardBorder}` }}>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 10, marginBottom: 8 }}><span style={{ fontSize: 12, fontWeight: 800, color: palette.textMuted }}>QUESTION {questionIndex + 1} OF {assessmentQuestions.length}</span><span style={{ fontSize: 12, fontWeight: 700, color: palette.gold }}>{q.points ?? q.score ?? 1} pt(s)</span></div>
                  <h4 style={{ margin: "0 0 16px", fontSize: 16, lineHeight: 1.6 }}>{q.question_text || q.question || q.prompt || "Question"}</h4>
                  {options.length ? <div style={{ display: "grid", gap: 10 }}>{options.map((option: any,i: number) => {
                    const label = getOptionLabel(option,i), selected = String(answer) === String(label);
                    return <button key={i} type="button" onClick={() => selectQuestionAnswer(key,label)} style={{ ...secondaryButton, justifyContent: "flex-start", textAlign: "left", background: selected ? palette.primary : palette.card, color: selected ? "#fff" : palette.textPrimary, borderColor: selected ? palette.gold : palette.cardBorder }}><strong>{String.fromCharCode(65+i)}.</strong><span>{label}</span></button>;
                  })}</div> : <textarea style={{ ...inputStyle, minHeight: 110, resize: "vertical", background: palette.card }} placeholder="Type your answer here..." value={answer} onChange={(e) => selectQuestionAnswer(key,e.target.value)} />}
                </div>;
              })()}
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", marginTop: 18 }}>
                <div style={{ display: "flex", gap: 10 }}>
                  <button type="button" style={secondaryButton} disabled={questionIndex === 0} onClick={() => setQuestionIndex((v) => Math.max(0,v-1))}>Previous</button>
                  <button type="button" style={secondaryButton} disabled={questionIndex >= assessmentQuestions.length-1} onClick={() => setQuestionIndex((v) => Math.min(assessmentQuestions.length-1,v+1))}>Next</button>
                </div>
                <button type="button" style={{ ...primaryButton, background: palette.success }} disabled={submittingAssessment} onClick={() => void submitAssessment(false)}>{submittingAssessment ? <Loader2 size={15} /> : <Send size={15} />}{submittingAssessment ? "Submitting..." : "Submit Assessment"}</button>
              </div>
            </>}
        </div> : quizState?.active ? <div style={cardStyle}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}><div><h3 style={sectionTitle}>Active Quiz</h3><p style={mutedText}>Answer the question below.</p></div><button style={secondaryButton} onClick={() => setQuizState({ ...quizState, active: false })}><X size={14} />Exit Quiz</button></div>
          <div style={{ marginTop: 22, padding: 17, borderRadius: 11, background: palette.subtleBg, border: `1px solid ${palette.cardBorder}` }}>
            <p style={{ fontSize: 12, color: palette.textMuted, fontWeight: 700 }}>QUESTION {(quizState.currentIndex || 0)+1}</p><h3 style={{ fontSize: 17, lineHeight: 1.6 }}>{quizState.currentQuestion?.question || quizState.question?.question || "Question unavailable"}</h3>
            <div style={{ display: "grid", gap: 10, marginTop: 18 }}>{(quizState.currentQuestion?.options || quizState.question?.options || []).map((o: any,i: number) => {
              const label = typeof o === "string" ? o : o.text || o.option;
              return <button key={i} style={{ ...secondaryButton, justifyContent: "flex-start", textAlign: "left" }} onClick={() => handleQuizAnswer(label)}>{String.fromCharCode(65+i)}. {label}</button>;
            })}</div>
          </div>
          <button style={{ ...primaryButton, marginTop: 17 }} onClick={nextQuizQuestion}>Next Question</button>
        </div> : <>
          <div style={cardStyle}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 17 }}>
              <div><h3 style={sectionTitle}>Professor Assessments</h3><p style={mutedText}>Select a published assessment created by your professor to begin.</p></div>
              {subjects.length > 0 && <select style={{ ...inputStyle, maxWidth: 230 }} value={assessmentSubjectFilter} onChange={(e) => setAssessmentSubjectFilter(e.target.value)}><option value="">All Subjects</option>{subjects.map((s: any) => <option key={s.id} value={String(s.id)}>{s.subject_name || s.name || s.code}</option>)}</select>}
            </div>
            {!visibleAssessments.length ? <EmptyState icon={ClipboardList} title="No assessments available" description="Published assessments created by your professors will appear here." /> :
              <div style={{ display: "grid", gap: 12 }}>{visibleAssessments.map((item: any,i: number) => {
                const completed = isAssessmentCompleted(item), time = item.time_limit ?? item.duration_minutes ?? item.duration;
                const linkedQCount = allQuestions.filter((q: any) => String(q.assessment_id ?? q.assessmentId ?? "") === String(item.id ?? "")).length;
                const linkedLabCount = exercises.filter((e: any) => String(e.assessment_id ?? e.assessmentId ?? "") === String(item.id ?? "")).length;
                return <div key={item.id || i} style={{ padding: 16, borderRadius: 11, background: palette.subtleBg, border: `1px solid ${palette.cardBorder}`, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
                  <div style={{ flex: 1, minWidth: 220 }}><div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}><strong style={{ fontSize: 15 }}>{item.title || item.assessment_name || "Assessment"}</strong>{completed && <span style={{ fontSize: 11, fontWeight: 800, color: palette.success }}>COMPLETED</span>}</div>
                    <p style={{ ...mutedText, marginTop: 5 }}>{getAssessmentSubjectLabel(item)}{time ? ` · ${time} mins` : ""}{item.total_points ? ` · ${item.total_points} pts` : ""}{linkedQCount ? ` · ${linkedQCount} Question(s)` : ""}{linkedLabCount ? ` · ${linkedLabCount} Lab Exercise(s)` : ""}</p>
                    {item.description && <p style={{ ...mutedText, marginTop: 6 }}>{item.description}</p>}
                  </div>
                  <button style={primaryButton} onClick={() => void openAssessmentRunner(item)}><Play size={14} />{completed ? "Retake Assessment" : "Start Assessment"}</button>
                </div>;
              })}</div>}
          </div>
          <div style={cardStyle}><h3 style={sectionTitle}>Practice Quizzes by Subject</h3><p style={{ ...mutedText, marginBottom: 17 }}>Select a subject to start a quick practice quiz.</p>
            {!subjects.length ? <EmptyState icon={BookOpen} title="No subjects available" description="Your assigned subjects will appear here." /> :
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: 14 }}>{subjects.map((s: any) => <div key={s.id} style={{ padding: 16, borderRadius: 11, background: palette.subtleBg, border: `1px solid ${palette.cardBorder}` }}><BookOpen color={palette.gold} size={24} /><h4 style={{ margin: "10px 0 6px" }}>{s.subject_name || s.name || "Subject"}</h4><button style={{ ...primaryButton, width: "100%", marginTop: 12 }} onClick={() => startQuiz(s.id)}><Play size={14} />Start Quiz</button></div>)}</div>}
          </div>
        </>}
      </>}

      {activePage === "lab" && <>
        <PageHeader title="Python Practice Lab" description="Practice Python programming and submit your exercises." icon={Code2} />
        <div style={cardStyle}><h3 style={sectionTitle}>Available Exercises</h3><p style={{ ...mutedText, marginBottom: 15 }}>Select an exercise to begin.</p>
          {!exercises.length ? <EmptyState icon={Code2} title="No exercises available" description="Your instructor has not added exercises yet." /> :
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(210px,1fr))", gap: 12 }}>{exercises.map((ex: any) => <button key={ex.id} style={{ ...secondaryButton, padding: 15, textAlign: "left", flexDirection: "column", alignItems: "flex-start" }} onClick={() => { setSelectedExercise(ex); setLabCode(ex.starter_code || ex.starter || ex.initial_code || "# Write your Python code here\n"); setLabOutput(""); }}>
              <Code2 color={palette.gold} size={20} /><strong style={{ marginTop: 7 }}>{ex.title || "Python Exercise"}</strong><span style={mutedText}>{ex.description || "Practice exercise"}</span>
            </button>)}</div>}
        </div>
        <div style={cardStyle}><div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}><div><h3 style={sectionTitle}>{selectedExercise?.title || "Python Code Editor"}</h3><p style={mutedText}>Write, run, and submit your Python code.</p></div><span style={{ background: palette.subtleBg, border: `1px solid ${palette.cardBorder}`, borderRadius: 20, padding: "6px 11px", fontSize: 11 }}>Python</span></div>
          <textarea value={labCode} onChange={(e) => setLabCode(e.target.value)} spellCheck={false} placeholder="# Write your Python code here" style={{ width: "100%", minHeight: 260, marginTop: 16, padding: 16, resize: "vertical", boxSizing: "border-box", borderRadius: 10, border: `1px solid ${palette.cardBorder}`, background: darkMode ? "#0b1220" : "#111827", color: "#e5e7eb", fontFamily: "Consolas,monospace", fontSize: 13, lineHeight: 1.7, outline: "none" }} />
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 13 }}><button style={primaryButton} disabled={isRunning} onClick={runPythonCode}>{isRunning ? <Loader2 size={15} /> : <Play size={15} />}{isRunning ? "Running..." : "Run Code"}</button>
            <button style={{ ...secondaryButton, opacity: submittingLab ? .6 : 1 }} disabled={submittingLab} onClick={submitLabExercise}>{submittingLab ? <Loader2 size={15} /> : <Send size={15} />}Submit Exercise</button></div>
          <div style={{ marginTop: 17, borderRadius: 10, border: `1px solid ${palette.cardBorder}`, overflow: "hidden" }}><div style={{ padding: 11, background: palette.subtleBg, fontSize: 12, fontWeight: 700 }}>Console Output{runStatus && <span style={{ marginLeft: 10, color: palette.textMuted }}>{runStatus}</span>}</div>
            <pre style={{ margin: 0, padding: 15, minHeight: 75, whiteSpace: "pre-wrap", overflowWrap: "anywhere", background: darkMode ? "#0b1220" : "#111827", color: "#d1fae5", fontSize: 12, lineHeight: 1.6 }}>{labOutput || "Your program output will appear here."}</pre></div>
        </div>
      </>}

      {activePage === "planner" && <>
        <PageHeader title="Study Planner" description="Organize your academic tasks and deadlines." icon={Calendar} />
        <div style={cardStyle}><h3 style={sectionTitle}>Add New Study Task</h3><p style={{ ...mutedText, marginBottom: 17 }}>Create a task to keep track of your studies.</p>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", gap: 13 }}><input style={inputStyle} placeholder="Task title" value={plannerTitle} onChange={(e) => setPlannerTitle(e.target.value)} /><input style={inputStyle} type="date" value={plannerDate} onChange={(e) => setPlannerDate(e.target.value)} /></div>
          <textarea style={{ ...inputStyle, minHeight: 85, resize: "vertical", marginTop: 13 }} placeholder="Task description (optional)" value={plannerDescription} onChange={(e) => setPlannerDescription(e.target.value)} />
          <button style={{ ...primaryButton, marginTop: 13 }} onClick={addPlannerTask} disabled={savingTask}>{savingTask ? <Loader2 size={15} /> : <Plus size={15} />}Add Study Task</button>
        </div>
        <div style={cardStyle}><div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", marginBottom: 17 }}><div><h3 style={sectionTitle}>My Tasks</h3><p style={mutedText}>{completedTasks} completed · {pendingTasks} pending</p></div><button style={secondaryButton} onClick={() => void refreshDatabase()}><RefreshCw size={14} />Refresh</button></div>
          {!tasks.length ? <EmptyState icon={Calendar} title="No study tasks" description="Add your first study task above." /> :
            <div style={{ display: "grid", gap: 11 }}>{tasks.map((t: any) => { const done = String(t.status || "").toUpperCase() === "COMPLETED"; return <div key={t.id} style={{ padding: 15, borderRadius: 10, background: palette.subtleBg, border: `1px solid ${palette.cardBorder}`, display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
              <button style={{ border: 0, background: "transparent", color: done ? palette.success : palette.textMuted, cursor: "pointer", padding: 0 }} onClick={() => void togglePlannerTask(t)}><CheckCircle2 size={22} /></button>
              <div style={{ flex: 1, minWidth: 150 }}><strong style={{ fontSize: 14, textDecoration: done ? "line-through" : "none" }}>{t.title}</strong>{t.description && <p style={{ ...mutedText, marginTop: 5 }}>{t.description}</p>}<p style={{ ...mutedText, marginTop: 6 }}><Clock size={12} style={{ display: "inline", verticalAlign: "middle" }} /> Due: {t.due_date || "No date"}</p></div>
              <span style={{ color: done ? palette.success : palette.warning, fontSize: 11, fontWeight: 800 }}>{done ? "COMPLETED" : "PENDING"}</span>
              <button style={{ ...secondaryButton, color: palette.danger, padding: 9 }} onClick={() => void deletePlannerTask(t.id)}><Trash2 size={15} /></button>
            </div>; })}</div>}
        </div>
      </>}

      {activePage === "consultations" && <>
        <PageHeader title="Consultations" description="Request academic assistance from your professors." icon={UserCheck} />
        <div style={cardStyle}><h3 style={sectionTitle}>Request a Consultation</h3><p style={{ ...mutedText, marginBottom: 17 }}>Complete the form to request a consultation session.</p>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", gap: 13 }}>
            <select style={inputStyle} value={selectedProfId} onChange={(e) => setSelectedProfId(e.target.value)}><option value="">Select Professor (Optional)</option>{consultationProfessors.map((p: any) => <option key={p.id} value={String(p.id)}>{p.name || p.full_name}</option>)}</select>
            <input style={inputStyle} type="date" value={consultationDate} onChange={(e) => setConsultationDate(e.target.value)} /><input style={inputStyle} type="time" value={consultationTime} onChange={(e) => setConsultationTime(e.target.value)} />
          </div>
          <input style={{ ...inputStyle, marginTop: 13 }} placeholder="Consultation topic" value={consultationTopic} onChange={(e) => setConsultationTopic(e.target.value)} />
          <textarea style={{ ...inputStyle, marginTop: 13, minHeight: 90, resize: "vertical" }} placeholder="Describe your concern or question..." value={consultationNotes} onChange={(e) => setConsultationNotes(e.target.value)} />
          <button style={{ ...primaryButton, marginTop: 13 }} onClick={submitConsultation} disabled={submittingConsultation}>{submittingConsultation ? <Loader2 size={15} /> : <Send size={15} />}Submit Request</button>
        </div>
        <div style={cardStyle}><h3 style={sectionTitle}>My Consultation Requests</h3><p style={{ ...mutedText, marginBottom: 17 }}>{pendingConsultations} pending request(s).</p>
          {!consultationList.length ? <EmptyState icon={UserCheck} title="No consultation requests" description="Your submitted requests will appear here." /> :
            <div style={{ display: "grid", gap: 12 }}>{consultationList.map((c: any,i: number) => <div key={c.id || i} style={{ padding: 15, borderRadius: 10, background: palette.subtleBg, border: `1px solid ${palette.cardBorder}` }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}><strong>{c.topic || c.title || "Consultation"}</strong><span style={{ fontSize: 11, fontWeight: 800, color: String(c.status).toUpperCase() === "APPROVED" ? palette.success : String(c.status).toUpperCase() === "REJECTED" ? palette.danger : palette.warning }}>{c.status || "PENDING"}</span></div>
              <p style={{ ...mutedText, marginTop: 8 }}>Professor: {c.professor_name || "Not assigned"}</p><p style={{ ...mutedText, marginTop: 5 }}>Date: {c.consultation_date || c.date || "—"} · Time: {c.consultation_time || c.time || "—"}</p>{c.notes && <p style={{ color: palette.textMuted, fontSize: 12, marginTop: 8 }}>{c.notes}</p>}
            </div>)}</div>}
        </div>
      </>}

      {(activePage === "announcements" || activePage === "notifications") && <>
        <PageHeader title={activePage === "notifications" ? "Notifications" : "Announcements"} description="Stay updated with important academic information." icon={Bell} />
        <div style={cardStyle}><h3 style={sectionTitle}>Campus and Class Updates</h3><p style={{ ...mutedText, marginBottom: 16 }}>Latest notices from your instructors and administrators.</p>
          {!announcements.length && !notifications.length ? <EmptyState icon={Megaphone} title="No updates available" description="New notices and notifications will appear here." /> :
            <div style={{ display: "grid", gap: 12 }}>{announcements.map((a: any,i: number) => <div key={a.id || i} style={{ padding: 16, borderRadius: 10, background: palette.subtleBg, border: `1px solid ${palette.cardBorder}` }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 9 }}><Megaphone color={palette.gold} size={18} /><strong style={{ fontSize: 14 }}>{a.title || "Announcement"}</strong></div>
              <p style={{ color: palette.textMuted, fontSize: 12, lineHeight: 1.6, margin: 0 }}>{a.message || a.content || a.description || "No announcement details."}</p><p style={{ color: palette.textMuted, fontSize: 10, marginTop: 10 }}>{a.created_at || a.date || ""}</p>
            </div>)}{notifications.map((n: any,i: number) => <div key={`notification-${n.id || i}`} style={{ padding: 15, borderRadius: 10, background: palette.subtleBg, border: `1px solid ${palette.cardBorder}` }}><strong style={{ fontSize: 13 }}>{n.title || "Notification"}</strong><p style={{ color: palette.textMuted, fontSize: 12, lineHeight: 1.5 }}>{n.message || n.content}</p></div>)}</div>}
        </div>
      </>}

      {activePage === "performance" && <>
        <PageHeader title="Academic Performance" description="Review your academic progress and assessment results." icon={BarChart3} />
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(190px,1fr))", gap: 14 }}>
          <StatCard title="Overall Average" value={`${average.toFixed(1)}%`} subtitle="Current academic average" icon={Award} />
          <StatCard title="Academic Rank" value={rankLabel} subtitle="Performance category" icon={Sparkles} />
          <StatCard title="Recorded Results" value={results.length} subtitle="Available grade records" icon={FileText} />
        </div>
        <div style={cardStyle}><h3 style={sectionTitle}>Academic Results</h3>
          {!results.length ? <EmptyState icon={BarChart3} title="No performance records" description="Your results will appear here after assessments." /> :
            <div style={{ display: "grid", gap: 12 }}>{results.map((r: any,i: number) => <div key={r.id || i} style={{ padding: 15, borderRadius: 10, background: palette.subtleBg, border: `1px solid ${palette.cardBorder}` }}>
              <strong>{r.subject_name || r.subject || "Subject"}</strong><div style={{ display: "flex", justifyContent: "space-between", marginTop: 8, gap: 10 }}><span style={mutedText}>{r.assessment_title || r.title || "Assessment"}</span><strong>{r.percentage != null ? `${r.percentage}%` : r.score ?? "—"}</strong></div>
            </div>)}</div>}
          <button style={{ ...primaryButton, marginTop: 16 }} onClick={exportGrades}><Download size={15} />Export Results</button>
        </div>
      </>}

      {activePage === "grades" && <>
        <PageHeader title="My Grades" description="View your recorded grades and assessment scores." icon={Award} />
        <div style={cardStyle}><div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 16 }}><div><h3 style={sectionTitle}>Grade Records</h3><p style={mutedText}>Your available academic results.</p></div><button style={secondaryButton} onClick={exportGrades}><Download size={14} />Download CSV</button></div>
          {!results.length ? <EmptyState icon={Award} title="No grades recorded" description="Your grades will appear after your instructor records results." /> :
            <div style={{ overflowX: "auto" }}><table style={{ width: "100%", minWidth: 500, borderCollapse: "collapse", fontSize: 13 }}><thead><tr style={{ background: palette.subtleBg }}>{["Subject","Assessment","Score","Percentage"].map((h) => <th key={h} style={{ textAlign: "left", padding: 12, color: palette.textMuted }}>{h}</th>)}</tr></thead>
              <tbody>{results.map((r: any,i: number) => <tr key={r.id || i} style={{ borderBottom: `1px solid ${palette.cardBorder}` }}><td style={{ padding: 12 }}>{r.subject_name || r.subject || "—"}</td><td style={{ padding: 12 }}>{r.assessment_title || r.title || "—"}</td><td style={{ padding: 12 }}>{r.score ?? "—"} / {r.total ?? r.total_score ?? "—"}</td><td style={{ padding: 12 }}>{r.percentage != null ? `${r.percentage}%` : "—"}</td></tr>)}</tbody>
            </table></div>}
        </div>
      </>}

      {activePage === "achievements" && <>
        <PageHeader title="Achievements" description="Your academic milestones and learning accomplishments." icon={Award} />
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(210px,1fr))", gap: 14 }}>
          <div style={cardStyle}><Award color={palette.gold} size={30} /><h3 style={{ fontSize: 16, margin: "12px 0 6px" }}>Academic Performance</h3><p style={mutedText}>Current average: {average.toFixed(1)}%</p></div>
          <div style={cardStyle}><CheckCircle2 color={palette.success} size={30} /><h3 style={{ fontSize: 16, margin: "12px 0 6px" }}>Study Planner</h3><p style={mutedText}>Completed tasks: {completedTasks}</p></div>
          <div style={cardStyle}><BookOpen color={palette.gold} size={30} /><h3 style={{ fontSize: 16, margin: "12px 0 6px" }}>Learning Resources</h3><p style={mutedText}>Available materials: {materials.length}</p></div>
        </div>
      </>}

      {!["overview","profile","subjects","materials","assessment","assessments","lab","planner","consultations","announcements","notifications","performance","grades","achievements"].includes(activePage) && <div style={cardStyle}>
        <EmptyState icon={HelpCircle} title="Page not found" description="Select a valid page from the student dashboard menu." />
        <button style={primaryButton} onClick={() => setActivePage("overview")}>Return to Dashboard</button>
      </div>}
    </div>
  );
};

export default StudentDashboard;

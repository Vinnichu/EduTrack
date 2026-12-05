import React, { useEffect, useState } from "react";
import {
  GraduationCap,
  Lock,
  User,
  Mail,
  IdCard,
  BookOpen,
  Layers,
  Users,
  Building2,
  ShieldQuestion,
  CheckCircle2,
  AlertCircle,
  ArrowRight,
  KeyRound,
} from "lucide-react";

type AuthMode = "login" | "register" | "forgot";
type RegisterRole = "student" | "professor" | "admin";

export interface AuthenticatedUser {
  id: number;
  username: string;
  role: "admin" | "student" | "professor";
  name: string;
  roll?: string | null;
  roll_number?: string | null;
  student_id?: string | null;
  employee_id?: string | null;
  email?: string | null;
  department?: string | null;
  department_id?: number | null;
  course?: string | null;
  course_id?: number | null;
  year_level?: string | null;
  section?: string | null;
  status?: string;
}

interface AuthPanelProps {
  onSuccess?: (user: AuthenticatedUser, token?: string) => void;
  onLoginSuccess?: (user: AuthenticatedUser, token?: string) => void;
}

interface CourseOption {
  id: number;
  code: string;
  name: string;
  department_id?: number | null;
}

interface DepartmentOption {
  id: number;
  code: string;
  name: string;
}

interface RegistrationOptions {
  courses: CourseOption[];
  departments: DepartmentOption[];
  yearLevels: string[];
}

const SECURITY_QUESTIONS = [
  "What is your favorite subject or programming language?",
  "What was the name of your first school or mentor?",
  "What city were you born in?",
  "What is your nickname among classmates or friends?",
];

const normalizeLookup = (val: string) => val.trim().toLowerCase();

export default function AuthPanel({ onSuccess, onLoginSuccess }: AuthPanelProps) {
  const [mode, setMode] = useState<AuthMode>("login");

  // Login state
  const [loginUsername, setLoginUsername] = useState("");
  const [loginPassword, setLoginPassword] = useState("");

  // Registration state
  const [regRole, setRegRole] = useState<RegisterRole>("student");
  const [regUsername, setRegUsername] = useState("");
  const [regName, setRegName] = useState("");
  const [regEmail, setRegEmail] = useState("");
  const [regPassword, setRegPassword] = useState("");
  const [regConfirmPassword, setRegConfirmPassword] = useState("");
  const [regIdNumber, setRegIdNumber] = useState("");
  const [regCourse, setRegCourse] = useState("");
  const [regCourseId, setRegCourseId] = useState<number | null>(null);
  const [regYearLevel, setRegYearLevel] = useState("");
  const [regSection, setRegSection] = useState("");
  const [regDepartment, setRegDepartment] = useState("");
  const [regDepartmentId, setRegDepartmentId] = useState<number | null>(null);
  const [regSecurityQuestion, setRegSecurityQuestion] = useState(SECURITY_QUESTIONS[0]);
  const [regSecurityAnswer, setRegSecurityAnswer] = useState("");

  // Admin-created departments & courses from backend
  const [options, setOptions] = useState<RegistrationOptions>({
    courses: [],
    departments: [],
    yearLevels: ["1st Year", "2nd Year", "3rd Year", "4th Year"],
  });

  // Forgot password state
  const [resetUsername, setResetUsername] = useState("");
  const [fetchedQuestion, setFetchedQuestion] = useState<string | null>(null);
  const [resetAnswer, setResetAnswer] = useState("");
  const [newPassword, setNewPassword] = useState("");

  // UI feedback state
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function loadRegistrationOptions() {
      try {
        const res = await fetch("/api/auth/registration-options", {
          credentials: "include",
        });
        if (res.ok) {
          const data = await res.json();
          if (!active) return;
          if (data?.success || Array.isArray(data?.courses) || Array.isArray(data?.departments)) {
            setOptions({
              courses: Array.isArray(data.courses) ? data.courses : [],
              departments: Array.isArray(data.departments) ? data.departments : [],
              yearLevels:
                Array.isArray(data.yearLevels) && data.yearLevels.length > 0
                  ? data.yearLevels
                  : ["1st Year", "2nd Year", "3rd Year", "4th Year"],
            });
            return;
          }
        }
      } catch {
        // Fallback to direct endpoints if combined endpoint is unavailable
      }

      try {
        const [deptRes, courseRes] = await Promise.all([
          fetch("/api/departments", { credentials: "include" }).catch(() => null),
          fetch("/api/courses", { credentials: "include" }).catch(() => null),
        ]);
        const deptData = deptRes && deptRes.ok ? await deptRes.json() : null;
        const courseData = courseRes && courseRes.ok ? await courseRes.json() : null;

        if (!active) return;
        const parsedDepts = Array.isArray(deptData)
          ? deptData
          : Array.isArray(deptData?.departments)
          ? deptData.departments
          : [];
        const parsedCourses = Array.isArray(courseData)
          ? courseData
          : Array.isArray(courseData?.courses)
          ? courseData.courses
          : [];

        if (parsedDepts.length > 0 || parsedCourses.length > 0) {
          setOptions((prev) => ({
            courses: parsedCourses.length > 0 ? parsedCourses : prev.courses,
            departments: parsedDepts.length > 0 ? parsedDepts : prev.departments,
            yearLevels: prev.yearLevels,
          }));
        }
      } catch {
        // Free-text inputs remain usable if endpoints are offline
      }
    }

    void loadRegistrationOptions();
    return () => {
      active = false;
    };
  }, []);

  function findMatchedCourse(inputValue: string): CourseOption | undefined {
    const q = normalizeLookup(inputValue);
    if (!q) return undefined;
    return options.courses.find(
      (c) =>
        normalizeLookup(c.name) === q ||
        normalizeLookup(c.code) === q ||
        normalizeLookup(`${c.code} — ${c.name}`) === q ||
        normalizeLookup(`${c.code} - ${c.name}`) === q
    );
  }

  function findMatchedDepartment(inputValue: string): DepartmentOption | undefined {
    const q = normalizeLookup(inputValue);
    if (!q) return undefined;
    return options.departments.find(
      (d) =>
        normalizeLookup(d.name) === q ||
        normalizeLookup(d.code) === q ||
        normalizeLookup(`${d.code} — ${d.name}`) === q ||
        normalizeLookup(`${d.code} - ${d.name}`) === q
    );
  }

  function handleCourseInputChange(value: string) {
    setRegCourse(value);
    const matched = findMatchedCourse(value);
    setRegCourseId(matched ? Number(matched.id) : null);

    if (matched?.department_id) {
      const parentDept = options.departments.find(
        (d) => Number(d.id) === Number(matched.department_id)
      );
      setRegDepartmentId(Number(matched.department_id));
      if (parentDept && !regDepartment.trim()) {
        setRegDepartment(parentDept.name);
      }
    }
  }

  function handleDepartmentInputChange(value: string) {
    setRegDepartment(value);
    const matched = findMatchedDepartment(value);
    setRegDepartmentId(matched ? Number(matched.id) : null);
  }

  function switchMode(next: AuthMode) {
    setMode(next);
    setErrorMsg(null);
    setSuccessMsg(null);
  }

  function completeSignIn(user: AuthenticatedUser, token?: string) {
    if (token) {
      try {
        localStorage.setItem("edutrack_token", token);
      } catch {
        // Ignore storage errors in restricted contexts
      }
    }
    onSuccess?.(user, token);
    onLoginSuccess?.(user, token);
  }

  async function handleLoginSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!loginUsername.trim() || !loginPassword) {
      setErrorMsg("Enter your username and password.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          username: loginUsername.trim(),
          password: loginPassword,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data?.success || !data?.user) {
        setErrorMsg(data?.message || "Invalid username or password.");
        return;
      }

      completeSignIn(data.user, data.token);
    } catch {
      setErrorMsg("Unable to connect to the server. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  async function handleRegisterSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const username = regUsername.trim().toLowerCase();
    const name = regName.trim();
    const email = regEmail.trim().toLowerCase();
    const idNumber = regIdNumber.trim();
    const course = regCourse.trim();
    const yearLevel = regYearLevel.trim();
    const section = regSection.trim();
    const department = regDepartment.trim();
    const securityQuestion = regSecurityQuestion.trim();
    const securityAnswer = regSecurityAnswer.trim();

    if (
      !username ||
      !name ||
      !email ||
      !regPassword ||
      !idNumber ||
      !securityQuestion ||
      !securityAnswer
    ) {
      setErrorMsg("Complete all required registration fields.");
      return;
    }
    if (username.length < 3) {
      setErrorMsg("Username must contain at least 3 characters.");
      return;
    }
    if (regPassword.length < 8) {
      setErrorMsg("Password must contain at least 8 characters.");
      return;
    }
    if (regPassword !== regConfirmPassword) {
      setErrorMsg("Password and confirmation do not match.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setErrorMsg("Enter a valid email address.");
      return;
    }

    const resolvedCourse = findMatchedCourse(course);
    const resolvedCourseId = regCourseId ?? resolvedCourse?.id ?? null;

    const resolvedDept = findMatchedDepartment(department);
    const resolvedDeptId =
      regDepartmentId ??
      resolvedDept?.id ??
      (resolvedCourse?.department_id ? Number(resolvedCourse.department_id) : null);

    if (regRole === "student") {
      if (!course) {
        setErrorMsg("Enter your course (e.g., BSCpE or BS Computer Engineering).");
        return;
      }
      if (!yearLevel) {
        setErrorMsg("Enter your year level (e.g., 1st Year).");
        return;
      }
      if (!section) {
        setErrorMsg("Enter your section (e.g., BSCpE 1-1 or A).");
        return;
      }
    }

    if (regRole === "professor" && !department) {
      setErrorMsg("Enter your department.");
      return;
    }

    const payload: Record<string, any> = {
      username,
      name,
      email,
      password: regPassword,
      role: regRole,
      student_id: regRole === "student" ? idNumber : undefined,
      employee_id: regRole !== "student" ? idNumber : undefined,
      roll: idNumber,
      course: regRole === "student" ? resolvedCourse?.name || course : undefined,
      course_id: regRole === "student" ? resolvedCourseId : undefined,
      requested_course_ids:
        regRole === "student" && resolvedCourseId ? [resolvedCourseId] : undefined,
      year_level: regRole === "student" ? yearLevel : undefined,
      section: regRole === "student" ? section : undefined,
      department: resolvedDept?.name || department || undefined,
      department_id: resolvedDeptId,
      securityQuestion,
      securityAnswer,
    };

    setLoading(true);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok || !data?.success) {
        setErrorMsg(data?.message || "Unable to submit registration.");
        return;
      }

      setSuccessMsg(
        data.message ||
          "Registration submitted successfully. Your account and course request are pending administrator approval."
      );
      setRegPassword("");
      setRegConfirmPassword("");
      setRegSecurityAnswer("");
      setMode("login");
      setLoginUsername(username);
    } catch {
      setErrorMsg("Unable to reach the registration server.");
    } finally {
      setLoading(false);
    }
  }

  async function handleFetchSecurityQuestion(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!resetUsername.trim()) {
      setErrorMsg("Enter your username to look up your security question.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/auth/forgot-password/question", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ username: resetUsername.trim() }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success || !data?.securityQuestion) {
        setErrorMsg(data?.message || "Account or security question not found.");
        return;
      }
      setFetchedQuestion(String(data.securityQuestion));
    } catch {
      setErrorMsg("Unable to retrieve your security question.");
    } finally {
      setLoading(false);
    }
  }

  async function handleResetPassword(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!resetUsername.trim() || !resetAnswer.trim() || !newPassword) {
      setErrorMsg("Complete all password recovery fields.");
      return;
    }
    if (newPassword.length < 8) {
      setErrorMsg("New password must contain at least 8 characters.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/auth/forgot-password/reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          username: resetUsername.trim(),
          securityAnswer: resetAnswer.trim(),
          newPassword,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        setErrorMsg(data?.message || "Unable to reset your password.");
        return;
      }

      setSuccessMsg(data.message || "Password reset successfully. You can now sign in.");
      setFetchedQuestion(null);
      setResetAnswer("");
      setNewPassword("");
      setLoginUsername(resetUsername.trim());
      setMode("login");
    } catch {
      setErrorMsg("Unable to reset your password.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4">
      <div className="w-full max-w-xl rounded-2xl border border-slate-800 bg-slate-900/90 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-6 pt-6 pb-5 border-b border-slate-800 bg-gradient-to-r from-slate-900 via-slate-900 to-teal-950/40">
          <div className="flex items-center gap-3">
            <div className="h-11 w-11 rounded-xl bg-teal-500/15 border border-teal-400/30 flex items-center justify-center text-teal-300">
              <GraduationCap className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-white">EduTrack Portal</h1>
              <p className="text-xs text-slate-400">
                Academic Monitoring, Lab Submissions &amp; Performance Management
              </p>
            </div>
          </div>

          {/* Mode Tabs */}
          <div className="mt-5 grid grid-cols-3 gap-2 rounded-xl bg-slate-950/80 p-1 border border-slate-800">
            <button
              type="button"
              onClick={() => switchMode("login")}
              className={`py-2 px-3 rounded-lg text-xs font-semibold transition ${
                mode === "login"
                  ? "bg-teal-500 text-slate-950 shadow"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => switchMode("register")}
              className={`py-2 px-3 rounded-lg text-xs font-semibold transition ${
                mode === "register"
                  ? "bg-teal-500 text-slate-950 shadow"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              Create Account
            </button>
            <button
              type="button"
              onClick={() => switchMode("forgot")}
              className={`py-2 px-3 rounded-lg text-xs font-semibold transition ${
                mode === "forgot"
                  ? "bg-teal-500 text-slate-950 shadow"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              Recover Password
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-6 space-y-4">
          {errorMsg && (
            <div className="flex items-start gap-2.5 rounded-xl border border-rose-500/40 bg-rose-950/40 px-4 py-3 text-sm text-rose-200">
              <AlertCircle className="h-4 w-4 mt-0.5 shrink-0 text-rose-400" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div className="flex items-start gap-2.5 rounded-xl border border-emerald-500/40 bg-emerald-950/40 px-4 py-3 text-sm text-emerald-200">
              <CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0 text-emerald-400" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* SIGN IN FORM */}
          {mode === "login" && (
            <form onSubmit={handleLoginSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Username
                </label>
                <div className="relative">
                  <User className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={loginUsername}
                    onChange={(e) => setLoginUsername(e.target.value)}
                    placeholder="Enter your username"
                    autoComplete="username"
                    className="w-full rounded-xl border border-slate-700 bg-slate-950/70 pl-10 pr-4 py-2.5 text-sm text-white placeholder-slate-500 focus:border-teal-400 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <Lock className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="Enter your password"
                    autoComplete="current-password"
                    className="w-full rounded-xl border border-slate-700 bg-slate-950/70 pl-10 pr-4 py-2.5 text-sm text-white placeholder-slate-500 focus:border-teal-400 focus:outline-none"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-xl bg-teal-500 hover:bg-teal-400 disabled:opacity-60 text-slate-950 font-semibold py-2.5 px-4 text-sm flex items-center justify-center gap-2 transition cursor-pointer"
              >
                <span>{loading ? "Signing in..." : "Sign In"}</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>
          )}

          {/* REGISTRATION FORM (LINKED TO ADMIN DEPARTMENTS & COURSES BY ID) */}
          {mode === "register" && (
            <form onSubmit={handleRegisterSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Account Role
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(["student", "professor", "admin"] as RegisterRole[]).map((roleOption) => (
                    <button
                      key={roleOption}
                      type="button"
                      onClick={() => setRegRole(roleOption)}
                      className={`py-2 px-3 rounded-xl text-xs font-semibold capitalize border transition ${
                        regRole === roleOption
                          ? "border-amber-400/70 bg-amber-500/15 text-amber-200"
                          : "border-slate-800 bg-slate-950/60 text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      {roleOption}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Full Name *
                  </label>
                  <div className="relative">
                    <User className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={regName}
                      onChange={(e) => setRegName(e.target.value)}
                      placeholder="Juan Dela Cruz"
                      className="w-full rounded-xl border border-slate-700 bg-slate-950/70 pl-9 pr-3 py-2 text-sm text-white placeholder-slate-500 focus:border-teal-400 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Username *
                  </label>
                  <input
                    type="text"
                    value={regUsername}
                    onChange={(e) => setRegUsername(e.target.value)}
                    placeholder="juandelacruz"
                    className="w-full rounded-xl border border-slate-700 bg-slate-950/70 px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:border-teal-400 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Email Address *
                  </label>
                  <div className="relative">
                    <Mail className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="email"
                      value={regEmail}
                      onChange={(e) => setRegEmail(e.target.value)}
                      placeholder="name@example.edu.ph"
                      className="w-full rounded-xl border border-slate-700 bg-slate-950/70 pl-9 pr-3 py-2 text-sm text-white placeholder-slate-500 focus:border-teal-400 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    {regRole === "student" ? "Student ID / Roll Number *" : "Employee ID *"}
                  </label>
                  <div className="relative">
                    <IdCard className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={regIdNumber}
                      onChange={(e) => setRegIdNumber(e.target.value)}
                      placeholder={regRole === "student" ? "2026-00123" : "EMP-2026-01"}
                      className="w-full rounded-xl border border-slate-700 bg-slate-950/70 pl-9 pr-3 py-2 text-sm text-white placeholder-slate-500 focus:border-teal-400 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* STUDENT COURSE, YEAR LEVEL, SECTION */}
              {regRole === "student" && (
                <div className="space-y-3.5 rounded-xl border border-slate-800 bg-slate-950/50 p-3.5">
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      Course / Program *
                    </label>
                    <div className="relative">
                      <BookOpen className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        list="edutrack-course-suggestions"
                        value={regCourse}
                        onChange={(e) => handleCourseInputChange(e.target.value)}
                        placeholder="Select or type course created by Admin"
                        className="w-full rounded-xl border border-slate-700 bg-slate-900 pl-9 pr-3.5 py-2 text-sm text-white placeholder-slate-500 focus:border-teal-400 focus:outline-none"
                      />
                      <datalist id="edutrack-course-suggestions">
                        {options.courses.map((c) => (
                          <option key={c.id} value={c.name} />
                        ))}
                      </datalist>
                    </div>
                    {regCourseId !== null && (
                      <p className="text-[11px] text-teal-300 mt-1">
                        Linked to Admin Course ID #{regCourseId} (pending approval)
                      </p>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1.5">
                        Year Level *
                      </label>
                      <div className="relative">
                        <Layers className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          list="edutrack-year-suggestions"
                          value={regYearLevel}
                          onChange={(e) => setRegYearLevel(e.target.value)}
                          placeholder="e.g., 1st Year, 2nd Year"
                          className="w-full rounded-xl border border-slate-700 bg-slate-900 pl-9 pr-3 py-2 text-sm text-white placeholder-slate-500 focus:border-teal-400 focus:outline-none"
                        />
                        <datalist id="edutrack-year-suggestions">
                          {options.yearLevels.map((yl) => (
                            <option key={yl} value={yl} />
                          ))}
                        </datalist>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1.5">
                        Section *
                      </label>
                      <div className="relative">
                        <Users className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={regSection}
                          onChange={(e) => setRegSection(e.target.value)}
                          placeholder="e.g., Section 1 or A"
                          className="w-full rounded-xl border border-slate-700 bg-slate-900 pl-9 pr-3 py-2 text-sm text-white placeholder-slate-500 focus:border-teal-400 focus:outline-none"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* DEPARTMENT LINKED BY ID */}
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Department{" "}
                  {regRole === "professor"
                    ? "*"
                    : regRole === "student"
                    ? "(Auto-linked from course or optional)"
                    : "(Optional)"}
                </label>
                <div className="relative">
                  <Building2 className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    list="edutrack-department-suggestions"
                    value={regDepartment}
                    onChange={(e) => handleDepartmentInputChange(e.target.value)}
                    placeholder="Select or type department created by Admin"
                    className="w-full rounded-xl border border-slate-700 bg-slate-950/70 pl-9 pr-3.5 py-2 text-sm text-white placeholder-slate-500 focus:border-teal-400 focus:outline-none"
                  />
                  <datalist id="edutrack-department-suggestions">
                    {options.departments.map((d) => (
                      <option key={d.id} value={d.name} />
                    ))}
                  </datalist>
                </div>
                {regDepartmentId !== null && (
                  <p className="text-[11px] text-teal-300 mt-1">
                    Linked to Admin Department ID #{regDepartmentId}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Password (8+ chars) *
                  </label>
                  <input
                    type="password"
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    placeholder="At least 8 characters"
                    className="w-full rounded-xl border border-slate-700 bg-slate-950/70 px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:border-teal-400 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Confirm Password *
                  </label>
                  <input
                    type="password"
                    value={regConfirmPassword}
                    onChange={(e) => setRegConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    className="w-full rounded-xl border border-slate-700 bg-slate-950/70 px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:border-teal-400 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Security Question *
                  </label>
                  <div className="relative">
                    <ShieldQuestion className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <select
                      value={regSecurityQuestion}
                      onChange={(e) => setRegSecurityQuestion(e.target.value)}
                      className="w-full rounded-xl border border-slate-700 bg-slate-950/70 pl-9 pr-3 py-2 text-sm text-white focus:border-teal-400 focus:outline-none"
                    >
                      {SECURITY_QUESTIONS.map((q) => (
                        <option key={q} value={q}>
                          {q}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Security Answer *
                  </label>
                  <input
                    type="text"
                    value={regSecurityAnswer}
                    onChange={(e) => setRegSecurityAnswer(e.target.value)}
                    placeholder="Your recovery answer"
                    className="w-full rounded-xl border border-slate-700 bg-slate-950/70 px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:border-teal-400 focus:outline-none"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-60 text-slate-950 font-semibold py-2.5 px-4 text-sm transition cursor-pointer"
              >
                {loading ? "Submitting Registration..." : "Submit Registration"}
              </button>
            </form>
          )}

          {/* RECOVER PASSWORD FORM */}
          {mode === "forgot" && (
            <div className="space-y-4">
              {!fetchedQuestion ? (
                <form onSubmit={handleFetchSecurityQuestion} className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      Account Username
                    </label>
                    <input
                      type="text"
                      value={resetUsername}
                      onChange={(e) => setResetUsername(e.target.value)}
                      placeholder="Enter your username"
                      className="w-full rounded-xl border border-slate-700 bg-slate-950/70 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-teal-400 focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full rounded-xl bg-teal-500 hover:bg-teal-400 disabled:opacity-60 text-slate-950 font-semibold py-2.5 px-4 text-sm transition cursor-pointer"
                  >
                    {loading ? "Looking up question..." : "Continue to Security Question"}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleResetPassword} className="space-y-4">
                  <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
                    <p className="text-xs text-slate-400">Security Question for {resetUsername}</p>
                    <p className="text-sm font-medium text-white mt-1">{fetchedQuestion}</p>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      Your Answer
                    </label>
                    <input
                      type="text"
                      value={resetAnswer}
                      onChange={(e) => setResetAnswer(e.target.value)}
                      placeholder="Enter your security answer"
                      className="w-full rounded-xl border border-slate-700 bg-slate-950/70 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-teal-400 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                      New Password (8+ chars)
                    </label>
                    <div className="relative">
                      <KeyRound className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="password"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="Enter new password"
                        className="w-full rounded-xl border border-slate-700 bg-slate-950/70 pl-9 pr-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-teal-400 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="flex gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        setFetchedQuestion(null);
                        setResetAnswer("");
                        setNewPassword("");
                      }}
                      className="rounded-xl border border-slate-700 px-4 py-2.5 text-xs font-semibold text-slate-300 hover:bg-slate-800 transition"
                    >
                      Back
                    </button>
                    <button
                      type="submit"
                      disabled={loading}
                      className="flex-1 rounded-xl bg-teal-500 hover:bg-teal-400 disabled:opacity-60 text-slate-950 font-semibold py-2.5 px-4 text-sm transition cursor-pointer"
                    >
                      {loading ? "Resetting..." : "Reset Password"}
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Eye,
  EyeOff,
  GraduationCap,
  ShieldCheck,
  Loader2,
  Moon,
  Sun,
  LogIn,
  UserPlus,
  KeyRound,
  Clock,
} from "lucide-react";
import StudentDashboard from "./component/studentdashboard";
import ProfessorDashboardRaw from "./component/professordashboard";
import AdminDashboard from "./component/admindashboard";
import DashboardLayout from "./component/shared/Dashboardlayout";

/* =========================================================
   TYPES
========================================================= */

type UserRole = "student" | "professor" | "admin";
type AccountStatus = "pending" | "approved" | "rejected";
type AuthMode = "login" | "register" | "forgot";
type CodeStatus = "idle" | "passed" | "failed";

interface CurrentUser {
  id?: number;
  username?: string;
  roll?: string | null;
  roll_number?: string | null;
  student_id?: string | null;
  employee_id?: string | null;
  department?: string | null;
  course?: string | null;
  year_level?: string | null;
  section?: string | null;
  name?: string;
  full_name?: string;
  email?: string;
  status?: AccountStatus | string;
  role: UserRole;
  [key: string]: any;
}

interface DatabaseData {
  departments: any[];
  courses: any[];
  students: any[];
  professor_assignments: any[];
  course_offerings: any[];
  class_enrollments: any[];
  enrollments: any[];
  subjects: any[];
  materials: any[];
  questions: any[];
  results: any[];
  events: any[];
  announcements: any[];
  exercises: any[];
  submissions: any[];
  users: any[];
  consultations: any[];
  assessments: any[];
  notifications: any[];
  plannerTasks: any[];
}

interface QuizState {
  active: boolean;
  completed: boolean;
  questions: any[];
  currentIndex: number;
  selectedAnswer: number | null;
  score: number;
  subjectId: number | null;
}

/* =========================================================
   CONSTANTS & BACKEND URL (PORT 5001)
========================================================= */

const TOKEN_KEY = "mpc_jwt_token";
const THEME_KEY = "mpc_theme";

const resolveApiBase = (): string => {
  const envUrl = (import.meta as any)?.env?.VITE_API_URL;
  if (envUrl) return String(envUrl).replace(/\/$/, "");

  if (typeof window !== "undefined") {
    const { hostname, port, protocol } = window.location;
    if (port === "5001") return "";
    if (hostname === "localhost" || hostname === "127.0.0.1") {
      return `${protocol}//${hostname}:5001`;
    }
  }
  return "";
};

const API_BASE = resolveApiBase();

const apiUrl = (endpoint: string): string =>
  endpoint.startsWith("http") ? endpoint : `${API_BASE}${endpoint}`;

const EMPTY_DATABASE: DatabaseData = {
  departments: [],
  courses: [],
  students: [],
  professor_assignments: [],
  course_offerings: [],
  class_enrollments: [],
  enrollments: [],
  subjects: [],
  materials: [],
  questions: [],
  results: [],
  events: [],
  announcements: [],
  exercises: [],
  submissions: [],
  users: [],
  consultations: [],
  assessments: [],
  notifications: [],
  plannerTasks: [],
};

const EMPTY_QUIZ: QuizState = {
  active: false,
  completed: false,
  questions: [],
  currentIndex: 0,
  selectedAnswer: null,
  score: 0,
  subjectId: null,
};

const VALID_ROLES: UserRole[] = ["student", "professor", "admin"];

const isUserRole = (role: unknown): role is UserRole =>
  VALID_ROLES.includes(role as UserRole);

/* =========================================================
   STORAGE HELPERS (PER-TAB SESSION ISOLATION FOR JWT)
========================================================= */

const getStorageItem = (key: string): string | null => {
  try {
    if (key === TOKEN_KEY) {
      return sessionStorage.getItem(key) || localStorage.getItem(key);
    }
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};

const setStorageItem = (key: string, value: string) => {
  try {
    if (key === TOKEN_KEY) {
      sessionStorage.setItem(key, value);
    }
    localStorage.setItem(key, value);
  } catch (error) {
    console.warn("Unable to save storage:", error);
  }
};

const removeStorageItem = (key: string) => {
  try {
    if (key === TOKEN_KEY) {
      sessionStorage.removeItem(key);
    }
    localStorage.removeItem(key);
  } catch (error) {
    console.warn("Unable to remove storage:", error);
  }
};

/* =========================================================
   DATABASE NORMALIZER
========================================================= */

const normalizeDatabase = (response: any): DatabaseData => {
  const candidate =
    response?.data && typeof response.data === "object"
      ? response.data
      : response && typeof response === "object"
      ? response
      : {};

  const offerings = Array.isArray(candidate.course_offerings)
    ? candidate.course_offerings
    : Array.isArray(candidate.offerings)
    ? candidate.offerings
    : [];

  const enrollments = Array.isArray(candidate.class_enrollments)
    ? candidate.class_enrollments
    : Array.isArray(candidate.enrollments)
    ? candidate.enrollments
    : [];

  return {
    departments: Array.isArray(candidate.departments)
      ? candidate.departments
      : [],
    courses: Array.isArray(candidate.courses) ? candidate.courses : [],
    students: Array.isArray(candidate.students) ? candidate.students : [],
    professor_assignments: Array.isArray(candidate.professor_assignments)
      ? candidate.professor_assignments
      : offerings,
    course_offerings: offerings,
    class_enrollments: enrollments,
    enrollments,
    subjects: Array.isArray(candidate.subjects) ? candidate.subjects : [],
    materials: Array.isArray(candidate.materials) ? candidate.materials : [],
    questions: Array.isArray(candidate.questions) ? candidate.questions : [],
    results: Array.isArray(candidate.results) ? candidate.results : [],
    events: Array.isArray(candidate.events) ? candidate.events : [],
    announcements: Array.isArray(candidate.announcements)
      ? candidate.announcements
      : [],
    exercises: Array.isArray(candidate.exercises) ? candidate.exercises : [],
    submissions: Array.isArray(candidate.submissions)
      ? candidate.submissions
      : [],
    users: Array.isArray(candidate.users) ? candidate.users : [],
    consultations: Array.isArray(candidate.consultations)
      ? candidate.consultations
      : [],
    assessments: Array.isArray(candidate.assessments)
      ? candidate.assessments
      : [],
    notifications: Array.isArray(candidate.notifications)
      ? candidate.notifications
      : [],
    plannerTasks: Array.isArray(candidate.plannerTasks)
      ? candidate.plannerTasks
      : Array.isArray(candidate.planner_tasks)
      ? candidate.planner_tasks
      : Array.isArray(candidate.tasks)
      ? candidate.tasks
      : [],
  };
};

/* =========================================================
   MAIN APPLICATION
========================================================= */

const App: React.FC = () => {
  const [currentUser, setCurrentUser] = useState<CurrentUser | null>(null);
  const [token, setToken] = useState<string | null>(() =>
    getStorageItem(TOKEN_KEY)
  );

  const [checkingAuth, setCheckingAuth] = useState(true);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState("");
  const [pendingNotice, setPendingNotice] = useState("");
  const [authMode, setAuthMode] = useState<AuthMode>("login");
  const [showPassword, setShowPassword] = useState(false);
  const [showRegisterPassword, setShowRegisterPassword] = useState(false);

  const [darkMode, setDarkMode] = useState<boolean>(() => {
    return getStorageItem(THEME_KEY) === "dark";
  });

  useEffect(() => {
    const theme = darkMode ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", theme);
    document.body.setAttribute("data-theme", theme);
    document.documentElement.style.colorScheme = theme;
    setStorageItem(THEME_KEY, theme);
  }, [darkMode]);

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");

  const [registerRole, setRegisterRole] = useState<UserRole>("student");
  const [registerName, setRegisterName] = useState("");
  const [registerEmail, setRegisterEmail] = useState("");
  const [registerUsername, setRegisterUsername] = useState("");
  const [registerPassword, setRegisterPassword] = useState("");

  const [studentId, setStudentId] = useState("");
  const [course, setCourse] = useState("");
  const [yearLevel, setYearLevel] = useState("");
  const [section, setSection] = useState("");
  const [employeeId, setEmployeeId] = useState("");
  const [department, setDepartment] = useState("");

  const [securityQuestion, setSecurityQuestion] = useState("");
  const [securityAnswer, setSecurityAnswer] = useState("");

  const [forgotUsername, setForgotUsername] = useState("");
  const [forgotQuestion, setForgotQuestion] = useState("");
  const [forgotAnswer, setForgotAnswer] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [showForgotQuestion, setShowForgotQuestion] = useState(false);

  const [dbData, setDbData] = useState<DatabaseData>({ ...EMPTY_DATABASE });
  const [loadingDatabase, setLoadingDatabase] = useState(false);
  const databaseRequestId = useRef(0);

  const [activePage, setActivePage] = useState("overview");
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>("");

  const [plannerTasks, setPlannerTasks] = useState<any[]>([]);
  const [consultations, setConsultations] = useState<any[]>([]);
  const [quizState, setQuizState] = useState<QuizState>({ ...EMPTY_QUIZ });

  const [selectedExercise, setSelectedExercise] = useState<any>(null);
  const [labCode, setLabCode] = useState('print("Hello EduTrack!")');
  const [labOutput, setLabOutput] = useState("");
  const [isRunningCode, setIsRunningCode] = useState(false);
  const [codeResultStatus, setCodeResultStatus] = useState<CodeStatus>("idle");

  const [toast, setToast] = useState("");
  const toastTimer = useRef<number | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimer.current !== null) {
      window.clearTimeout(toastTimer.current);
    }
    toastTimer.current = window.setTimeout(() => {
      setToast("");
      toastTimer.current = null;
    }, 3000);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimer.current !== null) {
        window.clearTimeout(toastTimer.current);
      }
    };
  }, []);

  const resetRoleSpecificFields = useCallback(() => {
    setStudentId("");
    setCourse("");
    setYearLevel("");
    setSection("");
    setEmployeeId("");
    setDepartment("");
  }, []);

  const apiRequest = useCallback(
    async (endpoint: string, options: RequestInit = {}) => {
      const headers = new Headers(options.headers || {});
      const isFormData =
        typeof FormData !== "undefined" && options.body instanceof FormData;

      if (options.body && !isFormData && !headers.has("Content-Type")) {
        headers.set("Content-Type", "application/json");
      }

      const activeToken = token || getStorageItem(TOKEN_KEY);
      if (activeToken) {
        headers.set("Authorization", `Bearer ${activeToken}`);
      }

      const isGet = !options.method || options.method.toUpperCase() === "GET";
      const targetUrl = isGet
        ? `${apiUrl(endpoint)}${endpoint.includes("?") ? "&" : "?"}_t=${Date.now()}`
        : apiUrl(endpoint);

      let response: Response;
      try {
        response = await fetch(targetUrl, {
          ...options,
          cache: "no-store",
          headers,
          credentials: "include",
        });
      } catch {
        throw new Error(
          "Unable to connect to the EduTrack server on port 5001."
        );
      }

      const contentType = response.headers.get("content-type") || "";
      let responseData: any = {};

      if (contentType.includes("application/json")) {
        responseData = await response.json().catch(() => ({}));
      } else {
        const responseText = await response.text().catch(() => "");
        responseData = { message: responseText };
      }

      if (response.status === 401 && activeToken) {
        removeStorageItem(TOKEN_KEY);
        setToken(null);
        setCurrentUser(null);
      }

      if (!response.ok || responseData.success === false) {
        throw new Error(
          responseData.message ||
            responseData.error ||
            `Request failed (${response.status}).`
        );
      }

      return responseData;
    },
    [token]
  );

  useEffect(() => {
    let mounted = true;

    const verifySession = async () => {
      const savedToken = getStorageItem(TOKEN_KEY);
      if (!savedToken) {
        if (mounted) setCheckingAuth(false);
        return;
      }

      try {
        const response = await fetch(
          `${apiUrl("/api/auth/me")}?_t=${Date.now()}`,
          {
            method: "GET",
            cache: "no-store",
            headers: {
              Authorization: `Bearer ${savedToken}`,
            },
            credentials: "include",
          }
        );

        if (!response.ok) {
          throw new Error("Your session has expired.");
        }

        const data = await response.json();
        const user = data.user || data.currentUser;

        if (!user || !isUserRole(user.role)) {
          throw new Error("Invalid user session.");
        }

        if (mounted) {
          setToken(savedToken);
          setCurrentUser(user);
        }
      } catch (error) {
        console.error("Session verification failed:", error);
        removeStorageItem(TOKEN_KEY);
        if (mounted) {
          setToken(null);
          setCurrentUser(null);
        }
      } finally {
        if (mounted) {
          setCheckingAuth(false);
        }
      }
    };

    void verifySession();
    return () => {
      mounted = false;
    };
  }, []);

  const loadDatabase = useCallback(async () => {
    if (!currentUser) return;

    const activeToken = token || getStorageItem(TOKEN_KEY);
    if (!activeToken) {
      setDbData({ ...EMPTY_DATABASE });
      setConsultations([]);
      setPlannerTasks([]);
      setLoadingDatabase(false);
      return;
    }

    const requestId = ++databaseRequestId.current;
    setLoadingDatabase(true);

    try {
      const [dbResponse, notifResponse] = await Promise.all([
        apiRequest("/api/db"),
        apiRequest("/api/notifications").catch(() => ({ notifications: [] })),
      ]);

      const latestToken = getStorageItem(TOKEN_KEY);
      if (
        requestId !== databaseRequestId.current ||
        !latestToken ||
        latestToken !== activeToken
      ) {
        return;
      }

      const normalized = normalizeDatabase(dbResponse);
      normalized.notifications = Array.isArray(notifResponse?.notifications)
        ? notifResponse.notifications
        : normalized.notifications;

      setDbData(normalized);
      setConsultations(normalized.consultations);
      setPlannerTasks(normalized.plannerTasks);
    } catch (error: any) {
      if (requestId !== databaseRequestId.current || !getStorageItem(TOKEN_KEY)) {
        return;
      }
      console.error("Database loading error:", error);
      showToast(error.message || "Unable to load database.");
    } finally {
      if (requestId === databaseRequestId.current) {
        setLoadingDatabase(false);
      }
    }
  }, [apiRequest, currentUser, token, showToast]);

  useEffect(() => {
    if (!currentUser?.id || !token) {
      databaseRequestId.current += 1;
      setDbData({ ...EMPTY_DATABASE });
      setConsultations([]);
      setPlannerTasks([]);
      setLoadingDatabase(false);
      return;
    }

    void loadDatabase();
  }, [currentUser?.id, token, loadDatabase]);

  const updateAnnouncements = useCallback(
    (updater: React.SetStateAction<any[]>) => {
      setDbData((previous) => ({
        ...previous,
        announcements:
          typeof updater === "function"
            ? updater(previous.announcements)
            : updater,
      }));
    },
    []
  );

  const updateConsultations = useCallback(
    (updater: React.SetStateAction<any[]>) => {
      setConsultations((previous) =>
        typeof updater === "function" ? updater(previous) : updater
      );

      setDbData((previous) => ({
        ...previous,
        consultations:
          typeof updater === "function"
            ? updater(previous.consultations)
            : updater,
      }));
    },
    []
  );

  const updatePlannerTasks = useCallback(
    (updater: React.SetStateAction<any[]>) => {
      setPlannerTasks((previous) =>
        typeof updater === "function" ? updater(previous) : updater
      );

      setDbData((previous) => ({
        ...previous,
        plannerTasks:
          typeof updater === "function"
            ? updater(previous.plannerTasks)
            : updater,
      }));
    },
    []
  );
const submitLabSubmission = useCallback(
    async (submissionPayload: Record<string, any>) => {
      const response = await apiRequest("/api/submissions", {
        method: "POST",
        body: JSON.stringify(submissionPayload),
      });
      await loadDatabase();
      showToast(response.message || "Lab submission saved.");
      return response;
    },
    [apiRequest, loadDatabase, showToast]
  );
  const markAllNotificationsRead = useCallback(async () => {
    try {
      await apiRequest("/api/notifications/read-all", {
        method: "PATCH",
      });
      const now = new Date().toISOString();
      setDbData((previous) => ({
        ...previous,
        notifications: previous.notifications.map((n: any) => ({
          ...n,
          read_at: n.read_at || now,
          is_read: 1,
          read: true,
        })),
      }));
      showToast("All notifications marked as read.");
    } catch (error: any) {
      console.error("Failed to mark notifications read:", error);
      showToast(error.message || "Unable to update notifications.");
    }
  }, [apiRequest, showToast]);

  const syncDB = useCallback(
    async (payload: any) => {
      try {
        const response = await apiRequest("/api/sync", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        await loadDatabase();
        showToast("Record saved to database.");
        return response;
      } catch (error: any) {
        showToast(error.message || "Database synchronization failed.");
        throw error;
      }
    },
    [apiRequest, loadDatabase, showToast]
  );

  const saveAndRefresh = useCallback(
    async (endpoint: string, options: RequestInit = {}) => {
      const response = await apiRequest(endpoint, options);
      await loadDatabase();
      return response;
    },
    [apiRequest, loadDatabase]
  );

  const updateUserStatus = useCallback(
    async (userId: number, status: AccountStatus) => {
      const normalizedStatus = String(status).toLowerCase() as AccountStatus;
      const response = await apiRequest(`/api/admin/users/${userId}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status: normalizedStatus.toUpperCase() }),
      });
      await loadDatabase().catch((err) => {
        console.warn("Post-update refresh failed:", err);
      });
      showToast(`User account ${normalizedStatus}.`);
      return response;
    },
    [apiRequest, loadDatabase, showToast]
  );

  const handleLogin = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (authLoading) return;

    setAuthError("");
    setAuthLoading(true);

    try {
      const cleanUsername = username.trim();
      if (!cleanUsername || !password) {
        throw new Error("Please enter your username and password.");
      }

      const response = await apiRequest("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({
          username: cleanUsername,
          password,
        }),
      });

      const accountStatus = String(
        response.status ?? response.user?.status ?? "approved"
      ).toLowerCase();

      if (accountStatus === "pending") {
        throw new Error(
          "Your account is pending administrator approval. Please wait for an admin to approve your registration."
        );
      }

      if (accountStatus === "rejected") {
        throw new Error(
          "Your account registration was rejected. Please contact the administrator."
        );
      }

      const receivedToken = response.token;
      const receivedUser = response.user || response.currentUser;

      if (!receivedToken || !receivedUser) {
        throw new Error("The server returned an incomplete login response.");
      }

      if (!isUserRole(receivedUser.role)) {
        throw new Error("Invalid account role.");
      }

      databaseRequestId.current += 1;
      setStorageItem(TOKEN_KEY, receivedToken);
      setToken(receivedToken);
      setCurrentUser(receivedUser);

      setActivePage("overview");
      setUsername("");
      setPassword("");
      setAuthError("");
      setPendingNotice("");

      showToast("Welcome to MPC EduTrack!");
    } catch (error: any) {
      setAuthError(error.message || "Invalid login credentials.");
    } finally {
      setAuthLoading(false);
    }
  };

  const handleRegister = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (authLoading) return;

    setAuthError("");
    setPendingNotice("");
    setAuthLoading(true);

    try {
      if (!registerName.trim()) {
        throw new Error("Please enter your full name.");
      }
      if (!registerUsername.trim()) {
        throw new Error("Please enter a username.");
      }
      if (
        registerEmail.trim() &&
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(registerEmail.trim())
      ) {
        throw new Error("Please enter a valid email address.");
      }

      if (registerRole === "student") {
        if (
          !studentId.trim() ||
          !course.trim() ||
          !yearLevel.trim() ||
          !section.trim()
        ) {
          throw new Error("Please complete all student details.");
        }
      } else if (registerRole === "professor") {
        if (!employeeId.trim() || !department.trim()) {
          throw new Error("Please provide your Employee ID and Department.");
        }
      } else if (registerRole === "admin") {
        if (!employeeId.trim()) {
          throw new Error("Please provide your Admin / Employee ID.");
        }
      }

      if (registerPassword.length < 8) {
        throw new Error("Password must contain at least 8 characters.");
      }
      if (!securityQuestion || !securityAnswer.trim()) {
        throw new Error("Please provide a security question and answer.");
      }

      await apiRequest("/api/auth/register", {
        method: "POST",
        body: JSON.stringify({
          role: registerRole,
          name: registerName.trim(),
          email: registerEmail.trim() || null,
          username: registerUsername.trim(),
          password: registerPassword,
          securityQuestion,
          securityAnswer: securityAnswer.trim(),
          ...(registerRole === "student" && {
            roll_number: studentId.trim(),
            course: course.trim(),
            year_level: yearLevel.trim(),
            section: section.trim(),
          }),
          ...(registerRole === "professor" && {
            employee_id: employeeId.trim(),
            department: department.trim(),
          }),
          ...(registerRole === "admin" && {
            employee_id: employeeId.trim(),
            ...(department.trim() && { department: department.trim() }),
          }),
        }),
      });

      const submittedUsername = registerUsername.trim();
      const submittedRoleLabel =
        registerRole === "student"
          ? "Student"
          : registerRole === "professor"
          ? "Professor"
          : "Administrator";

      setRegisterPassword("");
      setShowRegisterPassword(false);
      setRegisterName("");
      setRegisterEmail("");
      setRegisterUsername("");
      setSecurityQuestion("");
      setSecurityAnswer("");
      resetRoleSpecificFields();
      setAuthError("");

      setPendingNotice(
        `${submittedRoleLabel} account "${submittedUsername}" is pending administrator approval before sign-in.`
      );
      setAuthMode("login");
      setUsername(submittedUsername);
      setPassword("");

      showToast(
        "Registration submitted. Your account is pending administrator approval."
      );
    } catch (error: any) {
      setAuthError(error.message || "Unable to create account.");
    } finally {
      setAuthLoading(false);
    }
  };

  const handleGetSecurityQuestion = async (
    event: React.FormEvent<HTMLFormElement>
  ) => {
    event.preventDefault();
    if (authLoading) return;

    setAuthError("");
    setForgotQuestion("");
    setShowForgotQuestion(false);
    setAuthLoading(true);

    try {
      if (!forgotUsername.trim()) {
        throw new Error("Please enter your username.");
      }

      const response = await apiRequest(
        "/api/auth/forgot-password/question",
        {
          method: "POST",
          body: JSON.stringify({
            username: forgotUsername.trim(),
          }),
        }
      );

      const question = response.securityQuestion || response.question || "";
      if (!question) {
        throw new Error("Security question was not returned.");
      }

      setForgotQuestion(question);
      setShowForgotQuestion(true);
    } catch (error: any) {
      setAuthError(
        error.message || "Unable to retrieve security question."
      );
    } finally {
      setAuthLoading(false);
    }
  };

  const handleResetPassword = async (
    event: React.FormEvent<HTMLFormElement>
  ) => {
    event.preventDefault();
    if (authLoading) return;

    setAuthError("");
    setAuthLoading(true);

    try {
      if (!forgotAnswer.trim()) {
        throw new Error("Please enter your security answer.");
      }
      if (newPassword.length < 8) {
        throw new Error("New password must contain at least 8 characters.");
      }

      await apiRequest("/api/auth/forgot-password/reset", {
        method: "POST",
        body: JSON.stringify({
          username: forgotUsername.trim(),
          securityAnswer: forgotAnswer.trim(),
          newPassword,
        }),
      });

      setAuthMode("login");
      setShowForgotQuestion(false);
      setForgotUsername("");
      setForgotQuestion("");
      setForgotAnswer("");
      setNewPassword("");
      setAuthError("");

      showToast("Password changed successfully. Please log in.");
    } catch (error: any) {
      setAuthError(error.message || "Unable to reset password.");
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = async () => {
    const activeToken = token || getStorageItem(TOKEN_KEY);

    databaseRequestId.current += 1;
    removeStorageItem(TOKEN_KEY);

    setToken(null);
    setCurrentUser(null);
    setDbData({ ...EMPTY_DATABASE });
    setLoadingDatabase(false);

    setPlannerTasks([]);
    setConsultations([]);
    setSelectedSubjectId("");
    setSelectedExercise(null);

    setLabCode('print("Hello EduTrack!")');
    setLabOutput("");
    setIsRunningCode(false);
    setCodeResultStatus("idle");

    setQuizState({ ...EMPTY_QUIZ });
    setUsername("");
    setPassword("");
    setRegisterRole("student");
    setRegisterName("");
    setRegisterEmail("");
    setRegisterUsername("");
    setRegisterPassword("");
    resetRoleSpecificFields();
    setSecurityQuestion("");
    setSecurityAnswer("");
    setForgotUsername("");
    setForgotQuestion("");
    setForgotAnswer("");
    setNewPassword("");
    setShowForgotQuestion(false);
    setShowPassword(false);
    setShowRegisterPassword(false);

    setAuthMode("login");
    setActivePage("overview");
    setAuthError("");
    setPendingNotice("");

    try {
      if (activeToken) {
        await fetch(apiUrl("/api/auth/logout"), {
          method: "POST",
          headers: { Authorization: `Bearer ${activeToken}` },
          credentials: "include",
        });
      }
    } catch (error) {
      console.error("Logout request error:", error);
    }

    showToast("You have been logged out.");
  };

  const myResults = useMemo(() => {
    if (!currentUser) return [];

    const allResults = Array.isArray(dbData.results) ? dbData.results : [];
    const identifiers = [
      currentUser.student_id,
      currentUser.roll_number,
      currentUser.roll,
      currentUser.username,
    ]
      .filter(Boolean)
      .map((v) => String(v).trim().toLowerCase());

    const studentName = String(currentUser.name || "").trim().toLowerCase();

    return allResults.filter((result: any) => {
      const resultId = String(
        result.student_id ||
          result.roll_number ||
          result.student_roll ||
          result.username ||
          result.roll ||
          ""
      )
        .trim()
        .toLowerCase();

      if (resultId) {
        return identifiers.includes(resultId);
      }

      const resultName = String(result.student_name || "")
        .trim()
        .toLowerCase();
      return Boolean(studentName && resultName === studentName);
    });
  }, [currentUser, dbData.results]);

  const myAvg = useMemo(() => {
    if (myResults.length === 0) return 0;

    const percentages = myResults
      .map((result: any) => {
        const savedPercentage = Number(result.percentage);
        if (
          result.percentage !== undefined &&
          result.percentage !== null &&
          Number.isFinite(savedPercentage)
        ) {
          return savedPercentage;
        }

        const score = Number(result.score);
        const total = Number(result.total);
        if (
          !Number.isFinite(score) ||
          !Number.isFinite(total) ||
          total <= 0 ||
          score < 0
        ) {
          return null;
        }
        return (score / total) * 100;
      })
      .filter((value: number | null): value is number => value !== null);

    if (percentages.length === 0) return 0;
    const average =
      percentages.reduce((sum, value) => sum + value, 0) / percentages.length;
    return Math.round(average);
  }, [myResults]);

  const getRank = useCallback((average: number): string => {
    if (!Number.isFinite(average) || average <= 0) return "Unranked";
    if (average >= 95) return "With Highest Honors";
    if (average >= 90) return "With High Honors";
    if (average >= 85) return "With Honors";
    if (average >= 75) return "Passed";
    return "Needs Improvement";
  }, []);

  const downloadCSV = useCallback(
    (filename: string, data: any[]) => {
      if (!Array.isArray(data) || data.length === 0) return;

      const headers = Object.keys(data[0]);
      const escapeCSV = (value: any) => {
        let text = String(value ?? "");
        if (/^[\s]*[=+\-@]/.test(text)) {
          text = `'${text}`;
        }
        return `"${text.replace(/"/g, '""')}"`;
      };

      const csvContent = [
        headers.map(escapeCSV).join(","),
        ...data.map((row) =>
          headers.map((header) => escapeCSV(row[header])).join(",")
        ),
      ].join("\r\n");

      const blob = new Blob(["\uFEFF", csvContent], {
        type: "text/csv;charset=utf-8;",
      });

      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename.endsWith(".csv") ? filename : `${filename}.csv`;

      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    },
    []
  );

  const startQuiz = useCallback(
    (subjectId?: any) => {
      const questions = Array.isArray(dbData.questions) ? dbData.questions : [];
      const matchedSubject = dbData.subjects.find(
        (s: any) => Number(s.id) === Number(subjectId)
      );
      const subjectName = String(matchedSubject?.name || "")
        .trim()
        .toLowerCase();

      const subjectQuestions = subjectId
        ? questions.filter(
            (question: any) =>
              Number(question.subject_id) === Number(subjectId) ||
              Number(question.subjectId) === Number(subjectId) ||
              (subjectName &&
                String(question.subject || "").trim().toLowerCase() ===
                  subjectName)
          )
        : questions;

      if (subjectQuestions.length === 0) {
        showToast("No quiz questions are available for this subject.");
        return;
      }

      setSelectedSubjectId(subjectId ? String(subjectId) : "");
      setQuizState({
        active: true,
        completed: false,
        questions: subjectQuestions,
        currentIndex: 0,
        selectedAnswer: null,
        score: 0,
        subjectId: subjectId ? Number(subjectId) : null,
      });
      setActivePage("assessment");
    },
    [dbData.questions, dbData.subjects, showToast]
  );

  const handleQuizAnswer = useCallback((answer: any) => {
    setQuizState((previous) => {
      if (!previous.active || previous.completed) return previous;
      return { ...previous, selectedAnswer: answer };
    });
  }, []);

  const nextQuizQuestion = useCallback(async () => {
    if (!quizState.active || quizState.completed) return;

    if (quizState.selectedAnswer === null) {
      showToast("Please select an answer first.");
      return;
    }

    const currentQuestion = quizState.questions[quizState.currentIndex];
    if (!currentQuestion) {
      showToast("Unable to load the current question.");
      return;
    }

    const correctAnswer =
      currentQuestion.correct_answer ??
      currentQuestion.answer_index ??
      currentQuestion.correctAnswer;

    const isCorrect =
      String(quizState.selectedAnswer).trim().toLowerCase() ===
      String(correctAnswer ?? "").trim().toLowerCase();

    const updatedScore = quizState.score + (isCorrect ? 1 : 0);
    const nextIndex = quizState.currentIndex + 1;

    if (nextIndex >= quizState.questions.length) {
      setQuizState({
        ...quizState,
        score: updatedScore,
        completed: true,
        active: false,
        currentIndex: nextIndex,
        selectedAnswer: null,
      });

      const matchedSubject = dbData.subjects.find(
        (s: any) => Number(s.id) === Number(quizState.subjectId)
      );

      try {
        await syncDB({
          action: "add_result",
          payload: {
            subject: matchedSubject?.name || currentQuestion.subject || "Quiz",
            score: updatedScore,
            total: quizState.questions.length,
            date: new Date().toISOString(),
          },
        });
      } catch (err) {
        console.error("Failed to save quiz score:", err);
      }

      return;
    }

    setQuizState({
      ...quizState,
      score: updatedScore,
      currentIndex: nextIndex,
      selectedAnswer: null,
    });
  }, [quizState, dbData.subjects, syncDB, showToast]);

  const runPythonCode = useCallback(async () => {
    if (isRunningCode) return;

    if (!labCode.trim()) {
      showToast("Please enter your Python code first.");
      return;
    }

    setIsRunningCode(true);
    setLabOutput("Running your Python code...");
    setCodeResultStatus("idle");

    try {
      const response = await apiRequest("/api/lab/run", {
        method: "POST",
        body: JSON.stringify({
          code: labCode,
          exercise_id: selectedExercise?.id ?? null,
        }),
      });

      const output =
        response.output ??
        response.result ??
        response.message ??
        "Code execution completed.";

      setLabOutput(String(output));
      const passed = response.passed === true || response.status === "passed";
      setCodeResultStatus(passed ? "passed" : "failed");

      if (passed) {
        showToast("Exercise completed!");
      }
    } catch (error: any) {
      setLabOutput(error.message || "Unable to run the code.");
      setCodeResultStatus("failed");
    } finally {
      setIsRunningCode(false);
    }
  }, [apiRequest, isRunningCode, labCode, selectedExercise, showToast]);

  const commonDashboardProps = {
    user: currentUser,
    currentUser,
    token,
    onLogout: handleLogout,
    darkMode,
    setDarkMode,
    activePage,
    setActivePage,
    dbData,
    downloadCSV,
    showToast,
    refreshDatabase: loadDatabase,
    refreshData: loadDatabase,
    syncDB,
    apiRequest,
    saveAndRefresh,
    updateUserStatus,
    submitLabSubmission,
    announcements: dbData.announcements,
    setAnnouncements: updateAnnouncements,
    consultations,
    setConsultations: updateConsultations,
    plannerTasks,
    setPlannerTasks: updatePlannerTasks,
    notifications: dbData.notifications,
    markAllNotificationsRead,
  };

  const authInputStyle: React.CSSProperties = {
    ...styles.input,
    background: darkMode ? "#0f172a" : "#ffffff",
    color: darkMode ? "#f8fafc" : "#172033",
    borderColor: darkMode ? "#475569" : "#cbd5e1",
  };

  const authTextButtonStyle: React.CSSProperties = {
    ...styles.textButton,
    color: darkMode ? "#93c5fd" : "#1f3a6b",
  };

  const authErrorStyle: React.CSSProperties = {
    ...styles.errorMessage,
    background: darkMode ? "#451a1a" : "#fff1f0",
    borderColor: darkMode ? "#7f1d1d" : "#fecaca",
    color: darkMode ? "#fecaca" : "#b91c1c",
  };

  const pendingNoticeStyle: React.CSSProperties = {
    ...styles.noticeMessage,
    background: darkMode ? "#422006" : "#fffbeb",
    borderColor: darkMode ? "#92400e" : "#fde68a",
    color: darkMode ? "#fde68a" : "#92400e",
  };

  if (checkingAuth) {
    return (
      <div
        style={{
          ...styles.loadingScreen,
          background: darkMode ? "#172030" : "#f2f4f8",
          color: darkMode ? "#f8fafc" : "#1f3a6b",
        }}
      >
        <Loader2 size={36} className="animate-spin" />
        <h3>MPC EduTrack</h3>
        <p>Checking your EduTrack session...</p>
      </div>
    );
  }

  if (!currentUser) {
    return (
      <div
        className={darkMode ? "app-dark" : "app-light"}
        style={{
          ...styles.authPage,
          background: darkMode
            ? "linear-gradient(135deg, #101827 0%, #172b49 55%, #203b60 100%)"
            : "linear-gradient(135deg, #142850 0%, #1f3a6b 55%, #284b80 100%)",
        }}
      >
        <button
          type="button"
          style={{
            ...styles.themeButton,
            background: darkMode ? "#263449" : "#ffffff",
            color: darkMode ? "#facc15" : "#1f3a6b",
            borderColor: darkMode ? "#475569" : "#dce2ea",
          }}
          onClick={() => setDarkMode((previous) => !previous)}
          aria-label={
            darkMode ? "Switch to light mode" : "Switch to dark mode"
          }
          aria-pressed={darkMode}
        >
          {darkMode ? <Sun size={19} /> : <Moon size={19} />}
        </button>

        <div
          style={{
            ...styles.authCard,
            background: darkMode ? "#1e293b" : "#ffffff",
            color: darkMode ? "#f8fafc" : "#172033",
            border: darkMode ? "1px solid #334155" : "none",
          }}
        >
          <div style={styles.logoContainer}>
            <div style={styles.logo}>
              <GraduationCap size={34} />
            </div>

            <h1
              style={{
                ...styles.brandTitle,
                color: darkMode ? "#f8fafc" : "#1f3a6b",
              }}
            >
              EduTrack
            </h1>

            <p
              style={{
                ...styles.brandSubtitle,
                color: darkMode ? "#94a3b8" : "#718096",
              }}
            >
              MPC Student &amp; Faculty Portal
            </p>
          </div>

          {authMode === "login" && (
            <>
              <div style={styles.formHeading}>
                <h2>Welcome Back!</h2>
                <p>Sign in with your username and password.</p>
              </div>

              {pendingNotice && (
                <div style={pendingNoticeStyle} role="status">
                  <Clock size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>{pendingNotice}</span>
                </div>
              )}

              <form onSubmit={handleLogin}>
                <label style={styles.label}>Username / Roll Number</label>

                <input
                  style={authInputStyle}
                  type="text"
                  autoComplete="username"
                  placeholder="Enter username or roll number"
                  value={username}
                  onChange={(event) => {
                    setUsername(event.target.value);
                    if (pendingNotice) setPendingNotice("");
                  }}
                  required
                />

                <label style={styles.label}>Password</label>

                <div style={styles.passwordWrapper}>
                  <input
                    style={{
                      ...authInputStyle,
                      marginBottom: 0,
                      paddingRight: 45,
                    }}
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    placeholder="Enter your password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    required
                  />

                  <button
                    type="button"
                    style={styles.eyeButton}
                    onClick={() => setShowPassword((previous) => !previous)}
                    aria-label={
                      showPassword ? "Hide password" : "Show password"
                    }
                  >
                    {showPassword ? <EyeOff size={19} /> : <Eye size={19} />}
                  </button>
                </div>

                {authError && <div style={authErrorStyle}>{authError}</div>}

                <button
                  type="submit"
                  style={{
                    ...styles.primaryButton,
                    opacity: authLoading ? 0.7 : 1,
                  }}
                  disabled={authLoading}
                >
                  {authLoading ? (
                    <Loader2 size={18} className="animate-spin" />
                  ) : (
                    <LogIn size={18} />
                  )}

                  {authLoading ? "Signing in..." : "Sign In"}
                </button>
              </form>

              <div style={styles.authLinks}>
                <button
                  type="button"
                  style={authTextButtonStyle}
                  onClick={() => {
                    setAuthError("");
                    setPendingNotice("");
                    setAuthMode("forgot");
                  }}
                >
                  Forgot Password?
                </button>

                <p>
                  Don&apos;t have an account?{" "}
                  <button
                    type="button"
                    style={authTextButtonStyle}
                    onClick={() => {
                      setAuthError("");
                      setPendingNotice("");
                      setRegisterRole("student");
                      resetRoleSpecificFields();
                      setAuthMode("register");
                    }}
                  >
                    Create Account
                  </button>
                </p>
              </div>
            </>
          )}

          {authMode === "register" && (
            <>
              <div style={styles.formHeading}>
                <h2>Create Account</h2>
                <p>
                  Submit your registration for administrator approval.
                </p>
              </div>

              <form onSubmit={handleRegister}>
                <label style={styles.label}>Account Type</label>

                <select
                  style={authInputStyle}
                  value={registerRole}
                  onChange={(event) => {
                    setRegisterRole(event.target.value as UserRole);
                    resetRoleSpecificFields();
                  }}
                >
                  <option value="student">Student</option>
                  <option value="professor">Professor</option>
                  <option value="admin">Administrator</option>
                </select>

                <label style={styles.label}>Full Name</label>

                <input
                  style={authInputStyle}
                  type="text"
                  autoComplete="name"
                  placeholder="Enter your full name"
                  value={registerName}
                  onChange={(event) => setRegisterName(event.target.value)}
                  required
                />

                {registerRole === "student" && (
                  <>
                    <label style={styles.label}>Student ID / Roll Number</label>
                    <input
                      style={authInputStyle}
                      type="text"
                      placeholder="Enter your Student ID / Roll Number"
                      value={studentId}
                      onChange={(event) => setStudentId(event.target.value)}
                      required
                    />

                    <label style={styles.label}>Course</label>
                    <input
                      style={authInputStyle}
                      type="text"
                      placeholder="e.g. BS Computer Engineering"
                      value={course}
                      onChange={(event) => setCourse(event.target.value)}
                      required
                    />

                    <label style={styles.label}>Year Level</label>
                    <input
                      style={authInputStyle}
                      type="text"
                      placeholder="e.g. 1st Year"
                      value={yearLevel}
                      onChange={(event) => setYearLevel(event.target.value)}
                      required
                    />

                    <label style={styles.label}>Section</label>
                    <input
                      style={authInputStyle}
                      type="text"
                      placeholder="e.g. CpE-1A"
                      value={section}
                      onChange={(event) => setSection(event.target.value)}
                      required
                    />
                  </>
                )}

                {registerRole === "professor" && (
                  <>
                    <label style={styles.label}>Employee ID</label>
                    <input
                      style={authInputStyle}
                      type="text"
                      placeholder="Enter your Employee ID"
                      value={employeeId}
                      onChange={(event) => setEmployeeId(event.target.value)}
                      required
                    />

                    <label style={styles.label}>Department</label>
                    <input
                      style={authInputStyle}
                      type="text"
                      placeholder="Enter your academic department"
                      value={department}
                      onChange={(event) => setDepartment(event.target.value)}
                      required
                    />
                  </>
                )}

                {registerRole === "admin" && (
                  <>
                    <label style={styles.label}>Admin / Employee ID</label>
                    <input
                      style={authInputStyle}
                      type="text"
                      placeholder="Enter your Admin ID"
                      value={employeeId}
                      onChange={(event) => setEmployeeId(event.target.value)}
                      required
                    />

                    <label style={styles.label}>Department (Optional)</label>
                    <input
                      style={authInputStyle}
                      type="text"
                      placeholder="e.g. Academic Affairs"
                      value={department}
                      onChange={(event) => setDepartment(event.target.value)}
                    />
                  </>
                )}

                <label style={styles.label}>Email Address</label>

                <input
                  style={authInputStyle}
                  type="email"
                  autoComplete="email"
                  placeholder="@mpc.edu.ph"
                  value={registerEmail}
                  onChange={(event) => setRegisterEmail(event.target.value)}
                />

                <label style={styles.label}>Username</label>

                <input
                  style={authInputStyle}
                  type="text"
                  autoComplete="username"
                  placeholder="Create a username"
                  value={registerUsername}
                  onChange={(event) =>
                    setRegisterUsername(event.target.value)
                  }
                  required
                />

                <label style={styles.label}>Password</label>

                <div style={styles.passwordWrapper}>
                  <input
                    style={{
                      ...authInputStyle,
                      marginBottom: 0,
                      paddingRight: 45,
                    }}
                    type={showRegisterPassword ? "text" : "password"}
                    autoComplete="new-password"
                    placeholder="Minimum 8 characters"
                    value={registerPassword}
                    onChange={(event) =>
                      setRegisterPassword(event.target.value)
                    }
                    minLength={8}
                    required
                  />

                  <button
                    type="button"
                    style={styles.eyeButton}
                    onClick={() =>
                      setShowRegisterPassword((previous) => !previous)
                    }
                    aria-label={
                      showRegisterPassword ? "Hide password" : "Show password"
                    }
                  >
                    {showRegisterPassword ? (
                      <EyeOff size={19} />
                    ) : (
                      <Eye size={19} />
                    )}
                  </button>
                </div>

                <label style={styles.label}>Security Question</label>

                <select
                  style={authInputStyle}
                  value={securityQuestion}
                  onChange={(event) =>
                    setSecurityQuestion(event.target.value)
                  }
                  required
                >
                  <option value="">Choose a security question</option>
                  <option value="What is your mother's maiden name?">
                    What is your mother&apos;s maiden name?
                  </option>
                  <option value="What is the name of your first school?">
                    What is the name of your first school?
                  </option>
                  <option value="What is your favorite subject?">
                    What is your favorite subject?
                  </option>
                  <option value="What is your favorite color?">
                    What is your favorite color?
                  </option>
                </select>

                <label style={styles.label}>Security Answer</label>

                <input
                  style={authInputStyle}
                  type="text"
                  placeholder="Enter your security answer"
                  value={securityAnswer}
                  onChange={(event) => setSecurityAnswer(event.target.value)}
                  required
                />

                {authError && <div style={authErrorStyle}>{authError}</div>}

                <button
                  type="submit"
                  style={{
                    ...styles.primaryButton,
                    opacity: authLoading ? 0.7 : 1,
                  }}
                  disabled={authLoading}
                >
                  {authLoading ? (
                    <Loader2 size={18} className="animate-spin" />
                  ) : (
                    <UserPlus size={18} />
                  )}

                  {authLoading ? "Submitting..." : "Submit Registration"}
                </button>
              </form>

              <div style={styles.authLinks}>
                <p>
                  Already have an account?{" "}
                  <button
                    type="button"
                    style={authTextButtonStyle}
                    onClick={() => {
                      setAuthError("");
                      setAuthMode("login");
                    }}
                  >
                    Sign In
                  </button>
                </p>
              </div>
            </>
          )}

          {authMode === "forgot" && (
            <>
              <div style={styles.formHeading}>
                <div
                  style={{
                    ...styles.forgotIcon,
                    background: darkMode ? "#263449" : "#eef2ff",
                    color: darkMode ? "#93c5fd" : "#1f3a6b",
                  }}
                >
                  <KeyRound size={25} />
                </div>

                <h2>Reset Password</h2>
                <p>Recover your account using your security question.</p>
              </div>

              {!showForgotQuestion ? (
                <form onSubmit={handleGetSecurityQuestion}>
                  <label style={styles.label}>Username</label>

                  <input
                    style={authInputStyle}
                    type="text"
                    placeholder="Enter your username"
                    value={forgotUsername}
                    onChange={(event) => {
                      setForgotUsername(event.target.value);
                      setForgotQuestion("");
                      setShowForgotQuestion(false);
                    }}
                    required
                  />

                  {authError && <div style={authErrorStyle}>{authError}</div>}

                  <button
                    type="submit"
                    style={styles.primaryButton}
                    disabled={authLoading}
                  >
                    {authLoading ? (
                      <Loader2 size={18} className="animate-spin" />
                    ) : (
                      <KeyRound size={18} />
                    )}

                    {authLoading ? "Please wait..." : "Continue"}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleResetPassword}>
                  <div
                    style={{
                      ...styles.questionBox,
                      background: darkMode ? "#263449" : "#f1f5f9",
                      color: darkMode ? "#bfdbfe" : "#1f3a6b",
                    }}
                  >
                    {forgotQuestion}
                  </div>

                  <label style={styles.label}>Security Answer</label>

                  <input
                    style={authInputStyle}
                    type="text"
                    placeholder="Enter your security answer"
                    value={forgotAnswer}
                    onChange={(event) => setForgotAnswer(event.target.value)}
                    required
                  />

                  <label style={styles.label}>New Password</label>

                  <input
                    style={authInputStyle}
                    type="password"
                    autoComplete="new-password"
                    placeholder="Minimum 8 characters"
                    value={newPassword}
                    onChange={(event) => setNewPassword(event.target.value)}
                    minLength={8}
                    required
                  />

                  {authError && <div style={authErrorStyle}>{authError}</div>}

                  <button
                    type="submit"
                    style={styles.primaryButton}
                    disabled={authLoading}
                  >
                    {authLoading ? (
                      <Loader2 size={18} className="animate-spin" />
                    ) : (
                      <KeyRound size={18} />
                    )}

                    {authLoading ? "Resetting..." : "Reset Password"}
                  </button>
                </form>
              )}

              <div style={styles.authLinks}>
                <button
                  type="button"
                  style={authTextButtonStyle}
                  onClick={() => {
                    setAuthError("");
                    setAuthMode("login");
                    setShowForgotQuestion(false);
                    setForgotQuestion("");
                    setForgotAnswer("");
                    setNewPassword("");
                  }}
                >
                  Back to Sign In
                </button>
              </div>
            </>
          )}

          <div
            style={{
              ...styles.authFooter,
              color: "#94a3b8",
            }}
          >
            <ShieldCheck size={15} />
            <span>Marikina Polytechnic College</span>
          </div>
        </div>
      </div>
    );
  }

  if (!isUserRole(currentUser.role)) {
    return (
      <div
        style={{
          ...styles.loadingScreen,
          background: darkMode ? "#172030" : "#f2f4f8",
          color: darkMode ? "#f8fafc" : "#1f3a6b",
        }}
      >
        <ShieldCheck size={42} />
        <h2>Invalid Account Role</h2>
        <p>Please contact the system administrator.</p>
        <button
          type="button"
          style={styles.primaryButton}
          onClick={handleLogout}
        >
          Return to Login
        </button>
      </div>
    );
  }

  return (
    <div
      className={darkMode ? "app-dark" : "app-light"}
      style={{
        minHeight: "100vh",
        background: darkMode ? "#172030" : "#f2f4f8",
        color: darkMode ? "#f8fafc" : "#172033",
        transition: "background 0.25s ease, color 0.25s ease",
      }}
    >
      {currentUser.role === "student" && (
        <DashboardLayout
          user={currentUser}
          role="student"
          activePage={activePage}
          setActivePage={setActivePage}
          onLogout={handleLogout}
          darkMode={darkMode}
          setDarkMode={setDarkMode}
        >
          <StudentDashboard
            {...commonDashboardProps}
            currentUser={currentUser}
            myResults={myResults}
            myAvg={myAvg}
            getRank={getRank}
            plannerTasks={plannerTasks}
            setPlannerTasks={updatePlannerTasks}
            consultations={consultations}
            setConsultations={updateConsultations}
            quizState={quizState}
            setQuizState={setQuizState}
            startQuiz={startQuiz}
            handleQuizAnswer={handleQuizAnswer}
            nextQuizQuestion={nextQuizQuestion}
            selectedExercise={selectedExercise}
            setSelectedExercise={setSelectedExercise}
            labCode={labCode}
            setLabCode={setLabCode}
            labOutput={labOutput}
            setLabOutput={setLabOutput}
            isRunning={isRunningCode}
            runStatus={codeResultStatus}
            runPythonCode={runPythonCode}
            setSelectedSubjectId={setSelectedSubjectId}
            selectedSubjectId={selectedSubjectId}
          />
        </DashboardLayout>
      )}

      {currentUser.role === "professor" && (
        <DashboardLayout
          user={currentUser}
          role="professor"
          activePage={activePage}
          setActivePage={setActivePage}
          onLogout={handleLogout}
          darkMode={darkMode}
          setDarkMode={setDarkMode}
        >
          <ProfessorDashboardRaw {...commonDashboardProps} />
        </DashboardLayout>
      )}

      {currentUser.role === "admin" && (
        <DashboardLayout
          user={currentUser}
          role="admin"
          activePage={activePage}
          setActivePage={setActivePage}
          onLogout={handleLogout}
          darkMode={darkMode}
          setDarkMode={setDarkMode}
        >
          <AdminDashboard {...commonDashboardProps} />
        </DashboardLayout>
      )}

      {loadingDatabase && (
        <div
          style={{
            ...styles.databaseLoading,
            background: darkMode ? "#263449" : "#ffffff",
            color: darkMode ? "#f8fafc" : "#1f3a6b",
          }}
          role="status"
          aria-live="polite"
        >
          <Loader2 size={16} className="animate-spin" />
          Loading database...
        </div>
      )}

      {toast && (
        <div role="status" aria-live="polite" style={styles.toast}>
          <ShieldCheck size={17} />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
};

const styles: Record<string, React.CSSProperties> = {
  loadingScreen: {
    minHeight: "100vh",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    gap: 15,
    fontFamily: "DM Sans, sans-serif",
    padding: 20,
    textAlign: "center",
  },
  authPage: {
    minHeight: "100vh",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    padding: 20,
    fontFamily: "DM Sans, sans-serif",
    transition: "background 0.25s ease",
    boxSizing: "border-box",
  },
  authCard: {
    width: "100%",
    maxWidth: 450,
    maxHeight: "90vh",
    overflowY: "auto",
    borderRadius: 18,
    padding: "35px 32px",
    boxShadow: "0 20px 60px rgba(0,0,0,0.2)",
    boxSizing: "border-box",
    transition: "background 0.25s ease, color 0.25s ease",
  },
  logoContainer: {
    textAlign: "center",
    marginBottom: 28,
  },
  logo: {
    width: 65,
    height: 65,
    borderRadius: 18,
    background: "#1f3a6b",
    color: "#ffffff",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    margin: "0 auto 12px",
  },
  brandTitle: {
    fontSize: 29,
    fontWeight: 800,
    color: "#1f3a6b",
    margin: "0 0 5px",
    fontFamily: "Manrope, sans-serif",
  },
  brandSubtitle: {
    fontSize: 13,
    color: "#718096",
    margin: 0,
  },
  formHeading: {
    textAlign: "center",
    marginBottom: 25,
  },
  label: {
    display: "block",
    fontSize: 13,
    fontWeight: 700,
    color: "inherit",
    marginBottom: 7,
    marginTop: 15,
  },
  input: {
    width: "100%",
    minHeight: 44,
    boxSizing: "border-box",
    padding: "11px 13px",
    borderRadius: 8,
    border: "1px solid #cbd5e1",
    background: "#ffffff",
    color: "#172033",
    fontSize: 13,
    fontFamily: "DM Sans, sans-serif",
    outline: "none",
    marginBottom: 5,
  },
  passwordWrapper: {
    position: "relative",
    marginBottom: 5,
  },
  eyeButton: {
    position: "absolute",
    right: 12,
    top: 11,
    border: "none",
    background: "transparent",
    color: "#64748b",
    cursor: "pointer",
  },
  primaryButton: {
    width: "100%",
    minHeight: 46,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    gap: 9,
    border: "none",
    borderRadius: 9,
    background: "#1f3a6b",
    color: "#ffffff",
    fontSize: 14,
    fontWeight: 700,
    cursor: "pointer",
    marginTop: 20,
    fontFamily: "DM Sans, sans-serif",
  },
  authLinks: {
    textAlign: "center",
    marginTop: 20,
    fontSize: 13,
    color: "#64748b",
  },
  textButton: {
    border: "none",
    background: "transparent",
    color: "#1f3a6b",
    fontWeight: 700,
    cursor: "pointer",
    fontSize: 13,
    padding: 3,
  },
  errorMessage: {
    background: "#fff1f0",
    border: "1px solid #fecaca",
    color: "#b91c1c",
    borderRadius: 8,
    padding: 11,
    fontSize: 13,
    marginTop: 14,
  },
  noticeMessage: {
    display: "flex",
    alignItems: "flex-start",
    gap: 8,
    border: "1px solid #fde68a",
    borderRadius: 8,
    padding: 11,
    fontSize: 13,
    lineHeight: 1.45,
    marginBottom: 14,
  },
  authFooter: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    color: "#94a3b8",
    fontSize: 11,
    marginTop: 28,
  },
  forgotIcon: {
    width: 48,
    height: 48,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 14,
    background: "#eef2ff",
    color: "#1f3a6b",
    margin: "0 auto 12px",
  },
  questionBox: {
    padding: 14,
    borderRadius: 9,
    background: "#f1f5f9",
    color: "#1f3a6b",
    fontWeight: 700,
    fontSize: 14,
    marginBottom: 15,
  },
  themeButton: {
    position: "fixed",
    top: 13,
    right: 15,
    zIndex: 1300,
    width: 40,
    height: 40,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    border: "1px solid #dce2ea",
    borderRadius: 9,
    background: "#ffffff",
    color: "#1f3a6b",
    cursor: "pointer",
    transition: "all 0.2s ease",
  },
  databaseLoading: {
    position: "fixed",
    top: 60,
    right: 15,
    zIndex: 999,
    display: "flex",
    alignItems: "center",
    gap: 8,
    padding: "9px 13px",
    borderRadius: 8,
    boxShadow: "0 3px 12px rgba(0,0,0,0.1)",
    fontSize: 12,
  },
  toast: {
    position: "fixed",
    bottom: 25,
    right: 25,
    zIndex: 2000,
    display: "flex",
    alignItems: "center",
    gap: 9,
    background: "#142850",
    color: "#ffffff",
    padding: "13px 20px",
    borderRadius: 9,
    boxShadow: "0 5px 20px rgba(0,0,0,0.2)",
    fontSize: 13,
    maxWidth: "calc(100vw - 50px)",
  },
};

export default App;
import type { LucideIcon } from "lucide-react";
import {
  BookOpen,
  Calendar as CalendarIcon,
  Award,
  Terminal,
  BarChart3,
  Users,
  FileText,
  Bell,
  Download,
  Layers,
  Server,
} from "lucide-react";

export type Role = "student" | "professor" | "admin";

export interface NavItem {
  id: string;
  label: string;
  icon: LucideIcon;
}

export const STUDENT_NAV: NavItem[] = [
  { id: "overview", label: "Overview", icon: BookOpen },
  { id: "profile", label: "Profile", icon: Users },
  { id: "planner", label: "Study Planner", icon: CalendarIcon },
  { id: "performance", label: "Performance", icon: BarChart3 },
  { id: "consultations", label: "Consultations", icon: CalendarIcon },
  { id: "subjects", label: "Subjects", icon: Layers },
  { id: "assessment", label: "Quizzes", icon: Award },
  { id: "lab", label: "Python Lab", icon: Terminal },
  { id: "grades", label: "Grades", icon: FileText },
  { id: "notifications", label: "Notifications", icon: Bell },

];

export const PROFESSOR_NAV: NavItem[] = [
  { id: "overview", label: "Overview", icon: BookOpen },
  { id: "consultations", label: "Consultations", icon: CalendarIcon },
  { id: "announcements", label: "Announcements", icon: FileText },
  { id: "students", label: "Students", icon: Users },
  { id: "subjects", label: "Subjects", icon: Layers },
  { id: "assessments", label: "Assessments", icon: Award },
  { id: "reports", label: "Reports & Analytics", icon: Download },
];

export const ADMIN_NAV: NavItem[] = [
  { id: "overview", label: "Control Center", icon: Server },
  { id: "users", label: "User Accounts", icon: Users },
  { id: "system_logs", label: "Audit Logs", icon: Terminal },
  { id: "database", label: "Database Management", icon: Layers },
];

export const NAV_BY_ROLE: Record<Role, NavItem[]> = {
  student: STUDENT_NAV,
  professor: PROFESSOR_NAV,
  admin: ADMIN_NAV,
};

export const ROLE_LABEL: Record<Role, string> = {
  student: "STUDENT DASHBOARD",
  professor: "FACULTY DASHBOARD",
  admin: "ADMIN DASHBOARD",
};

export const getValidPageForRole = (role: Role, page?: string): string => {
  const items = NAV_BY_ROLE[role] ?? STUDENT_NAV;
  return items.some((item) => item.id === page) ? (page as string) : "overview";
};
import React, { useEffect, useMemo, useState } from "react";
import {
  BarChart3,
  Bell,
  BookOpen,
  CalendarCheck,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Database,
  FileText,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  Moon,
  ScrollText,
  Settings,
  Sun,
  Terminal,
  Trophy,
  User,
  UserCheck,
  Users,
  X,
} from "lucide-react";

/* =========================================================
   TYPES & CONSTANTS
========================================================= */

export type UserRole = "student" | "professor" | "admin";

interface DashboardUser {
  name?: string;
  full_name?: string;
  username?: string;
  email?: string;
  avatar?: string;
}

interface DashboardLayoutProps {
  user: DashboardUser | null;
  role: UserRole;
  activePage: string;
  setActivePage: (page: string) => void;
  onLogout: () => void | Promise<void>;
  darkMode: boolean;
  setDarkMode: React.Dispatch<React.SetStateAction<boolean>>;
  notifications?: any[];
  children: React.ReactNode;
}

interface MenuItem {
  id: string;
  label: string;
  icon: React.ElementType;
  matchPages?: string[];
}

interface MenuSection {
  title: string;
  items: MenuItem[];
}

const SIDEBAR_STORAGE_KEY = "edutrack.sidebar.collapsed";

const ROLE_CONFIG: Record<
  UserRole,
  {
    label: string;
    portalSubtitle: string;
    badgeTone: string;
    hasNotifications: boolean;
  }
> = {
  student: {
    label: "Student Account",
    portalSubtitle: "MPC Student Portal",
    badgeTone:
      "border-teal-200 bg-teal-50 text-teal-800 dark:border-teal-800/60 dark:bg-teal-950/50 dark:text-teal-300",
    hasNotifications: true,
  },
  professor: {
    label: "Faculty Account",
    portalSubtitle: "MPC Faculty Portal",
    badgeTone:
      "border-violet-200 bg-violet-50 text-violet-800 dark:border-violet-800/60 dark:bg-violet-950/50 dark:text-violet-300",
    hasNotifications: true,
  },
  admin: {
    label: "System Administrator",
    portalSubtitle: "MPC Admin Portal",
    badgeTone:
      "border-amber-300/80 bg-amber-50 text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/50 dark:text-amber-300",
    hasNotifications: false,
  },
};

const MENU_SECTIONS: Record<UserRole, MenuSection[]> = {
  student: [
    {
      title: "Overview",
      items: [
        { id: "overview", label: "Dashboard", icon: LayoutDashboard },
        { id: "profile", label: "My Profile", icon: User },
      ],
    },
    {
      title: "Academics",
      items: [
        { id: "subjects", label: "My Subjects", icon: BookOpen },
        { id: "assessment", label: "Assessments", icon: ClipboardList },
        { id: "lab", label: "Python Practice Lab", icon: Terminal },
        { id: "grades", label: "My Grades", icon: FileText },
        { id: "performance", label: "Performance", icon: BarChart3 },
      ],
    },
    {
      title: "Schedule & Updates",
      items: [
        { id: "planner", label: "Study Planner", icon: CalendarDays },
        { id: "consultations", label: "Consultations", icon: CalendarCheck },
        { id: "notifications", label: "Notifications", icon: Bell },
  
      ],
    },
  ],

  professor: [
    {
      title: "Overview",
      items: [
        { id: "overview", label: "Dashboard", icon: LayoutDashboard },
        { id: "profile", label: "My Profile", icon: User },
      ],
    },
    {
      title: "Teaching & Evaluation",
      items: [
        { id: "subjects", label: "My Subjects", icon: BookOpen },
        { id: "students", label: "Students", icon: Users },
        { id: "assessments", label: "Assessments", icon: ClipboardList },
        { id: "reports", label: "Reports & Analytics", icon: BarChart3 },
      ],
    },
    {
      title: "Communication",
      items: [
        { id: "consultations", label: "Consultations", icon: CalendarCheck },
        { id: "announcements", label: "Announcements", icon: Megaphone },
        { id: "notifications", label: "Notifications", icon: Bell },
      ],
    },
  ],

  admin: [
    {
      title: "Overview",
      items: [
        { id: "overview", label: "Dashboard", icon: LayoutDashboard },
        { id: "profile", label: "My Profile", icon: User },
      ],
    },
    {
      title: "Directory & Academics",
      items: [
        { id: "users", label: "User Management", icon: Users },
        { id: "students", label: "Students", icon: GraduationCap },
        { id: "professors", label: "Professors", icon: UserCheck },
        {
          id: "courses",
          label: "Courses & Departments",
          icon: GraduationCap,
          matchPages: ["courses", "course_management"],
        },
      
        { id: "assessments", label: "Assessments", icon: ClipboardList },
      ],
    },
    {
      title: "System & Analytics",
      items: [
        { id: "announcements", label: "Announcements", icon: Megaphone },
        { id: "reports", label: "Reports & Analytics", icon: BarChart3 },
        { id: "database", label: "Database", icon: Database },
        { id: "system_logs", label: "System Logs", icon: ScrollText },
        { id: "settings", label: "System Settings", icon: Settings },
      ],
    },
  ],
};

/* =========================================================
   COMPONENT
========================================================= */

const DashboardLayout: React.FC<DashboardLayoutProps> = ({
  user,
  role,
  activePage,
  setActivePage,
  onLogout,
  darkMode,
  setDarkMode,
  notifications = [],
  children,
}) => {
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SIDEBAR_STORAGE_KEY) === "true";
    } catch {
      return false;
    }
  });
  const [mobileOpen, setMobileOpen] = useState(false);

  const roleMeta = ROLE_CONFIG[role] ?? ROLE_CONFIG.student;
  const sections = MENU_SECTIONS[role] ?? MENU_SECTIONS.student;

  const displayName =
    user?.name?.trim() ||
    user?.full_name?.trim() ||
    user?.username?.trim() ||
    "User";

  const initials = useMemo(() => {
    const letters = displayName
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part.charAt(0).toUpperCase())
      .join("");
    return letters || "U";
  }, [displayName]);

  const isMenuItemActive = (item: MenuItem) =>
    item.matchPages ? item.matchPages.includes(activePage) : activePage === item.id;

  const activeBreadcrumb = useMemo(() => {
    for (const section of sections) {
      const match = section.items.find((item) => isMenuItemActive(item));
      if (match) {
        return { sectionTitle: section.title, itemLabel: match.label };
      }
    }
    return { sectionTitle: "Overview", itemLabel: "Dashboard" };
  }, [sections, activePage]);

  const unreadCount = useMemo(() => {
    if (!Array.isArray(notifications)) return 0;
    return notifications.filter(
      (n: any) => !n.read_at && !n.is_read && !n.read
    ).length;
  }, [notifications]);

  const handleToggleCollapse = () => {
    setCollapsed((previous) => {
      const next = !previous;
      try {
        localStorage.setItem(SIDEBAR_STORAGE_KEY, String(next));
      } catch {
        // Ignore storage quota errors
      }
      return next;
    });
  };

  const handleNavigation = (page: string) => {
    setActivePage(page);
    setMobileOpen(false);
  };

  const handleLogoutClick = () => {
    setMobileOpen(false);
    void onLogout();
  };

  useEffect(() => {
    if (!mobileOpen) return;
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMobileOpen(false);
    };
    document.addEventListener("keydown", handleEscape);
    return () => document.removeEventListener("keydown", handleEscape);
  }, [mobileOpen]);

  useEffect(() => {
    document.body.style.overflow = mobileOpen ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [mobileOpen]);

  return (
    <div
      className={`dashboard-layout ${
        darkMode ? "theme-dark" : "theme-light"
      } ${collapsed ? "sidebar-collapsed" : ""}`}
    >
      {/* Mobile Backdrop */}
      {mobileOpen && (
        <button
          type="button"
          className="dashboard-overlay"
          onClick={() => setMobileOpen(false)}
          aria-label="Close navigation overlay"
          tabIndex={-1}
        />
      )}

      {/* Institutional Sidebar */}
      <aside
        id="dashboard-sidebar"
        className={`dashboard-sidebar ${collapsed ? "collapsed" : ""} ${
          mobileOpen ? "mobile-open" : ""
        }`}
        aria-label={`${role} sidebar`}
      >
        {/* Brand Header */}
        <div className="dashboard-brand">
          <button
            type="button"
            onClick={() => handleNavigation("overview")}
            className="flex min-w-0 flex-1 items-center gap-3 text-left focus:outline-none"
            title="Return to Dashboard"
          >
            <div className="dashboard-brand-icon shrink-0">
              <img
                src="/mpc.webp"
                alt="Marikina Polytechnic College Logo"
                className="dashboard-logo"
              />
            </div>

            {!collapsed && (
              <div className="dashboard-brand-text min-w-0">
                <strong className="tracking-tight">EduTrack</strong>
                <small className="truncate">{roleMeta.portalSubtitle}</small>
              </div>
            )}
          </button>

          <button
            type="button"
            className="sidebar-collapse"
            onClick={handleToggleCollapse}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? <ChevronRight size={17} /> : <ChevronLeft size={17} />}
          </button>

          <button
            type="button"
            className="sidebar-mobile-close"
            onClick={() => setMobileOpen(false)}
            aria-label="Close sidebar"
          >
            <X size={20} />
          </button>
        </div>

        {/* Grouped Navigation */}
        <nav
          className="dashboard-navigation"
          aria-label={`${role} navigation`}
        >
          {sections.map((section, sectionIndex) => (
            <div
              key={section.title}
              className={sectionIndex > 0 ? "mt-4" : undefined}
            >
              {!collapsed ? (
                <div className="dashboard-section-label">
                  {section.title.toUpperCase()}
                </div>
              ) : (
                sectionIndex > 0 && (
                  <div
                    className="mx-3 my-2.5 border-t border-slate-200/70 dark:border-slate-700/70"
                    aria-hidden="true"
                  />
                )
              )}

              <div className="space-y-1">
                {section.items.map((item) => {
                  const Icon = item.icon;
                  const isActive = isMenuItemActive(item);
                  const showBadge =
                    item.id === "notifications" && unreadCount > 0;

                  return (
                    <button
                      type="button"
                      key={item.id}
                      className={`dashboard-nav-link relative ${
                        isActive ? "active" : ""
                      }`}
                      onClick={() => handleNavigation(item.id)}
                      title={collapsed ? item.label : undefined}
                      aria-current={isActive ? "page" : undefined}
                    >
                      {/* Active Accent Indicator */}
                      {isActive && (
                        <span
                          aria-hidden="true"
                          className="absolute bottom-1.5 left-0 top-1.5 w-1 rounded-r-full bg-[#c9a227]"
                        />
                      )}

                      <span className="relative inline-flex shrink-0 items-center justify-center">
                        <Icon size={18} strokeWidth={isActive ? 2.3 : 1.9} />
                        {collapsed && showBadge && (
                          <span
                            aria-hidden="true"
                            className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-amber-500 ring-2 ring-white dark:ring-slate-900"
                          />
                        )}
                      </span>

                      {!collapsed && (
                        <span className="flex-1 truncate text-left">
                          {item.label}
                        </span>
                      )}

                      {!collapsed && showBadge && (
                        <span className="rounded-full bg-amber-600 px-2 py-0.5 text-[10px] font-extrabold leading-4 text-white">
                          {unreadCount > 99 ? "99+" : unreadCount}
                        </span>
                      )}

                      {collapsed && (
                        <span className="dashboard-tooltip">
                          {item.label}
                          {showBadge ? ` (${unreadCount})` : ""}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* Account & Sign Out Footer */}
        <div className="dashboard-sidebar-bottom">
          <button
            type="button"
            onClick={() => handleNavigation("profile")}
            className="dashboard-account w-full text-left transition hover:opacity-90"
            title="View Profile"
          >
            <div className="dashboard-avatar">
              {user?.avatar ? (
                <img src={user.avatar} alt={`${displayName} profile`} />
              ) : (
                initials
              )}
            </div>

            {!collapsed && (
              <div className="dashboard-account-info min-w-0">
                <strong className="truncate" title={displayName}>
                  {displayName}
                </strong>
                <small className="truncate">{roleMeta.label}</small>
              </div>
            )}
          </button>

          <button
            type="button"
            className="dashboard-logout"
            onClick={handleLogoutClick}
            title={collapsed ? "Sign Out" : undefined}
            aria-label="Sign out"
          >
            <LogOut size={17} />
            {!collapsed && <span>Sign Out</span>}
            {collapsed && <span className="dashboard-tooltip">Sign Out</span>}
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="dashboard-main">
        {/* Sticky Institutional Top Utility Bar */}
        <header className="dashboard-theme-only sticky top-0 z-20 flex items-center justify-between gap-4 border-b border-slate-200/80 bg-white/90 px-4 py-3 backdrop-blur-md dark:border-slate-800 dark:bg-slate-950/90 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              className="sidebar-mobile-open"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              aria-expanded={mobileOpen}
              aria-controls="dashboard-sidebar"
            >
              <Menu size={19} />
            </button>

            {/* Hierarchical Breadcrumb */}
            <nav
              aria-label="Breadcrumb"
              className="flex min-w-0 items-center gap-2 text-xs"
            >
              <span className="hidden font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 md:inline">
                {roleMeta.portalSubtitle}
              </span>
              <span className="hidden text-slate-300 dark:text-slate-700 md:inline">
                /
              </span>
              <span className="hidden font-semibold text-slate-500 dark:text-slate-400 sm:inline">
                {activeBreadcrumb.sectionTitle}
              </span>
              <span className="hidden text-slate-300 dark:text-slate-700 sm:inline">
                /
              </span>
              <span className="truncate font-extrabold text-slate-900 dark:text-white">
                {activeBreadcrumb.itemLabel}
              </span>
            </nav>
          </div>

          {/* Right Utility Actions */}
          <div className="flex shrink-0 items-center gap-2 sm:gap-2.5">
            <span className="hidden rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-bold tracking-wide text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 lg:inline-flex">
              A.Y. 2026–2027
            </span>

            <span
              className={`hidden rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider sm:inline-flex ${roleMeta.badgeTone}`}
            >
              {role}
            </span>

            {roleMeta.hasNotifications && (
              <button
                type="button"
                onClick={() => handleNavigation("notifications")}
                aria-label={
                  unreadCount > 0
                    ? `Notifications (${unreadCount} unread)`
                    : "Notifications"
                }
                title="Notifications"
                className="relative inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
              >
                <Bell size={17} />
                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-amber-600 px-1 text-[10px] font-extrabold text-white">
                    {unreadCount > 9 ? "9+" : unreadCount}
                  </span>
                )}
              </button>
            )}

            <button
              type="button"
              className="dashboard-theme-toggle"
              onClick={() => setDarkMode((prev) => !prev)}
              title={darkMode ? "Switch to light mode" : "Switch to dark mode"}
              aria-label={
                darkMode ? "Switch to light mode" : "Switch to dark mode"
              }
              aria-pressed={darkMode}
            >
              {darkMode ? <Sun size={18} /> : <Moon size={18} />}
            </button>

            <button
              type="button"
              onClick={() => handleNavigation("profile")}
              title={`${displayName} — View Profile`}
              className="hidden items-center gap-2 rounded-xl border border-slate-200 bg-white py-1 pl-1.5 pr-3 text-left transition hover:border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700 md:inline-flex"
            >
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#1f3a6b] text-[11px] font-extrabold text-white dark:bg-[#c9a227] dark:text-[#142850]">
                {initials}
              </span>
              <span className="max-w-[120px] truncate text-xs font-bold text-slate-800 dark:text-slate-100">
                {displayName.split(" ")[0]}
              </span>
            </button>
          </div>
        </header>

        <div className="dashboard-content">{children}</div>
      </main>
    </div>
  );
};

export default DashboardLayout;
import {
  BadgeCheck,
  Bell,
  BookOpen,
  Bot,
  BriefcaseBusiness,
  CalendarDays,
  CalendarPlus,
  Camera,
  CheckCircle2,
  ChevronRight,
  Clock3,
  Cloud,
  CloudOff,
  FileText,
  Gavel,
  GraduationCap,
  HandHeart,
  Library,
  LockKeyhole,
  LogIn,
  LogOut,
  LucideIcon,
  Mic,
  Network,
  Pencil,
  Plus,
  RefreshCw,
  Scale,
  School,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  TrendingUp,
  Undo2,
  Upload,
  UserPlus,
  Users,
  X,
  Zap,
} from "lucide-react";
import { CSSProperties, FormEvent, ReactNode, useEffect, useMemo, useRef, useState } from "react";
import {
  isAssistantApiEnabled,
  requestAssistantAction,
  type AssistantActionEnvelope,
  type AssistantConversationMessage,
} from "./lib/assistantApi";
import { isSupabaseConfigured, supabase, type CloudUser } from "./lib/supabase";

type ViewKey =
  | "dashboard"
  | "classes"
  | "degree"
  | "gpa"
  | "readings"
  | "organizations"
  | "service"
  | "network"
  | "management";

type CourseStatus = "past" | "current" | "future";
type WorkStatus = "done" | "in-progress" | "queued";

type Course = {
  id: string;
  code: string;
  title: string;
  term: string;
  credits: number;
  status: CourseStatus;
  professor: string;
  meeting: string;
  room: string;
  grade?: Grade;
  earnedGradePoints?: number;
  color: string;
  requirements: string[];
};

type Assignment = {
  id: string;
  courseId: string;
  title: string;
  dueDate: string;
  type: "Brief" | "Outline" | "Exam" | "Memo" | "Reading" | "Admin";
  status: WorkStatus;
  estimatedHours: number;
};

type Reading = {
  id: string;
  courseId: string;
  title: string;
  date: string;
  pages: string;
  status: WorkStatus;
};

type Organization = {
  id: string;
  name: string;
  role: string;
  category: string;
  hours: number;
  eventsAttended: number;
  accent: string;
  aliases: string[];
};

type LawEvent = {
  id: string;
  orgId?: string;
  title: string;
  start: string;
  location: string;
  status: "upcoming" | "attended";
  reminder: string;
};

type ServiceEntry = {
  id: string;
  organization: string;
  date: string;
  hours: number;
  supervisor: string;
  status: "verified" | "pending";
  notes: string;
};

type Connection = {
  id: string;
  name: string;
  title: string;
  organization: string;
  email: string;
  lastContact: string;
  nextStep: string;
  tags: string[];
  source: string;
};

type Activity = {
  id: string;
  type: "event" | "service" | "contact" | "assignment" | "system";
  text: string;
  at: string;
};

type ManagedProfile = {
  id: string;
  email: string;
  display_name: string | null;
  data: Pick<LawHubData, "usageSeconds"> | null;
  created_at: string;
  updated_at: string;
};

type AccessCode = {
  id: string;
  code: string;
  label: string | null;
  max_uses: number;
  uses: number;
  expires_at: string | null;
  disabled: boolean;
  created_at: string;
};

type LawHubData = {
  usageSeconds: number;
  courses: Course[];
  assignments: Assignment[];
  readings: Reading[];
  organizations: Organization[];
  events: LawEvent[];
  serviceEntries: ServiceEntry[];
  connections: Connection[];
  activities: Activity[];
};

type Grade =
  | "A"
  | "A-"
  | "B+"
  | "B"
  | "B-"
  | "C+"
  | "C"
  | "C-"
  | "D"
  | "F";

type AuthMode = "signin" | "signup";
type ActiveModal =
  | "syllabus"
  | "business-card"
  | "course"
  | "assignment"
  | "reading"
  | "event"
  | "service"
  | "organization"
  | null;

type AssistantResult = {
  title: string;
  detail: string;
  icon: LucideIcon;
};

type AssistantChatMessage = AssistantConversationMessage;

type DegreeAuditItem = {
  key: string;
  label: string;
  current: number;
  total: number;
  icon: LucideIcon;
  detail: string;
  source: string;
};

type DegreeAudit = {
  countedCourses: Course[];
  pastCredits: number;
  currentCredits: number;
  futureCredits: number;
  creditsCompleted: number;
  requiredCredits: number;
  experientialCredits: number;
  writingCourses: number;
  requirementItems: DegreeAuditItem[];
};

type SpeechRecognitionResultEventLike = Event & {
  results: {
    [index: number]: {
      [index: number]: {
        transcript: string;
      };
    };
  };
};

type SpeechRecognitionLike = {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((event: SpeechRecognitionResultEventLike) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
};

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

const STORAGE_KEY = "law-hub-state-v1";
const ADMIN_EMAIL = "sms579@uakron.edu";

const gradePoints: Record<Grade, number> = {
  A: 4,
  "A-": 3.7,
  "B+": 3.3,
  B: 3,
  "B-": 2.7,
  "C+": 2.3,
  C: 2,
  "C-": 1.7,
  D: 1,
  F: 0,
};

const baseNavItems: Array<{ key: ViewKey; label: string; icon: LucideIcon }> = [
  { key: "dashboard", label: "Command", icon: Scale },
  { key: "classes", label: "Classes", icon: School },
  { key: "degree", label: "Degree", icon: GraduationCap },
  { key: "gpa", label: "GPA", icon: TrendingUp },
  { key: "readings", label: "Readings", icon: BookOpen },
  { key: "organizations", label: "Organizations", icon: Users },
  { key: "service", label: "Service", icon: HandHeart },
  { key: "network", label: "Network", icon: Network },
];

const requirementTargets = [
  { key: "jdCredits", label: "J.D. credits", total: 88, icon: GraduationCap },
  { key: "requiredCredits", label: "Required credits", total: 40, icon: Gavel },
  { key: "experientialCredits", label: "Experiential credits", total: 6, icon: BriefcaseBusiness },
  { key: "writingCourses", label: "Writing requirement", total: 1, icon: FileText },
  { key: "serviceHours", label: "Pro bono hours", total: 30, icon: HandHeart },
];

const samplePrompts = [
  "Federalist Society meeting tomorrow at 7 PM",
  "Log 3 service hours with Akron Legal Clinic",
  "Add Civil Procedure reading for Wednesday",
  "Add attorney Jordan Ellis from OSBA as a contact",
];

const formatDate = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  weekday: "short",
});

const formatShortDate = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
});

const formatTime = new Intl.DateTimeFormat("en-US", {
  hour: "numeric",
  minute: "2-digit",
});

const ACTIVE_USAGE_FLUSH_MS = 10000;

function id(prefix: string) {
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

function daysFromNow(days: number, hour = 9, minute = 0) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  date.setHours(hour, minute, 0, 0);
  return date.toISOString();
}

function makeInitialData(): LawHubData {
  return {
    usageSeconds: 0,
    courses: [
      {
        id: "civ-pro",
        code: "LAW 601",
        title: "Civil Procedure",
        term: "Fall 2026",
        credits: 4,
        status: "current",
        professor: "Prof. McDonnell",
        meeting: "Mon/Wed 10:30 AM",
        room: "McDowell 160",
        color: "#2454c6",
        requirements: ["Required", "Bar-tested"],
      },
      {
        id: "contracts",
        code: "LAW 602",
        title: "Contracts",
        term: "Fall 2026",
        credits: 4,
        status: "current",
        professor: "Prof. Santos",
        meeting: "Tue/Thu 9:00 AM",
        room: "C. Blake 214",
        color: "#0f8b8d",
        requirements: ["Required", "Bar-tested"],
      },
      {
        id: "legal-analysis",
        code: "LAW 607",
        title: "Legal Analysis, Research & Writing",
        term: "Fall 2026",
        credits: 3,
        status: "current",
        professor: "Prof. Weaver",
        meeting: "Fri 11:00 AM",
        room: "Library Lab",
        color: "#9d9362",
        requirements: ["Required", "Writing"],
      },
      {
        id: "criminal-law",
        code: "LAW 603",
        title: "Criminal Law",
        term: "Spring 2026",
        credits: 3,
        status: "past",
        professor: "Prof. Blake",
        meeting: "Completed",
        room: "Akron Law",
        grade: "A-",
        color: "#8b4d9f",
        requirements: ["Required", "Bar-tested"],
      },
      {
        id: "property",
        code: "LAW 604",
        title: "Property",
        term: "Spring 2026",
        credits: 4,
        status: "past",
        professor: "Prof. Caldwell",
        meeting: "Completed",
        room: "Akron Law",
        grade: "B+",
        color: "#b65c00",
        requirements: ["Required", "Bar-tested"],
      },
      {
        id: "evidence",
        code: "LAW 711",
        title: "Evidence",
        term: "Spring 2027",
        credits: 3,
        status: "future",
        professor: "TBD",
        meeting: "Planned",
        room: "TBD",
        color: "#397367",
        requirements: ["Bar-tested", "Upper-level"],
      },
      {
        id: "professional-responsibility",
        code: "LAW 780",
        title: "Professional Responsibility",
        term: "Spring 2027",
        credits: 3,
        status: "future",
        professor: "TBD",
        meeting: "Planned",
        room: "TBD",
        color: "#c44536",
        requirements: ["Required", "MPRE"],
      },
    ],
    assignments: [
      {
        id: "a1",
        courseId: "civ-pro",
        title: "Rule 12 motion brief",
        dueDate: daysFromNow(2, 17),
        type: "Brief",
        status: "in-progress",
        estimatedHours: 3,
      },
      {
        id: "a2",
        courseId: "contracts",
        title: "Expectation damages problem set",
        dueDate: daysFromNow(3, 18),
        type: "Admin",
        status: "queued",
        estimatedHours: 2,
      },
      {
        id: "a3",
        courseId: "legal-analysis",
        title: "Objective memo research log",
        dueDate: daysFromNow(5, 12),
        type: "Memo",
        status: "queued",
        estimatedHours: 4,
      },
    ],
    readings: [
      {
        id: "r1",
        courseId: "civ-pro",
        title: "Personal jurisdiction: International Shoe through Ford",
        date: daysFromNow(1, 8),
        pages: "pp. 71-103",
        status: "in-progress",
      },
      {
        id: "r2",
        courseId: "contracts",
        title: "Consideration and bargain theory",
        date: daysFromNow(1, 8),
        pages: "pp. 204-236",
        status: "queued",
      },
      {
        id: "r3",
        courseId: "legal-analysis",
        title: "Synthesizing rule statements",
        date: daysFromNow(4, 8),
        pages: "chapter 6",
        status: "queued",
      },
    ],
    organizations: [
      {
        id: "fed-soc",
        name: "Federalist Society",
        role: "Member",
        category: "Legal policy",
        hours: 7,
        eventsAttended: 3,
        accent: "#2454c6",
        aliases: ["fed soc", "federalist"],
      },
      {
        id: "sba",
        name: "Student Bar Association",
        role: "1L Representative",
        category: "Leadership",
        hours: 12,
        eventsAttended: 6,
        accent: "#9d9362",
        aliases: ["sba", "student bar"],
      },
      {
        id: "moot-court",
        name: "Moot Court",
        role: "Prospective member",
        category: "Advocacy",
        hours: 4,
        eventsAttended: 2,
        accent: "#0f8b8d",
        aliases: ["moot"],
      },
    ],
    events: [
      {
        id: "e1",
        orgId: "fed-soc",
        title: "Federalist Society speaker dinner",
        start: daysFromNow(1, 19),
        location: "Akron Law Atrium",
        status: "upcoming",
        reminder: "30 min before",
      },
      {
        id: "e2",
        orgId: "sba",
        title: "SBA budget vote",
        start: daysFromNow(4, 12, 15),
        location: "Room 180",
        status: "upcoming",
        reminder: "1 hour before",
      },
      {
        id: "e3",
        orgId: "moot-court",
        title: "Oral advocacy workshop",
        start: daysFromNow(-8, 17),
        location: "Trial Courtroom",
        status: "attended",
        reminder: "Completed",
      },
    ],
    serviceEntries: [
      {
        id: "s1",
        organization: "Akron Legal Clinic",
        date: daysFromNow(-21, 13),
        hours: 4,
        supervisor: "M. Harper",
        status: "verified",
        notes: "Client intake support",
      },
      {
        id: "s2",
        organization: "Reentry Clinic volunteer desk",
        date: daysFromNow(-11, 9),
        hours: 5.5,
        supervisor: "D. Fox",
        status: "verified",
        notes: "Document review",
      },
      {
        id: "s3",
        organization: "Community Legal Aid",
        date: daysFromNow(-4, 14),
        hours: 9,
        supervisor: "A. Rivera",
        status: "pending",
        notes: "Housing clinic",
      },
    ],
    connections: [
      {
        id: "n1",
        name: "Hon. Elaine Porter",
        title: "Judge",
        organization: "Summit County Court of Common Pleas",
        email: "chambers@example.com",
        lastContact: daysFromNow(-14, 12),
        nextStep: "Send thank-you note after courthouse visit",
        tags: ["Judge", "Externship"],
        source: "SBA courthouse tour",
      },
      {
        id: "n2",
        name: "Jordan Ellis",
        title: "Associate Attorney",
        organization: "Roetzel & Andress",
        email: "jellis@example.com",
        lastContact: daysFromNow(-5, 18),
        nextStep: "Ask about summer clerkship timeline",
        tags: ["Civil litigation", "Akron alum"],
        source: "Federalist Society dinner",
      },
    ],
    activities: [
      {
        id: "act-1",
        type: "system",
        text: "Degree audit refreshed against Akron Law plan.",
        at: daysFromNow(-1, 16),
      },
      {
        id: "act-2",
        type: "event",
        text: "Federalist Society dinner synced to docket.",
        at: daysFromNow(-2, 11),
      },
    ],
  };
}

function makeEmptyData(): LawHubData {
  return {
    usageSeconds: 0,
    courses: [],
    assignments: [],
    readings: [],
    organizations: [],
    events: [],
    serviceEntries: [],
    connections: [],
    activities: [],
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizeLawHubData(value: unknown, fallback: LawHubData = makeEmptyData()): LawHubData {
  if (!isRecord(value)) return fallback;

  return {
    usageSeconds: typeof value.usageSeconds === "number" && Number.isFinite(value.usageSeconds)
      ? Math.max(0, value.usageSeconds)
      : fallback.usageSeconds,
    courses: Array.isArray(value.courses) ? (value.courses as Course[]) : fallback.courses,
    assignments: Array.isArray(value.assignments)
      ? (value.assignments as Assignment[])
      : fallback.assignments,
    readings: Array.isArray(value.readings) ? (value.readings as Reading[]) : fallback.readings,
    organizations: Array.isArray(value.organizations)
      ? (value.organizations as Organization[])
      : fallback.organizations,
    events: Array.isArray(value.events) ? (value.events as LawEvent[]) : fallback.events,
    serviceEntries: Array.isArray(value.serviceEntries)
      ? (value.serviceEntries as ServiceEntry[])
      : fallback.serviceEntries,
    connections: Array.isArray(value.connections)
      ? (value.connections as Connection[])
      : fallback.connections,
    activities: Array.isArray(value.activities) ? (value.activities as Activity[]) : fallback.activities,
  };
}

function formatActiveMinutes(seconds?: number | null) {
  const safeSeconds = Number.isFinite(seconds) ? Math.max(0, seconds as number) : 0;
  if (safeSeconds > 0 && safeSeconds < 60) return `${Math.floor(safeSeconds)} sec`;

  const minutes = Math.floor(safeSeconds / 60);
  if (minutes < 1) return "0 min";
  if (minutes < 60) return `${minutes} min`;

  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  return remainingMinutes ? `${hours} hr ${remainingMinutes} min` : `${hours} hr`;
}

function getProfileUsageSeconds(profile: ManagedProfile) {
  return Number.isFinite(profile.data?.usageSeconds) ? Math.max(0, profile.data?.usageSeconds ?? 0) : 0;
}

function readStoredData() {
  const fallback = makeInitialData();

  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (!stored) return fallback;
    return normalizeLawHubData(JSON.parse(stored), fallback);
  } catch {
    return fallback;
  }
}

function courseById(courses: Course[], courseId: string) {
  return courses.find((course) => course.id === courseId);
}

function calculateEarnedGradePoints(grade: Grade, credits: number) {
  return credits * gradePoints[grade];
}

function getEarnedGradePoints(course: { credits: number; grade?: Grade; earnedGradePoints?: number }) {
  if (!course.grade) return 0;
  if (Number.isFinite(course.earnedGradePoints)) return course.earnedGradePoints as number;
  return calculateEarnedGradePoints(course.grade, course.credits);
}

function formatGradePointInput(value?: number) {
  if (!Number.isFinite(value)) return "";
  return Number((value as number).toFixed(2)).toString();
}

function formatNameFromEmail(email: string) {
  const localPart = email.split("@")[0] || "Student";
  return localPart
    .replace(/[._-]+/g, " ")
    .replace(/\d+/g, "")
    .trim()
    .split(" ")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ") || "Student";
}

function getUserDisplayName(user: { email?: string; user_metadata?: Record<string, unknown> }) {
  const metadataName =
    typeof user.user_metadata?.display_name === "string"
      ? user.user_metadata.display_name
      : typeof user.user_metadata?.full_name === "string"
        ? user.user_metadata.full_name
        : "";
  return metadataName.trim() || formatNameFromEmail(user.email ?? "");
}

function getUserAccessCode(user: { user_metadata?: Record<string, unknown> }) {
  return typeof user.user_metadata?.access_code === "string" ? user.user_metadata.access_code : "";
}

function isAdminEmail(email: string) {
  return email.trim().toLowerCase() === ADMIN_EMAIL;
}

function normalizeAccessCode(code: string) {
  return code.trim().toUpperCase().replace(/\s+/g, "-");
}

function generateAccessCode() {
  const letters = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const chunk = () =>
    Array.from({ length: 4 }, () => letters[Math.floor(Math.random() * letters.length)]).join("");
  return `LAW-${chunk()}-${chunk()}`;
}

function calculateGpa(courses: Array<{ credits: number; grade?: Grade; earnedGradePoints?: number }>) {
  const graded = courses.filter((course) => course.grade);
  const credits = graded.reduce((sum, course) => sum + course.credits, 0);
  if (!credits) return { gpa: 0, credits: 0 };

  const points = graded.reduce((sum, course) => sum + getEarnedGradePoints(course), 0);

  return { gpa: points / credits, credits };
}

function parseCommandDate(command: string) {
  const lower = command.toLowerCase();
  const date = new Date();

  if (lower.includes("tomorrow")) {
    date.setDate(date.getDate() + 1);
  } else if (lower.includes("today")) {
    date.setDate(date.getDate());
  } else {
    const weekdays = [
      "sunday",
      "monday",
      "tuesday",
      "wednesday",
      "thursday",
      "friday",
      "saturday",
    ];
    const target = weekdays.findIndex((day) => lower.includes(day));
    if (target >= 0) {
      const current = date.getDay();
      let delta = target - current;
      if (delta <= 0) delta += 7;
      date.setDate(date.getDate() + delta);
    }
  }

  const timeMatch = lower.match(/\b(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)\b/);
  if (timeMatch) {
    const rawHour = Number(timeMatch[1]);
    const minutes = Number(timeMatch[2] ?? "0");
    const meridiem = timeMatch[3].replace(/\./g, "");
    let hour = rawHour;
    if (meridiem === "pm" && rawHour !== 12) hour += 12;
    if (meridiem === "am" && rawHour === 12) hour = 0;
    date.setHours(hour, minutes, 0, 0);
  } else {
    date.setHours(9, 0, 0, 0);
  }

  return date;
}

function titleCase(value: string) {
  return value
    .split(" ")
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(" ");
}

function cleanCommandTitle(command: string) {
  return command
    .replace(/\bi\s+(have|need|want|am|will)\b/gi, "")
    .replace(/\b(add|create|put|schedule|calendar|please|a|an|the)\b/gi, "")
    .replace(/\b(today|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/gi, "")
    .replace(/\bat\s+\d{1,2}(?::\d{2})?\s*(a\.?m\.?|p\.?m\.?)\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

function statusLabel(status: WorkStatus) {
  if (status === "done") return "Done";
  if (status === "in-progress") return "In progress";
  return "Queued";
}

function dateInputToIso(value: FormDataEntryValue | null, fallbackIso: string, time = "09:00") {
  const raw = typeof value === "string" ? value : "";
  if (!raw) return fallbackIso;
  return new Date(`${raw}T${time}:00`).toISOString();
}

function isoToDateInput(value?: string) {
  if (!value) return "";
  return new Date(value).toISOString().slice(0, 10);
}

function isoToTimeInput(value?: string) {
  if (!value) return "";
  return new Date(value).toTimeString().slice(0, 5);
}

function formString(form: FormData, key: string, fallback = "") {
  const value = form.get(key);
  return typeof value === "string" && value.trim() ? value.trim() : fallback;
}

function formNumber(form: FormData, key: string, fallback: number) {
  const value = Number(form.get(key));
  return Number.isFinite(value) ? value : fallback;
}

function formOptionalNumber(form: FormData, key: string) {
  const value = form.get(key);
  if (typeof value !== "string" || !value.trim()) return undefined;

  const number = Number(value);
  return Number.isFinite(number) ? number : undefined;
}

function splitList(value: string) {
  return value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function makeSlug(value: string, prefix: string) {
  const slug = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");

  return `${prefix}-${slug || Math.random().toString(36).slice(2, 8)}`;
}

function makeUniqueSlug(value: string, prefix: string, existingIds: string[]) {
  const base = makeSlug(value, prefix);
  if (!existingIds.includes(base)) return base;

  let index = 2;
  let next = `${base}-${index}`;
  while (existingIds.includes(next)) {
    index += 1;
    next = `${base}-${index}`;
  }
  return next;
}

function normalizeCourseStatus(value?: string | null): CourseStatus {
  if (value === "past" || value === "current" || value === "future") return value;

  const lower = value?.toLowerCase() ?? "";
  if (lower.includes("past") || lower.includes("completed") || lower.includes("previous")) return "past";
  if (lower.includes("current") || lower.includes("present") || lower.includes("taking")) return "current";
  return "future";
}

function normalizeGrade(value?: string | null): Grade | undefined {
  const grade = value?.trim().toUpperCase() as Grade | undefined;
  return grade && grade in gradePoints ? grade : undefined;
}

function normalizeRequirements(value?: string | null) {
  const requirements = (value || "Elective")
    .split(/,|;|\band\b|&/i)
    .map((item) => item.trim())
    .filter(Boolean);
  return requirements.length ? requirements : ["Elective"];
}

function adjustOrganizationEventCount(
  organization: Organization,
  oldEvent?: LawEvent,
  nextEvent?: LawEvent,
) {
  let eventsAttended = organization.eventsAttended;

  if (oldEvent?.orgId === organization.id && oldEvent.status === "attended") {
    eventsAttended -= 1;
  }

  if (nextEvent?.orgId === organization.id && nextEvent.status === "attended") {
    eventsAttended += 1;
  }

  return {
    ...organization,
    eventsAttended: Math.max(0, eventsAttended),
  };
}

function courseHasRequirement(course: Course, needle: string) {
  return course.requirements.some((requirement) =>
    requirement.toLowerCase().includes(needle.toLowerCase()),
  );
}

function sumCredits(courses: Course[]) {
  return courses.reduce((sum, course) => sum + course.credits, 0);
}

function pluralize(count: number, singular: string, plural = `${singular}s`) {
  return `${count} ${count === 1 ? singular : plural}`;
}

function formatAuditNumber(value: number) {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function buildDegreeAudit(courses: Course[], serviceHours: number): DegreeAudit {
  const countedCourses = courses.filter((course) => course.status === "past" || course.status === "current");
  const pastCourses = courses.filter((course) => course.status === "past");
  const currentCourses = courses.filter((course) => course.status === "current");
  const futureCourses = courses.filter((course) => course.status === "future");
  const requiredCourses = countedCourses.filter((course) => courseHasRequirement(course, "required"));
  const experientialCourses = countedCourses.filter((course) => courseHasRequirement(course, "experiential"));
  const writingCourses = countedCourses.filter((course) => courseHasRequirement(course, "writing"));
  const pastCredits = sumCredits(pastCourses);
  const currentCredits = sumCredits(currentCourses);
  const futureCredits = sumCredits(futureCourses);
  const creditsCompleted = pastCredits + currentCredits;
  const requiredCredits = sumCredits(requiredCourses);
  const experientialCredits = sumCredits(experientialCourses);
  const writingCourseCount = writingCourses.length;

  const requirementItems: DegreeAuditItem[] = requirementTargets.map((target) => {
    if (target.key === "jdCredits") {
      return {
        ...target,
        current: creditsCompleted,
        detail: `${pastCredits} past + ${currentCredits} current credits`,
        source: pluralize(countedCourses.length, "class", "classes"),
      };
    }

    if (target.key === "requiredCredits") {
      return {
        ...target,
        current: requiredCredits,
        detail: "Courses tagged Required",
        source: pluralize(requiredCourses.length, "class", "classes"),
      };
    }

    if (target.key === "experientialCredits") {
      return {
        ...target,
        current: experientialCredits,
        detail: "Courses tagged Experiential",
        source: pluralize(experientialCourses.length, "class", "classes"),
      };
    }

    if (target.key === "writingCourses") {
      return {
        ...target,
        current: writingCourseCount,
        detail: "Courses tagged Writing",
        source: pluralize(writingCourseCount, "class", "classes"),
      };
    }

    return {
      ...target,
      current: serviceHours,
      detail: "Logged in Service",
      source: pluralize(serviceHours, "hour"),
    };
  });

  return {
    countedCourses,
    pastCredits,
    currentCredits,
    futureCredits,
    creditsCompleted,
    requiredCredits,
    experientialCredits,
    writingCourses: writingCourseCount,
    requirementItems,
  };
}

function App() {
  const [activeView, setActiveView] = useState<ViewKey>("dashboard");
  const [data, setData] = useState<LawHubData>(readStoredData);
  const [assistantOpen, setAssistantOpen] = useState(() => window.innerWidth >= 1100);
  const [activeModal, setActiveModal] = useState<ActiveModal>(null);
  const [selectedConnectionId, setSelectedConnectionId] = useState<string | null>(null);
  const [editingCourseId, setEditingCourseId] = useState<string | null>(null);
  const [editingAssignmentId, setEditingAssignmentId] = useState<string | null>(null);
  const [editingReadingId, setEditingReadingId] = useState<string | null>(null);
  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const [editingServiceId, setEditingServiceId] = useState<string | null>(null);
  const [editingOrganizationId, setEditingOrganizationId] = useState<string | null>(null);
  const [assistantInput, setAssistantInput] = useState("");
  const [assistantResult, setAssistantResult] = useState<AssistantResult>({
    title: "Ready",
    detail: "Your Akron Law workspace is online.",
    icon: ShieldCheck,
  });
  const [assistantConversation, setAssistantConversation] = useState<AssistantChatMessage[]>([
    {
      role: "assistant",
      content: "Ask me about Law Hub, or tell me what to add to your school workspace.",
    },
  ]);
  const [listening, setListening] = useState(false);
  const [undoAction, setUndoAction] = useState<(() => void) | null>(null);
  const [cloudUser, setCloudUser] = useState<CloudUser | null>(null);
  const [cloudReady, setCloudReady] = useState(!isSupabaseConfigured);
  const [authChecked, setAuthChecked] = useState(!isSupabaseConfigured);
  const [isOnline, setIsOnline] = useState(() => navigator.onLine);
  const [syncStatus, setSyncStatus] = useState(
    isSupabaseConfigured ? "Cloud sign-in ready" : "Demo mode",
  );
  const [authMode, setAuthMode] = useState<AuthMode>("signin");
  const [authName, setAuthName] = useState("");
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authAccessCode, setAuthAccessCode] = useState("");
  const [authStatus, setAuthStatus] = useState("");
  const [rejoinCodeRequired, setRejoinCodeRequired] = useState(false);
  const [managedProfiles, setManagedProfiles] = useState<ManagedProfile[]>([]);
  const [accessCodes, setAccessCodes] = useState<AccessCode[]>([]);
  const [managementStatus, setManagementStatus] = useState("");
  const [newCodeLabel, setNewCodeLabel] = useState("");
  const [newCodeValue, setNewCodeValue] = useState(generateAccessCode);
  const [newCodeMaxUses, setNewCodeMaxUses] = useState("1");
  const pendingAccessCodeRef = useRef("");
  const activeUsageStartedAtRef = useRef<number | null>(null);
  const flushActiveUsageRef = useRef<() => void>(() => undefined);
  const [syllabusFileName, setSyllabusFileName] = useState("");
  const [cardFileName, setCardFileName] = useState("");
  const [scenarioGrades, setScenarioGrades] = useState<Record<string, Grade>>({
    "civ-pro": "B+",
    contracts: "A-",
    "legal-analysis": "A",
    evidence: "B+",
    "professional-responsibility": "A-",
  });

  const isAdmin = Boolean(cloudUser && isAdminEmail(cloudUser.email));
  const navItems = useMemo(
    () =>
      isAdmin
        ? [...baseNavItems, { key: "management" as ViewKey, label: "Management", icon: LockKeyhole }]
        : baseNavItems,
    [isAdmin],
  );

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  }, [data]);

  useEffect(() => {
    function handleOnline() {
      setIsOnline(true);
    }

    function handleOffline() {
      setIsOnline(false);
      if (isSupabaseConfigured) {
        setSyncStatus("Offline changes saved locally");
      }
    }

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  useEffect(() => {
    if (!supabase) return;

    let mounted = true;

    async function loadCloudWorkspace(user: CloudUser) {
      if (!supabase) return;

      setSyncStatus("Loading cloud workspace");
      const { data: profile, error } = await supabase
        .from("law_hub_profiles")
        .select("data, display_name")
        .eq("id", user.id)
        .maybeSingle();

      if (!mounted) return;

      if (error) {
        setSyncStatus("Cloud load failed");
        setAuthStatus(error.message);
        setCloudReady(true);
        return;
      }

      const displayName =
        typeof profile?.display_name === "string" && profile.display_name.trim()
          ? profile.display_name.trim()
          : user.displayName;

      setCloudUser({ ...user, displayName, accessStatus: "active" });

      if (profile) {
        setData(normalizeLawHubData(profile.data));
        setCloudReady(true);
        setSyncStatus("Cloud workspace ready");
        return;
      }

      const emptyWorkspace = makeEmptyData();
      setData(emptyWorkspace);

      if (isAdminEmail(user.email)) {
        await supabase.from("law_hub_profiles").upsert({
          id: user.id,
          email: user.email,
          display_name: displayName,
          access_status: "active",
          data: emptyWorkspace,
        });
      } else {
        const submittedCode = normalizeAccessCode(
          user.accessCode || pendingAccessCodeRef.current || "",
        );
        if (!submittedCode) {
          setCloudReady(false);
          setCloudUser(null);
          setRejoinCodeRequired(true);
          setAuthStatus("Enter a new access code to rejoin Law Hub.");
          setSyncStatus("Access code required");
          await supabase.auth.signOut();
          return;
        }

        const { error: redeemError } = await supabase.rpc("law_hub_redeem_access_code", {
          submitted_code: submittedCode,
          display_name_input: displayName,
        });

        if (redeemError) {
          setCloudReady(false);
          setCloudUser(null);
          setRejoinCodeRequired(true);
          setAuthStatus(redeemError.message);
          setSyncStatus("Access denied");
          await supabase.auth.signOut();
          return;
        }
      }

      setRejoinCodeRequired(false);
      pendingAccessCodeRef.current = "";
      setCloudReady(true);
      setSyncStatus("Cloud workspace ready");
    }

    supabase.auth.getSession().then(({ data: sessionData }) => {
      const user = sessionData.session?.user;
      if (!mounted) return;

      setAuthChecked(true);

      if (!user) {
        setCloudUser(null);
        setCloudReady(false);
        setSyncStatus("Sign in required");
        return;
      }

      const nextUser = {
        id: user.id,
        email: user.email ?? "Signed-in user",
        displayName: getUserDisplayName(user),
        accessCode: getUserAccessCode(user),
      };
      setCloudUser(nextUser);
      void loadCloudWorkspace(nextUser);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      const user = session?.user;

      setAuthChecked(true);

      if (!user) {
        setCloudUser(null);
        setCloudReady(false);
        setSyncStatus("Signed out");
        return;
      }

      const nextUser = {
        id: user.id,
        email: user.email ?? "Signed-in user",
        displayName: getUserDisplayName(user),
        accessCode: getUserAccessCode(user),
      };
      setCloudUser(nextUser);
      void loadCloudWorkspace(nextUser);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
    // New cloud profiles intentionally start empty instead of copying local demo data.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const client = supabase;
    if (!client || !cloudUser || !cloudReady) return;

    if (!isOnline) {
      setSyncStatus("Offline changes saved locally");
      return;
    }

    const saveTimer = window.setTimeout(async () => {
      setSyncStatus("Saving to cloud");
      const { error } = await client.from("law_hub_profiles").upsert({
        id: cloudUser.id,
        email: cloudUser.email,
        display_name: cloudUser.displayName,
        access_status: "active",
        data,
      });

      setSyncStatus(error ? "Cloud save failed" : "Saved to cloud");
      if (error) setAuthStatus(error.message);
    }, 700);

    return () => window.clearTimeout(saveTimer);
  }, [cloudReady, cloudUser, data, isOnline]);

  useEffect(() => {
    if (!cloudUser || !cloudReady) {
      activeUsageStartedAtRef.current = null;
      flushActiveUsageRef.current = () => undefined;
      return;
    }

    function flushActiveUsage() {
      const startedAt = activeUsageStartedAtRef.current;
      if (!startedAt) return;

      const now = Date.now();
      const elapsedSeconds = Math.floor((now - startedAt) / 1000);
      activeUsageStartedAtRef.current = now;

      if (elapsedSeconds <= 0) return;

      setData((current) => ({
        ...current,
        usageSeconds: Math.max(0, (current.usageSeconds ?? 0) + elapsedSeconds),
      }));
    }

    flushActiveUsageRef.current = flushActiveUsage;

    function syncVisibilityState() {
      if (document.visibilityState === "visible") {
        activeUsageStartedAtRef.current = Date.now();
        return;
      }

      flushActiveUsage();
      activeUsageStartedAtRef.current = null;
    }

    syncVisibilityState();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") flushActiveUsage();
    }, ACTIVE_USAGE_FLUSH_MS);

    document.addEventListener("visibilitychange", syncVisibilityState);
    window.addEventListener("pagehide", flushActiveUsage);
    window.addEventListener("beforeunload", flushActiveUsage);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", syncVisibilityState);
      window.removeEventListener("pagehide", flushActiveUsage);
      window.removeEventListener("beforeunload", flushActiveUsage);
      flushActiveUsage();
      flushActiveUsageRef.current = () => undefined;
      activeUsageStartedAtRef.current = null;
    };
  }, [cloudReady, cloudUser]);

  useEffect(() => {
    if (!isAdmin || !cloudUser) return;

    setManagedProfiles((current) =>
      current.map((profile) =>
        profile.id === cloudUser.id
          ? {
              ...profile,
              data: {
                ...(profile.data ?? {}),
                usageSeconds: data.usageSeconds,
              },
              updated_at: new Date().toISOString(),
            }
          : profile,
      ),
    );
  }, [cloudUser, data.usageSeconds, isAdmin]);

  useEffect(() => {
    if (!isAdmin || !cloudReady) return;
    void loadManagementData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin, cloudReady]);

  const stats = useMemo(() => {
    const currentGpa = calculateGpa(data.courses);
    const scenarioCourses = data.courses.map((course) =>
      course.grade ? course : { ...course, grade: scenarioGrades[course.id] },
    );
    const projectedGpa = calculateGpa(scenarioCourses);
    const serviceHours = data.serviceEntries.reduce((sum, entry) => sum + entry.hours, 0);
    const openAssignments = data.assignments.filter((item) => item.status !== "done");
    const upcomingEvents = data.events
      .filter((event) => new Date(event.start).getTime() >= Date.now())
      .sort((left, right) => new Date(left.start).getTime() - new Date(right.start).getTime());
    const degreeAudit = buildDegreeAudit(data.courses, serviceHours);

    return {
      currentGpa,
      projectedGpa,
      serviceHours,
      openAssignments,
      upcomingEvents,
      currentCourses: data.courses.filter((course) => course.status === "current"),
      futureCourses: data.courses.filter((course) => course.status === "future"),
      creditsCompleted: degreeAudit.creditsCompleted,
      degreeAudit,
    };
  }, [data, scenarioGrades]);

  async function handleAuthSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!supabase) {
      setAuthStatus("Add Supabase env vars to enable accounts.");
      return;
    }

    if (!authEmail || !authPassword) {
      setAuthStatus("Enter an email and password.");
      return;
    }

    if (authMode === "signup" && !authName.trim()) {
      setAuthStatus("Enter your name to create a workspace.");
      return;
    }

    const normalizedEmail = authEmail.trim().toLowerCase();
    const normalizedCode = normalizeAccessCode(authAccessCode);

    if (authMode === "signin" && rejoinCodeRequired && !isAdminEmail(normalizedEmail) && !normalizedCode) {
      setAuthStatus("Enter your new access code to rejoin Law Hub.");
      return;
    }

    if (!isAdminEmail(normalizedEmail) && (authMode === "signup" || normalizedCode)) {
      if (authMode === "signup" && !normalizedCode) {
        setAuthStatus("Enter an access code to create an account.");
        return;
      }

      const { data: isValidCode, error: codeError } = await supabase.rpc("law_hub_check_access_code", {
        submitted_code: normalizedCode,
      });

      if (codeError || !isValidCode) {
        setAuthStatus(codeError?.message || "That access code is not valid.");
        return;
      }
    }

    pendingAccessCodeRef.current = normalizedCode;
    setAuthStatus(authMode === "signin" ? "Signing in" : "Creating account");

    const result =
      authMode === "signin"
        ? await supabase.auth.signInWithPassword({
            email: normalizedEmail,
            password: authPassword,
          })
          : await supabase.auth.signUp({
            email: normalizedEmail,
            password: authPassword,
            options: {
              emailRedirectTo: window.location.origin,
              data: {
                display_name: authName.trim(),
                full_name: authName.trim(),
                access_code: isAdminEmail(normalizedEmail) ? "" : normalizedCode,
              },
            },
          });

    if (result.error) {
      pendingAccessCodeRef.current = "";
      setAuthStatus(result.error.message);
      return;
    }

    setRejoinCodeRequired(false);

    if (authMode === "signin" && normalizedCode) {
      await supabase.auth.updateUser({
        data: {
          access_code: normalizedCode,
        },
      });
    }

    setAuthPassword("");
    if (authMode === "signup" || normalizedCode) {
      setAuthName("");
      setAuthAccessCode("");
    }
    setAuthStatus(
      authMode === "signup"
        ? "Account created. Check email if confirmation is enabled."
        : "Signed in",
    );
  }

  async function handleSignOut() {
    if (!supabase) return;

    await supabase.auth.signOut();
    setCloudUser(null);
    setManagedProfiles([]);
    setAccessCodes([]);
    setRejoinCodeRequired(false);
    setAuthStatus("Signed out");
    setSyncStatus("Local demo active");
  }

  async function loadManagementData() {
    if (!supabase || !isAdmin) return;

    flushActiveUsageRef.current();
    setManagementStatus("Loading management data");
    const [profilesResult, codesResult] = await Promise.all([
      supabase
        .from("law_hub_profiles")
        .select("id, email, display_name, data, created_at, updated_at")
        .order("created_at", { ascending: false }),
      supabase
        .from("law_hub_access_codes")
        .select("id, code, label, max_uses, uses, expires_at, disabled, created_at")
        .order("created_at", { ascending: false }),
    ]);

    if (profilesResult.error || codesResult.error) {
      setManagementStatus(profilesResult.error?.message || codesResult.error?.message || "Management load failed");
      return;
    }

    setManagedProfiles((profilesResult.data ?? []) as ManagedProfile[]);
    setAccessCodes((codesResult.data ?? []) as AccessCode[]);
    setManagementStatus("Management data current");
  }

  async function handleAccessCodeCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !isAdmin) return;

    const code = normalizeAccessCode(newCodeValue || generateAccessCode());
    const maxUses = Math.max(1, Number.parseInt(newCodeMaxUses, 10) || 1);

    setManagementStatus("Creating access code");
    const { error } = await supabase.from("law_hub_access_codes").insert({
      code,
      label: newCodeLabel.trim() || null,
      max_uses: maxUses,
      created_by: cloudUser?.id,
    });

    if (error) {
      setManagementStatus(error.message);
      return;
    }

    setNewCodeLabel("");
    setNewCodeValue(generateAccessCode());
    setNewCodeMaxUses("1");
    setManagementStatus("Access code created");
    await loadManagementData();
  }

  async function handleProfileDelete(profile: ManagedProfile) {
    if (!supabase || !isAdmin || isAdminEmail(profile.email)) return;

    const confirmed = window.confirm(
      `Delete ${profile.display_name || profile.email} from Law Hub? This removes their workspace data. They can rejoin later only with a new access code.`,
    );

    if (!confirmed) return;

    setManagementStatus("Deleting user");
    const { error: authDeleteError } = await supabase.rpc("law_hub_delete_user", {
      target_user_id: profile.id,
    });

    if (authDeleteError) {
      const { error: profileDeleteError } = await supabase
        .from("law_hub_profiles")
        .delete()
        .eq("id", profile.id);

      if (profileDeleteError) {
        setManagementStatus(profileDeleteError.message || authDeleteError.message);
        return;
      }

      setManagedProfiles((current) => current.filter((item) => item.id !== profile.id));
      setManagementStatus("User removed from Law Hub. Their login can rejoin with a new code.");
      return;
    }

    setManagedProfiles((current) => current.filter((item) => item.id !== profile.id));
    setManagementStatus("User deleted");
    await loadManagementData();
  }

  async function handleAccessCodeDelete(code: AccessCode) {
    if (!supabase || !isAdmin) return;

    const confirmed = window.confirm(
      `Permanently delete access code ${code.code}? Anyone who has not already used it will no longer be able to sign up with it.`,
    );

    if (!confirmed) return;

    setManagementStatus("Deleting access code");
    const { error } = await supabase.from("law_hub_access_codes").delete().eq("id", code.id);

    if (error) {
      setManagementStatus(error.message);
      return;
    }

    setAccessCodes((current) => current.filter((item) => item.id !== code.id));
    setManagementStatus("Access code deleted");
    await loadManagementData();
  }

  function addActivity(type: Activity["type"], text: string) {
    setData((current) => ({
      ...current,
      activities: [
        {
          id: id("activity"),
          type,
          text,
          at: new Date().toISOString(),
        },
        ...current.activities,
      ].slice(0, 10),
    }));
  }

  function closeModal() {
    setActiveModal(null);
    setEditingCourseId(null);
    setEditingAssignmentId(null);
    setEditingReadingId(null);
    setEditingEventId(null);
    setEditingServiceId(null);
    setEditingOrganizationId(null);
    setSyllabusFileName("");
    setCardFileName("");
  }

  function handleSyllabusImport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const form = new FormData(event.currentTarget);
    const courseId = String(form.get("courseId") ?? data.courses[0].id);
    const course = courseById(data.courses, courseId) ?? data.courses[0];
    const readingTitle = String(form.get("readingTitle") || `${course.title} reading packet`);
    const assignmentTitle = String(form.get("assignmentTitle") || `${course.title} syllabus review`);
    const pages = String(form.get("pages") || "TBD");
    const note = String(form.get("note") || "Imported from syllabus workflow");
    const readingDate = dateInputToIso(form.get("readingDate"), daysFromNow(1, 8), "08:00");
    const assignmentDue = dateInputToIso(form.get("assignmentDue"), daysFromNow(2, 17), "17:00");

    const reading: Reading = {
      id: id("reading"),
      courseId: course.id,
      title: readingTitle,
      date: readingDate,
      pages,
      status: "queued",
    };
    const assignment: Assignment = {
      id: id("assignment"),
      courseId: course.id,
      title: assignmentTitle,
      dueDate: assignmentDue,
      type: assignmentTitle.toLowerCase().includes("memo") ? "Memo" : "Admin",
      status: "queued",
      estimatedHours: 2,
    };

    setData((current) => ({
      ...current,
      readings: [reading, ...current.readings],
      assignments: [assignment, ...current.assignments],
    }));
    setUndoAction(() => () =>
      setData((current) => ({
        ...current,
        readings: current.readings.filter((item) => item.id !== reading.id),
        assignments: current.assignments.filter((item) => item.id !== assignment.id),
      })),
    );
    addActivity("assignment", `Imported syllabus items for ${course.title}.`);
    setAssistantResult({
      title: "Syllabus imported",
      detail: `${course.title}: added one reading and one assignment. ${note}`,
      icon: Upload,
    });
    setActiveView("readings");
    setActiveModal(null);
    setSyllabusFileName("");
  }

  function handleBusinessCardImport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const form = new FormData(event.currentTarget);
    const name = String(form.get("name") || "New legal contact");
    const title = String(form.get("title") || "Legal contact");
    const organization = String(form.get("organization") || "Unknown organization");
    const nextStep = String(form.get("nextStep") || "Send a follow-up note");
    const tags = String(form.get("tags") || title)
      .split(",")
      .map((tag) => tag.trim())
      .filter(Boolean);
    const connection: Connection = {
      id: id("connection"),
      name,
      title,
      organization,
      email: String(form.get("email") || ""),
      lastContact: new Date().toISOString(),
      nextStep,
      tags: tags.length ? tags : ["Legal contact"],
      source: cardFileName ? `Business card: ${cardFileName}` : "Business card scanner",
    };

    setData((current) => ({
      ...current,
      connections: [connection, ...current.connections],
    }));
    setUndoAction(() => () =>
      setData((current) => ({
        ...current,
        connections: current.connections.filter((item) => item.id !== connection.id),
      })),
    );
    addActivity("contact", `Scanned ${connection.name} into network.`);
    setAssistantResult({
      title: "Business card saved",
      detail: `${connection.name} is now in your network with a follow-up task.`,
      icon: Camera,
    });
    setSelectedConnectionId(connection.id);
    setActiveView("network");
    setActiveModal(null);
    setCardFileName("");
  }

  function handleCourseCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const form = new FormData(event.currentTarget);
    const title = formString(form, "title", "New Law Course");
    const status = formString(form, "status", "future") as CourseStatus;
    const gradeValue = formString(form, "grade");
    const credits = formNumber(form, "credits", 3);
    const earnedGradePointsValue = formOptionalNumber(form, "earnedGradePoints");
    const existingCourse = editingCourseId
      ? data.courses.find((item) => item.id === editingCourseId)
      : undefined;
    const course: Course = {
      id: existingCourse?.id ?? makeSlug(title, "course"),
      code: formString(form, "code", "LAW TBD"),
      title,
      term: formString(form, "term", "Planned term"),
      credits,
      status,
      professor: formString(form, "professor", "TBD"),
      meeting: formString(form, "meeting", "Planned"),
      room: formString(form, "room", "TBD"),
      grade: gradeValue ? (gradeValue as Grade) : undefined,
      earnedGradePoints: gradeValue
        ? earnedGradePointsValue ?? calculateEarnedGradePoints(gradeValue as Grade, credits)
        : undefined,
      color: formString(form, "color", "#2454c6"),
      requirements: splitList(formString(form, "requirements", "Elective")),
    };

    if (existingCourse) {
      setData((current) => ({
        ...current,
        courses: current.courses.map((item) => (item.id === course.id ? course : item)),
      }));
      setUndoAction(() => () =>
        setData((current) => ({
          ...current,
          courses: current.courses.map((item) => (item.id === existingCourse.id ? existingCourse : item)),
        })),
      );
      addActivity("system", `Updated ${course.title}.`);
    } else {
      setData((current) => ({
        ...current,
        courses: [course, ...current.courses],
      }));
      setUndoAction(() => () =>
        setData((current) => ({
          ...current,
          courses: current.courses.filter((item) => item.id !== course.id),
        })),
      );
      addActivity("system", `Added ${course.title} to course plan.`);
    }

    setAssistantResult({
      title: existingCourse ? "Class updated" : "Class added",
      detail: `${course.title} is now in your ${course.term} plan.`,
      icon: School,
    });
    setActiveView("classes");
    setActiveModal(null);
    setEditingCourseId(null);
  }

  function handleAssignmentCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const form = new FormData(event.currentTarget);
    const courseId = formString(form, "courseId", data.courses[0].id);
    const course = courseById(data.courses, courseId) ?? data.courses[0];
    const dueDate = dateInputToIso(form.get("dueDate"), daysFromNow(2, 17), formString(form, "dueTime", "17:00"));
    const existingAssignment = editingAssignmentId
      ? data.assignments.find((item) => item.id === editingAssignmentId)
      : undefined;
    const assignment: Assignment = {
      id: existingAssignment?.id ?? id("assignment"),
      courseId: course.id,
      title: formString(form, "title", `${course.title} assignment`),
      dueDate,
      type: formString(form, "type", "Admin") as Assignment["type"],
      status: formString(form, "status", "queued") as WorkStatus,
      estimatedHours: formNumber(form, "estimatedHours", 2),
    };

    if (existingAssignment) {
      setData((current) => ({
        ...current,
        assignments: current.assignments.map((item) =>
          item.id === assignment.id ? assignment : item,
        ),
      }));
      setUndoAction(() => () =>
        setData((current) => ({
          ...current,
          assignments: current.assignments.map((item) =>
            item.id === existingAssignment.id ? existingAssignment : item,
          ),
        })),
      );
      addActivity("assignment", `Updated ${assignment.title}.`);
    } else {
      setData((current) => ({
        ...current,
        assignments: [assignment, ...current.assignments],
      }));
      setUndoAction(() => () =>
        setData((current) => ({
          ...current,
          assignments: current.assignments.filter((item) => item.id !== assignment.id),
        })),
      );
      addActivity("assignment", `Added ${assignment.title}.`);
    }

    setAssistantResult({
      title: existingAssignment ? "Assignment updated" : "Assignment added",
      detail: `${assignment.title} is due ${formatDate.format(new Date(dueDate))}.`,
      icon: FileText,
    });
    setActiveView("classes");
    setActiveModal(null);
    setEditingAssignmentId(null);
  }

  function handleReadingCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const form = new FormData(event.currentTarget);
    const courseId = formString(form, "courseId", data.courses[0].id);
    const course = courseById(data.courses, courseId) ?? data.courses[0];
    const existingReading = editingReadingId
      ? data.readings.find((item) => item.id === editingReadingId)
      : undefined;
    const reading: Reading = {
      id: existingReading?.id ?? id("reading"),
      courseId: course.id,
      title: formString(form, "title", `${course.title} reading`),
      date: dateInputToIso(form.get("date"), daysFromNow(1, 8), formString(form, "time", "08:00")),
      pages: formString(form, "pages", "TBD"),
      status: formString(form, "status", "queued") as WorkStatus,
    };

    if (existingReading) {
      setData((current) => ({
        ...current,
        readings: current.readings.map((item) => (item.id === reading.id ? reading : item)),
      }));
      setUndoAction(() => () =>
        setData((current) => ({
          ...current,
          readings: current.readings.map((item) =>
            item.id === existingReading.id ? existingReading : item,
          ),
        })),
      );
      addActivity("assignment", `Updated ${reading.title}.`);
    } else {
      setData((current) => ({
        ...current,
        readings: [reading, ...current.readings],
      }));
      setUndoAction(() => () =>
        setData((current) => ({
          ...current,
          readings: current.readings.filter((item) => item.id !== reading.id),
        })),
      );
      addActivity("assignment", `Added ${reading.title}.`);
    }

    setAssistantResult({
      title: existingReading ? "Reading updated" : "Reading added",
      detail: `${reading.title} is scheduled for ${formatDate.format(new Date(reading.date))}.`,
      icon: BookOpen,
    });
    setActiveView("readings");
    setActiveModal(null);
    setEditingReadingId(null);
  }

  function handleEventCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const form = new FormData(event.currentTarget);
    const orgId = formString(form, "orgId");
    const start = dateInputToIso(form.get("date"), daysFromNow(1, 19), formString(form, "time", "19:00"));
    const existingEvent = editingEventId
      ? data.events.find((item) => item.id === editingEventId)
      : undefined;
    const lawEvent: LawEvent = {
      id: existingEvent?.id ?? id("event"),
      orgId: orgId || undefined,
      title: formString(form, "title", "Law school event"),
      start,
      location: formString(form, "location", "TBD"),
      status: formString(form, "status", "upcoming") as LawEvent["status"],
      reminder: formString(form, "reminder", "30 min before"),
    };

    setData((current) => ({
      ...current,
      events: existingEvent
        ? current.events.map((item) => (item.id === lawEvent.id ? lawEvent : item))
        : [lawEvent, ...current.events],
      organizations: current.organizations.map((organization) =>
        adjustOrganizationEventCount(organization, existingEvent, lawEvent),
      ),
    }));
    setUndoAction(() => () =>
      setData((current) => ({
        ...current,
        events: existingEvent
          ? current.events.map((item) => (item.id === existingEvent.id ? existingEvent : item))
          : current.events.filter((item) => item.id !== lawEvent.id),
        organizations: current.organizations.map((organization) =>
          adjustOrganizationEventCount(organization, lawEvent, existingEvent),
        ),
      })),
    );
    addActivity("event", `${existingEvent ? "Updated" : "Added"} ${lawEvent.title}.`);
    setAssistantResult({
      title: existingEvent ? "Event updated" : "Event added",
      detail: `${lawEvent.title} is on your calendar for ${formatDate.format(new Date(start))}.`,
      icon: CalendarPlus,
    });
    setActiveView("organizations");
    setActiveModal(null);
    setEditingEventId(null);
  }

  function handleCourseDelete(courseId: string) {
    const course = data.courses.find((item) => item.id === courseId);
    if (!course) return;

    const relatedAssignments = data.assignments.filter((item) => item.courseId === courseId);
    const relatedReadings = data.readings.filter((item) => item.courseId === courseId);

    setData((current) => ({
      ...current,
      courses: current.courses.filter((item) => item.id !== courseId),
      assignments: current.assignments.filter((item) => item.courseId !== courseId),
      readings: current.readings.filter((item) => item.courseId !== courseId),
    }));
    setUndoAction(() => () =>
      setData((current) => ({
        ...current,
        courses: [course, ...current.courses],
        assignments: [...relatedAssignments, ...current.assignments],
        readings: [...relatedReadings, ...current.readings],
      })),
    );
    addActivity("system", `Deleted ${course.title}.`);
    setAssistantResult({
      title: "Class deleted",
      detail: `${course.title} and its linked work were removed. Undo is available.`,
      icon: Trash2,
    });
  }

  function handleAssignmentDelete(assignmentId: string) {
    const assignment = data.assignments.find((item) => item.id === assignmentId);
    if (!assignment) return;

    setData((current) => ({
      ...current,
      assignments: current.assignments.filter((item) => item.id !== assignmentId),
    }));
    setUndoAction(() => () =>
      setData((current) => ({
        ...current,
        assignments: [assignment, ...current.assignments],
      })),
    );
    addActivity("assignment", `Deleted ${assignment.title}.`);
    setAssistantResult({
      title: "Assignment deleted",
      detail: `${assignment.title} was removed. Undo is available.`,
      icon: Trash2,
    });
  }

  function handleReadingDelete(readingId: string) {
    const reading = data.readings.find((item) => item.id === readingId);
    if (!reading) return;

    setData((current) => ({
      ...current,
      readings: current.readings.filter((item) => item.id !== readingId),
    }));
    setUndoAction(() => () =>
      setData((current) => ({
        ...current,
        readings: [reading, ...current.readings],
      })),
    );
    addActivity("assignment", `Deleted ${reading.title}.`);
    setAssistantResult({
      title: "Reading deleted",
      detail: `${reading.title} was removed. Undo is available.`,
      icon: Trash2,
    });
    setActiveView("readings");
  }

  function handleEventDelete(eventId: string) {
    const lawEvent = data.events.find((item) => item.id === eventId);
    if (!lawEvent) return;

    setData((current) => ({
      ...current,
      events: current.events.filter((item) => item.id !== eventId),
      organizations: current.organizations.map((organization) =>
        adjustOrganizationEventCount(organization, lawEvent, undefined),
      ),
    }));
    setUndoAction(() => () =>
      setData((current) => ({
        ...current,
        events: [lawEvent, ...current.events],
        organizations: current.organizations.map((organization) =>
          adjustOrganizationEventCount(organization, undefined, lawEvent),
        ),
      })),
    );
    addActivity("event", `Deleted ${lawEvent.title}.`);
    setAssistantResult({
      title: "Event deleted",
      detail: `${lawEvent.title} was removed. Undo is available.`,
      icon: Trash2,
    });
  }

  function handleEventAttendanceToggle(eventId: string) {
    const lawEvent = data.events.find((item) => item.id === eventId);
    if (!lawEvent) return;

    const nextEvent: LawEvent = {
      ...lawEvent,
      status: lawEvent.status === "attended" ? "upcoming" : "attended",
      reminder: lawEvent.status === "attended" ? "30 min before" : "Completed",
    };

    setData((current) => ({
      ...current,
      events: current.events.map((item) => (item.id === eventId ? nextEvent : item)),
      organizations: current.organizations.map((organization) =>
        adjustOrganizationEventCount(organization, lawEvent, nextEvent),
      ),
    }));
    setUndoAction(() => () =>
      setData((current) => ({
        ...current,
        events: current.events.map((item) => (item.id === eventId ? lawEvent : item)),
        organizations: current.organizations.map((organization) =>
          adjustOrganizationEventCount(organization, nextEvent, lawEvent),
        ),
      })),
    );
    addActivity(
      "event",
      `${nextEvent.status === "attended" ? "Marked attended" : "Moved to upcoming"}: ${lawEvent.title}.`,
    );
    setAssistantResult({
      title: nextEvent.status === "attended" ? "Event attended" : "Event moved back",
      detail:
        nextEvent.status === "attended"
          ? `${lawEvent.title} moved into attended events.`
          : `${lawEvent.title} moved back to upcoming events.`,
      icon: nextEvent.status === "attended" ? CheckCircle2 : CalendarDays,
    });
    setActiveView("organizations");
  }

  function handleServiceCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const form = new FormData(event.currentTarget);
    const hours = formNumber(form, "hours", 1);
    const existingEntry = editingServiceId
      ? data.serviceEntries.find((item) => item.id === editingServiceId)
      : undefined;
    const entry: ServiceEntry = {
      id: existingEntry?.id ?? id("service"),
      organization: formString(form, "organization", "Law school service"),
      date: dateInputToIso(form.get("date"), new Date().toISOString(), "12:00"),
      hours,
      supervisor: formString(form, "supervisor", "Pending"),
      status: formString(form, "status", "pending") as ServiceEntry["status"],
      notes: formString(form, "notes", "Added from service ledger"),
    };

    if (existingEntry) {
      setData((current) => ({
        ...current,
        serviceEntries: current.serviceEntries.map((item) =>
          item.id === entry.id ? entry : item,
        ),
      }));
      setUndoAction(() => () =>
        setData((current) => ({
          ...current,
          serviceEntries: current.serviceEntries.map((item) =>
            item.id === existingEntry.id ? existingEntry : item,
          ),
        })),
      );
      addActivity("service", `Updated ${entry.organization} service hours.`);
    } else {
      setData((current) => ({
        ...current,
        serviceEntries: [entry, ...current.serviceEntries],
      }));
      setUndoAction(() => () =>
        setData((current) => ({
          ...current,
          serviceEntries: current.serviceEntries.filter((item) => item.id !== entry.id),
        })),
      );
      addActivity("service", `Logged ${hours} service hours with ${entry.organization}.`);
    }

    setAssistantResult({
      title: existingEntry ? "Service updated" : "Service logged",
      detail: `${hours} hours are recorded for ${entry.organization}.`,
      icon: HandHeart,
    });
    setActiveView("service");
    setActiveModal(null);
    setEditingServiceId(null);
  }

  function handleServiceDelete(serviceId: string) {
    const entry = data.serviceEntries.find((item) => item.id === serviceId);
    if (!entry) return;

    setData((current) => ({
      ...current,
      serviceEntries: current.serviceEntries.filter((item) => item.id !== serviceId),
    }));
    setUndoAction(() => () =>
      setData((current) => ({
        ...current,
        serviceEntries: [entry, ...current.serviceEntries],
      })),
    );
    addActivity("service", `Deleted ${entry.organization} service hours.`);
    setAssistantResult({
      title: "Service deleted",
      detail: `${entry.hours} hours for ${entry.organization} were removed. Undo is available.`,
      icon: Trash2,
    });
    setActiveView("service");
  }

  function handleOrganizationCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const form = new FormData(event.currentTarget);
    const name = formString(form, "name", "New Organization");
    const existingOrganization = editingOrganizationId
      ? data.organizations.find((item) => item.id === editingOrganizationId)
      : undefined;
    const organization: Organization = {
      id: existingOrganization?.id ?? makeSlug(name, "org"),
      name,
      role: formString(form, "role", "Member"),
      category: formString(form, "category", "Student organization"),
      hours: formNumber(form, "hours", 0),
      eventsAttended: formNumber(form, "eventsAttended", 0),
      accent: formString(form, "accent", "#2454c6"),
      aliases: splitList(formString(form, "aliases", name)),
    };

    if (existingOrganization) {
      setData((current) => ({
        ...current,
        organizations: current.organizations.map((item) =>
          item.id === organization.id ? organization : item,
        ),
      }));
      setUndoAction(() => () =>
        setData((current) => ({
          ...current,
          organizations: current.organizations.map((item) =>
            item.id === existingOrganization.id ? existingOrganization : item,
          ),
        })),
      );
      addActivity("system", `Updated ${organization.name}.`);
    } else {
      setData((current) => ({
        ...current,
        organizations: [organization, ...current.organizations],
      }));
      setUndoAction(() => () =>
        setData((current) => ({
          ...current,
          organizations: current.organizations.filter((item) => item.id !== organization.id),
        })),
      );
      addActivity("system", `Added ${organization.name}.`);
    }

    setAssistantResult({
      title: existingOrganization ? "Organization updated" : "Organization added",
      detail: `${organization.name} is now part of your law-school involvement tracker.`,
      icon: Users,
    });
    setActiveView("organizations");
    setActiveModal(null);
    setEditingOrganizationId(null);
  }

  function handleOrganizationDelete(organizationId: string) {
    const organization = data.organizations.find((item) => item.id === organizationId);
    if (!organization) return;

    const linkedEvents = data.events.filter((event) => event.orgId === organizationId);
    const linkedEventIds = new Set(linkedEvents.map((event) => event.id));

    setData((current) => ({
      ...current,
      organizations: current.organizations.filter((item) => item.id !== organizationId),
      events: current.events.map((event) =>
        event.orgId === organizationId ? { ...event, orgId: undefined } : event,
      ),
    }));
    setUndoAction(() => () =>
      setData((current) => ({
        ...current,
        organizations: [organization, ...current.organizations],
        events: current.events.map((event) =>
          linkedEventIds.has(event.id) ? { ...event, orgId: organization.id } : event,
        ),
      })),
    );
    addActivity("system", `Deleted ${organization.name}.`);
    setAssistantResult({
      title: "Organization deleted",
      detail: `${organization.name} was removed. Linked events stayed on your calendar and Undo will restore their organization link.`,
      icon: Trash2,
    });
    setActiveView("organizations");
  }

  function handleMarkFollowedUp(connectionId: string) {
    const today = new Date().toISOString();
    const connection = data.connections.find((item) => item.id === connectionId);

    setData((current) => ({
      ...current,
      connections: current.connections.map((item) =>
        item.id === connectionId
          ? {
              ...item,
              lastContact: today,
              nextStep: "Follow-up complete. Add the next relationship step.",
            }
          : item,
      ),
    }));
    addActivity("contact", `Marked follow-up complete for ${connection?.name ?? "contact"}.`);
    setAssistantResult({
      title: "Follow-up logged",
      detail: `${connection?.name ?? "This contact"} was updated with today's contact date.`,
      icon: CheckCircle2,
    });
  }

  function handleScheduleFollowUp(connectionId: string) {
    const connection = data.connections.find((item) => item.id === connectionId);
    if (!connection) return;

    const followUp: LawEvent = {
      id: id("event"),
      title: `Follow up with ${connection.name}`,
      start: daysFromNow(7, 10),
      location: "Email",
      status: "upcoming",
      reminder: "1 day before",
    };

    setData((current) => ({
      ...current,
      events: [followUp, ...current.events],
    }));
    setUndoAction(() => () =>
      setData((current) => ({
        ...current,
        events: current.events.filter((event) => event.id !== followUp.id),
      })),
    );
    addActivity("event", `Scheduled follow-up with ${connection.name}.`);
    setAssistantResult({
      title: "Follow-up scheduled",
      detail: `A follow-up with ${connection.name} was added for next week.`,
      icon: CalendarPlus,
    });
    setActiveView("organizations");
  }

  function handleRemoveConnection(connectionId: string) {
    const connection = data.connections.find((item) => item.id === connectionId);
    if (!connection) return;
    const relatedEvents = data.events.filter((event) =>
      event.title.toLowerCase().includes(connection.name.toLowerCase()),
    );

    setData((current) => ({
      ...current,
      connections: current.connections.filter((item) => item.id !== connectionId),
      events: current.events.filter((event) => !event.title.toLowerCase().includes(connection.name.toLowerCase())),
    }));
    setUndoAction(() => () =>
      setData((current) => ({
        ...current,
        connections: [connection, ...current.connections],
        events: [...relatedEvents, ...current.events],
      })),
    );
    addActivity("contact", `Removed ${connection.name} from network.`);
    setAssistantResult({
      title: "Contact removed",
      detail: `${connection.name} was removed from your network. Undo is available.`,
      icon: Network,
    });
    setSelectedConnectionId(null);
  }

  function findOrganization(name?: string | null) {
    if (!name) return undefined;
    const lowerName = name.toLowerCase();

    return data.organizations.find((organization) => {
      const direct = organization.name.toLowerCase().includes(lowerName) || lowerName.includes(organization.name.toLowerCase());
      const alias = organization.aliases.some((item) => lowerName.includes(item));
      return direct || alias;
    });
  }

  function findCourse(name?: string | null) {
    if (!name) return undefined;
    const lowerName = name.toLowerCase();

    return data.courses.find((course) => {
      return (
        course.title.toLowerCase().includes(lowerName) ||
        lowerName.includes(course.title.toLowerCase()) ||
        course.code.toLowerCase().includes(lowerName)
      );
    });
  }

  function appendAssistantConversation(message: AssistantChatMessage) {
    setAssistantConversation((current) => [...current, message].slice(-10));
  }

  function rememberAssistantReply(title: string, detail: string) {
    appendAssistantConversation({
      role: "assistant",
      content: `${title}: ${detail}`,
    });
  }

  function applyAssistantAction(action: AssistantActionEnvelope) {
    if (action.needsConfirmation && action.action !== "answer_gpa" && action.action !== "none") {
      setAssistantResult({
        title: action.title || "Review needed",
        detail: action.detail || "The assistant staged an action that needs confirmation first.",
        icon: ShieldCheck,
      });
      return true;
    }

    if (action.action === "create_course") {
      const title = action.courseTitle || action.title || "New Law Course";
      const credits = Number.isFinite(action.courseCredits) ? Math.max(0, action.courseCredits ?? 3) : 3;
      const grade = normalizeGrade(action.grade);
      const course: Course = {
        id: makeUniqueSlug(title, "course", data.courses.map((item) => item.id)),
        code: action.courseCode || "LAW TBD",
        title,
        term: action.courseTerm || "Planned term",
        credits,
        status: normalizeCourseStatus(action.courseStatus),
        professor: action.professor || "TBD",
        meeting: action.meeting || "Planned",
        room: action.room || "TBD",
        grade,
        earnedGradePoints: grade ? calculateEarnedGradePoints(grade, credits) : undefined,
        color: "#2454c6",
        requirements: normalizeRequirements(action.requirements),
      };

      setData((current) => ({
        ...current,
        courses: [course, ...current.courses],
      }));
      setUndoAction(() => () =>
        setData((current) => ({
          ...current,
          courses: current.courses.filter((item) => item.id !== course.id),
        })),
      );
      addActivity("system", `Added ${course.title} to course plan.`);
      setAssistantResult({
        title: action.title || "Class added",
        detail: action.detail || `${course.title} is now in your ${course.term} plan.`,
        icon: School,
      });
      setActiveView("classes");
      return true;
    }

    if (action.action === "add_organization") {
      const name = action.organizationName || action.title || "New Organization";
      const organization: Organization = {
        id: makeUniqueSlug(name, "org", data.organizations.map((item) => item.id)),
        name,
        role: action.organizationRole || "Member",
        category: action.organizationCategory || "Student organization",
        hours: 0,
        eventsAttended: 0,
        accent: "#2454c6",
        aliases: normalizeRequirements(name),
      };

      setData((current) => ({
        ...current,
        organizations: [organization, ...current.organizations],
      }));
      setUndoAction(() => () =>
        setData((current) => ({
          ...current,
          organizations: current.organizations.filter((item) => item.id !== organization.id),
        })),
      );
      addActivity("system", `Added ${organization.name}.`);
      setAssistantResult({
        title: action.title || "Organization added",
        detail: action.detail || `${organization.name} is now part of your law-school involvement tracker.`,
        icon: Users,
      });
      setActiveView("organizations");
      return true;
    }

    if (action.action === "create_event") {
      const start = action.startIso ? new Date(action.startIso) : new Date();
      const org = findOrganization(action.organizationName ?? action.eventTitle);
      const newEvent: LawEvent = {
        id: id("event"),
        orgId: org?.id,
        title: action.eventTitle ?? action.title,
        start: start.toISOString(),
        location: action.location ?? "TBD",
        status: "upcoming",
        reminder: action.reminder ?? "30 min before",
      };

      setData((current) => ({
        ...current,
        events: [newEvent, ...current.events],
      }));
      setUndoAction(() => () =>
        setData((current) => ({
          ...current,
          events: current.events.filter((event) => event.id !== newEvent.id),
        })),
      );
      addActivity("event", `Added ${newEvent.title} for ${formatDate.format(start)}.`);
      setAssistantResult({
        title: action.title || "Event added",
        detail:
          action.detail ||
          `${newEvent.title} is on your calendar for ${formatDate.format(start)} at ${formatTime.format(start)}.`,
        icon: CalendarPlus,
      });
      setActiveView("organizations");
      return true;
    }

    if (action.action === "log_service_hours" && action.hours) {
      const date = action.serviceDateIso ? new Date(action.serviceDateIso) : new Date();
      const entry: ServiceEntry = {
        id: id("service"),
        organization: action.organizationName ?? "Law school service",
        date: date.toISOString(),
        hours: action.hours,
        supervisor: action.supervisor ?? "Pending",
        status: "pending",
        notes: action.note ?? "Added by Law Hub Assistant",
      };

      setData((current) => ({
        ...current,
        serviceEntries: [entry, ...current.serviceEntries],
      }));
      setUndoAction(() => () =>
        setData((current) => ({
          ...current,
          serviceEntries: current.serviceEntries.filter((item) => item.id !== entry.id),
        })),
      );
      addActivity("service", `Logged ${entry.hours} service hours with ${entry.organization}.`);
      setAssistantResult({
        title: action.title || "Service logged",
        detail: action.detail || `${entry.hours} hours were added for ${entry.organization}.`,
        icon: HandHeart,
      });
      setActiveView("service");
      return true;
    }

    if (action.action === "add_assignment" || action.action === "add_reading") {
      const matchedCourse = findCourse(action.courseTitle);
      const createdCourse: Course | null = matchedCourse || data.courses[0]
        ? null
        : {
            id: makeUniqueSlug(action.courseTitle || "General Law School", "course", data.courses.map((item) => item.id)),
            code: action.courseCode || "LAW TBD",
            title: action.courseTitle || "General Law School",
            term: action.courseTerm || "Planned term",
            credits: 0,
            status: "current",
            professor: "TBD",
            meeting: "Planned",
            room: "TBD",
            color: "#2454c6",
            requirements: ["Administrative"],
          };
      const course = matchedCourse ?? data.courses[0] ?? createdCourse;
      if (!course) return false;
      const due = action.dueIso ?? action.startIso ?? new Date().toISOString();
      const assignment: Assignment = {
        id: id("assignment"),
        courseId: course.id,
        title: action.title,
        dueDate: new Date(due).toISOString(),
        type: action.action === "add_reading" ? "Reading" : "Admin",
        status: "queued",
        estimatedHours: action.action === "add_reading" ? 2 : 1,
      };
      const reading: Reading | null =
        action.action === "add_reading"
          ? {
              id: id("reading"),
              courseId: course.id,
              title: action.title,
              date: new Date(due).toISOString(),
              pages: action.pages ?? "TBD",
              status: "queued",
            }
          : null;

      setData((current) => ({
        ...current,
        courses: createdCourse ? [createdCourse, ...current.courses] : current.courses,
        assignments: [assignment, ...current.assignments],
        readings: reading ? [reading, ...current.readings] : current.readings,
      }));
      setUndoAction(() => () =>
        setData((current) => ({
          ...current,
          courses: createdCourse
            ? current.courses.filter((item) => item.id !== createdCourse.id)
            : current.courses,
          assignments: current.assignments.filter((item) => item.id !== assignment.id),
          readings: current.readings.filter((item) => item.id !== reading?.id),
        })),
      );
      addActivity("assignment", `Added ${assignment.title}.`);
      setAssistantResult({
        title: action.action === "add_reading" ? "Reading added" : "Assignment added",
        detail: action.detail || `${assignment.title} is due ${formatDate.format(new Date(due))}.`,
        icon: BookOpen,
      });
      setActiveView(action.action === "add_reading" ? "readings" : "classes");
      return true;
    }

    if (action.action === "add_contact" && action.contactName) {
      const connection: Connection = {
        id: id("connection"),
        name: action.contactName,
        title: action.contactTitle ?? "Legal contact",
        organization: action.contactOrganization ?? "Unknown organization",
        email: action.email ?? "",
        lastContact: new Date().toISOString(),
        nextStep: action.note ?? "Add notes and follow up",
        tags: [action.contactTitle ?? "Legal contact"],
        source: "Assistant",
      };

      setData((current) => ({
        ...current,
        connections: [connection, ...current.connections],
      }));
      setUndoAction(() => () =>
        setData((current) => ({
          ...current,
          connections: current.connections.filter((item) => item.id !== connection.id),
        })),
      );
      addActivity("contact", `Added ${connection.name} to network.`);
      setAssistantResult({
        title: action.title || "Connection saved",
        detail: action.detail || `${connection.name} was added to your legal network.`,
        icon: Network,
      });
      setActiveView("network");
      return true;
    }

    if (action.action === "answer_gpa") {
      setAssistantResult({
        title: action.title || "GPA scenario",
        detail:
          action.detail ||
          `Current GPA is ${stats.currentGpa.gpa.toFixed(2)}. Your active plan projects ${stats.projectedGpa.gpa.toFixed(2)}.`,
        icon: TrendingUp,
      });
      setActiveView("gpa");
      return true;
    }

    if (action.action === "none") {
      setAssistantResult({
        title: action.title || "Needs review",
        detail: action.detail || "I could not confidently stage an app action.",
        icon: Bot,
      });
      return true;
    }

    return false;
  }

  async function executeAssistantCommand(rawCommand: string) {
    const command = rawCommand.trim();
    if (!command) return;

    const userMessage: AssistantChatMessage = { role: "user", content: command };
    const nextConversation = [...assistantConversation, userMessage].slice(-10);
    setAssistantConversation(nextConversation);

    setAssistantResult({
      title: isAssistantApiEnabled ? "Thinking" : "Parsing",
      detail: isAssistantApiEnabled
        ? "The AI assistant is reading your request."
        : "The local command engine is reading your request.",
      icon: Sparkles,
    });

    if (isAssistantApiEnabled) {
      try {
        const action = await requestAssistantAction(command, data, nextConversation);
        if (action && applyAssistantAction(action)) {
          rememberAssistantReply(
            action.title || (action.action === "none" ? "Law Hub Assistant" : "Done"),
            action.detail || "I handled that in Law Hub.",
          );
          setAssistantInput("");
          return;
        }
      } catch (error) {
        const detail =
          error instanceof Error
            ? `${error.message} Falling back to the local command engine.`
            : "Falling back to the local command engine.";
        setAssistantResult({
          title: "AI fallback active",
          detail,
          icon: Bot,
        });
        rememberAssistantReply("AI fallback active", detail);
      }
    }

    const lower = command.toLowerCase();

    const org = data.organizations.find((organization) => {
      const nameMatch = lower.includes(organization.name.toLowerCase());
      const aliasMatch = organization.aliases.some((alias) => lower.includes(alias));
      return nameMatch || aliasMatch;
    });

    if (
      lower.includes("meeting") ||
      lower.includes("event") ||
      lower.includes("dinner") ||
      lower.includes("reception") ||
      lower.includes("panel")
    ) {
      const start = parseCommandDate(command);
      const eventWord =
        ["meeting", "dinner", "reception", "panel", "event"].find((word) =>
          lower.includes(word),
        ) ?? "event";
      const eventTitle = org
        ? `${org.name} ${titleCase(eventWord)}`
        : titleCase(cleanCommandTitle(command) || "New law school event");
      const newEvent: LawEvent = {
        id: id("event"),
        orgId: org?.id,
        title: eventTitle,
        start: start.toISOString(),
        location: "TBD",
        status: "upcoming",
        reminder: "30 min before",
      };

      setData((current) => ({
        ...current,
        events: [newEvent, ...current.events],
      }));
      setUndoAction(() => () =>
        setData((current) => ({
          ...current,
          events: current.events.filter((event) => event.id !== newEvent.id),
        })),
      );
      addActivity("event", `Added ${newEvent.title} for ${formatDate.format(start)}.`);
      setAssistantResult({
        title: "Event added",
        detail: `${newEvent.title} is on your calendar for ${formatDate.format(
          start,
        )} at ${formatTime.format(start)}.`,
        icon: CalendarPlus,
      });
      setActiveView("organizations");
      setAssistantInput("");
      return;
    }

    const serviceMatch = lower.match(/(\d+(?:\.\d+)?)\s*(service\s*)?hours?/);
    if (serviceMatch) {
      const hours = Number(serviceMatch[1]);
      const afterWith = command.match(/\b(?:with|at|for)\s+(.+)/i)?.[1] ?? "Law school service";
      const organization = titleCase(
        afterWith
          .replace(/\b(today|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/gi, "")
          .trim(),
      );
      const date = parseCommandDate(command);
      const entry: ServiceEntry = {
        id: id("service"),
        organization,
        date: date.toISOString(),
        hours,
        supervisor: "Pending",
        status: "pending",
        notes: "Added by Law Hub Assistant",
      };

      setData((current) => ({
        ...current,
        serviceEntries: [entry, ...current.serviceEntries],
      }));
      setUndoAction(() => () =>
        setData((current) => ({
          ...current,
          serviceEntries: current.serviceEntries.filter((item) => item.id !== entry.id),
        })),
      );
      addActivity("service", `Logged ${hours} service hours with ${organization}.`);
      setAssistantResult({
        title: "Service logged",
        detail: `${hours} hours were added for ${organization}. Verification is pending.`,
        icon: HandHeart,
      });
      setActiveView("service");
      setAssistantInput("");
      return;
    }

    if (lower.includes("reading") || lower.includes("assignment")) {
      const course =
        data.courses.find((item) => lower.includes(item.title.toLowerCase())) ??
        data.courses.find((item) => lower.includes(item.code.toLowerCase().split(" ")[0]));
      const date = parseCommandDate(command);
      const assignment: Assignment = {
        id: id("assignment"),
        courseId: course?.id ?? data.courses[0].id,
        title: lower.includes("reading")
          ? `${course?.title ?? "Course"} reading`
          : titleCase(cleanCommandTitle(command) || "New assignment"),
        dueDate: date.toISOString(),
        type: lower.includes("reading") ? "Reading" : "Admin",
        status: "queued",
        estimatedHours: lower.includes("reading") ? 2 : 1,
      };
      const reading: Reading | null = lower.includes("reading")
        ? {
            id: id("reading"),
            courseId: assignment.courseId,
            title: assignment.title,
            date: date.toISOString(),
            pages: "TBD",
            status: "queued",
          }
        : null;

      setData((current) => ({
        ...current,
        assignments: [assignment, ...current.assignments],
        readings: reading ? [reading, ...current.readings] : current.readings,
      }));
      setUndoAction(() => () =>
        setData((current) => ({
          ...current,
          assignments: current.assignments.filter((item) => item.id !== assignment.id),
          readings: current.readings.filter((item) => item.id !== reading?.id),
        })),
      );
      addActivity("assignment", `Added ${assignment.title}.`);
      setAssistantResult({
        title: "Work added",
        detail: `${assignment.title} is due ${formatDate.format(date)}.`,
        icon: BookOpen,
      });
      setActiveView(lower.includes("reading") ? "readings" : "classes");
      setAssistantInput("");
      return;
    }

    if (
      lower.includes("contact") ||
      lower.includes("attorney") ||
      lower.includes("judge") ||
      lower.includes("professor")
    ) {
      const contactName =
        command.match(/\b(?:named|contact|attorney|judge|professor)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)/)?.[1] ??
        titleCase(cleanCommandTitle(command).split(" from ")[0] || "New connection");
      const organization = command.match(/\bfrom\s+(.+)/i)?.[1] ?? "Unknown organization";
      const connection: Connection = {
        id: id("connection"),
        name: contactName,
        title: lower.includes("judge") ? "Judge" : lower.includes("professor") ? "Professor" : "Attorney",
        organization: titleCase(organization),
        email: "",
        lastContact: new Date().toISOString(),
        nextStep: "Add notes and follow up",
        tags: lower.includes("judge") ? ["Judge"] : ["Legal contact"],
        source: "Assistant",
      };

      setData((current) => ({
        ...current,
        connections: [connection, ...current.connections],
      }));
      setUndoAction(() => () =>
        setData((current) => ({
          ...current,
          connections: current.connections.filter((item) => item.id !== connection.id),
        })),
      );
      addActivity("contact", `Added ${connection.name} to network.`);
      setAssistantResult({
        title: "Connection saved",
        detail: `${connection.name} was added to your legal network.`,
        icon: Network,
      });
      setActiveView("network");
      setAssistantInput("");
      return;
    }

    if (lower.includes("gpa")) {
      setAssistantResult({
        title: "GPA scenario",
        detail: `Current GPA is ${stats.currentGpa.gpa.toFixed(
          2,
        )}. Your active plan projects ${stats.projectedGpa.gpa.toFixed(2)}.`,
        icon: TrendingUp,
      });
      setActiveView("gpa");
      setAssistantInput("");
      return;
    }

    setAssistantResult({
      title: "Needs review",
      detail: "I can stage events, readings, assignments, service hours, contacts, and GPA questions in this build.",
      icon: Bot,
    });
    setAssistantInput("");
  }

  function handleAssistantSubmit(event: FormEvent) {
    event.preventDefault();
    executeAssistantCommand(assistantInput);
  }

  function startVoiceInput() {
    const recognitionWindow = window as Window & {
      SpeechRecognition?: SpeechRecognitionConstructor;
      webkitSpeechRecognition?: SpeechRecognitionConstructor;
    };
    const Recognition = recognitionWindow.SpeechRecognition ?? recognitionWindow.webkitSpeechRecognition;

    if (!Recognition) {
      setAssistantResult({
        title: "Voice unavailable",
        detail: "This browser does not expose speech recognition. Text commands still work.",
        icon: Mic,
      });
      return;
    }

    const recognition = new Recognition();
    recognition.lang = "en-US";
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognition.onresult = (event) => {
      const transcript = event.results[0][0].transcript;
      setAssistantInput(transcript);
      executeAssistantCommand(transcript);
    };
    recognition.onerror = () => setListening(false);
    recognition.onend = () => setListening(false);
    recognition.start();
    setListening(true);
  }

  function toggleAssignmentStatus(assignmentId: string) {
    setData((current) => ({
      ...current,
      assignments: current.assignments.map((assignment) =>
        assignment.id === assignmentId
          ? { ...assignment, status: assignment.status === "done" ? "queued" : "done" }
          : assignment,
      ),
    }));
  }

  function toggleReadingStatus(readingId: string) {
    setData((current) => ({
      ...current,
      readings: current.readings.map((reading) =>
        reading.id === readingId
          ? { ...reading, status: reading.status === "done" ? "queued" : "done" }
          : reading,
      ),
    }));
  }

  const ActiveIcon = navItems.find((item) => item.key === activeView)?.icon ?? Scale;
  const selectedConnection =
    data.connections.find((connection) => connection.id === selectedConnectionId) ?? null;
  const editingCourse = editingCourseId
    ? data.courses.find((course) => course.id === editingCourseId)
    : undefined;
  const editingAssignment = editingAssignmentId
    ? data.assignments.find((assignment) => assignment.id === editingAssignmentId)
    : undefined;
  const editingReading = editingReadingId
    ? data.readings.find((reading) => reading.id === editingReadingId)
    : undefined;
  const editingEvent = editingEventId
    ? data.events.find((event) => event.id === editingEventId)
    : undefined;
  const editingService = editingServiceId
    ? data.serviceEntries.find((entry) => entry.id === editingServiceId)
    : undefined;
  const editingOrganization = editingOrganizationId
    ? data.organizations.find((organization) => organization.id === editingOrganizationId)
    : undefined;

  if (!cloudUser) {
    return (
      <AuthGate
        configured={isSupabaseConfigured}
        isChecking={!authChecked}
        syncStatus={syncStatus}
        authMode={authMode}
        authName={authName}
        authEmail={authEmail}
        authPassword={authPassword}
        authAccessCode={authAccessCode}
        authStatus={authStatus}
        rejoinCodeRequired={rejoinCodeRequired}
        setAuthMode={(mode) => {
          setAuthMode(mode);
          setRejoinCodeRequired(false);
        }}
        setAuthName={setAuthName}
        setAuthEmail={(value) => {
          setAuthEmail(value);
          setRejoinCodeRequired(false);
        }}
        setAuthPassword={setAuthPassword}
        setAuthAccessCode={setAuthAccessCode}
        onSubmit={handleAuthSubmit}
      />
    );
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <button className="brand" onClick={() => setActiveView("dashboard")} type="button">
          <img src="/akron-law-mark.svg" alt="Akron Law mark" />
          <span>
            <strong>Law Hub</strong>
            <small>Akron</small>
          </span>
        </button>

        <nav className="nav-list" aria-label="Primary">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                className={activeView === item.key ? "nav-item active" : "nav-item"}
                key={item.key}
                onClick={() => setActiveView(item.key)}
                type="button"
              >
                <Icon size={18} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <AccountPanel
          configured={isSupabaseConfigured}
          cloudUser={cloudUser}
          syncStatus={syncStatus}
          authMode={authMode}
          authEmail={authEmail}
          authPassword={authPassword}
          authStatus={authStatus}
          setAuthMode={setAuthMode}
          setAuthEmail={setAuthEmail}
          setAuthPassword={setAuthPassword}
          onSubmit={handleAuthSubmit}
          onSignOut={handleSignOut}
        />

        <div className="sidebar-status">
          <div className="status-row">
            <LockKeyhole size={16} />
            <span>Private workspace</span>
          </div>
          <div className="mini-progress">
            <span>J.D. progress</span>
            <strong>{Math.round((stats.creditsCompleted / 88) * 100)}%</strong>
          </div>
          <ProgressBar value={stats.creditsCompleted} max={88} />
        </div>
      </aside>

      <main className="workspace">
        <header className="topbar">
          <div className="view-title">
            <span className="eyebrow">
              <ActiveIcon size={15} />
              Akron Law
            </span>
            <h1>{navItems.find((item) => item.key === activeView)?.label}</h1>
          </div>
          <div className="topbar-actions">
            <button
              className="icon-button"
              type="button"
              aria-label="Upload syllabus"
              onClick={() => setActiveModal("syllabus")}
            >
              <Upload size={18} />
            </button>
            <button
              className="icon-button"
              type="button"
              aria-label="Scan business card"
              onClick={() => setActiveModal("business-card")}
            >
              <Camera size={18} />
            </button>
            <button className="assistant-button" type="button" onClick={() => setAssistantOpen(true)}>
              <Sparkles size={18} />
              Ask Law Hub
            </button>
          </div>
        </header>

        {activeView === "dashboard" && (
          <DashboardView
            data={data}
            stats={stats}
            displayName={cloudUser.displayName}
            setActiveView={setActiveView}
            onAddEvent={() => setActiveModal("event")}
            onLogService={() => {
              setEditingServiceId(null);
              setActiveModal("service");
            }}
          />
        )}
        {activeView === "classes" && (
          <ClassesView
            data={data}
            toggleAssignmentStatus={toggleAssignmentStatus}
            onAddCourse={() => {
              setEditingCourseId(null);
              setActiveModal("course");
            }}
            onEditCourse={(courseId) => {
              setEditingCourseId(courseId);
              setActiveModal("course");
            }}
            onDeleteCourse={handleCourseDelete}
            onAddAssignment={() => {
              setEditingAssignmentId(null);
              setActiveModal("assignment");
            }}
            onEditAssignment={(assignmentId) => {
              setEditingAssignmentId(assignmentId);
              setActiveModal("assignment");
            }}
            onDeleteAssignment={handleAssignmentDelete}
          />
        )}
        {activeView === "degree" && <DegreeView stats={stats} />}
        {activeView === "gpa" && (
          <GpaView
            data={data}
            scenarioGrades={scenarioGrades}
            setScenarioGrades={setScenarioGrades}
            currentGpa={stats.currentGpa.gpa}
            projectedGpa={stats.projectedGpa.gpa}
          />
        )}
        {activeView === "readings" && (
          <ReadingsView
            data={data}
            toggleReadingStatus={toggleReadingStatus}
            onImportSyllabus={() => setActiveModal("syllabus")}
            onEditReading={(readingId) => {
              setEditingReadingId(readingId);
              setActiveModal("reading");
            }}
            onDeleteReading={handleReadingDelete}
          />
        )}
        {activeView === "organizations" && (
          <OrganizationsView
            data={data}
            onAddOrganization={() => {
              setEditingOrganizationId(null);
              setActiveModal("organization");
            }}
            onEditOrganization={(organizationId) => {
              setEditingOrganizationId(organizationId);
              setActiveModal("organization");
            }}
            onDeleteOrganization={handleOrganizationDelete}
            onAddEvent={() => {
              setEditingEventId(null);
              setActiveModal("event");
            }}
            onEditEvent={(eventId) => {
              setEditingEventId(eventId);
              setActiveModal("event");
            }}
            onDeleteEvent={handleEventDelete}
            onToggleEventAttendance={handleEventAttendanceToggle}
          />
        )}
        {activeView === "service" && (
          <ServiceView
            data={data}
            serviceHours={stats.serviceHours}
            onLogService={() => {
              setEditingServiceId(null);
              setActiveModal("service");
            }}
            onEditService={(serviceId) => {
              setEditingServiceId(serviceId);
              setActiveModal("service");
            }}
            onDeleteService={handleServiceDelete}
          />
        )}
        {activeView === "network" && (
          <NetworkView data={data} onOpenContact={setSelectedConnectionId} />
        )}
        {activeView === "management" && isAdmin && (
          <ManagementView
            profiles={managedProfiles}
            accessCodes={accessCodes}
            status={managementStatus}
            newCodeLabel={newCodeLabel}
            newCodeValue={newCodeValue}
            newCodeMaxUses={newCodeMaxUses}
            setNewCodeLabel={setNewCodeLabel}
            setNewCodeValue={setNewCodeValue}
            setNewCodeMaxUses={setNewCodeMaxUses}
            onRefresh={loadManagementData}
            onCreateCode={handleAccessCodeCreate}
            onDeleteProfile={handleProfileDelete}
            onDeleteCode={handleAccessCodeDelete}
          />
        )}
      </main>

      <section className={assistantOpen ? "assistant-panel open" : "assistant-panel"}>
        <div className="assistant-header">
          <div>
            <span className="eyebrow">
              <Zap size={15} />
              Agent layer
            </span>
            <h2>Law Hub Assistant</h2>
          </div>
          <button
            className="icon-button"
            type="button"
            onClick={() => setAssistantOpen(false)}
            aria-label="Close assistant"
          >
            <X size={18} />
          </button>
        </div>

        <div className="assistant-result">
          <assistantResult.icon size={20} />
          <div>
            <strong>{assistantResult.title}</strong>
            <p>{assistantResult.detail}</p>
          </div>
        </div>

        <div className="assistant-thread" aria-label="Assistant conversation">
          {assistantConversation.map((message, index) => (
            <div className={`assistant-message ${message.role}`} key={`${message.role}-${index}`}>
              <span>{message.role === "user" ? "You" : "Assistant"}</span>
              <p>{message.content}</p>
            </div>
          ))}
        </div>

        <form className="assistant-form" onSubmit={handleAssistantSubmit}>
          <input
            value={assistantInput}
            onChange={(event) => setAssistantInput(event.target.value)}
            placeholder="Tell Law Hub what changed..."
            aria-label="Assistant command"
          />
          <button className="icon-button primary" type="button" onClick={startVoiceInput} aria-label="Voice command">
            <Mic size={18} />
          </button>
          <button className="icon-button primary" type="submit" aria-label="Send command">
            <Send size={18} />
          </button>
        </form>

        <div className="assistant-samples">
          {samplePrompts.map((prompt) => (
            <button key={prompt} type="button" onClick={() => executeAssistantCommand(prompt)}>
              {prompt}
            </button>
          ))}
        </div>

        <div className="assistant-footer">
          <span className={listening ? "listening active" : "listening"} />
          <span>{listening ? "Listening" : isAssistantApiEnabled ? "AI endpoint ready" : "Local command engine"}</span>
          {undoAction && (
            <button
              type="button"
              onClick={() => {
                undoAction();
                setUndoAction(null);
                setAssistantResult({
                  title: "Undone",
                  detail: "The last assistant action was reversed.",
                  icon: Undo2,
                });
              }}
            >
              <Undo2 size={15} />
              Undo
            </button>
          )}
        </div>
      </section>

      {activeModal === "syllabus" && (
        <SyllabusModal
          courses={data.courses}
          fileName={syllabusFileName}
          onFileNameChange={setSyllabusFileName}
          onClose={closeModal}
          onSubmit={handleSyllabusImport}
        />
      )}

      {activeModal === "business-card" && (
        <BusinessCardModal
          fileName={cardFileName}
          onFileNameChange={setCardFileName}
          onClose={closeModal}
          onSubmit={handleBusinessCardImport}
        />
      )}

      {activeModal === "course" && (
        <CourseModal course={editingCourse} onClose={closeModal} onSubmit={handleCourseCreate} />
      )}

      {activeModal === "assignment" && (
        <AssignmentModal
          courses={data.courses}
          assignment={editingAssignment}
          onClose={closeModal}
          onSubmit={handleAssignmentCreate}
        />
      )}

      {activeModal === "reading" && (
        <ReadingModal
          courses={data.courses}
          reading={editingReading}
          onClose={closeModal}
          onSubmit={handleReadingCreate}
        />
      )}

      {activeModal === "event" && (
        <EventModal
          organizations={data.organizations}
          event={editingEvent}
          onClose={closeModal}
          onSubmit={handleEventCreate}
        />
      )}

      {activeModal === "service" && (
        <ServiceModal
          serviceEntry={editingService}
          onClose={closeModal}
          onSubmit={handleServiceCreate}
        />
      )}

      {activeModal === "organization" && (
        <OrganizationModal
          organization={editingOrganization}
          onClose={closeModal}
          onSubmit={handleOrganizationCreate}
        />
      )}

      {selectedConnection && (
        <ContactDetailModal
          connection={selectedConnection}
          onClose={() => setSelectedConnectionId(null)}
          onMarkFollowedUp={() => handleMarkFollowedUp(selectedConnection.id)}
          onScheduleFollowUp={() => handleScheduleFollowUp(selectedConnection.id)}
          onRemove={() => handleRemoveConnection(selectedConnection.id)}
        />
      )}
    </div>
  );
}

function ModalShell({
  title,
  eyebrow,
  icon: Icon,
  onClose,
  children,
}: {
  title: string;
  eyebrow: string;
  icon: LucideIcon;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <div className="modal-backdrop" role="presentation">
      <section className="modal-card" role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-header">
          <div>
            <span className="eyebrow">
              <Icon size={15} />
              {eyebrow}
            </span>
            <h2>{title}</h2>
          </div>
          <button className="icon-button" type="button" onClick={onClose} aria-label="Close modal">
            <X size={18} />
          </button>
        </div>
        {children}
      </section>
    </div>
  );
}

function SyllabusModal({
  courses,
  fileName,
  onFileNameChange,
  onClose,
  onSubmit,
}: {
  courses: Course[];
  fileName: string;
  onFileNameChange: (name: string) => void;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  return (
    <ModalShell title="Import syllabus items" eyebrow="Syllabus" icon={Upload} onClose={onClose}>
      <form className="modal-form" onSubmit={onSubmit}>
        <label>
          <span>Course</span>
          <select name="courseId" defaultValue={courses.find((course) => course.status === "current")?.id}>
            {courses.map((course) => (
              <option key={course.id} value={course.id}>
                {course.title} · {course.term}
              </option>
            ))}
          </select>
        </label>

        <label className="file-drop">
          <Upload size={20} />
          <span>{fileName || "Choose syllabus PDF or document"}</span>
          <input
            name="syllabus"
            type="file"
            accept=".pdf,.doc,.docx,.txt"
            onChange={(event) => onFileNameChange(event.currentTarget.files?.[0]?.name ?? "")}
          />
        </label>

        <div className="form-grid two">
          <label>
            <span>Reading title</span>
            <input name="readingTitle" placeholder="Personal jurisdiction cases" />
          </label>
          <label>
            <span>Pages</span>
            <input name="pages" placeholder="pp. 71-103" />
          </label>
        </div>

        <div className="form-grid two">
          <label>
            <span>Reading date</span>
            <input name="readingDate" type="date" />
          </label>
          <label>
            <span>Assignment due</span>
            <input name="assignmentDue" type="date" />
          </label>
        </div>

        <label>
          <span>Assignment title</span>
          <input name="assignmentTitle" placeholder="Rule 12 brief, memo draft, outline checkpoint" />
        </label>

        <label>
          <span>Import note</span>
          <textarea name="note" placeholder="Optional context from the syllabus" rows={3} />
        </label>

        <div className="modal-actions">
          <button className="secondary-action" type="button" onClick={onClose}>
            Cancel
          </button>
          <button className="primary-action" type="submit">
            <Plus size={16} />
            Add to schedule
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

function BusinessCardModal({
  fileName,
  onFileNameChange,
  onClose,
  onSubmit,
}: {
  fileName: string;
  onFileNameChange: (name: string) => void;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  return (
    <ModalShell title="Scan business card" eyebrow="Network" icon={Camera} onClose={onClose}>
      <form className="modal-form" onSubmit={onSubmit}>
        <label className="file-drop">
          <Camera size={20} />
          <span>{fileName || "Add a business-card photo"}</span>
          <input
            name="card"
            type="file"
            accept="image/*,.pdf"
            onChange={(event) => onFileNameChange(event.currentTarget.files?.[0]?.name ?? "")}
          />
        </label>

        <div className="form-grid two">
          <label>
            <span>Name</span>
            <input name="name" placeholder="Jordan Ellis" required />
          </label>
          <label>
            <span>Title</span>
            <input name="title" placeholder="Attorney, judge, professor" />
          </label>
        </div>

        <label>
          <span>Organization</span>
          <input name="organization" placeholder="Firm, court, agency, company" />
        </label>

        <div className="form-grid two">
          <label>
            <span>Email</span>
            <input name="email" type="email" placeholder="name@example.com" />
          </label>
          <label>
            <span>Tags</span>
            <input name="tags" placeholder="Akron alum, litigation" />
          </label>
        </div>

        <label>
          <span>Next step</span>
          <input name="nextStep" placeholder="Send thank-you email next Friday" />
        </label>

        <div className="modal-actions">
          <button className="secondary-action" type="button" onClick={onClose}>
            Cancel
          </button>
          <button className="primary-action" type="submit">
            <Plus size={16} />
            Save contact
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

function CourseModal({
  course,
  onClose,
  onSubmit,
}: {
  course?: Course;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const initialCredits = String(course?.credits ?? 3);
  const initialGrade = course?.grade ?? "";
  const initialEarnedGradePoints = course?.grade
    ? formatGradePointInput(getEarnedGradePoints(course))
    : "";
  const [creditsValue, setCreditsValue] = useState(initialCredits);
  const [gradeValue, setGradeValue] = useState<Grade | "">(initialGrade);
  const [earnedGradePointsValue, setEarnedGradePointsValue] = useState(initialEarnedGradePoints);

  function handleCreditsChange(value: string) {
    setCreditsValue(value);
    if (gradeValue) {
      setEarnedGradePointsValue(
        formatGradePointInput(calculateEarnedGradePoints(gradeValue, Number(value) || 0)),
      );
    }
  }

  function handleGradeChange(value: string) {
    const nextGrade = value as Grade | "";
    setGradeValue(nextGrade);
    setEarnedGradePointsValue(
      nextGrade ? formatGradePointInput(calculateEarnedGradePoints(nextGrade, Number(creditsValue) || 0)) : "",
    );
  }

  return (
    <ModalShell title={course ? "Edit class" : "Add class"} eyebrow="Course plan" icon={School} onClose={onClose}>
      <form className="modal-form" onSubmit={onSubmit}>
        <div className="form-grid two">
          <label>
            <span>Course title</span>
            <input name="title" placeholder="Evidence" defaultValue={course?.title} required />
          </label>
          <label>
            <span>Course code</span>
            <input name="code" placeholder="LAW 711" defaultValue={course?.code} />
          </label>
        </div>

        <div className="form-grid three">
          <label>
            <span>Term</span>
            <input name="term" placeholder="Spring 2027" defaultValue={course?.term} />
          </label>
          <label>
            <span>Credits</span>
            <input
              name="credits"
              type="number"
              min="0"
              step="0.5"
              value={creditsValue}
              onChange={(event) => handleCreditsChange(event.currentTarget.value)}
            />
          </label>
          <label>
            <span>Status</span>
            <select name="status" defaultValue={course?.status ?? "future"}>
              <option value="current">Current</option>
              <option value="future">Future</option>
              <option value="past">Past</option>
            </select>
          </label>
        </div>

        <div className="form-grid two">
          <label>
            <span>Professor</span>
            <input name="professor" placeholder="Prof. TBD" defaultValue={course?.professor} />
          </label>
          <label>
            <span>Meeting</span>
            <input name="meeting" placeholder="Mon/Wed 10:30 AM" defaultValue={course?.meeting} />
          </label>
        </div>

        <div className="form-grid three">
          <label>
            <span>Room</span>
            <input name="room" placeholder="McDowell 160" defaultValue={course?.room} />
          </label>
          <label>
            <span>Grade</span>
            <select
              name="grade"
              value={gradeValue}
              onChange={(event) => handleGradeChange(event.currentTarget.value)}
            >
              <option value="">No grade</option>
              {Object.keys(gradePoints).map((grade) => (
                <option value={grade} key={grade}>
                  {grade}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>Earned grade points</span>
            <input
              name="earnedGradePoints"
              type="number"
              min="0"
              step="0.01"
              placeholder="Auto"
              value={earnedGradePointsValue}
              onChange={(event) => setEarnedGradePointsValue(event.currentTarget.value)}
            />
          </label>
        </div>

        <div className="form-grid two">
          <label>
            <span>Color</span>
            <input name="color" type="color" defaultValue={course?.color ?? "#2454c6"} />
          </label>
          <label>
            <span>Grade point value</span>
            <input
              value={gradeValue ? gradePoints[gradeValue].toFixed(1) : "No grade selected"}
              readOnly
              aria-label="Grade point value"
            />
          </label>
        </div>

        <label>
          <span>Requirements</span>
          <input
            name="requirements"
            placeholder="Required, Bar-tested, Writing"
            defaultValue={course?.requirements.join(", ")}
          />
        </label>

        <div className="modal-actions">
          <button className="secondary-action" type="button" onClick={onClose}>
            Cancel
          </button>
          <button className="primary-action" type="submit">
            {course ? <CheckCircle2 size={16} /> : <Plus size={16} />}
            {course ? "Save class" : "Add class"}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

function AssignmentModal({
  courses,
  assignment,
  onClose,
  onSubmit,
}: {
  courses: Course[];
  assignment?: Assignment;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const defaultCourseId =
    assignment?.courseId ?? courses.find((course) => course.status === "current")?.id ?? courses[0]?.id;

  return (
    <ModalShell title={assignment ? "Edit assignment" : "Add assignment"} eyebrow="Work" icon={FileText} onClose={onClose}>
      <form className="modal-form" onSubmit={onSubmit}>
        <label>
          <span>Course</span>
          <select name="courseId" defaultValue={defaultCourseId}>
            {courses.map((course) => (
              <option value={course.id} key={course.id}>
                {course.title}
              </option>
            ))}
          </select>
        </label>

        <label>
          <span>Title</span>
          <input
            name="title"
            placeholder="Outline checkpoint, brief, memo, exam prep"
            defaultValue={assignment?.title}
            required
          />
        </label>

        <div className="form-grid three">
          <label>
            <span>Due date</span>
            <input name="dueDate" type="date" defaultValue={isoToDateInput(assignment?.dueDate)} />
          </label>
          <label>
            <span>Time</span>
            <input name="dueTime" type="time" defaultValue={isoToTimeInput(assignment?.dueDate) || "17:00"} />
          </label>
          <label>
            <span>Hours</span>
            <input
              name="estimatedHours"
              type="number"
              min="0"
              step="0.5"
              defaultValue={assignment?.estimatedHours ?? 2}
            />
          </label>
        </div>

        <div className="form-grid two">
          <label>
            <span>Type</span>
            <select name="type" defaultValue={assignment?.type ?? "Admin"}>
              <option value="Brief">Brief</option>
              <option value="Outline">Outline</option>
              <option value="Exam">Exam</option>
              <option value="Memo">Memo</option>
              <option value="Reading">Reading</option>
              <option value="Admin">Admin</option>
            </select>
          </label>
          <label>
            <span>Status</span>
            <select name="status" defaultValue={assignment?.status ?? "queued"}>
              <option value="queued">Queued</option>
              <option value="in-progress">In progress</option>
              <option value="done">Done</option>
            </select>
          </label>
        </div>

        <div className="modal-actions">
          <button className="secondary-action" type="button" onClick={onClose}>
            Cancel
          </button>
          <button className="primary-action" type="submit">
            {assignment ? <CheckCircle2 size={16} /> : <Plus size={16} />}
            {assignment ? "Save assignment" : "Add assignment"}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

function ReadingModal({
  courses,
  reading,
  onClose,
  onSubmit,
}: {
  courses: Course[];
  reading?: Reading;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const defaultCourseId =
    reading?.courseId ?? courses.find((course) => course.status === "current")?.id ?? courses[0]?.id;

  return (
    <ModalShell title={reading ? "Edit reading" : "Add reading"} eyebrow="Reading" icon={BookOpen} onClose={onClose}>
      <form className="modal-form" onSubmit={onSubmit}>
        <label>
          <span>Course</span>
          <select name="courseId" defaultValue={defaultCourseId}>
            {courses.map((course) => (
              <option value={course.id} key={course.id}>
                {course.title}
              </option>
            ))}
          </select>
        </label>

        <label>
          <span>Title</span>
          <input name="title" placeholder="Casebook pages, article, packet" defaultValue={reading?.title} required />
        </label>

        <div className="form-grid three">
          <label>
            <span>Date</span>
            <input name="date" type="date" defaultValue={isoToDateInput(reading?.date)} />
          </label>
          <label>
            <span>Time</span>
            <input name="time" type="time" defaultValue={isoToTimeInput(reading?.date) || "08:00"} />
          </label>
          <label>
            <span>Status</span>
            <select name="status" defaultValue={reading?.status ?? "queued"}>
              <option value="queued">Queued</option>
              <option value="in-progress">In progress</option>
              <option value="done">Done</option>
            </select>
          </label>
        </div>

        <label>
          <span>Pages</span>
          <input name="pages" placeholder="pp. 71-103" defaultValue={reading?.pages} />
        </label>

        <div className="modal-actions">
          <button className="secondary-action" type="button" onClick={onClose}>
            Cancel
          </button>
          <button className="primary-action" type="submit">
            {reading ? <CheckCircle2 size={16} /> : <Plus size={16} />}
            {reading ? "Save reading" : "Add reading"}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

function EventModal({
  organizations,
  event,
  onClose,
  onSubmit,
}: {
  organizations: Organization[];
  event?: LawEvent;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  return (
    <ModalShell title={event ? "Edit event" : "Add event"} eyebrow="Calendar" icon={CalendarDays} onClose={onClose}>
      <form className="modal-form" onSubmit={onSubmit}>
        <label>
          <span>Title</span>
          <input name="title" placeholder="Federalist Society meeting" defaultValue={event?.title} required />
        </label>

        <label>
          <span>Organization</span>
          <select name="orgId" defaultValue={event?.orgId ?? ""}>
            <option value="">No organization</option>
            {organizations.map((organization) => (
              <option value={organization.id} key={organization.id}>
                {organization.name}
              </option>
            ))}
          </select>
        </label>

        <div className="form-grid three">
          <label>
            <span>Date</span>
            <input name="date" type="date" defaultValue={isoToDateInput(event?.start)} />
          </label>
          <label>
            <span>Time</span>
            <input name="time" type="time" defaultValue={isoToTimeInput(event?.start) || "19:00"} />
          </label>
          <label>
            <span>Status</span>
            <select name="status" defaultValue={event?.status ?? "upcoming"}>
              <option value="upcoming">Upcoming</option>
              <option value="attended">Attended</option>
            </select>
          </label>
        </div>

        <div className="form-grid two">
          <label>
            <span>Location</span>
            <input name="location" placeholder="Akron Law Atrium" defaultValue={event?.location} />
          </label>
          <label>
            <span>Reminder</span>
            <input name="reminder" placeholder="30 min before" defaultValue={event?.reminder} />
          </label>
        </div>

        <div className="modal-actions">
          <button className="secondary-action" type="button" onClick={onClose}>
            Cancel
          </button>
          <button className="primary-action" type="submit">
            {event ? <CheckCircle2 size={16} /> : <Plus size={16} />}
            {event ? "Save event" : "Add event"}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

function ServiceModal({
  serviceEntry,
  onClose,
  onSubmit,
}: {
  serviceEntry?: ServiceEntry;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  return (
    <ModalShell
      title={serviceEntry ? "Edit service hours" : "Log service hours"}
      eyebrow="Service"
      icon={HandHeart}
      onClose={onClose}
    >
      <form className="modal-form" onSubmit={onSubmit}>
        <div className="form-grid two">
          <label>
            <span>Organization</span>
            <input
              name="organization"
              placeholder="Akron Legal Clinic"
              defaultValue={serviceEntry?.organization}
              required
            />
          </label>
          <label>
            <span>Hours</span>
            <input
              name="hours"
              type="number"
              min="0"
              step="0.25"
              defaultValue={serviceEntry?.hours ?? 1}
            />
          </label>
        </div>

        <div className="form-grid three">
          <label>
            <span>Date</span>
            <input name="date" type="date" defaultValue={isoToDateInput(serviceEntry?.date)} />
          </label>
          <label>
            <span>Status</span>
            <select name="status" defaultValue={serviceEntry?.status ?? "pending"}>
              <option value="pending">Pending</option>
              <option value="verified">Verified</option>
            </select>
          </label>
          <label>
            <span>Supervisor</span>
            <input
              name="supervisor"
              placeholder="Supervisor name"
              defaultValue={serviceEntry?.supervisor}
            />
          </label>
        </div>

        <label>
          <span>Notes</span>
          <textarea
            name="notes"
            placeholder="What did you do? Who can verify it?"
            rows={3}
            defaultValue={serviceEntry?.notes}
          />
        </label>

        <div className="modal-actions">
          <button className="secondary-action" type="button" onClick={onClose}>
            Cancel
          </button>
          <button className="primary-action" type="submit">
            {serviceEntry ? <CheckCircle2 size={16} /> : <Plus size={16} />}
            {serviceEntry ? "Save service" : "Log hours"}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

function OrganizationModal({
  organization,
  onClose,
  onSubmit,
}: {
  organization?: Organization;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  return (
    <ModalShell
      title={organization ? "Edit organization" : "Add organization"}
      eyebrow="Involvement"
      icon={Users}
      onClose={onClose}
    >
      <form className="modal-form" onSubmit={onSubmit}>
        <div className="form-grid two">
          <label>
            <span>Name</span>
            <input name="name" placeholder="Federalist Society" defaultValue={organization?.name} required />
          </label>
          <label>
            <span>Role</span>
            <input name="role" placeholder="Member, officer, chair" defaultValue={organization?.role} />
          </label>
        </div>

        <div className="form-grid three">
          <label>
            <span>Category</span>
            <input
              name="category"
              placeholder="Legal policy, advocacy, leadership"
              defaultValue={organization?.category}
            />
          </label>
          <label>
            <span>Events attended</span>
            <input
              name="eventsAttended"
              type="number"
              min="0"
              defaultValue={organization?.eventsAttended ?? 0}
            />
          </label>
          <label>
            <span>Hours</span>
            <input name="hours" type="number" min="0" step="0.5" defaultValue={organization?.hours ?? 0} />
          </label>
        </div>

        <div className="form-grid two">
          <label>
            <span>Accent</span>
            <input name="accent" type="color" defaultValue={organization?.accent ?? "#2454c6"} />
          </label>
          <label>
            <span>Aliases</span>
            <input
              name="aliases"
              placeholder="fed soc, federalist"
              defaultValue={organization?.aliases.join(", ")}
            />
          </label>
        </div>

        <div className="modal-actions">
          <button className="secondary-action" type="button" onClick={onClose}>
            Cancel
          </button>
          <button className="primary-action" type="submit">
            {organization ? <CheckCircle2 size={16} /> : <Plus size={16} />}
            {organization ? "Save organization" : "Add organization"}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

function ContactDetailModal({
  connection,
  onClose,
  onMarkFollowedUp,
  onScheduleFollowUp,
  onRemove,
}: {
  connection: Connection;
  onClose: () => void;
  onMarkFollowedUp: () => void;
  onScheduleFollowUp: () => void;
  onRemove: () => void;
}) {
  return (
    <ModalShell title={connection.name} eyebrow="Contact" icon={Network} onClose={onClose}>
      <div className="contact-detail">
        <div className="contact-identity">
          <div className="avatar large">{connection.name.slice(0, 1)}</div>
          <div>
            <strong>{connection.title}</strong>
            <p>{connection.organization}</p>
          </div>
        </div>

        <dl className="detail-list">
          <div>
            <dt>Email</dt>
            <dd>{connection.email || "No email yet"}</dd>
          </div>
          <div>
            <dt>Last contact</dt>
            <dd>{formatDate.format(new Date(connection.lastContact))}</dd>
          </div>
          <div>
            <dt>Source</dt>
            <dd>{connection.source}</dd>
          </div>
          <div>
            <dt>Next step</dt>
            <dd>{connection.nextStep}</dd>
          </div>
        </dl>

        <div className="tag-row">
          {connection.tags.map((tag) => (
            <span className="pill" key={tag}>
              {tag}
            </span>
          ))}
        </div>

        <div className="modal-actions">
          <button className="danger-action" type="button" onClick={onRemove}>
            Remove
          </button>
          <button className="secondary-action" type="button" onClick={onMarkFollowedUp}>
            <CheckCircle2 size={16} />
            Mark followed up
          </button>
          <button className="primary-action" type="button" onClick={onScheduleFollowUp}>
            <CalendarPlus size={16} />
            Schedule reminder
          </button>
        </div>
      </div>
    </ModalShell>
  );
}

function AuthGate({
  configured,
  isChecking,
  syncStatus,
  authMode,
  authName,
  authEmail,
  authPassword,
  authAccessCode,
  authStatus,
  rejoinCodeRequired,
  setAuthMode,
  setAuthName,
  setAuthEmail,
  setAuthPassword,
  setAuthAccessCode,
  onSubmit,
}: {
  configured: boolean;
  isChecking: boolean;
  syncStatus: string;
  authMode: AuthMode;
  authName: string;
  authEmail: string;
  authPassword: string;
  authAccessCode: string;
  authStatus: string;
  rejoinCodeRequired: boolean;
  setAuthMode: (mode: AuthMode) => void;
  setAuthName: (value: string) => void;
  setAuthEmail: (value: string) => void;
  setAuthPassword: (value: string) => void;
  setAuthAccessCode: (value: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const shouldShowAccessCode =
    !isAdminEmail(authEmail) && (authMode === "signup" || rejoinCodeRequired);

  return (
    <main className="auth-gate">
      <section className="auth-panel">
        <div className="auth-brand">
          <img src="/akron-law-mark.svg" alt="Akron Law mark" />
          <span>
            <strong>Law Hub</strong>
            <small>Akron Law private workspace</small>
          </span>
        </div>

        <div className="auth-copy">
          <span className="eyebrow">
            <ShieldCheck size={15} />
            Secure command center
          </span>
          <h1>{authMode === "signin" ? "Welcome back" : "Create your workspace"}</h1>
          <p>Your private Akron Law workspace is ready.</p>
        </div>

        {configured ? (
          <form className="auth-form" onSubmit={onSubmit}>
            {authMode === "signup" && (
              <label>
                <span>Name</span>
                <input
                  value={authName}
                  onChange={(event) => setAuthName(event.target.value)}
                  placeholder="Your name"
                  type="text"
                  autoComplete="name"
                  disabled={isChecking}
                />
              </label>
            )}
            <label>
              <span>Email</span>
              <input
                value={authEmail}
                onChange={(event) => setAuthEmail(event.target.value)}
                placeholder="sms579@uakron.edu"
                type="email"
                autoComplete="email"
                disabled={isChecking}
              />
            </label>
            {shouldShowAccessCode && (
              <label>
                <span>{authMode === "signin" ? "New access code" : "Access code"}</span>
                <input
                  value={authAccessCode}
                  onChange={(event) => setAuthAccessCode(event.target.value)}
                  placeholder="LAW-XXXX-XXXX"
                  type="text"
                  autoComplete="off"
                  disabled={isChecking}
                />
              </label>
            )}
            <label>
              <span>Password</span>
              <input
                value={authPassword}
                onChange={(event) => setAuthPassword(event.target.value)}
                placeholder="Your Law Hub password"
                type="password"
                autoComplete={authMode === "signin" ? "current-password" : "new-password"}
                disabled={isChecking}
              />
            </label>
            <button className="auth-submit" type="submit" disabled={isChecking}>
              {authMode === "signin" ? <LogIn size={17} /> : <UserPlus size={17} />}
              {isChecking ? "Checking session" : authMode === "signin" ? "Sign in" : "Create account"}
            </button>
          </form>
        ) : (
          <div className="auth-notice">
            <CloudOff size={18} />
            <p>Cloud sync is not configured yet. Add Supabase settings before using Law Hub.</p>
          </div>
        )}

        {configured && (
          <button
            className="auth-toggle"
            type="button"
            onClick={() => {
              setAuthMode(authMode === "signin" ? "signup" : "signin");
              setAuthName("");
              setAuthAccessCode("");
            }}
            disabled={isChecking}
          >
            {authMode === "signin" ? "Create a new account" : "I already have an account"}
          </button>
        )}

        <div className="auth-status">
          <Cloud size={16} />
          <span>{authStatus || syncStatus}</span>
        </div>
      </section>

      <aside className="auth-proof">
        <div>
          <span>Private by default</span>
          <strong>Row-level security keeps each student workspace separate.</strong>
        </div>
        <div>
          <span>Always recoverable</span>
          <strong>Local saves happen first, then Supabase syncs when online.</strong>
        </div>
        <div>
          <span>Built for law school</span>
          <strong>Everything opens only after account access is verified.</strong>
        </div>
      </aside>
    </main>
  );
}

function AccountPanel({
  configured,
  cloudUser,
  syncStatus,
  authMode,
  authEmail,
  authPassword,
  authStatus,
  setAuthMode,
  setAuthEmail,
  setAuthPassword,
  onSubmit,
  onSignOut,
}: {
  configured: boolean;
  cloudUser: CloudUser | null;
  syncStatus: string;
  authMode: AuthMode;
  authEmail: string;
  authPassword: string;
  authStatus: string;
  setAuthMode: (mode: AuthMode) => void;
  setAuthEmail: (value: string) => void;
  setAuthPassword: (value: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onSignOut: () => void;
}) {
  if (!configured) {
    return (
      <section className="account-card">
        <div className="account-heading">
          <CloudOff size={16} />
          <span>Demo workspace</span>
        </div>
        <p>Changes stay on this device until private cloud sync is connected.</p>
      </section>
    );
  }

  if (cloudUser) {
    return (
      <section className="account-card connected">
        <div className="account-heading">
          <Cloud size={16} />
          <span>Cloud workspace</span>
        </div>
        <strong>{cloudUser.email}</strong>
        <p>{syncStatus}</p>
        <button className="account-submit secondary" type="button" onClick={onSignOut}>
          <LogOut size={15} />
          Sign out
        </button>
      </section>
    );
  }

  return (
    <section className="account-card">
      <div className="account-heading">
        <LogIn size={16} />
        <span>Account</span>
      </div>
      <form className="account-form" onSubmit={onSubmit}>
        <input
          value={authEmail}
          onChange={(event) => setAuthEmail(event.target.value)}
          placeholder="Email"
          type="email"
          autoComplete="email"
        />
        <input
          value={authPassword}
          onChange={(event) => setAuthPassword(event.target.value)}
          placeholder="Password"
          type="password"
          autoComplete={authMode === "signin" ? "current-password" : "new-password"}
        />
        <button className="account-submit" type="submit">
          {authMode === "signin" ? <LogIn size={15} /> : <UserPlus size={15} />}
          {authMode === "signin" ? "Sign in" : "Create"}
        </button>
      </form>
      <button
        className="account-toggle"
        type="button"
        onClick={() => setAuthMode(authMode === "signin" ? "signup" : "signin")}
      >
        {authMode === "signin" ? "Create an account" : "Use existing account"}
      </button>
      {authStatus && <p>{authStatus}</p>}
    </section>
  );
}

function ManagementView({
  profiles,
  accessCodes,
  status,
  newCodeLabel,
  newCodeValue,
  newCodeMaxUses,
  setNewCodeLabel,
  setNewCodeValue,
  setNewCodeMaxUses,
  onRefresh,
  onCreateCode,
  onDeleteProfile,
  onDeleteCode,
}: {
  profiles: ManagedProfile[];
  accessCodes: AccessCode[];
  status: string;
  newCodeLabel: string;
  newCodeValue: string;
  newCodeMaxUses: string;
  setNewCodeLabel: (value: string) => void;
  setNewCodeValue: (value: string) => void;
  setNewCodeMaxUses: (value: string) => void;
  onRefresh: () => void;
  onCreateCode: (event: FormEvent<HTMLFormElement>) => void;
  onDeleteProfile: (profile: ManagedProfile) => void;
  onDeleteCode: (code: AccessCode) => void;
}) {
  return (
    <div className="view-stack">
      <section className="degree-hero management">
        <div>
          <span className="eyebrow">
            <LockKeyhole size={15} />
            Admin
          </span>
          <h2>Access management</h2>
          <p>Review signed-up users, delete accounts, and create invite codes.</p>
        </div>
        <button className="secondary-action management-refresh" type="button" onClick={onRefresh}>
          <RefreshCw size={16} />
          Refresh users and codes
        </button>
      </section>

      <section className="section-block">
        <SectionHeader icon={UserPlus} title="Create access code" />
        <form className="management-code-form" onSubmit={onCreateCode}>
          <label>
            <span>Label</span>
            <input
              value={newCodeLabel}
              onChange={(event) => setNewCodeLabel(event.target.value)}
              placeholder="Fall study group, beta invite, SBA officers"
            />
          </label>
          <label>
            <span>Code</span>
            <input
              value={newCodeValue}
              onChange={(event) => setNewCodeValue(normalizeAccessCode(event.target.value))}
              placeholder="LAW-XXXX-XXXX"
            />
          </label>
          <label>
            <span>Max uses</span>
            <input
              value={newCodeMaxUses}
              onChange={(event) => setNewCodeMaxUses(event.target.value)}
              min="1"
              type="number"
            />
          </label>
          <button className="primary-action" type="submit">
            <Plus size={16} />
            Create code
          </button>
        </form>
        {status && <p className="management-status">{status}</p>}
      </section>

      <section className="section-block">
        <SectionHeader icon={Users} title="Signed-up users" />
        <div className="management-table">
          {profiles.length ? (
            profiles.map((profile) => {
              const isSelf = isAdminEmail(profile.email);
              return (
                <article className="management-row" key={profile.id}>
                  <span>
                    <strong>{profile.display_name || "Unnamed user"}</strong>
                    <small>{profile.email}</small>
                  </span>
                  <span className="usage-minutes">{formatActiveMinutes(getProfileUsageSeconds(profile))}</span>
                  <span>{formatDate.format(new Date(profile.created_at))}</span>
                  <span className="pill success">active</span>
                  <button
                    className={isSelf ? "secondary-action compact" : "danger-action compact"}
                    type="button"
                    onClick={() => onDeleteProfile(profile)}
                    disabled={isSelf}
                  >
                    {isSelf ? "Admin" : "Delete"}
                  </button>
                </article>
              );
            })
          ) : (
            <p className="empty-state">No user profiles yet.</p>
          )}
        </div>
      </section>

      <section className="section-block">
        <SectionHeader icon={LockKeyhole} title="Access codes" />
        <div className="management-table">
          {accessCodes.length ? (
            accessCodes.map((code) => {
              const isUsedUp = code.uses >= code.max_uses;
              return (
                <article className="management-row code-row" key={code.id}>
                  <span>
                    <strong>{code.code}</strong>
                    <small>{code.label || "No label"}</small>
                  </span>
                  <span>
                    {code.uses}/{code.max_uses} used
                  </span>
                  <span className={isUsedUp ? "pill" : "pill success"}>
                    {isUsedUp ? "used up" : "active"}
                  </span>
                  <div className="management-actions">
                    <button className="danger-action compact" type="button" onClick={() => onDeleteCode(code)}>
                      Delete
                    </button>
                  </div>
                </article>
              );
            })
          ) : (
            <p className="empty-state">No access codes yet.</p>
          )}
        </div>
      </section>
    </div>
  );
}

function DashboardView({
  data,
  stats,
  displayName,
  setActiveView,
  onAddEvent,
  onLogService,
}: {
  data: LawHubData;
  stats: {
    currentGpa: { gpa: number; credits: number };
    projectedGpa: { gpa: number; credits: number };
    serviceHours: number;
    openAssignments: Assignment[];
    upcomingEvents: LawEvent[];
    currentCourses: Course[];
    futureCourses: Course[];
    creditsCompleted: number;
    degreeAudit: DegreeAudit;
  };
  displayName: string;
  setActiveView: (view: ViewKey) => void;
  onAddEvent: () => void;
  onLogService: () => void;
}) {
  return (
    <div className="view-stack">
      <section className="command-strip">
        <div>
          <span className="eyebrow">
            <BadgeCheck size={15} />
            Welcome, {displayName}
          </span>
          <h2>Welcome, {displayName}. Everything law school needs is one command away.</h2>
        </div>
        <div className="quick-command">
          <button type="button" onClick={onAddEvent}>
            <CalendarPlus size={17} />
            Add event
          </button>
          <button type="button" onClick={onLogService}>
            <HandHeart size={17} />
            Log hours
          </button>
        </div>
      </section>

      <section className="metric-grid">
        <MetricCard
          icon={TrendingUp}
          label="Current GPA"
          value={stats.currentGpa.gpa.toFixed(2)}
          detail={`${stats.currentGpa.credits} graded credits`}
          tone="blue"
        />
        <MetricCard
          icon={GraduationCap}
          label="J.D. credits"
          value={`${stats.creditsCompleted}/88`}
          detail={`${stats.degreeAudit.pastCredits} past + ${stats.degreeAudit.currentCredits} current`}
          tone="gold"
        />
        <MetricCard
          icon={HandHeart}
          label="Service"
          value={`${stats.serviceHours.toFixed(1)}/30`}
          detail="Pro bono hours"
          tone="green"
        />
        <MetricCard
          icon={Bell}
          label="Open work"
          value={`${stats.openAssignments.length}`}
          detail="Assignments and readings"
          tone="red"
        />
      </section>

      <section className="dashboard-grid">
        <div className="section-block wide">
          <SectionHeader
            icon={Clock3}
            title="Next on deck"
            action="Open classes"
            onAction={() => setActiveView("classes")}
          />
          <div className="timeline-list">
            {[...stats.openAssignments]
              .sort((left, right) => new Date(left.dueDate).getTime() - new Date(right.dueDate).getTime())
              .slice(0, 4)
              .map((assignment) => {
                const course = courseById(data.courses, assignment.courseId);
                return (
                  <article className="timeline-item" key={assignment.id}>
                    <span className="timeline-dot" style={{ background: course?.color }} />
                    <div>
                      <strong>{assignment.title}</strong>
                      <p>
                        {course?.title} · {formatDate.format(new Date(assignment.dueDate))}
                      </p>
                    </div>
                    <span className="pill">{assignment.type}</span>
                  </article>
                );
              })}
          </div>
        </div>

        <div className="section-block">
          <SectionHeader icon={CalendarDays} title="Calendar" action="Orgs" onAction={() => setActiveView("organizations")} />
          <div className="event-stack">
            {stats.upcomingEvents.slice(0, 3).map((event) => (
              <article className="event-row" key={event.id}>
                <div className="date-tile">
                  <strong>{formatShortDate.format(new Date(event.start)).split(" ")[1]}</strong>
                  <span>{formatShortDate.format(new Date(event.start)).split(" ")[0]}</span>
                </div>
                <div>
                  <strong>{event.title}</strong>
                  <p>{formatTime.format(new Date(event.start))} · {event.location}</p>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="course-grid">
        {stats.currentCourses.map((course) => (
          <CourseCard key={course.id} course={course} compact={false} />
        ))}
      </section>

      <section className="dashboard-grid">
        <div className="section-block">
          <SectionHeader icon={GraduationCap} title="Degree map" action="Audit" onAction={() => setActiveView("degree")} />
          <div className="requirement-stack">
            {stats.degreeAudit.requirementItems.slice(0, 4).map((item) => (
              <RequirementLine
                key={item.key}
                label={item.label}
                current={item.current}
                total={item.total}
                icon={item.icon}
              />
            ))}
          </div>
        </div>
        <div className="section-block">
          <SectionHeader icon={Network} title="Follow-ups" action="Network" onAction={() => setActiveView("network")} />
          <div className="contact-stack">
            {data.connections.map((connection) => (
              <article className="contact-row" key={connection.id}>
                <div className="avatar">{connection.name.slice(0, 1)}</div>
                <div>
                  <strong>{connection.name}</strong>
                  <p>{connection.nextStep}</p>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}

function ClassesView({
  data,
  toggleAssignmentStatus,
  onAddCourse,
  onEditCourse,
  onDeleteCourse,
  onAddAssignment,
  onEditAssignment,
  onDeleteAssignment,
}: {
  data: LawHubData;
  toggleAssignmentStatus: (assignmentId: string) => void;
  onAddCourse: () => void;
  onEditCourse: (courseId: string) => void;
  onDeleteCourse: (courseId: string) => void;
  onAddAssignment: () => void;
  onEditAssignment: (assignmentId: string) => void;
  onDeleteAssignment: (assignmentId: string) => void;
}) {
  const currentCourses = data.courses.filter((course) => course.status === "current");
  const pastCourses = data.courses.filter((course) => course.status === "past");
  const futureCourses = data.courses.filter((course) => course.status === "future");
  const sortedAssignments = [...data.assignments].sort(
    (left, right) => new Date(left.dueDate).getTime() - new Date(right.dueDate).getTime(),
  );
  const openAssignments = sortedAssignments.filter((assignment) => assignment.status !== "done");
  const completedAssignments = sortedAssignments.filter((assignment) => assignment.status === "done");
  const [expandedClassSections, setExpandedClassSections] = useState({
    past: false,
    future: false,
  });
  const [completedAssignmentsExpanded, setCompletedAssignmentsExpanded] = useState(false);

  function toggleClassSection(section: "past" | "future") {
    setExpandedClassSections((current) => ({
      ...current,
      [section]: !current[section],
    }));
  }

  return (
    <div className="view-stack">
      <section className="section-block">
        <SectionHeader icon={School} title="Course plan" action="Add class" onAction={onAddCourse} />
        <div className="class-sections">
          <CourseSection
            title="Current Classes"
            courses={currentCourses}
            empty="No current classes yet."
            onEditCourse={onEditCourse}
            onDeleteCourse={onDeleteCourse}
          />
          <CourseSection
            title="Previous Classes"
            courses={pastCourses}
            empty="No previous classes logged yet."
            collapsible
            expanded={expandedClassSections.past}
            onToggle={() => toggleClassSection("past")}
            onEditCourse={onEditCourse}
            onDeleteCourse={onDeleteCourse}
          />
          <CourseSection
            title="Planned Classes"
            courses={futureCourses}
            empty="No planned classes yet."
            collapsible
            expanded={expandedClassSections.future}
            onToggle={() => toggleClassSection("future")}
            onEditCourse={onEditCourse}
            onDeleteCourse={onDeleteCourse}
          />
        </div>
      </section>

      <section className="section-block">
        <SectionHeader icon={FileText} title="Assignments" action="Add assignment" onAction={onAddAssignment} />
        <div className="work-table">
          <AssignmentSection
            title="Open Assignments"
            assignments={openAssignments}
            courses={data.courses}
            empty="No open assignments."
            toggleAssignmentStatus={toggleAssignmentStatus}
            onEditAssignment={onEditAssignment}
            onDeleteAssignment={onDeleteAssignment}
          />
          <AssignmentSection
            title="Completed Assignments"
            assignments={completedAssignments}
            courses={data.courses}
            empty="No completed assignments yet."
            collapsible
            expanded={completedAssignmentsExpanded}
            onToggle={() => setCompletedAssignmentsExpanded((current) => !current)}
            toggleAssignmentStatus={toggleAssignmentStatus}
            onEditAssignment={onEditAssignment}
            onDeleteAssignment={onDeleteAssignment}
          />
        </div>
      </section>
    </div>
  );
}

function AssignmentSection({
  title,
  assignments,
  courses,
  empty,
  collapsible = false,
  expanded = true,
  onToggle,
  toggleAssignmentStatus,
  onEditAssignment,
  onDeleteAssignment,
}: {
  title: string;
  assignments: Assignment[];
  courses: Course[];
  empty: string;
  collapsible?: boolean;
  expanded?: boolean;
  onToggle?: () => void;
  toggleAssignmentStatus: (assignmentId: string) => void;
  onEditAssignment: (assignmentId: string) => void;
  onDeleteAssignment: (assignmentId: string) => void;
}) {
  const isExpanded = !collapsible || expanded;
  const sectionClassName = [
    "work-section",
    collapsible ? "collapsible" : "",
    isExpanded ? "expanded" : "collapsed",
  ]
    .filter(Boolean)
    .join(" ");
  const headerContent = (
    <>
      <span className="work-section-title">
        <h3>{title}</h3>
        <small>{assignments.length === 1 ? "1 assignment" : `${assignments.length} assignments`}</small>
      </span>
      <span className="work-section-meta">
        <span className="work-section-count">{assignments.length}</span>
        {collapsible && (
          <ChevronRight className="work-section-chevron" size={18} aria-hidden="true" />
        )}
      </span>
    </>
  );

  return (
    <div className={sectionClassName}>
      {collapsible ? (
        <button
          className="work-section-header work-section-toggle"
          type="button"
          aria-expanded={isExpanded}
          onClick={onToggle}
        >
          {headerContent}
        </button>
      ) : (
        <div className="work-section-header">{headerContent}</div>
      )}
      {isExpanded && (
        assignments.length ? (
          <div className="work-list">
            {assignments.map((assignment) => (
              <AssignmentRow
                assignment={assignment}
                course={courseById(courses, assignment.courseId)}
                key={assignment.id}
                toggleAssignmentStatus={toggleAssignmentStatus}
                onEditAssignment={onEditAssignment}
                onDeleteAssignment={onDeleteAssignment}
              />
            ))}
          </div>
        ) : (
          <p className="empty-state">{empty}</p>
        )
      )}
    </div>
  );
}

function AssignmentRow({
  assignment,
  course,
  toggleAssignmentStatus,
  onEditAssignment,
  onDeleteAssignment,
}: {
  assignment: Assignment;
  course?: Course;
  toggleAssignmentStatus: (assignmentId: string) => void;
  onEditAssignment: (assignmentId: string) => void;
  onDeleteAssignment: (assignmentId: string) => void;
}) {
  return (
    <article className={assignment.status === "done" ? "work-row done" : "work-row"}>
      <button
        className="row-icon-button"
        type="button"
        onClick={() => toggleAssignmentStatus(assignment.id)}
        aria-label={`Toggle ${assignment.title}`}
      >
        {assignment.status === "done" ? <CheckCircle2 size={18} /> : <Clock3 size={18} />}
      </button>
      <span>
        <strong>{assignment.title}</strong>
        <small>{course?.title}</small>
      </span>
      <span>{formatDate.format(new Date(assignment.dueDate))}</span>
      <span className="pill">{statusLabel(assignment.status)}</span>
      <span className="record-actions">
        <button
          className="record-action"
          type="button"
          onClick={() => onEditAssignment(assignment.id)}
          aria-label={`Edit ${assignment.title}`}
        >
          <Pencil size={15} />
        </button>
        <button
          className="record-action danger"
          type="button"
          onClick={() => onDeleteAssignment(assignment.id)}
          aria-label={`Delete ${assignment.title}`}
        >
          <Trash2 size={15} />
        </button>
      </span>
    </article>
  );
}

function DegreeView({
  stats,
}: {
  stats: {
    serviceHours: number;
    creditsCompleted: number;
    degreeAudit: DegreeAudit;
  };
}) {
  const audit = stats.degreeAudit;
  const progress = Math.round((audit.creditsCompleted / 88) * 100);
  const ringProgress = `${Math.max(0, Math.min(100, progress))}%`;

  return (
    <div className="view-stack">
      <section className="degree-hero">
        <div>
          <span className="eyebrow">
            <ShieldCheck size={15} />
            Akron J.D.
          </span>
          <h2>{progress}% counted</h2>
          <p>
            Degree progress is calculated from classes marked current or past. Future classes stay in your plan without inflating the audit.
          </p>
        </div>
        <div className="degree-ring" style={{ "--degree-progress": ringProgress } as CSSProperties}>
          <strong>{audit.creditsCompleted}</strong>
          <span>of 88</span>
        </div>
      </section>

      <section className="degree-summary-grid">
        <article className="degree-summary-card">
          <span>Past credits</span>
          <strong>{audit.pastCredits}</strong>
          <p>Completed classes</p>
        </article>
        <article className="degree-summary-card">
          <span>Current credits</span>
          <strong>{audit.currentCredits}</strong>
          <p>Active semester</p>
        </article>
        <article className="degree-summary-card muted">
          <span>Planned credits</span>
          <strong>{audit.futureCredits}</strong>
          <p>Not counted yet</p>
        </article>
      </section>

      <section className="requirement-grid">
        {audit.requirementItems.map((item) => (
          <article className="requirement-card" key={item.key}>
            <item.icon size={22} />
            <div>
              <strong>{item.label}</strong>
              <p>
                {formatAuditNumber(item.current)} / {item.total}
              </p>
              <small>{item.detail}</small>
              <small>{item.source}</small>
            </div>
            <ProgressBar value={item.current} max={item.total} />
          </article>
        ))}
      </section>

      <section className="section-block">
        <SectionHeader icon={School} title="Classes counted in audit" />
        <div className="degree-course-list">
          {audit.countedCourses.map((course) => (
            <article className="degree-course-row" key={course.id}>
              <span className="course-swatch" style={{ background: course.color }} />
              <span>
                <strong>{course.title}</strong>
                <small>
                  {course.term} · {course.status} · {course.requirements.join(", ")}
                </small>
              </span>
              <strong>{course.credits} credits</strong>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}

function GpaView({
  data,
  scenarioGrades,
  setScenarioGrades,
  currentGpa,
  projectedGpa,
}: {
  data: LawHubData;
  scenarioGrades: Record<string, Grade>;
  setScenarioGrades: React.Dispatch<React.SetStateAction<Record<string, Grade>>>;
  currentGpa: number;
  projectedGpa: number;
}) {
  const plannedCourses = data.courses.filter((course) => !course.grade);

  return (
    <div className="view-stack">
      <section className="metric-grid two">
        <MetricCard icon={TrendingUp} label="Current GPA" value={currentGpa.toFixed(2)} detail="Posted grades" tone="blue" />
        <MetricCard icon={Zap} label="Projected GPA" value={projectedGpa.toFixed(2)} detail="Scenario calculator" tone="green" />
      </section>

      <section className="section-block">
        <SectionHeader icon={TrendingUp} title="Future grade model" />
        <div className="scenario-table">
          {plannedCourses.map((course) => (
            <label className="scenario-row" key={course.id}>
              <span>
                <strong>{course.title}</strong>
                <small>
                  {course.term} · {course.credits} credits
                </small>
              </span>
              <select
                value={scenarioGrades[course.id] ?? "B+"}
                onChange={(event) =>
                  setScenarioGrades((current) => ({
                    ...current,
                    [course.id]: event.target.value as Grade,
                  }))
                }
              >
                {Object.keys(gradePoints).map((grade) => (
                  <option key={grade} value={grade}>
                    {grade}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
      </section>
    </div>
  );
}

function ReadingsView({
  data,
  toggleReadingStatus,
  onImportSyllabus,
  onEditReading,
  onDeleteReading,
}: {
  data: LawHubData;
  toggleReadingStatus: (readingId: string) => void;
  onImportSyllabus: () => void;
  onEditReading: (readingId: string) => void;
  onDeleteReading: (readingId: string) => void;
}) {
  const sortedReadings = [...data.readings].sort(
    (left, right) => new Date(left.date).getTime() - new Date(right.date).getTime(),
  );
  const openReadings = sortedReadings.filter((reading) => reading.status !== "done");
  const completedReadings = sortedReadings.filter((reading) => reading.status === "done");
  const [completedReadingsExpanded, setCompletedReadingsExpanded] = useState(false);

  return (
    <div className="view-stack">
      <section className="section-block">
        <SectionHeader icon={Library} title="Reading schedule" action="Import" onAction={onImportSyllabus} />
        <div className="reading-list">
          <ReadingSection
            title="Open Readings"
            readings={openReadings}
            courses={data.courses}
            empty="No open readings."
            toggleReadingStatus={toggleReadingStatus}
            onEditReading={onEditReading}
            onDeleteReading={onDeleteReading}
          />
          <ReadingSection
            title="Completed Readings"
            readings={completedReadings}
            courses={data.courses}
            empty="No completed readings yet."
            collapsible
            expanded={completedReadingsExpanded}
            onToggle={() => setCompletedReadingsExpanded((current) => !current)}
            toggleReadingStatus={toggleReadingStatus}
            onEditReading={onEditReading}
            onDeleteReading={onDeleteReading}
          />
        </div>
      </section>
    </div>
  );
}

function ReadingSection({
  title,
  readings,
  courses,
  empty,
  collapsible = false,
  expanded = true,
  onToggle,
  toggleReadingStatus,
  onEditReading,
  onDeleteReading,
}: {
  title: string;
  readings: Reading[];
  courses: Course[];
  empty: string;
  collapsible?: boolean;
  expanded?: boolean;
  onToggle?: () => void;
  toggleReadingStatus: (readingId: string) => void;
  onEditReading: (readingId: string) => void;
  onDeleteReading: (readingId: string) => void;
}) {
  const isExpanded = !collapsible || expanded;
  const sectionClassName = [
    "work-section",
    collapsible ? "collapsible" : "",
    isExpanded ? "expanded" : "collapsed",
  ]
    .filter(Boolean)
    .join(" ");
  const headerContent = (
    <>
      <span className="work-section-title">
        <h3>{title}</h3>
        <small>{readings.length === 1 ? "1 reading" : `${readings.length} readings`}</small>
      </span>
      <span className="work-section-meta">
        <span className="work-section-count">{readings.length}</span>
        {collapsible && (
          <ChevronRight className="work-section-chevron" size={18} aria-hidden="true" />
        )}
      </span>
    </>
  );

  return (
    <div className={sectionClassName}>
      {collapsible ? (
        <button
          className="work-section-header work-section-toggle"
          type="button"
          aria-expanded={isExpanded}
          onClick={onToggle}
        >
          {headerContent}
        </button>
      ) : (
        <div className="work-section-header">{headerContent}</div>
      )}
      {isExpanded && (
        readings.length ? (
          <div className="work-list">
            {readings.map((reading) => (
              <ReadingRow
                course={courseById(courses, reading.courseId)}
                key={reading.id}
                reading={reading}
                toggleReadingStatus={toggleReadingStatus}
                onEditReading={onEditReading}
                onDeleteReading={onDeleteReading}
              />
            ))}
          </div>
        ) : (
          <p className="empty-state">{empty}</p>
        )
      )}
    </div>
  );
}

function ReadingRow({
  reading,
  course,
  toggleReadingStatus,
  onEditReading,
  onDeleteReading,
}: {
  reading: Reading;
  course?: Course;
  toggleReadingStatus: (readingId: string) => void;
  onEditReading: (readingId: string) => void;
  onDeleteReading: (readingId: string) => void;
}) {
  return (
    <article className={reading.status === "done" ? "reading-row done" : "reading-row"}>
      <button
        className="row-icon-button"
        type="button"
        onClick={() => toggleReadingStatus(reading.id)}
        aria-label={`Toggle ${reading.title}`}
      >
        {reading.status === "done" ? <CheckCircle2 size={18} /> : <Clock3 size={18} />}
      </button>
      <span className="course-swatch" style={{ background: course?.color }} />
      <span>
        <strong>{reading.title}</strong>
        <small>
          {course?.title} · {reading.pages}
        </small>
      </span>
      <span>{formatDate.format(new Date(reading.date))}</span>
      <span className="pill">{statusLabel(reading.status)}</span>
      <span className="record-actions">
        <button
          className="record-action"
          type="button"
          onClick={() => onEditReading(reading.id)}
          aria-label={`Edit ${reading.title}`}
        >
          <Pencil size={15} />
        </button>
        <button
          className="record-action danger"
          type="button"
          onClick={() => onDeleteReading(reading.id)}
          aria-label={`Delete ${reading.title}`}
        >
          <Trash2 size={15} />
        </button>
      </span>
    </article>
  );
}

function OrganizationsView({
  data,
  onAddOrganization,
  onEditOrganization,
  onDeleteOrganization,
  onAddEvent,
  onEditEvent,
  onDeleteEvent,
  onToggleEventAttendance,
}: {
  data: LawHubData;
  onAddOrganization: () => void;
  onEditOrganization: (organizationId: string) => void;
  onDeleteOrganization: (organizationId: string) => void;
  onAddEvent: () => void;
  onEditEvent: (eventId: string) => void;
  onDeleteEvent: (eventId: string) => void;
  onToggleEventAttendance: (eventId: string) => void;
}) {
  const [attendedEventsExpanded, setAttendedEventsExpanded] = useState(false);
  const upcomingEvents = data.events
    .filter((event) => event.status !== "attended")
    .sort((left, right) => new Date(left.start).getTime() - new Date(right.start).getTime());
  const attendedEvents = data.events
    .filter((event) => event.status === "attended")
    .sort((left, right) => new Date(right.start).getTime() - new Date(left.start).getTime());

  return (
    <div className="view-stack">
      <section className="section-block">
        <SectionHeader icon={Users} title="Organizations" action="Add organization" onAction={onAddOrganization} />
        <div className="org-grid">
          {data.organizations.map((organization) => (
            <article className="org-card" key={organization.id}>
              <span className="org-accent" style={{ background: organization.accent }} />
              <div className="org-card-body">
                <div className="org-card-header">
                  <div>
                    <strong>{organization.name}</strong>
                    <p>
                      {organization.role} · {organization.category}
                    </p>
                  </div>
                  <span className="record-actions org-card-actions">
                    <button
                      className="record-action"
                      type="button"
                      onClick={() => onEditOrganization(organization.id)}
                      aria-label={`Edit ${organization.name}`}
                    >
                      <Pencil size={15} />
                    </button>
                    <button
                      className="record-action danger"
                      type="button"
                      onClick={() => onDeleteOrganization(organization.id)}
                      aria-label={`Delete ${organization.name}`}
                    >
                      <Trash2 size={15} />
                    </button>
                  </span>
                </div>
                <div className="org-stats">
                  <span>{organization.eventsAttended} events</span>
                  <span>{organization.hours} hours</span>
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="section-block">
        <SectionHeader icon={CalendarDays} title="Organization calendar" action="Add event" onAction={onAddEvent} />
        <div className="event-stack">
          <EventSection
            title="Upcoming Events"
            events={upcomingEvents}
            empty="No upcoming organization events."
            onEditEvent={onEditEvent}
            onDeleteEvent={onDeleteEvent}
            onToggleEventAttendance={onToggleEventAttendance}
          />
          <EventSection
            title="Attended Events"
            events={attendedEvents}
            empty="No attended events yet."
            collapsible
            expanded={attendedEventsExpanded}
            onToggle={() => setAttendedEventsExpanded((current) => !current)}
            onEditEvent={onEditEvent}
            onDeleteEvent={onDeleteEvent}
            onToggleEventAttendance={onToggleEventAttendance}
          />
        </div>
      </section>
    </div>
  );
}

function EventSection({
  title,
  events,
  empty,
  collapsible = false,
  expanded = true,
  onToggle,
  onEditEvent,
  onDeleteEvent,
  onToggleEventAttendance,
}: {
  title: string;
  events: LawEvent[];
  empty: string;
  collapsible?: boolean;
  expanded?: boolean;
  onToggle?: () => void;
  onEditEvent: (eventId: string) => void;
  onDeleteEvent: (eventId: string) => void;
  onToggleEventAttendance: (eventId: string) => void;
}) {
  const isExpanded = !collapsible || expanded;
  const sectionClassName = [
    "event-section",
    collapsible ? "collapsible" : "",
    isExpanded ? "expanded" : "collapsed",
  ]
    .filter(Boolean)
    .join(" ");
  const headerContent = (
    <>
      <span className="event-section-title">
        <h3>{title}</h3>
        <small>{events.length === 1 ? "1 event" : `${events.length} events`}</small>
      </span>
      <span className="event-section-meta">
        <span className="event-section-count">{events.length}</span>
        {collapsible && (
          <ChevronRight
            className="event-section-chevron"
            size={18}
            aria-hidden="true"
          />
        )}
      </span>
    </>
  );

  return (
    <div className={sectionClassName}>
      {collapsible ? (
        <button
          className="event-section-header event-section-toggle"
          type="button"
          aria-expanded={isExpanded}
          onClick={onToggle}
        >
          {headerContent}
        </button>
      ) : (
        <div className="event-section-header">{headerContent}</div>
      )}
      {isExpanded && (
        events.length ? (
          <div className="event-list">
            {events.map((event) => (
              <EventRow
                event={event}
                key={event.id}
                onEdit={() => onEditEvent(event.id)}
                onDelete={() => onDeleteEvent(event.id)}
                onToggleAttendance={() => onToggleEventAttendance(event.id)}
              />
            ))}
          </div>
        ) : (
          <p className="empty-state">{empty}</p>
        )
      )}
    </div>
  );
}

function EventRow({
  event,
  onEdit,
  onDelete,
  onToggleAttendance,
}: {
  event: LawEvent;
  onEdit: () => void;
  onDelete: () => void;
  onToggleAttendance: () => void;
}) {
  const isAttended = event.status === "attended";

  return (
    <article className="event-row large" key={event.id}>
      <div className="date-tile">
        <strong>{formatShortDate.format(new Date(event.start)).split(" ")[1]}</strong>
        <span>{formatShortDate.format(new Date(event.start)).split(" ")[0]}</span>
      </div>
      <div>
        <strong>{event.title}</strong>
        <p>
          {formatTime.format(new Date(event.start))} · {event.location} · {event.reminder}
        </p>
      </div>
      <span className={isAttended ? "pill success" : "pill"}>{event.status}</span>
      <span className="record-actions">
        <button
          className={isAttended ? "record-action" : "record-action success"}
          type="button"
          onClick={onToggleAttendance}
          aria-label={isAttended ? `Move ${event.title} to upcoming` : `Mark ${event.title} attended`}
          title={isAttended ? "Move to upcoming" : "Mark attended"}
        >
          {isAttended ? <Clock3 size={15} /> : <CheckCircle2 size={15} />}
        </button>
        <button
          className="record-action"
          type="button"
          onClick={onEdit}
          aria-label={`Edit ${event.title}`}
        >
          <Pencil size={15} />
        </button>
        <button
          className="record-action danger"
          type="button"
          onClick={onDelete}
          aria-label={`Delete ${event.title}`}
        >
          <Trash2 size={15} />
        </button>
      </span>
    </article>
  );
}

function ServiceView({
  data,
  serviceHours,
  onLogService,
  onEditService,
  onDeleteService,
}: {
  data: LawHubData;
  serviceHours: number;
  onLogService: () => void;
  onEditService: (serviceId: string) => void;
  onDeleteService: (serviceId: string) => void;
}) {
  return (
    <div className="view-stack">
      <section className="degree-hero service">
        <div>
          <span className="eyebrow">
            <HandHeart size={15} />
            Service
          </span>
          <h2>{serviceHours.toFixed(1)} hours logged</h2>
          <p>Akron Law service progress, supervisor records, and verification status.</p>
        </div>
        <ProgressBar value={serviceHours} max={30} />
      </section>

      <section className="section-block">
        <SectionHeader icon={HandHeart} title="Service ledger" action="Log hours" onAction={onLogService} />
        <div className="work-table">
          {data.serviceEntries.map((entry) => (
            <article className="ledger-row" key={entry.id}>
              <span>
                <strong>{entry.organization}</strong>
                <small>{entry.notes}</small>
              </span>
              <span>{formatDate.format(new Date(entry.date))}</span>
              <span>{entry.hours} hrs</span>
              <span className={entry.status === "verified" ? "pill success" : "pill"}>{entry.status}</span>
              <span className="record-actions">
                <button
                  className="record-action"
                  type="button"
                  onClick={() => onEditService(entry.id)}
                  aria-label={`Edit ${entry.organization} service hours`}
                >
                  <Pencil size={15} />
                </button>
                <button
                  className="record-action danger"
                  type="button"
                  onClick={() => onDeleteService(entry.id)}
                  aria-label={`Delete ${entry.organization} service hours`}
                >
                  <Trash2 size={15} />
                </button>
              </span>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}

function NetworkView({
  data,
  onOpenContact,
}: {
  data: LawHubData;
  onOpenContact: (connectionId: string) => void;
}) {
  return (
    <div className="view-stack">
      <section className="network-grid">
        {data.connections.map((connection) => (
          <article className="network-card" key={connection.id}>
            <div className="network-topline">
              <div className="avatar large">{connection.name.slice(0, 1)}</div>
              <button
                className="icon-button"
                type="button"
                aria-label={`Open ${connection.name}`}
                onClick={() => onOpenContact(connection.id)}
              >
                <ChevronRight size={18} />
              </button>
            </div>
            <strong>{connection.name}</strong>
            <p>
              {connection.title} · {connection.organization}
            </p>
            <div className="tag-row">
              {connection.tags.map((tag) => (
                <span className="pill" key={tag}>
                  {tag}
                </span>
              ))}
            </div>
            <div className="next-step">
              <small>Next step</small>
              <span>{connection.nextStep}</span>
            </div>
          </article>
        ))}
      </section>
    </div>
  );
}

function CourseSection({
  title,
  courses,
  empty,
  collapsible = false,
  expanded = true,
  onToggle,
  onEditCourse,
  onDeleteCourse,
}: {
  title: string;
  courses: Course[];
  empty: string;
  collapsible?: boolean;
  expanded?: boolean;
  onToggle?: () => void;
  onEditCourse: (courseId: string) => void;
  onDeleteCourse: (courseId: string) => void;
}) {
  const isExpanded = !collapsible || expanded;
  const sectionClassName = [
    "class-section",
    collapsible ? "collapsible" : "",
    isExpanded ? "expanded" : "collapsed",
  ]
    .filter(Boolean)
    .join(" ");
  const headerContent = (
    <>
      <span className="class-section-title">
        <h3>{title}</h3>
        <small>{courses.length === 1 ? "1 class" : `${courses.length} classes`}</small>
      </span>
      <span className="class-section-meta">
        <span className="class-section-count">{courses.length}</span>
        {collapsible && (
          <ChevronRight
            className="class-section-chevron"
            size={18}
            aria-hidden="true"
          />
        )}
      </span>
    </>
  );

  return (
    <div className={sectionClassName}>
      {collapsible ? (
        <button
          className="class-section-header class-section-toggle"
          type="button"
          aria-expanded={isExpanded}
          onClick={onToggle}
        >
          {headerContent}
        </button>
      ) : (
        <div className="class-section-header">{headerContent}</div>
      )}
      {isExpanded && (
        courses.length ? (
          <div className="course-grid">
            {courses.map((course) => (
              <CourseCard
                compact={courses.length > 2}
                course={course}
                key={course.id}
                onEdit={() => onEditCourse(course.id)}
                onDelete={() => onDeleteCourse(course.id)}
              />
            ))}
          </div>
        ) : (
          <p className="empty-state">{empty}</p>
        )
      )}
    </div>
  );
}

function CourseCard({
  course,
  compact,
  onEdit,
  onDelete,
}: {
  course: Course;
  compact: boolean;
  onEdit?: () => void;
  onDelete?: () => void;
}) {
  return (
    <article className={compact ? "course-card compact" : "course-card"}>
      <span className="course-swatch" style={{ background: course.color }} />
      <div className="course-card-main">
        <div className="course-topline">
          <span>{course.code}</span>
          <span className="pill">{course.status}</span>
        </div>
        <strong>{course.title}</strong>
        <p>
          {course.professor} · {course.meeting}
        </p>
        <div className="tag-row">
          {course.requirements.map((requirement) => (
            <span className="pill soft" key={requirement}>
              {requirement}
            </span>
          ))}
        </div>
        {(onEdit || onDelete) && (
          <div className="record-actions course-actions">
            {onEdit && (
              <button
                className="record-action"
                type="button"
                onClick={onEdit}
                aria-label={`Edit ${course.title}`}
              >
                <Pencil size={15} />
              </button>
            )}
            {onDelete && (
              <button
                className="record-action danger"
                type="button"
                onClick={onDelete}
                aria-label={`Delete ${course.title}`}
              >
                <Trash2 size={15} />
              </button>
            )}
          </div>
        )}
      </div>
      <div className="credit-badge">
        <strong>{course.grade ?? course.credits}</strong>
        <span>{course.grade ? `${formatGradePointInput(getEarnedGradePoints(course))} pts` : "credits"}</span>
      </div>
    </article>
  );
}

function MetricCard({
  icon: Icon,
  label,
  value,
  detail,
  tone,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  detail: string;
  tone: "blue" | "gold" | "green" | "red";
}) {
  return (
    <article className={`metric-card ${tone}`}>
      <Icon size={22} />
      <span>{label}</span>
      <strong>{value}</strong>
      <p>{detail}</p>
    </article>
  );
}

function SectionHeader({
  icon: Icon,
  title,
  action,
  onAction,
}: {
  icon: LucideIcon;
  title: string;
  action?: string;
  onAction?: () => void;
}) {
  return (
    <div className="section-header">
      <h2>
        <Icon size={19} />
        {title}
      </h2>
      {action && (
        <button type="button" onClick={onAction}>
          {action}
          <ChevronRight size={16} />
        </button>
      )}
    </div>
  );
}

function RequirementLine({
  label,
  current,
  total,
}: {
  label: string;
  current: number;
  total: number;
  icon: LucideIcon;
}) {
  return (
    <div className="requirement-line">
      <div>
        <strong>{label}</strong>
        <span>
          {formatAuditNumber(current)} / {total}
        </span>
      </div>
      <ProgressBar value={current} max={total} />
    </div>
  );
}

function ProgressBar({ value, max }: { value: number; max: number }) {
  const width = Math.max(0, Math.min(100, (value / max) * 100));
  return (
    <div className="progress-track" aria-hidden="true">
      <span style={{ width: `${width}%` }} />
    </div>
  );
}

export default App;

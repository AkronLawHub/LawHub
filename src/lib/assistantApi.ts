export type AssistantAction =
  | "create_course"
  | "create_event"
  | "add_organization"
  | "log_service_hours"
  | "add_assignment"
  | "add_reading"
  | "add_contact"
  | "answer_gpa"
  | "none";

export type AssistantActionEnvelope = {
  source?: "openai" | "local";
  action: AssistantAction;
  title: string;
  detail: string;
  eventTitle: string | null;
  organizationName: string | null;
  courseTitle: string | null;
  courseCode: string | null;
  courseTerm: string | null;
  courseCredits: number | null;
  courseStatus: string | null;
  professor: string | null;
  meeting: string | null;
  room: string | null;
  requirements: string | null;
  grade: string | null;
  organizationRole: string | null;
  organizationCategory: string | null;
  startIso: string | null;
  dueIso: string | null;
  serviceDateIso: string | null;
  location: string | null;
  reminder: string | null;
  hours: number | null;
  supervisor: string | null;
  contactName: string | null;
  contactTitle: string | null;
  contactOrganization: string | null;
  email: string | null;
  pages: string | null;
  note: string | null;
  needsConfirmation: boolean;
};

export type AssistantConversationMessage = {
  role: "user" | "assistant";
  content: string;
};

export const isAssistantApiEnabled = import.meta.env.VITE_LAW_HUB_AI_MODE === "api";

export async function requestAssistantAction(
  command: string,
  workspaceSnapshot: unknown,
  conversationHistory: AssistantConversationMessage[] = [],
) {
  if (!isAssistantApiEnabled) return null;

  const response = await fetch("/api/assistant", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      command,
      workspaceSnapshot,
      conversationHistory,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      todayIso: new Date().toISOString(),
    }),
  });

  if (!response.ok) {
    const message = await response.text();
    throw new Error(message || "Assistant request failed.");
  }

  return (await response.json()) as AssistantActionEnvelope;
}

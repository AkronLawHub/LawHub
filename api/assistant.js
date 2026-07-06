import OpenAI from "openai";

const actionTool = {
  type: "function",
  name: "stage_law_hub_action",
  description:
    "Stage exactly one safe Law Hub app action when the student asks to create or log something. The browser app will execute the action.",
  strict: true,
  parameters: {
    type: "object",
    additionalProperties: false,
    properties: {
      action: {
        type: "string",
        enum: [
          "create_course",
          "create_event",
          "add_organization",
          "log_service_hours",
          "add_assignment",
          "add_reading",
          "add_contact",
          "answer_gpa",
          "none",
        ],
      },
      title: { type: "string" },
      detail: { type: "string" },
      eventTitle: { type: ["string", "null"] },
      organizationName: { type: ["string", "null"] },
      courseTitle: { type: ["string", "null"] },
      courseCode: { type: ["string", "null"] },
      courseTerm: { type: ["string", "null"] },
      courseCredits: { type: ["number", "null"] },
      courseStatus: {
        type: ["string", "null"],
        enum: ["past", "current", "future", null],
      },
      professor: { type: ["string", "null"] },
      meeting: { type: ["string", "null"] },
      room: { type: ["string", "null"] },
      requirements: { type: ["string", "null"] },
      grade: {
        type: ["string", "null"],
        enum: ["A", "A-", "B+", "B", "B-", "C+", "C", "C-", "D", "F", null],
      },
      organizationRole: { type: ["string", "null"] },
      organizationCategory: { type: ["string", "null"] },
      startIso: { type: ["string", "null"] },
      dueIso: { type: ["string", "null"] },
      serviceDateIso: { type: ["string", "null"] },
      location: { type: ["string", "null"] },
      reminder: { type: ["string", "null"] },
      hours: { type: ["number", "null"] },
      supervisor: { type: ["string", "null"] },
      contactName: { type: ["string", "null"] },
      contactTitle: { type: ["string", "null"] },
      contactOrganization: { type: ["string", "null"] },
      email: { type: ["string", "null"] },
      pages: { type: ["string", "null"] },
      note: { type: ["string", "null"] },
      needsConfirmation: { type: "boolean" },
    },
    required: [
      "action",
      "title",
      "detail",
      "eventTitle",
      "organizationName",
      "courseTitle",
      "courseCode",
      "courseTerm",
      "courseCredits",
      "courseStatus",
      "professor",
      "meeting",
      "room",
      "requirements",
      "grade",
      "organizationRole",
      "organizationCategory",
      "startIso",
      "dueIso",
      "serviceDateIso",
      "location",
      "reminder",
      "hours",
      "supervisor",
      "contactName",
      "contactTitle",
      "contactOrganization",
      "email",
      "pages",
      "note",
      "needsConfirmation",
    ],
  },
};

function readJsonBody(req) {
  if (req.body && typeof req.body === "object") return Promise.resolve(req.body);

  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
    });
    req.on("end", () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch (error) {
        reject(error);
      }
    });
    req.on("error", reject);
  });
}

function emptyActionResponse(title, detail) {
  return {
    source: "openai",
    action: "none",
    title,
    detail,
    eventTitle: null,
    organizationName: null,
    courseTitle: null,
    courseCode: null,
    courseTerm: null,
    courseCredits: null,
    courseStatus: null,
    professor: null,
    meeting: null,
    room: null,
    requirements: null,
    grade: null,
    organizationRole: null,
    organizationCategory: null,
    startIso: null,
    dueIso: null,
    serviceDateIso: null,
    location: null,
    reminder: null,
    hours: null,
    supervisor: null,
    contactName: null,
    contactTitle: null,
    contactOrganization: null,
    email: null,
    pages: null,
    note: null,
    needsConfirmation: false,
  };
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    res.status(405).json({ error: "Method not allowed" });
    return;
  }

  if (!process.env.OPENAI_API_KEY) {
    res.status(501).json({ error: "OPENAI_API_KEY is not configured." });
    return;
  }

  try {
    const body = await readJsonBody(req);
    const command = String(body.command ?? "").trim();

    if (!command) {
      res.status(400).json({ error: "Missing command." });
      return;
    }

    const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
    const model = process.env.OPENAI_MODEL || "gpt-5.5";
    const workspace = JSON.stringify(body.workspaceSnapshot ?? {}).slice(0, 18000);
    const conversationHistory = Array.isArray(body.conversationHistory)
      ? body.conversationHistory
          .slice(-8, -1)
          .filter((message) => message?.role === "user" || message?.role === "assistant")
          .map((message) => ({
            role: message.role,
            content: String(message.content ?? "").slice(0, 1200),
          }))
      : [];

    const response = await openai.responses.create({
      model,
      input: [
        {
          role: "system",
          content:
            "You are the Law Hub Assistant inside a law school management app for an Akron Law student. You can have a concise, helpful conversation about how to use the software, what the app tracks, and the student's current workspace snapshot. You can also stage app actions with the tool when the student asks to create a class/course, add an organization, add an event, log service hours, add an assignment, add a reading, add a contact, or ask a GPA scenario. For normal questions, answer directly without calling the tool. Do not give legal advice or invent official school requirements; tell the student to verify official requirements with Akron Law when needed. For course creation, extract course title, code, term, credits, status, professor, meeting, room, requirements, and grade when provided; otherwise use practical defaults. For app actions, prefer safe defaults: reminder 30 min before, location TBD, supervisor Pending, status pending, course status future unless the student says current or past. Use ISO 8601 date-times. For destructive or ambiguous commands, call the tool with action none or needsConfirmation true.",
        },
        ...conversationHistory,
        {
          role: "user",
          content: JSON.stringify({
            command,
            todayIso: body.todayIso,
            timezone: body.timezone,
            workspace,
          }),
        },
      ],
      tools: [actionTool],
      tool_choice: "auto",
      max_output_tokens: 900,
    });

    const toolCall = response.output?.find((item) => item.type === "function_call");
    const args = toolCall?.arguments ? JSON.parse(toolCall.arguments) : null;

    if (!args) {
      res.status(200).json(
        emptyActionResponse(
          "Law Hub Assistant",
          response.output_text || "I can answer Law Hub questions or help add items to your workspace.",
        ),
      );
      return;
    }

    res.status(200).json({ source: "openai", ...args });
  } catch (error) {
    res.status(500).json({
      error: error instanceof Error ? error.message : "Assistant failed.",
    });
  }
}

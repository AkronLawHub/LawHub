import OpenAI from "openai";

const actionTool = {
  type: "function",
  name: "stage_law_hub_action",
  description:
    "Stage exactly one safe Law Hub app action from a student command. The browser app will execute the action.",
  strict: true,
  parameters: {
    type: "object",
    additionalProperties: false,
    properties: {
      action: {
        type: "string",
        enum: [
          "create_event",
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

    const response = await openai.responses.create({
      model,
      input: [
        {
          role: "system",
          content:
            "You are the Law Hub Assistant for an Akron Law student. Convert natural language into one precise app action. Prefer safe defaults: reminder 30 min before, location TBD, supervisor Pending, status pending. Never invent grades or official school requirements. Use ISO 8601 date-times. For destructive or ambiguous commands, return action none or needsConfirmation true.",
        },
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
      tool_choice: { type: "function", name: "stage_law_hub_action" },
      max_output_tokens: 900,
    });

    const toolCall = response.output?.find((item) => item.type === "function_call");
    const args = toolCall?.arguments ? JSON.parse(toolCall.arguments) : null;

    if (!args) {
      res.status(200).json({
        source: "openai",
        action: "none",
        title: "No action staged",
        detail: response.output_text || "The assistant could not confidently stage an app action.",
        eventTitle: null,
        organizationName: null,
        courseTitle: null,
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
        needsConfirmation: true,
      });
      return;
    }

    res.status(200).json({ source: "openai", ...args });
  } catch (error) {
    res.status(500).json({
      error: error instanceof Error ? error.message : "Assistant failed.",
    });
  }
}

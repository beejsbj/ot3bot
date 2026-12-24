// T3 turn items to chat rows, after Threebot's web/src/lib/transcript.ts: people's and the Bot's
// messages become bubbles, approvals and questions become cards, and the Bot's tool work folds into
// one activity line per stretch of work.
import type { RuntimeRequest, ThreadData, TurnItem } from "@/features/gateway/types";

export type ApprovalOption = { decision: string; label: string };
export type QuestionOption = { label: string; description?: string; value?: string };
export type Question = { id: string; question: string; header?: string; options: QuestionOption[]; multiSelect: boolean };

export type ChatRow =
  | { kind: "user"; id: string; text: string; at: string | null; pending: boolean; failed: string | null }
  | { kind: "bot"; id: string; text: string; at: string | null; streaming: boolean }
  | { kind: "activity"; id: string; steps: string[]; live: boolean }
  | { kind: "approval"; id: string; requestId: string; title: string; detail: string | null; options: ApprovalOption[]; open: boolean }
  | { kind: "question"; id: string; requestId: string; questions: Question[]; open: boolean }
  | { kind: "notice"; id: string; text: string; tone: "muted" | "danger" };

const TOOL_TYPES = new Set([
  "tool_call",
  "mcp_tool_call",
  "dynamic_tool",
  "command_execution",
  "file_change",
  "file_search",
  "web_search",
  "subagent",
  "todo_list",
  "workflow",
  "durable_workflow",
]);

function order(a: TurnItem, b: TurnItem) {
  return (a.ordinal ?? 0) - (b.ordinal ?? 0) || String(a.startedAt ?? a.updatedAt).localeCompare(String(b.startedAt ?? b.updatedAt));
}

function stepLabel(item: TurnItem): string {
  const title = typeof item.title === "string" && item.title.trim() ? item.title.trim() : null;
  if (title) return title;
  switch (item.type) {
    case "command_execution":
      return typeof item.command === "string" ? `Ran ${item.command.split("\n")[0]}` : "Ran a command";
    case "file_change":
      return "Edited files";
    case "web_search":
      return typeof item.query === "string" ? `Searched for ${item.query}` : "Searched the web";
    case "file_search":
      return "Searched files";
    case "subagent":
      return "Started a helper";
    case "todo_list":
      return "Updated its plan";
    default:
      return typeof item.toolName === "string" ? `Used ${item.toolName}` : "Used a tool";
  }
}

function approvalOptions(value: unknown): ApprovalOption[] {
  if (!Array.isArray(value)) {
    return [
      { decision: "accept", label: "Allow once" },
      { decision: "decline", label: "Deny" },
    ];
  }
  return value.flatMap((option: any) =>
    option && typeof option.decision === "string" && typeof option.label === "string"
      ? [{ decision: option.decision, label: option.label }]
      : [],
  );
}

function questions(value: unknown): Question[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((q: any) => {
    if (!q || typeof q.id !== "string" || typeof q.question !== "string" || !Array.isArray(q.options)) return [];
    const options = q.options.flatMap((o: any) =>
      o && typeof o.label === "string"
        ? [{ label: o.label, description: typeof o.description === "string" ? o.description : undefined, value: typeof o.value === "string" ? o.value : undefined }]
        : [],
    );
    return [{ id: q.id, question: q.question, header: typeof q.header === "string" ? q.header : undefined, options, multiSelect: q.multiSelect === true }];
  });
}

function requestOpen(item: TurnItem, requests: Record<string, RuntimeRequest>) {
  const request = typeof item.requestId === "string" ? requests[item.requestId] : undefined;
  if (request) return request.status === "pending";
  return item.status === "pending" || item.status === "waiting";
}

function cleanUserText(text: string) {
  return text
    .replace(/!\[[^\]]*\]\(t3-context:\/\/[^)]*\)/g, "")
    .replace(/^Ultrathink:\s*/i, "")
    .trim();
}

export function buildRows(data: ThreadData | undefined, runActive: boolean): ChatRow[] {
  if (!data) return [];
  const all = Object.values(data.items);
  const confirmed = new Set(all.filter((item) => !item.local && typeof item.messageId === "string").map((item) => item.messageId));
  const sorted = all
    .filter((item) => !item.parentItemId && !(item.local && confirmed.has(item.messageId)))
    .sort((a, b) => (a.local === b.local ? order(a, b) : a.local ? 1 : -1));

  const rows: ChatRow[] = [];
  let activity: { id: string; steps: string[]; live: boolean } | null = null;
  const closeActivity = () => {
    if (activity) rows.push({ kind: "activity", ...activity });
    activity = null;
  };

  for (const item of sorted) {
    if (TOOL_TYPES.has(item.type)) {
      if (!activity) activity = { id: `activity-${item.id}`, steps: [], live: false };
      activity.steps.push(stepLabel(item));
      activity.live = item.status === "running" || item.status === "in_progress" || item.status === "pending";
      continue;
    }
    switch (item.type) {
      case "user_message": {
        if (item.scheduledTaskId || item.idleCompaction) break;
        const text = cleanUserText(item.text ?? "");
        if (!text) break;
        closeActivity();
        rows.push({
          kind: "user",
          id: item.id,
          text,
          at: item.startedAt ?? item.updatedAt,
          pending: item.local === true && item.status === "pending",
          failed: item.local === true && item.status === "failed" ? String(item.error ?? "Not sent") : null,
        });
        break;
      }
      case "assistant_message": {
        if (!item.text) break;
        closeActivity();
        rows.push({ kind: "bot", id: item.id, text: item.text, at: item.startedAt ?? item.updatedAt, streaming: item.streaming === true });
        break;
      }
      case "approval_request": {
        closeActivity();
        rows.push({
          kind: "approval",
          id: item.id,
          requestId: String(item.requestId ?? item.id),
          title: item.title ?? "The Bot asks to go ahead",
          detail: typeof item.command === "string" ? item.command : typeof item.reason === "string" ? item.reason : null,
          options: approvalOptions(item.options),
          open: requestOpen(item, data.requests),
        });
        break;
      }
      case "user_input_request": {
        const list = questions(item.questions);
        if (!list.length) break;
        closeActivity();
        rows.push({ kind: "question", id: item.id, requestId: String(item.requestId ?? item.id), questions: list, open: requestOpen(item, data.requests) });
        break;
      }
      case "error": {
        closeActivity();
        rows.push({ kind: "notice", id: item.id, text: String(item.message ?? item.text ?? item.title ?? "Something went wrong"), tone: "danger" });
        break;
      }
      case "system_notice": {
        const text = item.text ?? item.title;
        if (!text) break;
        closeActivity();
        rows.push({ kind: "notice", id: item.id, text: String(text), tone: "muted" });
        break;
      }
      default:
        break;
    }
  }
  if (activity) {
    (activity as { live: boolean }).live ||= runActive;
    closeActivity();
  }
  return rows;
}

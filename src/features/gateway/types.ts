// The parts of Threebot's and T3 Code's shapes that OT3Bot reads (threebot web/src/lib/types.ts).

export type ModelSelection = { instanceId?: string; provider?: string; model: string; [k: string]: unknown };

export type Bot = {
  slug: string;
  name: string;
  label: string;
  color: string;
  shape?: string;
  avatarImage?: string | null;
  section: string | null;
  pinned: boolean;
  hidden: boolean;
  primary: boolean;
  projectId: string | null;
  mainThreadId: string | null;
  adopted?: boolean;
  environmentId?: string;
  createdAt: string;
  updatedAt?: string;
  model?: ModelSelection | null;
};

export type AdoptableProject = {
  id: string;
  title: string;
  workspaceRoot: string;
  environmentId: string;
  machineLabel?: string;
  archived: boolean;
  exists: boolean;
  git: boolean;
  threads?: Array<{ id: string; title: string; updatedAt: string | null }>;
};

export type RunStatus = "pending" | "queued" | "running" | "waiting" | "completed" | "failed" | "interrupted" | string;

export type ThreadShell = {
  id: string;
  projectId: string;
  title: string;
  status: RunStatus;
  activeRunId: string | null;
  latestRunId: string | null;
  pendingRuntimeRequest: { id: string; kind: string; blocking: boolean } | null;
  pendingRequestCount?: number;
  latestVisibleMessage: { id: string; role: string; text: string; updatedAt: string } | null;
  latestUserMessageAt: string | null;
  lastVisitedAt?: string | null;
  archivedAt: string | null;
  lineage?: { parentThreadId: string | null; rootThreadId: string; sideChat?: boolean };
  [k: string]: unknown;
};

export type TurnItem = {
  id: string;
  threadId: string;
  runId: string | null;
  ordinal: number;
  status: string;
  title: string | null;
  type: string;
  text?: string;
  streaming?: boolean;
  startedAt: string | null;
  completedAt: string | null;
  updatedAt: string;
  parentItemId: string | null;
  [k: string]: any;
};

export type Run = {
  id: string;
  ordinal: number;
  status: RunStatus;
  requestedAt: string;
  startedAt: string | null;
  completedAt: string | null;
};

export type RuntimeRequest = {
  id: string;
  kind: string;
  status: "pending" | "resolved" | "expired" | "cancelled";
  [k: string]: unknown;
};

export type ThreadData = {
  items: Record<string, TurnItem>;
  runs: Record<string, Run>;
  requests: Record<string, RuntimeRequest>;
  loaded: boolean;
  error: string | null;
};

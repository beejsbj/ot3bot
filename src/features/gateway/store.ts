// OT3Bot's back end, working the way Threebot does: the gateway owns the Bots (each one a T3 project
// with one main thread), and the chat itself is T3 Code's thread, read and written over T3's RPC.
import { AppState } from "react-native";
import { create } from "zustand";
import * as gateway from "./http";
import { saveSettings, useSettings } from "./settings";
import { type ConnectionState, T3Client, uuid } from "./t3-rpc";
import type { Bot, Run, RuntimeRequest, ThreadData, ThreadShell, TurnItem } from "./types";

export type Phase = "idle" | "checking" | "signed-out" | "ready" | "unreachable";

type GatewayState = {
  origin: string | null;
  phase: Phase;
  passwordRequired: boolean;
  accessLogin: boolean;
  error: string | null;
  connection: ConnectionState;
  bots: Bot[];
  botsLoaded: boolean;
  threads: Record<string, ThreadShell>;
  threadData: Record<string, ThreadData>;
};

export const useGateway = create<GatewayState>(() => ({
  origin: null,
  phase: "idle",
  passwordRequired: true,
  accessLogin: false,
  error: null,
  connection: "closed",
  bots: [],
  botsLoaded: false,
  threads: {},
  threadData: {},
}));

const set = useGateway.setState;
const get = useGateway.getState;

let client: T3Client | null = null;
let shellStream: { cancel: () => void } | null = null;
const threadStreams = new Map<string, { cancel: () => void; users: number }>();

function emptyThread(): ThreadData {
  return { items: {}, runs: {}, requests: {}, loaded: false, error: null };
}

function rpc(): T3Client {
  if (!client) throw new Error("Not connected to a gateway");
  return client;
}

/** Check the saved gateway, and go straight to the Bots when its session is still good. */
export async function start(origin: string | null = useSettings.getState().gatewayUrl): Promise<void> {
  stop();
  if (!origin) {
    set({ origin: null, phase: "idle", error: null });
    return;
  }
  set({ origin, phase: "checking", error: null });
  try {
    const state = await gateway.session(origin);
    set({ passwordRequired: state.passwordRequired, accessLogin: state.accessLogin });
    if (!state.authenticated) {
      set({ phase: "signed-out" });
      return;
    }
    await connect(origin);
  } catch (error) {
    set({ phase: "unreachable", error: message(error) });
  }
}

/** Save a new gateway address after checking that it answers like Threebot. */
export async function chooseGateway(text: string): Promise<void> {
  const origin = gateway.normalizeGateway(text);
  if (!origin) throw new Error("Type the gateway's address, like box.tailnet.ts.net.");
  await gateway.session(origin);
  await saveSettings({ gatewayUrl: origin });
  await start(origin);
}

export async function signIn(password: string): Promise<void> {
  const origin = get().origin;
  if (!origin) throw new Error("Choose a gateway first.");
  await gateway.login(origin, password);
  const state = await gateway.session(origin);
  if (!state.authenticated) throw new Error("The gateway didn't keep the sign-in. Try again.");
  await connect(origin);
}

export async function signOut(): Promise<void> {
  const origin = get().origin;
  stop();
  if (origin) await gateway.logout(origin);
  set({ phase: "signed-out", bots: [], botsLoaded: false, threads: {}, threadData: {} });
}

export async function forgetGateway(): Promise<void> {
  await signOut();
  await saveSettings({ gatewayUrl: null });
  set({ origin: null, phase: "idle" });
}

function stop() {
  shellStream?.cancel();
  shellStream = null;
  for (const entry of threadStreams.values()) entry.cancel();
  threadStreams.clear();
  client?.close();
  client = null;
  set({ connection: "closed" });
}

async function connect(origin: string) {
  client = new T3Client(origin);
  client.onState((connection) => set({ connection }));
  client.connect();
  set({ phase: "ready", error: null });
  subscribeShell();
  await refreshBots();
}

export async function refreshBots(): Promise<void> {
  const origin = get().origin;
  if (!origin) return;
  try {
    const bots = await gateway.listBots(origin);
    set({ bots, botsLoaded: true, error: null });
  } catch (error) {
    if (error instanceof gateway.GatewayError && error.kind === "signed-out") {
      stop();
      set({ phase: "signed-out" });
      return;
    }
    set({ error: message(error), botsLoaded: true });
  }
}

function subscribeShell() {
  shellStream?.cancel();
  shellStream = rpc().stream("orchestration.subscribeShell", { omitIdleSubagents: true }, (it) => {
    if (it?.kind === "snapshot") {
      const threads = (it.snapshot?.threads ?? []) as ThreadShell[];
      if (!threads.length) return;
      set((state) => ({ threads: { ...state.threads, ...Object.fromEntries(threads.map((thread) => [thread.id, thread])) } }));
    } else if (it?.kind === "thread.updated" && it.thread?.id) {
      set((state) => ({ threads: { ...state.threads, [it.thread.id]: { ...state.threads[it.thread.id], ...it.thread } } }));
    } else if (it?.kind === "thread.removed" && it.threadId) {
      set((state) => {
        const threads = { ...state.threads };
        delete threads[it.threadId];
        return { threads };
      });
    }
  });
}

function patchThread(threadId: string, change: (data: ThreadData) => ThreadData) {
  set((state) => ({ threadData: { ...state.threadData, [threadId]: change(state.threadData[threadId] ?? emptyThread()) } }));
}

// Streaming replies update one item many times a second. Batch them into one store update per frame.
const queuedItems = new Map<string, Map<string, TurnItem>>();
let flushScheduled = false;
function queueItem(threadId: string, item: TurnItem) {
  let items = queuedItems.get(threadId);
  if (!items) queuedItems.set(threadId, (items = new Map()));
  items.set(item.id, { ...items.get(item.id), ...item });
  if (flushScheduled) return;
  flushScheduled = true;
  requestAnimationFrame(() => {
    flushScheduled = false;
    const batch = new Map(queuedItems);
    queuedItems.clear();
    set((state) => {
      const threadData = { ...state.threadData };
      for (const [id, items] of batch) {
        const data = threadData[id] ?? emptyThread();
        const next = { ...data.items };
        for (const [itemId, item] of items) next[itemId] = { ...next[itemId], ...item };
        threadData[id] = { ...data, items: next };
      }
      return { threadData };
    });
  });
}

/** Follow one thread while a screen shows it. Returns the function that stops following it. */
export function openThread(threadId: string): () => void {
  if (!client) return () => undefined;
  const existing = threadStreams.get(threadId);
  if (existing) {
    existing.users++;
    return () => releaseThread(threadId);
  }
  const handle = rpc().stream(
    "orchestration.subscribeThread",
    { threadId, acceptBoundedSnapshot: true },
    (it) => {
      if (it?.kind === "snapshot") {
        const projection = it.projection ?? {};
        const items: Record<string, TurnItem> = {};
        for (const entry of projection.visibleTurnItems ?? []) if (entry?.item?.id) items[entry.item.id] = entry.item;
        for (const item of projection.turnItems ?? []) if (item?.id && !items[item.id]) items[item.id] = item;
        if (projection.thread?.id) {
          set((state) => ({ threads: { ...state.threads, [projection.thread.id]: { ...state.threads[projection.thread.id], ...projection.thread } } }));
        }
        patchThread(threadId, () => ({
          items,
          runs: Object.fromEntries(((projection.runs ?? []) as Run[]).map((run) => [run.id, run])),
          requests: Object.fromEntries(((projection.runtimeRequests ?? []) as RuntimeRequest[]).map((r) => [r.id, r])),
          loaded: true,
          error: null,
        }));
      } else if (it?.kind === "synchronized") {
        patchThread(threadId, (data) => ({ ...data, loaded: true, error: null }));
      } else if (it?.kind === "event") {
        const event = it.event;
        if (event?.type === "turn-item.updated" && event.payload?.id) queueItem(threadId, event.payload);
        else if ((event?.type === "run.created" || event?.type === "run.updated") && event.payload?.id) {
          patchThread(threadId, (data) => ({ ...data, runs: { ...data.runs, [event.payload.id]: event.payload } }));
        } else if (event?.type === "runtime-request.updated" && event.payload?.id) {
          patchThread(threadId, (data) => ({ ...data, requests: { ...data.requests, [event.payload.id]: event.payload } }));
        }
      }
    },
  );
  handle.done.catch((error) => patchThread(threadId, (data) => ({ ...data, error: message(error) })));
  threadStreams.set(threadId, { cancel: handle.cancel, users: 1 });
  return () => releaseThread(threadId);
}

function releaseThread(threadId: string) {
  const entry = threadStreams.get(threadId);
  if (!entry) return;
  entry.users--;
  if (entry.users > 0) return;
  entry.cancel();
  threadStreams.delete(threadId);
}

/** The message a person types, sent the way Threebot's web app sends it (lib/messageDelivery.ts). */
export async function sendMessage(threadId: string, text: string): Promise<void> {
  const id = uuid();
  const optimistic: TurnItem = {
    id: `local-${id}`,
    threadId,
    runId: null,
    ordinal: Number.MAX_SAFE_INTEGER,
    status: "pending",
    title: null,
    type: "user_message",
    text,
    messageId: id,
    local: true,
    startedAt: new Date().toISOString(),
    completedAt: null,
    updatedAt: new Date().toISOString(),
    parentItemId: null,
  };
  patchThread(threadId, (data) => ({ ...data, items: { ...data.items, [optimistic.id]: optimistic } }));
  try {
    await rpc().dispatch(
      {
        type: "message.dispatch",
        threadId,
        messageId: id,
        commandId: id,
        text,
        attachments: [],
        createdBy: "user",
        creationSource: "web",
        deliveryIntent: "steer",
        dispatchMode: { type: "start_immediately" },
      },
      { timeoutMs: 30_000 },
    );
  } catch (error) {
    patchThread(threadId, (data) => ({
      ...data,
      items: { ...data.items, [optimistic.id]: { ...optimistic, status: "failed", error: message(error) } },
    }));
    throw error;
  }
}

export function dropFailed(threadId: string, itemId: string) {
  patchThread(threadId, (data) => {
    const items = { ...data.items };
    delete items[itemId];
    return { ...data, items };
  });
}

export async function stopRun(threadId: string): Promise<void> {
  const thread = get().threads[threadId];
  const runId = thread?.activeRunId ?? thread?.latestRunId;
  if (runId) await rpc().dispatch({ type: "run.interrupt", threadId, runId });
}

export async function respondApproval(threadId: string, requestId: string, decision: string): Promise<void> {
  await rpc().dispatch({ type: "runtime-request.respond", threadId, requestId, decision });
}

export async function answerQuestion(threadId: string, requestId: string, answers: Record<string, string | string[]>) {
  await rpc().dispatch({ type: "runtime-request.respond", threadId, requestId, answers });
}

export async function markVisited(threadId: string): Promise<void> {
  if (!client) return;
  await client.dispatch({ type: "thread.visit", threadId, visitedAt: new Date().toISOString() }).catch(() => undefined);
}

export function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

// Coming back to the app: the socket may have died quietly, and the Bot list may be stale.
AppState.addEventListener("change", (state) => {
  if (state !== "active" || get().phase !== "ready") return;
  client?.checkAlive();
  void refreshBots();
});

// T3 Code's WebSocket RPC (Effect RPC, JSON, protocol 2), reached through the Threebot gateway at
// /t3/ws, which adds T3's bearer token. Ported to React Native from Threebot's web/src/lib/t3.ts
// (MIT, see third_party/THREEBOT-LICENSE.txt).

type Pending = {
  resolve: (value: unknown) => void;
  reject: (error: unknown) => void;
  onChunk?: (value: any) => void;
  stream?: boolean;
};

export type StreamHandle = { cancel: () => void; done: Promise<void> };
export type ConnectionState = "connecting" | "open" | "closed";

export class T3RpcError extends Error {
  constructor(
    message: string,
    readonly detail?: unknown,
  ) {
    super(message);
  }
}

export class T3Client {
  private ws: WebSocket | null = null;
  private nextId = 1;
  private pending = new Map<string, Pending>();
  private queue: string[] = [];
  private streams = new Map<string, { live: () => boolean; open: () => void }>();
  private pingTimer: ReturnType<typeof setInterval> | undefined;
  private pongTimer: ReturnType<typeof setTimeout> | undefined;
  private reconnectTimer: ReturnType<typeof setTimeout> | undefined;
  private reconnectDelay = 500;
  private listeners = new Set<(state: ConnectionState) => void>();
  private closedByUs = false;
  state: ConnectionState = "closed";

  constructor(private readonly origin: string) {}

  private url() {
    return `${this.origin.replace(/^http/, "ws")}/t3/ws`;
  }

  connect() {
    if (this.ws && this.ws.readyState <= WebSocket.OPEN) return;
    this.closedByUs = false;
    clearTimeout(this.reconnectTimer);
    this.setState("connecting");
    const ws = new WebSocket(this.url());
    this.ws = ws;
    ws.onopen = () => {
      if (this.ws !== ws) return;
      this.reconnectDelay = 500;
      this.setState("open");
      for (const message of this.queue.splice(0)) ws.send(message);
      clearInterval(this.pingTimer);
      this.pingTimer = setInterval(() => this.raw({ _tag: "Ping" }), 15_000);
    };
    ws.onmessage = (event) => {
      if (this.ws === ws) this.onMessage(String(event.data));
    };
    ws.onerror = () => undefined;
    ws.onclose = () => {
      if (this.ws !== ws) return;
      clearInterval(this.pingTimer);
      clearTimeout(this.pongTimer);
      this.pongTimer = undefined;
      this.queue = [];
      for (const [id, pending] of this.pending) {
        if (pending.stream) pending.resolve(undefined);
        else pending.reject(new T3RpcError("Connection lost"));
        this.pending.delete(id);
      }
      this.ws = null;
      this.setState("closed");
      if (this.closedByUs) return;
      this.reconnectTimer = setTimeout(() => this.connect(), this.reconnectDelay);
      this.reconnectDelay = Math.min(Math.max(this.reconnectDelay * 2, 500), 10_000);
    };
  }

  close() {
    this.closedByUs = true;
    clearTimeout(this.reconnectTimer);
    this.streams.clear();
    this.ws?.close();
  }

  /** After the app comes back from the background: reconnect now, or drop a socket that no longer answers. */
  checkAlive(timeoutMs = 6000) {
    if (this.closedByUs) return;
    if (!this.ws || this.ws.readyState > WebSocket.OPEN) {
      this.reconnectDelay = 500;
      this.connect();
      return;
    }
    if (this.ws.readyState !== WebSocket.OPEN || this.pongTimer) return;
    const ws = this.ws;
    this.pongTimer = setTimeout(() => {
      this.pongTimer = undefined;
      if (this.ws === ws) ws.close();
    }, timeoutMs);
    this.raw({ _tag: "Ping" });
  }

  onState(listener: (state: ConnectionState) => void) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private setState(state: ConnectionState) {
    this.state = state;
    for (const listener of this.listeners) listener(state);
    // Streams end when a socket closes; open them again on the new socket.
    if (state === "open") for (const entry of this.streams.values()) if (!entry.live()) entry.open();
  }

  private raw(message: unknown) {
    const text = JSON.stringify(message);
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(text);
    else this.queue.push(text);
  }

  private onMessage(raw: string) {
    let data: any;
    try {
      data = JSON.parse(raw);
    } catch {
      return;
    }
    for (const message of Array.isArray(data) ? data : [data]) {
      if (message?._tag === "Pong") {
        clearTimeout(this.pongTimer);
        this.pongTimer = undefined;
        continue;
      }
      if (message?._tag === "Defect") continue;
      const id = String(message?.requestId);
      const pending = this.pending.get(id);
      if (!pending) continue;
      if (message._tag === "Chunk") {
        this.raw({ _tag: "Ack", requestId: id });
        for (const value of message.values ?? []) {
          try {
            pending.onChunk?.(value);
          } catch (error) {
            console.warn("stream handler failed", error);
          }
        }
      } else if (message._tag === "Exit") {
        this.pending.delete(id);
        if (message.exit?._tag === "Success") pending.resolve(message.exit.value);
        else if (pending.stream && isInterrupt(message.exit?.cause)) pending.resolve(undefined);
        else pending.reject(new T3RpcError(describeCause(message.exit?.cause), message.exit?.cause));
      }
    }
  }

  call<T = any>(tag: string, payload: unknown = {}, { timeoutMs = 30_000 }: { timeoutMs?: number } = {}): Promise<T> {
    if (this.state === "closed") this.connect();
    const id = String(this.nextId++);
    return new Promise<T>((resolve, reject) => {
      const message = JSON.stringify({ _tag: "Request", id, tag, payload, headers: [] });
      const timer = setTimeout(() => {
        this.pending.delete(id);
        this.queue = this.queue.filter((queued) => queued !== message);
        if (this.ws?.readyState === WebSocket.OPEN) this.raw({ _tag: "Interrupt", requestId: id });
        reject(new T3RpcError("Couldn't confirm delivery. Try again."));
      }, timeoutMs);
      this.pending.set(id, {
        resolve: (value) => {
          clearTimeout(timer);
          resolve(value as T);
        },
        reject: (error) => {
          clearTimeout(timer);
          reject(error);
        },
      });
      if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(message);
      else this.queue.push(message);
    });
  }

  /** A stream that this client opens again after every reconnect, until it is cancelled. */
  stream(tag: string, payload: unknown, onItem: (item: any) => void): StreamHandle {
    const key = `s${this.nextId++}`;
    let currentId: string | null = null;
    let done: Promise<void> = Promise.resolve();
    const open = () => {
      const id = String(this.nextId++);
      currentId = id;
      done = new Promise<void>((resolve, reject) => {
        this.pending.set(id, { resolve: () => resolve(), reject, onChunk: onItem, stream: true });
      });
      done.catch(() => undefined);
      this.raw({ _tag: "Request", id, tag, payload, headers: [] });
    };
    this.streams.set(key, { live: () => currentId !== null && this.pending.has(currentId), open });
    if (this.state === "closed") this.connect();
    open();
    return {
      done,
      cancel: () => {
        this.streams.delete(key);
        if (currentId && this.pending.has(currentId)) {
          this.pending.delete(currentId);
          this.raw({ _tag: "Interrupt", requestId: currentId });
        }
      },
    };
  }

  dispatch(command: Record<string, unknown>, options?: { timeoutMs?: number }) {
    return this.call<{ sequence: number }>("orchestration.dispatchCommand", { commandId: uuid(), ...command }, options);
  }
}

function isInterrupt(cause: any): boolean {
  return Array.isArray(cause) && cause.length > 0 && cause.every((entry) => entry?._tag === "Interrupt");
}

function describeCause(cause: any): string {
  if (!cause) return "Unknown failure";
  if (Array.isArray(cause)) return cause.map(describeCause).join("; ");
  if (cause._tag === "Interrupt") return "Interrupted";
  if (cause._tag === "Fail") return cause.error?.message ?? cause.error?._tag ?? JSON.stringify(cause.error);
  if (cause._tag === "Die") return typeof cause.defect === "string" ? cause.defect : JSON.stringify(cause.defect);
  return JSON.stringify(cause);
}

export function uuid(): string {
  const bytes = new Uint8Array(16);
  if (globalThis.crypto?.getRandomValues) globalThis.crypto.getRandomValues(bytes);
  else for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

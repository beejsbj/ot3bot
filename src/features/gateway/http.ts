// The Threebot gateway's HTTP API, as Threebot's own web app and Android beta call it
// (server/routes/auth.mts, server/routes/bots.mts). The session is the gateway's HttpOnly
// cookie, which React Native keeps in Android's cookie store and also sends on the WebSocket.
import type { AdoptableProject, Bot } from "./types";

export class GatewayError extends Error {
  constructor(
    message: string,
    readonly kind: "signed-out" | "not-threebot" | "http" | "unreachable",
    readonly status = 0,
  ) {
    super(message);
  }
}

export type SessionState = { authenticated: boolean; passwordRequired: boolean; accessLogin: boolean };

/**
 * Turns what a person typed into a gateway origin. A bare host gets https. Plain http is kept
 * only when typed, for a gateway on the home network.
 */
export function normalizeGateway(text: string): string | null {
  const trimmed = text.trim().replace(/\/+$/, "");
  if (!trimmed) return null;
  // Parsed by hand: React Native's URL class is not a full WHATWG URL on every version.
  const match = /^(?:(https?):\/\/)?([a-z0-9.-]+|\[[0-9a-f:]+\])(?::(\d{1,5}))?(?:\/.*)?$/i.exec(trimmed);
  if (!match) return null;
  const [, scheme, host, port] = match;
  if (!host || (port && (Number(port) < 1 || Number(port) > 65535))) return null;
  const protocol = (scheme ?? "https").toLowerCase();
  const defaultPort = protocol === "https" ? "443" : "80";
  return `${protocol}://${host.toLowerCase()}${port && port !== defaultPort ? `:${port}` : ""}`;
}

const TIMEOUT_MS = 15_000;

async function request(origin: string, path: string, init: RequestInit = {}): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    return await fetch(origin + path, {
      ...init,
      signal: controller.signal,
      credentials: "include",
      headers: {
        Accept: "application/json",
        ...(init.body ? { "Content-Type": "application/json" } : {}),
        ...(init.headers ?? {}),
      },
    });
  } catch {
    throw new GatewayError("Couldn't reach the gateway.", "unreachable");
  } finally {
    clearTimeout(timer);
  }
}

async function json<T>(origin: string, path: string, init: RequestInit = {}): Promise<T> {
  const response = await request(origin, path, init);
  const body = await response.json().catch(() => null);
  if (response.status === 401 || response.status === 403) {
    throw new GatewayError(body?.error ?? "Sign in again.", "signed-out", response.status);
  }
  if (!response.ok) throw new GatewayError(body?.error ?? `HTTP ${response.status}`, "http", response.status);
  if (body === null) throw new GatewayError("That address isn't a Threebot gateway.", "not-threebot", response.status);
  return body as T;
}

export async function session(origin: string): Promise<SessionState> {
  const value = await json<Partial<SessionState>>(origin, "/api/session");
  if (typeof value.authenticated !== "boolean") {
    throw new GatewayError("That address isn't a Threebot gateway.", "not-threebot");
  }
  return {
    authenticated: value.authenticated,
    passwordRequired: value.passwordRequired === true,
    accessLogin: value.accessLogin === true,
  };
}

export async function login(origin: string, password: string): Promise<void> {
  const response = await request(origin, "/api/login", { method: "POST", body: JSON.stringify({ password }) });
  if (response.ok) return;
  const body = await response.json().catch(() => null);
  if (response.status === 429) {
    throw new GatewayError(body?.error ?? "Too many attempts. Wait a little and try again.", "http", 429);
  }
  throw new GatewayError(body?.error ?? "Wrong password.", "signed-out", response.status);
}

export async function logout(origin: string): Promise<void> {
  await request(origin, "/api/logout", { method: "POST" }).catch(() => undefined);
}

export async function listBots(origin: string): Promise<Bot[]> {
  const body = await json<{ bots?: unknown }>(origin, "/api/bots");
  if (!Array.isArray(body.bots)) throw new GatewayError("That address isn't a Threebot gateway.", "not-threebot");
  return body.bots.filter((bot): bot is Bot => !!bot && typeof (bot as Bot).slug === "string");
}

export function avatarUrl(origin: string, slug: string, revision?: string): string {
  return `${origin}/api/bots/${encodeURIComponent(slug)}/avatar.png${revision ? `?v=${encodeURIComponent(revision)}` : ""}`;
}

/** T3 projects this gateway can turn into a Bot, the way Threebot's "Make a Bot from a project" does. */
export async function adoptableProjects(origin: string): Promise<AdoptableProject[]> {
  const body = await json<{ projects?: AdoptableProject[] }>(origin, "/api/adoptable-projects");
  return Array.isArray(body.projects) ? body.projects.filter((project) => !project.archived && project.exists) : [];
}

export async function adoptProject(
  origin: string,
  input: { projectId: string; threadId: string | null; name?: string; environmentId?: string },
): Promise<Bot> {
  return json<Bot>(origin, "/api/bots/adopt", { method: "POST", body: JSON.stringify(input) });
}

export async function createBot(origin: string, input: { name: string; label?: string; instructions?: string }): Promise<Bot> {
  return json<Bot>(origin, "/api/bots", { method: "POST", body: JSON.stringify(input) });
}

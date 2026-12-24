import * as SecureStore from "expo-secure-store";
import { create } from "zustand";

/** Where OT3Bot's Threebot gateway lives, and the few app preferences. Kept in the Android keystore. */
export interface Settings {
  ready: boolean;
  /** Origin of the Threebot gateway, e.g. https://box.tailnet.ts.net (no path). */
  gatewayUrl: string | null;
  haptics: boolean;
  /** Show the bots that Threebot marks hidden. */
  showHidden: boolean;
}

const KEY = "ot3bot.settings.v1";

export const useSettings = create<Settings>(() => ({
  ready: false,
  gatewayUrl: null,
  haptics: true,
  showHidden: false,
}));

export async function loadSettings(): Promise<void> {
  try {
    const raw = await SecureStore.getItemAsync(KEY);
    const saved = raw ? (JSON.parse(raw) as Partial<Settings>) : {};
    useSettings.setState({
      gatewayUrl: typeof saved.gatewayUrl === "string" ? saved.gatewayUrl : null,
      haptics: saved.haptics !== false,
      showHidden: saved.showHidden === true,
    });
  } catch {
    // A damaged entry starts the app fresh rather than crashing it.
  } finally {
    useSettings.setState({ ready: true });
  }
}

export async function saveSettings(change: Partial<Omit<Settings, "ready">>): Promise<void> {
  useSettings.setState(change);
  const { gatewayUrl, haptics, showHidden } = useSettings.getState();
  await SecureStore.setItemAsync(KEY, JSON.stringify({ gatewayUrl, haptics, showHidden }));
}

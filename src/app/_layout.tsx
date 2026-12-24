// OT3Bot's root: OpenBot mobile's provider stack (gesture root, keyboard controller, HeroUI Native,
// React Navigation theme with Inter, edge-to-edge Android), without OpenBot's accounts, analytics,
// widgets, car, watch and voice features. The back end is a Threebot gateway (features/gateway).
import "../../global.css";

import { DarkTheme, DefaultTheme, ThemeProvider } from "expo-router/react-navigation";
import { Stack } from "expo-router/stack";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import * as SystemUI from "expo-system-ui";
import { HeroUINativeProvider } from "heroui-native/provider";
import { useEffect, useMemo } from "react";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { useCSSVariable, useUniwind, withUniwind } from "uniwind";
import { StreamRevealProvider } from "@/features/chat/components/streaming-tail-text";
import { loadSettings, useSettings } from "@/features/gateway/settings";
import { start } from "@/features/gateway/store";
import { androidBackOptions } from "@/shared/components/android-header-button";
import { headerFontOptions, navigationFonts } from "@/shared/lib/app-font";
import { isAndroid, isIOS } from "@/shared/lib/platform";

void SplashScreen.preventAutoHideAsync().catch(() => undefined);

const UniwindGestureHandlerRootView = withUniwind(GestureHandlerRootView);

export const unstable_settings = { anchor: "index" };

export default function RootLayout() {
  const { theme: colorScheme } = useUniwind();
  const canvas = String(useCSSVariable("--openbot-bg-native-canvas") ?? "#141414");
  const ready = useSettings((state) => state.ready);
  const theme = useMemo(() => {
    const base = colorScheme === "dark" ? DarkTheme : DefaultTheme;
    return { ...base, colors: { ...base.colors, background: canvas }, fonts: navigationFonts };
  }, [canvas, colorScheme]);

  useEffect(() => {
    void loadSettings().then(() => start());
  }, []);
  useEffect(() => {
    if (ready) void SplashScreen.hideAsync().catch(() => undefined);
  }, [ready]);
  useEffect(() => {
    if (isAndroid) void SystemUI.setBackgroundColorAsync(canvas).catch(() => undefined);
  }, [canvas]);

  return (
    <UniwindGestureHandlerRootView className="flex-1">
      <KeyboardProvider statusBarTranslucent={isAndroid} navigationBarTranslucent={isAndroid} preserveEdgeToEdge={isAndroid}>
        <HeroUINativeProvider>
          <ThemeProvider value={theme}>
            <StatusBar style={colorScheme === "dark" ? "light" : "dark"} />
            <StreamRevealProvider>
              {ready ? (
                <Stack
                  screenOptions={(props) => ({
                    ...androidBackOptions(props, { glass: true }),
                    orientation: "portrait_up",
                    headerBackButtonDisplayMode: "minimal",
                    ...headerFontOptions,
                    headerShadowVisible: false,
                    headerTransparent: isIOS,
                    animation: isAndroid ? "ios_from_right" : "default",
                  })}
                >
                  <Stack.Screen name="index" options={{ headerTransparent: true, title: "" }} />
                  <Stack.Screen name="chat/[slug]" options={{ title: "" }} />
                  <Stack.Screen name="connect" options={{ title: "Gateway", presentation: "modal" }} />
                  <Stack.Screen name="make-bot" options={{ title: "Make a Bot", presentation: "modal" }} />
                  <Stack.Screen name="settings" options={{ title: "Settings" }} />
                </Stack>
              ) : null}
            </StreamRevealProvider>
          </ThemeProvider>
        </HeroUINativeProvider>
      </KeyboardProvider>
    </UniwindGestureHandlerRootView>
  );
}

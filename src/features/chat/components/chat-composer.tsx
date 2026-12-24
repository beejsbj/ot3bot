// The message field, in OpenBot's composer style: one opaque control-coloured capsule that grows
// with the text (16 on 22, as in the bubbles), and a round action button that sends, or stops the
// Bot while it works.
import { useState } from "react";
import { Pressable, TextInput, View } from "react-native";
import Animated, { useAnimatedStyle, withSpring } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useCSSVariable } from "uniwind";
import { haptics } from "@/shared/lib/haptics";
import { ArrowUp, Square } from "@/shared/ui/icons";
import { CHAT_TEXT_STYLES } from "./chat-text-styles";

const SPRING = { damping: 18, stiffness: 260, mass: 0.6 };

export function ChatComposer({
  working,
  disabled,
  onSend,
  onStop,
}: {
  working: boolean;
  disabled: boolean;
  onSend: (text: string) => Promise<void>;
  onStop: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [text, setText] = useState("");
  const [foreground, muted, action, actionForeground, control] = useCSSVariable([
    "--openbot-text-primary",
    "--openbot-text-muted",
    "--openbot-action",
    "--openbot-action-foreground",
    "--openbot-bg-control",
  ]) as string[];
  const canSend = text.trim().length > 0 && !disabled;
  const showStop = working && !canSend;
  const buttonStyle = useAnimatedStyle(() => ({
    transform: [{ scale: withSpring(canSend || showStop ? 1 : 0.86, SPRING) }],
    opacity: withSpring(canSend || showStop ? 1 : 0.4, SPRING),
  }));

  const send = () => {
    const value = text.trim();
    if (!value || disabled) return;
    void haptics.impact("light");
    setText("");
    void onSend(value).catch(() => undefined);
  };

  return (
    <View className="px-3 pt-2" style={{ paddingBottom: Math.max(insets.bottom, 8) + 4 }}>
      <View className="flex-row items-end gap-2 rounded-[26px] px-2 py-1.5" style={{ backgroundColor: control, borderCurve: "continuous" }}>
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder={disabled ? "Connecting…" : "Message"}
          placeholderTextColor={muted}
          multiline
          style={[CHAT_TEXT_STYLES.body, { flex: 1, color: foreground, paddingHorizontal: 10, paddingTop: 9, paddingBottom: 9, maxHeight: 160 }]}
          cursorColor={foreground}
          selectionColor={`${foreground}40`}
          accessibilityLabel="Message"
        />
        <Animated.View style={buttonStyle}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={showStop ? "Stop" : "Send"}
            disabled={!canSend && !showStop}
            onPress={() => {
              if (showStop) {
                void haptics.impact("medium");
                onStop();
              } else send();
            }}
            className="size-10 items-center justify-center rounded-full"
            style={{ backgroundColor: action }}
          >
            {showStop ? <Square color={actionForeground} size={14} fill={actionForeground} /> : <ArrowUp color={actionForeground} size={20} strokeWidth={2} />}
          </Pressable>
        </Animated.View>
      </View>
    </View>
  );
}

// A Bot on Home, laid out like OpenBot's chat rows (DESIGN.md "Home chat rows"): a 60 pt face,
// the name at 17.5 semibold with the label beside it, the last message under them, and a badge
// when the Bot works or waits on the person.
import { Typography } from "heroui-native";
import { memo } from "react";
import { Pressable, View } from "react-native";
import { ThinkingTextGradient } from "@/features/chat/components/thinking-text-gradient";
import type { Bot, ThreadShell } from "@/features/gateway/types";
import { longPressDelay } from "@/shared/lib/platform";
import { typeScale } from "@/shared/lib/type-scale";
import { useCSSVariable } from "uniwind";
import { BotAvatar } from "./bot-avatar";

export const CHAT_ROW_AVATAR_SIZE = 60;
export const PINNED_AVATAR_SIZE = 70;

export type BotState = "working" | "needs-you" | "unread" | "idle";

export function botState(thread: ThreadShell | undefined): BotState {
  if (!thread) return "idle";
  if (thread.pendingRuntimeRequest || (thread.pendingRequestCount ?? 0) > 0) return "needs-you";
  if (thread.activeRunId || thread.status === "running" || thread.status === "queued") return "working";
  const latest = thread.latestVisibleMessage;
  if (latest && latest.role !== "user" && thread.lastVisitedAt && latest.updatedAt > String(thread.lastVisitedAt)) return "unread";
  return "idle";
}

function shortTime(iso: string | undefined) {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const now = new Date();
  if (date.toDateString() === now.toDateString()) {
    return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  }
  const days = (now.getTime() - date.getTime()) / 86_400_000;
  if (days < 6) return date.toLocaleDateString([], { weekday: "short" });
  return date.toLocaleDateString([], { month: "short", day: "numeric" });
}

function preview(thread: ThreadShell | undefined, state: BotState) {
  if (state === "needs-you") return "Needs your answer";
  const latest = thread?.latestVisibleMessage;
  if (!latest?.text) return "No messages yet";
  const text = latest.text.replace(/\s+/g, " ").trim();
  return latest.role === "user" ? `You: ${text}` : text;
}

function Badge({ state }: { state: BotState }) {
  if (state === "idle") return null;
  const tone = state === "needs-you" ? "bg-warning" : state === "unread" ? "bg-accent" : "bg-success";
  return (
    <View
      className={`absolute rounded-full border-2 border-background ${tone}`}
      style={{ width: 18, height: 18, right: -1, bottom: -1 }}
    />
  );
}

export const BotRow = memo(function BotRow({
  bot,
  thread,
  onPress,
  onLongPress,
}: {
  bot: Bot;
  thread: ThreadShell | undefined;
  onPress: () => void;
  onLongPress?: () => void;
}) {
  const state = botState(thread);
  const [foreground, muted] = useCSSVariable(["--openbot-text-primary", "--openbot-text-muted"]) as string[];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${bot.name}. ${preview(thread, state)}`}
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={longPressDelay}
      android_ripple={{ borderless: false }}
      className="flex-row items-center gap-3 px-5"
      style={{ minHeight: 68 + 16, paddingVertical: 8 }}
    >
      <View>
        <BotAvatar bot={bot} size={CHAT_ROW_AVATAR_SIZE} />
        <Badge state={state} />
      </View>
      <View className="min-w-0 flex-1">
        <View className="flex-row items-baseline gap-2">
          <Typography.Paragraph weight="semibold" numberOfLines={1} style={[typeScale.chatName, { flexShrink: 0, maxWidth: "70%" }]}>
            {bot.name}
          </Typography.Paragraph>
          {bot.label ? (
            <Typography.Paragraph className="text-muted min-w-0 flex-1" numberOfLines={1} style={typeScale.chatDetail}>
              {bot.label}
            </Typography.Paragraph>
          ) : (
            <View className="flex-1" />
          )}
          <Typography.Paragraph className="text-muted" style={[typeScale.chatTime, { fontVariant: ["tabular-nums"] }]}>
            {shortTime(thread?.latestVisibleMessage?.updatedAt)}
          </Typography.Paragraph>
        </View>
        {state === "working" ? (
          <ThinkingTextGradient
            text="Working…"
            enabled
            foreground={muted ?? "#979797"}
            muted={foreground ?? "#ffffff"}
            type="body"
            numberOfLines={1}
            textStyle={typeScale.chatDetail}
          />
        ) : (
          <Typography.Paragraph
            numberOfLines={1}
            className={state === "needs-you" ? "text-warning-text" : state === "unread" ? "" : "text-muted"}
            weight={state === "unread" ? "medium" : undefined}
            style={typeScale.chatDetail}
          >
            {preview(thread, state)}
          </Typography.Paragraph>
        )}
      </View>
    </Pressable>
  );
});

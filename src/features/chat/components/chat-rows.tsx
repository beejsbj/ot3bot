// Chat rows in OpenBot's look: 22 pt circular bubbles on the control fill, the person's on the right
// and the Bot's on the left, the user's new message rising 12 pt in 240 ms, and the Bot's work shown
// as one shining activity line.
import { Button, Typography } from "heroui-native";
import { memo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { Easing, FadeIn, FadeInDown, ReduceMotion } from "react-native-reanimated";
import { useCSSVariable } from "uniwind";
import { answerQuestion, dropFailed, message, respondApproval, sendMessage } from "@/features/gateway/store";
import { haptics } from "@/shared/lib/haptics";
import { typeScale } from "@/shared/lib/type-scale";
import { ChevronDown, ChevronRight, RotateCcw } from "@/shared/ui/icons";
import type { ChatRow } from "../model/transcript";
import { ChatMarkdown } from "./chat-markdown";
import { CHAT_TEXT_STYLES } from "./chat-text-styles";
import { ThinkingTextGradient } from "./thinking-text-gradient";

const BUBBLE_CORNER = { borderCurve: "circular", borderRadius: 22 } as const;
const USER_MESSAGE_ENTRANCE = FadeInDown.duration(240)
  .easing(Easing.bezier(0.23, 1, 0.32, 1))
  .withInitialValues({ opacity: 0, transform: [{ translateY: 12 }] })
  .reduceMotion(ReduceMotion.System);
const REPLY_ENTRANCE = FadeIn.duration(220).easing(Easing.bezier(0.23, 1, 0.32, 1)).reduceMotion(ReduceMotion.System);
const USER_BUBBLE_WIDTH = 0.92;

function useTone() {
  const [text, muted, danger] = useCSSVariable([
    "--openbot-text-primary",
    "--openbot-text-muted",
    "--openbot-danger-text",
  ]) as string[];
  return { text: text ?? "#fff", muted: muted ?? "#979797", danger: danger ?? "#ff6069" };
}

export const ChatRowView = memo(function ChatRowView({
  row,
  threadId,
  width,
  animate,
}: {
  row: ChatRow;
  threadId: string;
  width: number;
  animate: boolean;
}) {
  switch (row.kind) {
    case "user":
      return <UserBubble row={row} threadId={threadId} width={width} animate={animate} />;
    case "bot":
      return (
        <Animated.View entering={animate ? REPLY_ENTRANCE : undefined} className="self-start px-4 py-3 bg-control/60" style={[BUBBLE_CORNER, { maxWidth: width }]}>
          <ChatMarkdown text={row.text} streaming={row.streaming} />
        </Animated.View>
      );
    case "activity":
      return <ActivityLine row={row} />;
    case "approval":
      return <ApprovalCard row={row} threadId={threadId} />;
    case "question":
      return <QuestionCard row={row} threadId={threadId} />;
    case "notice":
      return (
        <Typography.Paragraph
          className={row.tone === "danger" ? "text-danger-text text-center" : "text-muted text-center"}
          style={[typeScale.caption, { paddingHorizontal: 24 }]}
        >
          {row.text}
        </Typography.Paragraph>
      );
  }
});

function UserBubble({ row, threadId, width, animate }: { row: Extract<ChatRow, { kind: "user" }>; threadId: string; width: number; animate: boolean }) {
  const tone = useTone();
  return (
    <Animated.View entering={animate ? USER_MESSAGE_ENTRANCE : undefined} className="items-end gap-1 self-end">
      <View className="px-4 py-3 bg-control/60" style={[BUBBLE_CORNER, { maxWidth: width * USER_BUBBLE_WIDTH, opacity: row.pending ? 0.7 : 1 }]}>
        <Text selectable style={[CHAT_TEXT_STYLES.body, { color: tone.text }]}>
          {row.text}
        </Text>
      </View>
      {row.failed ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            dropFailed(threadId, row.id);
            void sendMessage(threadId, row.text).catch(() => undefined);
          }}
          className="flex-row items-center gap-1 px-2"
        >
          <RotateCcw color={tone.danger} size={14} />
          <Typography.Paragraph className="text-danger-text" style={typeScale.small}>
            Not sent. Tap to try again.
          </Typography.Paragraph>
        </Pressable>
      ) : null}
    </Animated.View>
  );
}

function ActivityLine({ row }: { row: Extract<ChatRow, { kind: "activity" }> }) {
  const tone = useTone();
  const [open, setOpen] = useState(false);
  const last = row.steps[row.steps.length - 1] ?? "Working";
  const label = row.live ? `${last}…` : row.steps.length === 1 ? last : `${row.steps.length} steps`;
  const Chevron = open ? ChevronDown : ChevronRight;
  return (
    <View className="self-start gap-1 px-1">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={() => {
          void haptics.selection();
          setOpen((value) => !value);
        }}
        className="flex-row items-center gap-1"
        hitSlop={8}
      >
        <ThinkingTextGradient text={label} enabled={row.live} foreground={tone.muted} muted={tone.text} numberOfLines={1} />
        <Chevron color={tone.muted} size={14} />
      </Pressable>
      {open ? (
        <Animated.View entering={FadeIn.duration(160)} className="gap-1 pl-2">
          {row.steps.map((step, index) => (
            <Typography.Paragraph key={index} className="text-muted" numberOfLines={2} style={typeScale.small}>
              {step}
            </Typography.Paragraph>
          ))}
        </Animated.View>
      ) : null}
    </View>
  );
}

function Card({ children }: { children: React.ReactNode }) {
  return (
    <Animated.View entering={REPLY_ENTRANCE} className="gap-3 self-stretch rounded-3xl bg-raised p-4" style={{ borderCurve: "continuous" }}>
      {children}
    </Animated.View>
  );
}

function ApprovalCard({ row, threadId }: { row: Extract<ChatRow, { kind: "approval" }>; threadId: string }) {
  const tone = useTone();
  const [busy, setBusy] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const answer = async (decision: string) => {
    setBusy(decision);
    setFailure(null);
    try {
      await respondApproval(threadId, row.requestId, decision);
      void haptics.notification(decision.startsWith("accept") ? "success" : "warning");
    } catch (reason) {
      setFailure(message(reason));
    } finally {
      setBusy(null);
    }
  };
  return (
    <Card>
      <Typography.Paragraph weight="semibold">{row.title}</Typography.Paragraph>
      {row.detail ? (
        <Text selectable numberOfLines={6} style={[styles.mono, { color: tone.muted }]}>
          {row.detail}
        </Text>
      ) : null}
      {row.open ? (
        <View className="flex-row flex-wrap gap-2">
          {row.options.map((option, index) => (
            <Button
              key={option.decision}
              size="sm"
              variant={index === 0 ? "primary" : option.decision === "decline" || option.decision === "cancel" ? "ghost" : "secondary"}
              isDisabled={busy !== null}
              onPress={() => void answer(option.decision)}
            >
              <Button.Label>{option.label}</Button.Label>
            </Button>
          ))}
        </View>
      ) : (
        <Typography.Paragraph className="text-muted" style={typeScale.caption}>
          Answered
        </Typography.Paragraph>
      )}
      {failure ? <Typography.Paragraph className="text-danger-text" style={typeScale.caption}>{failure}</Typography.Paragraph> : null}
    </Card>
  );
}

function QuestionCard({ row, threadId }: { row: Extract<ChatRow, { kind: "question" }>; threadId: string }) {
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const question = row.questions[Math.min(step, row.questions.length - 1)];
  if (!question) return null;
  const pick = async (value: string) => {
    const next = { ...answers, [question.id]: value };
    setAnswers(next);
    void haptics.selection();
    if (step < row.questions.length - 1) {
      setStep(step + 1);
      return;
    }
    setBusy(true);
    setFailure(null);
    try {
      await answerQuestion(threadId, row.requestId, next);
    } catch (reason) {
      setFailure(message(reason));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card>
      {question.header ? (
        <Typography.Paragraph className="text-muted" style={typeScale.caption}>
          {question.header}
        </Typography.Paragraph>
      ) : null}
      <Typography.Paragraph weight="semibold">{question.question}</Typography.Paragraph>
      {row.open ? (
        <View className="gap-2">
          {question.options.map((option) => (
            <Button key={option.label} variant="secondary" isDisabled={busy} onPress={() => void pick(option.value ?? option.label)}>
              <Button.Label>{option.label}</Button.Label>
            </Button>
          ))}
          {row.questions.length > 1 ? (
            <Typography.Paragraph className="text-muted" style={typeScale.small}>
              {step + 1} of {row.questions.length}
            </Typography.Paragraph>
          ) : null}
        </View>
      ) : (
        <Typography.Paragraph className="text-muted" style={typeScale.caption}>
          Answered
        </Typography.Paragraph>
      )}
      {failure ? <Typography.Paragraph className="text-danger-text" style={typeScale.caption}>{failure}</Typography.Paragraph> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  mono: { fontFamily: "monospace", fontSize: 13, lineHeight: 18 },
});

import { LegendList, type LegendListRef } from "@legendapp/list/react-native";
import { Stack, useLocalSearchParams } from "expo-router";
import { Spinner, Typography } from "heroui-native";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useWindowDimensions, View } from "react-native";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import { BotAvatar } from "@/features/bots/bot-avatar";
import { botState } from "@/features/bots/bot-row";
import { ChatComposer } from "@/features/chat/components/chat-composer";
import { ChatRowView } from "@/features/chat/components/chat-rows";
import { type ChatRow, buildRows } from "@/features/chat/model/transcript";
import { markVisited, message, openThread, sendMessage, stopRun, useGateway } from "@/features/gateway/store";
import { haptics } from "@/shared/lib/haptics";
import { typeScale } from "@/shared/lib/type-scale";

const FOLLOW_END = { animated: true, on: { dataChange: true, itemLayout: true, layout: true } } as const;

export default function Chat() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const bot = useGateway((state) => state.bots.find((entry) => entry.slug === slug));
  const threadId = bot?.mainThreadId ?? null;
  const thread = useGateway((state) => (threadId ? state.threads[threadId] : undefined));
  const data = useGateway((state) => (threadId ? state.threadData[threadId] : undefined));
  const connection = useGateway((state) => state.connection);
  const { width } = useWindowDimensions();
  const list = useRef<LegendListRef>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const firstLoad = useRef(true);

  useEffect(() => {
    if (!threadId) return;
    const close = openThread(threadId);
    void markVisited(threadId);
    return () => {
      close();
      void markVisited(threadId);
    };
  }, [threadId]);

  const state = botState(thread);
  const working = state === "working";
  const rows = useMemo(() => buildRows(data, working), [data, working]);
  useEffect(() => {
    if (data?.loaded) requestAnimationFrame(() => (firstLoad.current = false));
  }, [data?.loaded]);

  const send = useCallback(
    async (text: string) => {
      if (!threadId) return;
      setFailure(null);
      try {
        await sendMessage(threadId, text);
      } catch (reason) {
        setFailure(message(reason));
        void haptics.notification("error");
      }
    },
    [threadId],
  );

  const renderItem = useCallback(
    ({ item }: { item: ChatRow }) => (
      <View style={{ paddingHorizontal: 12, paddingVertical: 4 }}>
        <ChatRowView row={item} threadId={threadId ?? ""} width={width - 24} animate={!firstLoad.current} />
      </View>
    ),
    [threadId, width],
  );

  return (
    <>
      <Stack.Screen
        options={{
          headerTitle: () =>
            bot ? (
              <View className="flex-row items-center gap-2.5">
                <BotAvatar bot={bot} size={32} />
                <View>
                  <Typography.Paragraph weight="semibold" numberOfLines={1} style={typeScale.barTitle}>
                    {bot.name}
                  </Typography.Paragraph>
                  <Typography.Paragraph className={state === "needs-you" ? "text-warning-text" : "text-muted"} numberOfLines={1} style={typeScale.small}>
                    {connection !== "open"
                      ? "Connecting…"
                      : state === "working"
                        ? "Working"
                        : state === "needs-you"
                          ? "Needs your answer"
                          : bot.label || "Bot"}
                  </Typography.Paragraph>
                </View>
              </View>
            ) : null,
        }}
      />
      <KeyboardAvoidingView behavior="padding" className="flex-1 bg-background">
        {!bot ? (
          <Centered text="This Bot isn't on the gateway any more." />
        ) : !threadId ? (
          <Centered text="This Bot has no conversation yet. Open it once in Threebot to start one." />
        ) : !data?.loaded ? (
          data?.error ? <Centered text={data.error} /> : <View className="flex-1 items-center justify-center"><Spinner /></View>
        ) : (
          <LegendList
            ref={list}
            data={rows}
            keyExtractor={(row) => row.id}
            renderItem={renderItem}
            getItemType={(row) => row.kind}
            estimatedItemSize={72}
            recycleItems={false}
            initialScrollAtEnd
            alignItemsAtEnd
            maintainScrollAtEnd={FOLLOW_END}
            maintainScrollAtEndThreshold={0.15}
            maintainVisibleContentPosition
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
            contentContainerStyle={{ paddingTop: 12, paddingBottom: 8 }}
            ListEmptyComponent={<Centered text={`Say hello to ${bot.name}.`} />}
            style={{ flex: 1 }}
          />
        )}
        {failure ? (
          <Typography.Paragraph className="text-danger-text px-5" style={typeScale.caption}>
            {failure}
          </Typography.Paragraph>
        ) : null}
        <ChatComposer
          working={working}
          disabled={!threadId || connection !== "open"}
          onSend={send}
          onStop={() => threadId && void stopRun(threadId).catch((reason) => setFailure(message(reason)))}
        />
      </KeyboardAvoidingView>
    </>
  );
}

function Centered({ text }: { text: string }) {
  return (
    <View className="flex-1 items-center justify-center px-10 py-20">
      <Typography.Paragraph className="text-muted text-center">{text}</Typography.Paragraph>
    </View>
  );
}

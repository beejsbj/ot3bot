import { useRouter } from "expo-router";
import { Button, Input, Label, Spinner, TextField, Typography } from "heroui-native";
import { useCallback, useMemo, useState } from "react";
import { RefreshControl, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import Animated, { FadeIn, LinearTransition } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BotRow } from "@/features/bots/bot-row";
import { useSettings } from "@/features/gateway/settings";
import { forgetGateway, message, refreshBots, signIn, start, useGateway } from "@/features/gateway/store";
import type { Bot } from "@/features/gateway/types";
import { AndroidHeaderButton } from "@/shared/components/android-header-button";
import { LargeTitleScrollView } from "@/shared/components/large-title";
import { haptics } from "@/shared/lib/haptics";
import { typeScale } from "@/shared/lib/type-scale";
import { Plus, Settings } from "@/shared/ui/icons";

function orderBots(bots: Bot[], showHidden: boolean) {
  const visible = bots.filter((bot) => showHidden || !bot.hidden);
  const rank = (bot: Bot) => (bot.primary ? 0 : bot.pinned ? 1 : 2);
  return [...visible].sort((a, b) => rank(a) - rank(b));
}

export default function Home() {
  const phase = useGateway((state) => state.phase);
  if (phase === "ready") return <BotList />;
  return <Gate />;
}

function BotList() {
  const router = useRouter();
  const bots = useGateway((state) => state.bots);
  const loaded = useGateway((state) => state.botsLoaded);
  const threads = useGateway((state) => state.threads);
  const origin = useGateway((state) => state.origin);
  const error = useGateway((state) => state.error);
  const connection = useGateway((state) => state.connection);
  const showHidden = useSettings((state) => state.showHidden);
  const [refreshing, setRefreshing] = useState(false);
  const ordered = useMemo(() => orderBots(bots, showHidden), [bots, showHidden]);
  const pinned = ordered.filter((bot) => bot.primary || bot.pinned);
  const rest = ordered.filter((bot) => !bot.primary && !bot.pinned);
  const host = origin?.replace(/^https?:\/\//, "") ?? "";

  const refresh = useCallback(async () => {
    setRefreshing(true);
    await refreshBots();
    setRefreshing(false);
  }, []);

  const open = (bot: Bot) => {
    void haptics.selection();
    router.push({ pathname: "/chat/[slug]", params: { slug: bot.slug } });
  };

  const section = (title: string | null, list: Bot[], first: boolean) =>
    list.length ? (
      <View key={title ?? "all"}>
        {title ? (
          <Typography.Paragraph
            weight="semibold"
            className="px-5 text-muted"
            style={[typeScale.caption, { marginTop: first ? 0 : 30, marginBottom: 2 }]}
          >
            {title}
          </Typography.Paragraph>
        ) : null}
        {list.map((bot) => (
          <Animated.View key={bot.slug} layout={LinearTransition} entering={FadeIn.duration(200)}>
            <BotRow bot={bot} thread={bot.mainThreadId ? threads[bot.mainThreadId] : undefined} onPress={() => open(bot)} />
          </Animated.View>
        ))}
      </View>
    ) : null;

  return (
    <>
      <AndroidHeaderButton placement="left" icon={Settings} glass accessibilityLabel="Settings" onPress={() => router.push("/settings")} />
      <AndroidHeaderButton placement="right" icon={Plus} glass accessibilityLabel="Make a Bot" onPress={() => router.push("/make-bot")} />
      <LargeTitleScrollView
        title="Bots"
        caption={connection === "open" ? host : `${host} · connecting…`}
        renderScroll={(props, largeTitle) => (
          <Animated.ScrollView
            {...props}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} progressViewOffset={props.contentContainerStyle?.paddingTop} />}
          >
            {largeTitle}
            {!loaded ? (
              <View className="items-center py-16">
                <Spinner />
              </View>
            ) : ordered.length === 0 ? (
              <View className="gap-4 px-5 py-10">
                <Typography.Paragraph className="text-muted">
                  {error ?? "This gateway has no Bots yet. Turn a T3 project into one, or start a new Bot."}
                </Typography.Paragraph>
                <Button onPress={() => router.push("/make-bot")}>
                  <Button.Label>Make a Bot</Button.Label>
                </Button>
              </View>
            ) : (
              <View className="pb-10">
                {section(pinned.length && rest.length ? "Pinned" : null, pinned, true)}
                {section(pinned.length && rest.length ? "Bots" : null, rest, pinned.length === 0)}
              </View>
            )}
          </Animated.ScrollView>
        )}
      />
    </>
  );
}

function Gate() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const phase = useGateway((state) => state.phase);
  const origin = useGateway((state) => state.origin);
  const error = useGateway((state) => state.error);
  const accessLogin = useGateway((state) => state.accessLogin);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const submit = async () => {
    setBusy(true);
    setFailure(null);
    try {
      await signIn(password);
      setPassword("");
      void haptics.notification("success");
    } catch (reason) {
      setFailure(message(reason));
      void haptics.notification("error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAwareScrollView
      className="flex-1 bg-background"
      contentContainerStyle={{ flexGrow: 1, paddingTop: insets.top + 72, paddingBottom: insets.bottom + 24, paddingHorizontal: 24 }}
      keyboardShouldPersistTaps="handled"
    >
      <Animated.View entering={FadeIn.duration(260)} className="flex-1 gap-6">
        <View className="gap-2">
          <Typography.Heading style={typeScale.largeTitleAndroid} className="font-bold">
            OT3Bot
          </Typography.Heading>
          <Typography.Paragraph className="text-muted">
            Your T3 Code projects and threads, as Bots you can text. OT3Bot talks to a Threebot gateway.
          </Typography.Paragraph>
        </View>

        {phase === "checking" ? (
          <View className="items-center py-10">
            <Spinner />
          </View>
        ) : phase === "idle" ? (
          <Button onPress={() => router.push("/connect")}>
            <Button.Label>Connect a gateway</Button.Label>
          </Button>
        ) : phase === "unreachable" ? (
          <View className="gap-3">
            <Typography.Paragraph className="text-danger-text">
              {error ?? "Couldn't reach the gateway."} ({origin?.replace(/^https?:\/\//, "")})
            </Typography.Paragraph>
            <Button onPress={() => void start()}>
              <Button.Label>Try again</Button.Label>
            </Button>
            <Button variant="secondary" onPress={() => router.push("/connect")}>
              <Button.Label>Change gateway</Button.Label>
            </Button>
          </View>
        ) : (
          <View className="gap-3">
            <Typography.Paragraph>Sign in to {origin?.replace(/^https?:\/\//, "")}</Typography.Paragraph>
            {accessLogin ? (
              <Typography.Paragraph className="text-warning-text">
                This gateway sits behind Cloudflare Access, which OT3Bot can't sign in to yet. Use its Tailscale or home
                network address instead.
              </Typography.Paragraph>
            ) : null}
            <TextField>
              <Label>Gateway password</Label>
              <Input
                value={password}
                onChangeText={setPassword}
                secureTextEntry
                autoCapitalize="none"
                autoCorrect={false}
                returnKeyType="go"
                onSubmitEditing={() => void submit()}
                placeholder="The password Threebot set up"
              />
            </TextField>
            {failure ? <Typography.Paragraph className="text-danger-text">{failure}</Typography.Paragraph> : null}
            <Button onPress={() => void submit()} isDisabled={busy}>
              {busy ? <Spinner size="sm" /> : <Button.Label>Sign in</Button.Label>}
            </Button>
            <Button variant="ghost" onPress={() => void forgetGateway()}>
              <Button.Label>Use another gateway</Button.Label>
            </Button>
          </View>
        )}
      </Animated.View>
    </KeyboardAwareScrollView>
  );
}

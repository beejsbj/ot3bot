// "Turning a project/thread into a bot", the way Threebot does it: pick a T3 project (and, for a
// project on another machine, which of its threads stays the Bot's conversation), and the gateway
// adopts it. Or start a new Bot with a name and a role.
import { useRouter } from "expo-router";
import { Button, Description, Input, Label, Spinner, Tabs, TextField, Typography } from "heroui-native";
import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import Animated, { FadeIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { adoptableProjects, adoptProject, createBot } from "@/features/gateway/http";
import { message, refreshBots, useGateway } from "@/features/gateway/store";
import type { AdoptableProject } from "@/features/gateway/types";
import { haptics } from "@/shared/lib/haptics";
import { typeScale } from "@/shared/lib/type-scale";
import { Check, Folder, GitBranch } from "@/shared/ui/icons";
import { useCSSVariable } from "uniwind";

export default function MakeBot() {
  const [mode, setMode] = useState<"project" | "new">("project");
  const insets = useSafeAreaInsets();
  return (
    <KeyboardAwareScrollView
      className="flex-1 bg-sheet"
      contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 24, gap: 16 }}
      keyboardShouldPersistTaps="handled"
    >
      <Tabs value={mode} onValueChange={(value) => setMode(value as "project" | "new")}>
        <Tabs.List>
          <Tabs.Indicator />
          <Tabs.Trigger value="project">
            <Tabs.Label>From a T3 project</Tabs.Label>
          </Tabs.Trigger>
          <Tabs.Trigger value="new">
            <Tabs.Label>New Bot</Tabs.Label>
          </Tabs.Trigger>
        </Tabs.List>
      </Tabs>
      {mode === "project" ? <FromProject /> : <NewBot />}
    </KeyboardAwareScrollView>
  );
}

function FromProject() {
  const router = useRouter();
  const origin = useGateway((state) => state.origin);
  const [projects, setProjects] = useState<AdoptableProject[] | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const [thread, setThread] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [foreground, accent] = useCSSVariable(["--openbot-text-primary", "--openbot-accent"]) as string[];

  useEffect(() => {
    if (!origin) return;
    adoptableProjects(origin)
      .then(setProjects)
      .catch((reason) => setFailure(message(reason)));
  }, [origin]);

  const project = projects?.find((entry) => entry.id === chosen) ?? null;

  const adopt = async () => {
    if (!origin || !project) return;
    setBusy(true);
    setFailure(null);
    try {
      const bot = await adoptProject(origin, {
        projectId: project.id,
        threadId: thread,
        ...(project.environmentId && project.environmentId !== "local" ? { environmentId: project.environmentId } : {}),
      });
      void haptics.notification("success");
      await refreshBots();
      router.dismissTo({ pathname: "/chat/[slug]", params: { slug: bot.slug } });
    } catch (reason) {
      setFailure(message(reason));
      void haptics.notification("error");
    } finally {
      setBusy(false);
    }
  };

  if (failure && !projects) return <Typography.Paragraph className="text-danger-text">{failure}</Typography.Paragraph>;
  if (!projects) {
    return (
      <View className="items-center py-10">
        <Spinner />
      </View>
    );
  }
  if (!projects.length) {
    return (
      <Typography.Paragraph className="text-muted">
        Every T3 project on this gateway is already a Bot, or T3 Code has none yet.
      </Typography.Paragraph>
    );
  }
  return (
    <Animated.View entering={FadeIn.duration(200)} className="gap-4">
      <Typography.Paragraph className="text-muted">
        The Bot works in the project's folder with its own memory, and keeps one thread as its conversation.
      </Typography.Paragraph>
      <View className="overflow-hidden rounded-grouped bg-grouped">
        {projects.map((entry, index) => {
          const selected = entry.id === chosen;
          return (
            <Pressable
              key={`${entry.environmentId}:${entry.id}`}
              onPress={() => {
                void haptics.selection();
                setChosen(entry.id);
                setThread(entry.threads?.[0]?.id ?? null);
              }}
              android_ripple={{ borderless: false }}
              className="flex-row items-center gap-3 px-4 py-3"
              style={index ? { borderTopWidth: 0.5, borderTopColor: "rgba(127,127,127,0.25)" } : undefined}
            >
              {entry.git ? <GitBranch color={foreground} size={20} /> : <Folder color={foreground} size={20} />}
              <View className="min-w-0 flex-1">
                <Typography.Paragraph weight="medium" numberOfLines={1} style={typeScale.rowTitle}>
                  {entry.title}
                </Typography.Paragraph>
                <Typography.Paragraph className="text-muted" numberOfLines={1} style={typeScale.caption}>
                  {entry.machineLabel ? `${entry.machineLabel} · ` : ""}
                  {entry.workspaceRoot}
                </Typography.Paragraph>
              </View>
              {selected ? <Check color={accent} size={20} /> : null}
            </Pressable>
          );
        })}
      </View>
      {project?.threads?.length ? (
        <View className="gap-2">
          <Typography.Paragraph weight="semibold" style={typeScale.caption} className="text-muted">
            Its conversation
          </Typography.Paragraph>
          <View className="overflow-hidden rounded-grouped bg-grouped">
            {project.threads.map((entry, index) => (
              <Pressable
                key={entry.id}
                onPress={() => setThread(entry.id)}
                className="flex-row items-center gap-3 px-4 py-3"
                style={index ? { borderTopWidth: 0.5, borderTopColor: "rgba(127,127,127,0.25)" } : undefined}
              >
                <Typography.Paragraph numberOfLines={1} className="min-w-0 flex-1" style={typeScale.rowTitle}>
                  {entry.title || "Untitled thread"}
                </Typography.Paragraph>
                {entry.id === thread ? <Check color={accent} size={20} /> : null}
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}
      {failure ? <Typography.Paragraph className="text-danger-text">{failure}</Typography.Paragraph> : null}
      <Button onPress={() => void adopt()} isDisabled={!project || busy}>
        {busy ? <Spinner size="sm" /> : <Button.Label>{project ? `Make ${project.title} a Bot` : "Pick a project"}</Button.Label>}
      </Button>
    </Animated.View>
  );
}

function NewBot() {
  const router = useRouter();
  const origin = useGateway((state) => state.origin);
  const [name, setName] = useState("");
  const [label, setLabel] = useState("");
  const [instructions, setInstructions] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const create = async () => {
    if (!origin || !name.trim()) return;
    setBusy(true);
    setFailure(null);
    try {
      const bot = await createBot(origin, {
        name: name.trim(),
        ...(label.trim() ? { label: label.trim() } : {}),
        ...(instructions.trim() ? { instructions: instructions.trim() } : {}),
      });
      void haptics.notification("success");
      await refreshBots();
      router.dismissTo({ pathname: "/chat/[slug]", params: { slug: bot.slug } });
    } catch (reason) {
      setFailure(message(reason));
      void haptics.notification("error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Animated.View entering={FadeIn.duration(200)} className="gap-4">
      <TextField isRequired>
        <Label>Name</Label>
        <Input value={name} onChangeText={setName} placeholder="Atlas" autoFocus />
      </TextField>
      <TextField>
        <Label>Role</Label>
        <Input value={label} onChangeText={setLabel} placeholder="Keeps my week in order" />
      </TextField>
      <TextField>
        <Label>Standing instructions</Label>
        <Input
          value={instructions}
          onChangeText={setInstructions}
          placeholder="What it does, what it shouldn't, how it talks"
          multiline
          style={{ minHeight: 96, textAlignVertical: "top" }}
        />
        <Description>Threebot writes these into the Bot's AGENTS.md. You can change them later in Threebot.</Description>
      </TextField>
      {failure ? <Typography.Paragraph className="text-danger-text">{failure}</Typography.Paragraph> : null}
      <Button onPress={() => void create()} isDisabled={!name.trim() || busy}>
        {busy ? <Spinner size="sm" /> : <Button.Label>Create Bot</Button.Label>}
      </Button>
    </Animated.View>
  );
}

import Constants from "expo-constants";
import { useRouter } from "expo-router";
import { Button, Switch, Typography } from "heroui-native";
import { View } from "react-native";
import { saveSettings, useSettings } from "@/features/gateway/settings";
import { forgetGateway, signOut, useGateway } from "@/features/gateway/store";
import { LargeTitleScrollView } from "@/shared/components/large-title";
import { typeScale } from "@/shared/lib/type-scale";

function Row({ title, detail, value, onChange }: { title: string; detail?: string; value: boolean; onChange: (value: boolean) => void }) {
  return (
    <View className="flex-row items-center gap-3 px-4 py-3">
      <View className="min-w-0 flex-1">
        <Typography.Paragraph style={typeScale.rowTitle}>{title}</Typography.Paragraph>
        {detail ? (
          <Typography.Paragraph className="text-muted" style={typeScale.caption}>
            {detail}
          </Typography.Paragraph>
        ) : null}
      </View>
      <Switch isSelected={value} onSelectedChange={onChange} />
    </View>
  );
}

export default function Settings() {
  const router = useRouter();
  const origin = useGateway((state) => state.origin);
  const connection = useGateway((state) => state.connection);
  const haptics = useSettings((state) => state.haptics);
  const showHidden = useSettings((state) => state.showHidden);
  return (
    <LargeTitleScrollView title="Settings" contentContainerClassName="gap-6 px-5">
      <View className="gap-2">
        <Typography.Paragraph weight="semibold" className="text-muted" style={typeScale.caption}>
          Gateway
        </Typography.Paragraph>
        <View className="gap-1 rounded-grouped bg-grouped px-4 py-3">
          <Typography.Paragraph style={typeScale.rowTitle}>{origin?.replace(/^https?:\/\//, "") ?? "None"}</Typography.Paragraph>
          <Typography.Paragraph className="text-muted" style={typeScale.caption}>
            {connection === "open" ? "Connected to T3 Code through Threebot" : "Connecting…"}
          </Typography.Paragraph>
        </View>
        <Button variant="secondary" onPress={() => router.push("/connect")}>
          <Button.Label>Change gateway</Button.Label>
        </Button>
        <Button
          variant="ghost"
          onPress={() => {
            void signOut();
            router.back();
          }}
        >
          <Button.Label>Sign out</Button.Label>
        </Button>
        <Button
          variant="danger-soft"
          onPress={() => {
            void forgetGateway();
            router.back();
          }}
        >
          <Button.Label>Forget this gateway</Button.Label>
        </Button>
      </View>
      <View className="gap-2">
        <Typography.Paragraph weight="semibold" className="text-muted" style={typeScale.caption}>
          App
        </Typography.Paragraph>
        <View className="rounded-grouped bg-grouped">
          <Row title="Haptics" value={haptics} onChange={(value) => void saveSettings({ haptics: value })} />
          <Row
            title="Show hidden Bots"
            detail="Bots you hid in Threebot"
            value={showHidden}
            onChange={(value) => void saveSettings({ showHidden: value })}
          />
        </View>
      </View>
      <Typography.Paragraph className="text-muted" style={typeScale.small}>
        OT3Bot {Constants.expoConfig?.version ?? ""}. The app shell, theme and motion come from OpenBot (PolyForm
        Noncommercial 1.0.0); the Bot back end is Threebot's gateway on T3 Code (MIT). For personal, noncommercial use.
      </Typography.Paragraph>
    </LargeTitleScrollView>
  );
}

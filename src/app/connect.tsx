import { useRouter } from "expo-router";
import { Button, Description, Input, Label, Spinner, TextField, Typography } from "heroui-native";
import { useState } from "react";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useSettings } from "@/features/gateway/settings";
import { chooseGateway, message } from "@/features/gateway/store";
import { haptics } from "@/shared/lib/haptics";

export default function Connect() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const saved = useSettings((state) => state.gatewayUrl);
  const [address, setAddress] = useState(saved?.replace(/^https:\/\//, "") ?? "");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const save = async () => {
    setBusy(true);
    setFailure(null);
    try {
      await chooseGateway(address);
      void haptics.notification("success");
      if (router.canGoBack()) router.back();
    } catch (reason) {
      setFailure(message(reason));
      void haptics.notification("error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAwareScrollView
      className="flex-1 bg-sheet"
      contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 24, gap: 16 }}
      keyboardShouldPersistTaps="handled"
    >
      <Typography.Paragraph className="text-muted">
        OT3Bot works through a Threebot gateway, which runs next to T3 Code on your computer or server. Use the
        address you open Threebot at, like its Tailscale name.
      </Typography.Paragraph>
      <TextField isInvalid={!!failure}>
        <Label>Gateway address</Label>
        <Input
          value={address}
          onChangeText={setAddress}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          returnKeyType="go"
          autoFocus
          onSubmitEditing={() => void save()}
          placeholder="box.tailnet.ts.net"
        />
        <Description>
          {failure ?? "https is used unless you type http:// for a gateway on your home network, like http://192.168.1.20:3780."}
        </Description>
      </TextField>
      <Button onPress={() => void save()} isDisabled={busy || !address.trim()}>
        {busy ? <Spinner size="sm" /> : <Button.Label>Connect</Button.Label>}
      </Button>
    </KeyboardAwareScrollView>
  );
}


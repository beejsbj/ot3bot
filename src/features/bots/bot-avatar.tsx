// A Bot's face: the picture Threebot serves for it, or its colour and initial while that loads.
// The picture is read with fetch so the gateway's session cookie goes along with the request.
import { Image } from "expo-image";
import { Typography } from "heroui-native";
import { memo, useEffect, useState } from "react";
import { View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { avatarUrl } from "@/features/gateway/http";
import { useGateway } from "@/features/gateway/store";
import type { Bot } from "@/features/gateway/types";

const cache = new Map<string, Promise<string | null>>();

function loadAvatar(origin: string, bot: Bot): Promise<string | null> {
  const key = `${origin}|${bot.slug}|${bot.avatarImage ?? ""}|${bot.updatedAt ?? ""}`;
  let pending = cache.get(key);
  if (!pending) {
    pending = fetch(avatarUrl(origin, bot.slug, bot.avatarImage ?? bot.updatedAt), { credentials: "include" })
      .then(async (response) => {
        if (!response.ok) return null;
        const blob = await response.blob();
        return await new Promise<string | null>((resolve) => {
          const reader = new FileReader();
          reader.onloadend = () => resolve(typeof reader.result === "string" ? reader.result : null);
          reader.onerror = () => resolve(null);
          reader.readAsDataURL(blob);
        });
      })
      .catch(() => null);
    cache.set(key, pending);
  }
  return pending;
}

function initial(name: string) {
  const first = [...name.trim()][0];
  return first ? first.toUpperCase() : "?";
}

export const BotAvatar = memo(function BotAvatar({ bot, size }: { bot: Bot; size: number }) {
  const origin = useGateway((state) => state.origin);
  const [uri, setUri] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    if (origin) void loadAvatar(origin, bot).then((value) => live && setUri(value));
    return () => {
      live = false;
    };
  }, [origin, bot]);
  const color = /^#[0-9a-f]{6}$/i.test(bot.color) ? bot.color : "#6960f1";
  return (
    <View
      style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: `${color}33`, overflow: "hidden" }}
      className="items-center justify-center"
    >
      <Typography.Paragraph weight="semibold" style={{ color, fontSize: size * 0.42, lineHeight: size * 0.5 }}>
        {initial(bot.name)}
      </Typography.Paragraph>
      {uri ? (
        <Animated.View entering={FadeIn.duration(180)} style={{ position: "absolute", inset: 0 }}>
          <Image source={{ uri }} style={{ width: size, height: size }} contentFit="cover" transition={0} />
        </Animated.View>
      ) : null}
    </View>
  );
});

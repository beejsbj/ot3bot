// A small Markdown renderer for chat bubbles. It follows OpenBot's rule for chat text: plain React
// Native Text with the one style table in chat-text-styles.ts (16 on 22 body), so long replies stay
// cheap to draw. The last paragraph of a reply that is still streaming fades its words in with
// OpenBot's StreamingTailText.
import * as Linking from "expo-linking";
import { type Token, type Tokens, lexer } from "marked";
import { memo, type ReactNode, useMemo } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useCSSVariable } from "uniwind";
import { CHAT_CODE_STYLES, CHAT_TEXT_STYLES } from "./chat-text-styles";
import { StreamingTailText } from "./streaming-tail-text";

type Colors = { text: string; muted: string; link: string; panel: string; line: string };

function useColors(): Colors {
  const [text, muted, link, panel, line] = useCSSVariable([
    "--openbot-text-primary",
    "--openbot-text-muted",
    "--openbot-accent-text",
    "--openbot-bg-surface-raised",
    "--openbot-border-strong",
  ]) as string[];
  return { text: text ?? "#fff", muted: muted ?? "#999", link: link ?? "#42a0ff", panel: panel ?? "#242424", line: line ?? "#333" };
}

function safeOpen(href: string) {
  if (/^https?:\/\//i.test(href) || /^mailto:/i.test(href)) void Linking.openURL(href);
}

function inline(tokens: Token[] | undefined, colors: Colors, key = "i"): ReactNode[] {
  if (!tokens) return [];
  return tokens.map((token, index) => {
    const k = `${key}-${index}`;
    switch (token.type) {
      case "strong":
        return (
          <Text key={k} style={styles.strong}>
            {inline((token as Tokens.Strong).tokens, colors, k)}
          </Text>
        );
      case "em":
        return (
          <Text key={k} style={styles.em}>
            {inline((token as Tokens.Em).tokens, colors, k)}
          </Text>
        );
      case "del":
        return (
          <Text key={k} style={styles.del}>
            {inline((token as Tokens.Del).tokens, colors, k)}
          </Text>
        );
      case "codespan":
        return (
          <Text key={k} style={[CHAT_CODE_STYLES.body, { backgroundColor: colors.panel, color: colors.text }]}>
            {` ${decode((token as Tokens.Codespan).text)} `}
          </Text>
        );
      case "link": {
        const link = token as Tokens.Link;
        return (
          <Text key={k} style={{ color: colors.link }} onPress={() => safeOpen(link.href)} suppressHighlighting>
            {inline(link.tokens, colors, k)}
          </Text>
        );
      }
      case "br":
        return "\n";
      case "text": {
        const text = token as Tokens.Text;
        return text.tokens ? <Text key={k}>{inline(text.tokens, colors, k)}</Text> : decode(text.text);
      }
      case "escape":
        return decode((token as Tokens.Escape).text);
      default:
        return decode((token as { raw?: string }).raw ?? "");
    }
  });
}

function decode(text: string) {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function Block({ token, colors, k, tail }: { token: Token; colors: Colors; k: string; tail: boolean }) {
  switch (token.type) {
    case "paragraph": {
      const paragraph = token as Tokens.Paragraph;
      return (
        <Text style={[CHAT_TEXT_STYLES.body, { color: colors.text }]} selectable>
          {tail ? (
            <StreamingTailText body={paragraph.text} enabled type="body" style={{ color: colors.text }} />
          ) : (
            inline(paragraph.tokens, colors, k)
          )}
        </Text>
      );
    }
    case "heading": {
      const heading = token as Tokens.Heading;
      const style = heading.depth <= 2 ? CHAT_TEXT_STYLES.h4 : CHAT_TEXT_STYLES.h5;
      return <Text style={[style, { color: colors.text }]}>{inline(heading.tokens, colors, k)}</Text>;
    }
    case "code": {
      const code = token as Tokens.Code;
      return (
        <View style={[styles.code, { backgroundColor: colors.panel }]}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <Text selectable style={[CHAT_CODE_STYLES.body, { color: colors.text }]}>
              {code.text}
            </Text>
          </ScrollView>
        </View>
      );
    }
    case "blockquote": {
      const quote = token as Tokens.Blockquote;
      return (
        <View style={[styles.quote, { borderLeftColor: colors.line }]}>
          {quote.tokens.map((child, index) => (
            <Block key={`${k}-${index}`} token={child} colors={{ ...colors, text: colors.muted }} k={`${k}-${index}`} tail={false} />
          ))}
        </View>
      );
    }
    case "list": {
      const list = token as Tokens.List;
      const start = typeof list.start === "number" ? list.start : 1;
      return (
        <View style={styles.list}>
          {list.items.map((item, index) => (
            <View key={`${k}-${index}`} style={styles.listItem}>
              <Text style={[CHAT_TEXT_STYLES.body, styles.bullet, { color: colors.muted }]}>
                {item.task ? (item.checked ? "☑" : "☐") : list.ordered ? `${start + index}.` : "•"}
              </Text>
              <View style={styles.listBody}>
                {item.tokens.map((child, childIndex) =>
                  child.type === "text" ? (
                    <Text key={childIndex} style={[CHAT_TEXT_STYLES.body, { color: colors.text }]}>
                      {inline((child as Tokens.Text).tokens ?? [child], colors, `${k}-${index}-${childIndex}`)}
                    </Text>
                  ) : (
                    <Block key={childIndex} token={child} colors={colors} k={`${k}-${index}-${childIndex}`} tail={false} />
                  ),
                )}
              </View>
            </View>
          ))}
        </View>
      );
    }
    case "hr":
      return <View style={[styles.hr, { backgroundColor: colors.line }]} />;
    case "table": {
      const table = token as Tokens.Table;
      return (
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View style={[styles.table, { borderColor: colors.line }]}>
            {[table.header, ...table.rows].map((row, rowIndex) => (
              <View key={rowIndex} style={[styles.tableRow, { borderColor: colors.line }]}>
                {row.map((cell, cellIndex) => (
                  <Text
                    key={cellIndex}
                    style={[CHAT_TEXT_STYLES["body-sm"], styles.cell, { color: colors.text }, rowIndex === 0 && styles.strong]}
                  >
                    {inline(cell.tokens, colors, `${k}-${rowIndex}-${cellIndex}`)}
                  </Text>
                ))}
              </View>
            ))}
          </View>
        </ScrollView>
      );
    }
    case "space":
      return null;
    default: {
      const raw = (token as { raw?: string }).raw?.trim();
      return raw ? <Text style={[CHAT_TEXT_STYLES.body, { color: colors.text }]}>{raw}</Text> : null;
    }
  }
}

export const ChatMarkdown = memo(function ChatMarkdown({ text, streaming }: { text: string; streaming: boolean }) {
  const colors = useColors();
  const tokens = useMemo(() => {
    try {
      return lexer(text, { gfm: true, breaks: true }).filter((token) => token.type !== "space");
    } catch {
      return [{ type: "paragraph", raw: text, text, tokens: [{ type: "text", raw: text, text }] } as Token];
    }
  }, [text]);
  return (
    <View style={styles.root}>
      {tokens.map((token, index) => (
        <Block
          key={index}
          token={token}
          colors={colors}
          k={`b${index}`}
          tail={streaming && index === tokens.length - 1 && token.type === "paragraph"}
        />
      ))}
    </View>
  );
});

const styles = StyleSheet.create({
  root: { gap: 10 },
  strong: { fontWeight: "600" },
  em: { fontStyle: "italic" },
  del: { textDecorationLine: "line-through" },
  code: { borderRadius: 12, borderCurve: "continuous", paddingHorizontal: 12, paddingVertical: 10 },
  quote: { borderLeftWidth: 3, paddingLeft: 10, gap: 6 },
  list: { gap: 4 },
  listItem: { flexDirection: "row", gap: 8 },
  bullet: { minWidth: 16 },
  listBody: { flex: 1, gap: 4 },
  hr: { height: StyleSheet.hairlineWidth, marginVertical: 4 },
  table: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 10, overflow: "hidden" },
  tableRow: { flexDirection: "row", borderBottomWidth: StyleSheet.hairlineWidth },
  cell: { minWidth: 90, maxWidth: 220, paddingHorizontal: 10, paddingVertical: 6 },
});

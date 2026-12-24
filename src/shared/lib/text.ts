// OT3Bot: OpenBot's i18n layer is replaced by a small English table.
const STRINGS: Record<string, string> = {
  "common.back": "Back",
  "common.close": "Close",
  "common.cancel": "Cancel",
  "common.done": "Done",
};

export function t(key: string, values?: Record<string, string | number>): string {
  let text = STRINGS[key] ?? key;
  if (values) for (const [name, value] of Object.entries(values)) text = text.replaceAll(`{${name}}`, String(value));
  return text;
}

export function useText() {
  return { t };
}

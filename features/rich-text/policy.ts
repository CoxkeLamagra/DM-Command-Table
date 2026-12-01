export const RICH_TEXT_TAGS = [
  "b",
  "blockquote",
  "br",
  "div",
  "em",
  "figcaption",
  "figure",
  "font",
  "h2",
  "h3",
  "i",
  "img",
  "li",
  "ol",
  "p",
  "span",
  "strong",
  "u",
  "ul",
] as const;

export function safeColorPatterns(): RegExp[] {
  return [/^#[0-9a-f]{3,8}$/i, /^rgba?\([\d\s,.%]+\)$/i, /^[a-z]+$/i];
}

export function isSafeColor(value: string): boolean {
  return safeColorPatterns().some((pattern) => pattern.test(value));
}

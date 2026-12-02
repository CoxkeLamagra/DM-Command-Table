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

const SAFE_COLOR_PATTERNS: readonly RegExp[] = [
  /^#[0-9a-f]{3,8}$/i,
  /^rgba?\([\d\s,.%]+\)$/i,
  /^[a-z]+$/i,
];

/** Fresh copies for sanitize-html, which keeps the arrays it is given. */
export function safeColorPatterns(): RegExp[] {
  return [...SAFE_COLOR_PATTERNS];
}

export function isSafeColor(value: string): boolean {
  return SAFE_COLOR_PATTERNS.some((pattern) => pattern.test(value));
}

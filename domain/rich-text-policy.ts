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

/**
 * Notes can link a spell, item or condition to the rules lookup with
 * `<span data-rule="kind:name:SOURCE">`. It is the only attribute kept on a
 * span besides its colour, and only in this exact shape.
 */
export const RULE_LINK_ATTRIBUTE = "data-rule";
const RULE_LINK =
  /^(spell|item|condition):([^:"<>&]{1,200})(?::([A-Za-z0-9-]{1,20}))?$/;

export type RuleLink = {
  kind: "spell" | "item" | "condition";
  name: string;
  source?: string;
};

export function parseRuleLink(
  value: string | null | undefined,
): RuleLink | null {
  const match = RULE_LINK.exec(value ?? "");
  if (!match || !match[2].trim()) return null;
  return {
    kind: match[1] as RuleLink["kind"],
    name: match[2],
    source: match[3],
  };
}

/** The `data-rule` value for a link, or null when the name cannot be one. */
export function ruleLinkValue(link: RuleLink): string | null {
  const value = `${link.kind}:${link.name}${link.source ? `:${link.source}` : ""}`;
  return parseRuleLink(value) ? value : null;
}

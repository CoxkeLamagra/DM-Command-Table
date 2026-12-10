import { isLocalMediaUrl } from "../../domain/local-media.ts";
import sanitizeHtml from "sanitize-html";
import {
  RICH_TEXT_TAGS,
  RULE_LINK_ATTRIBUTE,
  parseRuleLink,
  safeColorPatterns,
} from "../../domain/rich-text-policy.ts";

export function sanitizeRichText(value: string): string {
  return sanitizeHtml(value, {
    allowedTags: [...RICH_TEXT_TAGS],
    allowedAttributes: {
      font: ["color"],
      span: ["style", RULE_LINK_ATTRIBUTE],
      img: ["src", "alt"],
    },
    allowedStyles: {
      "*": {
        color: safeColorPatterns(),
      },
    },
    disallowedTagsMode: "discard",
    transformTags: {
      // Keep a rules lookup link only in its exact shape.
      span(tagName, attribs) {
        if (
          RULE_LINK_ATTRIBUTE in attribs &&
          !parseRuleLink(attribs[RULE_LINK_ATTRIBUTE])
        ) {
          const rest = { ...attribs };
          delete rest[RULE_LINK_ATTRIBUTE];
          return { tagName, attribs: rest };
        }
        return { tagName, attribs };
      },
    },
    exclusiveFilter(frame) {
      return frame.tag === "img" && !isLocalMediaUrl(frame.attribs.src ?? "");
    },
  });
}

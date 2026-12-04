"use client";

import { Fragment, type ReactNode } from "react";
import { richTextToPlainText } from "@/domain/rich-text-plain";
import { splitSpellList, spellListLine } from "@/domain/spell-list";
import { useReference } from "./reference-drawer";

/** Only simple formatting can be shown as plain lines without losing anything. */
const SIMPLE_HTML =
  /^(?:[^<]|<\/?(?:p|br|strong|em|b|i|span)(?:\s[^>]*)?\/?>)*$/i;

/**
 * Whether a monster's spellcasting text can be shown with spell links:
 * plain text, or notes with nothing richer than paragraphs and emphasis.
 */
export function linkableSpellcasting(value: string): boolean {
  return SIMPLE_HTML.test(value);
}

/**
 * A monster's spellcasting text with each spell in "At will:", "1/day each:"
 * and "Level 3 (3 slots):" lines opening the rules lookup.
 */
export function SpellcastingText({ value }: { value: string }) {
  const reference = useReference();
  const text = /</.test(value) ? richTextToPlainText(value) : value;
  return (
    <div className="whitespace-pre-line text-sm leading-7 text-[#2c211b]">
      {text.split("\n").map((line, index) => {
        const parsed = reference ? spellListLine(line) : null;
        let content: ReactNode = line;
        if (parsed)
          content = (
            <>
              {parsed.label}:{" "}
              {splitSpellList(parsed.list).map((spell, spellIndex) => (
                <Fragment key={spellIndex}>
                  {spellIndex > 0 && ", "}
                  <button
                    type="button"
                    className="cursor-pointer italic underline decoration-red-900/40 decoration-dotted underline-offset-2 hover:decoration-solid focus-visible:outline-2 focus-visible:outline-red-900"
                    title={`Look up ${spell.name}`}
                    onClick={() =>
                      reference?.open({ kind: "spell", name: spell.name })
                    }
                  >
                    {spell.name}
                  </button>
                  {spell.rest}
                </Fragment>
              ))}
            </>
          );
        return (
          <Fragment key={index}>
            {index > 0 && "\n"}
            {content}
          </Fragment>
        );
      })}
    </div>
  );
}

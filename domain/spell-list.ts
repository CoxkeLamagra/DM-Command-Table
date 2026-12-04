/**
 * Reads the spell lists in a monster's spellcasting text as the Bestiary
 * importer writes them ("At will: detect magic, mage hand",
 * "1/day each: dispel magic", "Level 3 (2 slots): fireball") so each spell
 * can link to the rules lookup.
 */
const LIST_LABEL =
  /^(at will|constant|cantrips?(?: \(at will\))?|level \d(?: \(\d+ slots?\))?|\d+(?:st|nd|rd|th)[- ]level(?: \([^)]*\))?|\d+(?:\s*each)?\/(?:day|rest|week|month)(?:\s*each)?)$/i;

export function spellListLine(
  line: string,
): { label: string; list: string } | null {
  const colon = line.indexOf(":");
  if (colon < 1) return null;
  const label = line.slice(0, colon).trim();
  const list = line.slice(colon + 1).trim();
  if (!list || !LIST_LABEL.test(label)) return null;
  return { label, list };
}

/** "fireball (self only), mage armor*" → names with the text after each name. */
export function splitSpellList(list: string): { name: string; rest: string }[] {
  const parts: string[] = [];
  let depth = 0,
    current = "";
  for (const character of list) {
    if (character === "(") depth++;
    else if (character === ")") depth = Math.max(0, depth - 1);
    if ((character === "," || character === ";") && depth === 0) {
      parts.push(current);
      current = "";
    } else current += character;
  }
  parts.push(current);
  return parts
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const match = part.match(/^(.+?)((?:\s*[*†‡]+)?(?:\s*\(.*\))?\s*)$/);
      const name = (match?.[1] ?? part).trim();
      return { name, rest: part.slice(name.length) };
    });
}

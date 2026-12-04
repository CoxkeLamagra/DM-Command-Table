"use client";

import { useEffect, useState } from "react";
import { downloadMonsterToken } from "./monster-token";
import {
  abilitySections,
  extractMonsterToken,
  tokenImageUrl,
} from "@/domain/monster-stat-block";
import {
  ABILITIES,
  abilityModifier,
  formatModifier,
  isOnlyAbilityScores,
  parseAbilityScores,
  parseChallenge,
  proficiencyForChallenge,
} from "@/domain/monster-stats";
import type { CombatSnapshot } from "@/domain/encounters";
import { RichTextContent } from "@/features/rich-text/rich-text";
import {
  SpellcastingText,
  linkableSpellcasting,
} from "@/features/reference/spellcasting-text";

export type StatBlockData = Pick<
  CombatSnapshot,
  | "name"
  | "type"
  | "challengeRating"
  | "armorClass"
  | "hitPoints"
  | "speed"
  | "stats"
  | "token"
  | "abilities"
  | "spells"
  | "notes"
  | "source"
  | "spellSlots"
  | "abilityScores"
> & { tags?: CombatSnapshot["tags"] };
export function MonsterStatBlock({
  monster,
  caption,
  previewTokenUrl,
}: {
  monster: StatBlockData;
  caption?: string;
  previewTokenUrl?: string;
}) {
  const token = extractMonsterToken(monster.abilities);
  const imageUrl = tokenImageUrl(monster.token ?? "") ?? token.tokenUrl;
  // Snapshots from before structured scores carry them only in the text.
  const scores =
    monster.abilityScores === undefined
      ? parseAbilityScores(monster.stats)
      : monster.abilityScores;
  const challenge = parseChallenge(monster.challengeRating);
  const extraStats =
    !!monster.stats && !(scores && isOnlyAbilityScores(monster.stats));
  return (
    <section
      aria-label={`${monster.name} stat block`}
      className="my-4 overflow-hidden rounded border-y-4 border-red-900 bg-[#f5eddb] p-4 text-[#2c211b] shadow-md sm:p-6"
    >
      <TokenImage
        key={`${imageUrl ?? ""}:${previewTokenUrl ?? ""}`}
        url={imageUrl}
        previewUrl={previewTokenUrl}
        name={monster.name}
      />
      <h3 className="break-words font-serif text-3xl font-bold text-red-950">
        {monster.name}
      </h3>
      <p className="mb-3 text-sm italic">{monster.type || "Creature"}</p>
      {caption && <p className="mb-3 text-xs">{caption}</p>}
      {!!monster.tags?.length && (
        <div className="mb-3 flex flex-wrap gap-2">
          {monster.tags.map((tag) => (
            <span
              key={tag.id}
              className="rounded border border-red-900/30 px-2 py-0.5 text-xs"
              style={tag.color ? { color: tag.color } : undefined}
            >
              {tag.name}
            </span>
          ))}
        </div>
      )}
      <dl className="space-y-1 border-y border-red-900/50 py-3 text-sm">
        <div>
          <dt className="inline font-bold text-red-950">Armor Class </dt>
          <dd className="inline">{monster.armorClass}</dd>
        </div>
        <div>
          <dt className="inline font-bold text-red-950">Hit Points </dt>
          <dd className="inline">{monster.hitPoints}</dd>
        </div>
        <div>
          <dt className="inline font-bold text-red-950">Speed </dt>
          <dd className="inline">{monster.speed || "—"}</dd>
        </div>
      </dl>
      {scores && (
        <dl className="grid grid-cols-3 gap-y-3 border-b border-red-900/50 py-3 text-center text-sm sm:grid-cols-6">
          {ABILITIES.map((name) => (
            <div key={name}>
              <dt className="font-bold uppercase text-red-950">{name}</dt>
              <dd>
                {scores[name]} ({formatModifier(abilityModifier(scores[name]))})
              </dd>
            </div>
          ))}
        </dl>
      )}
      {extraStats && (
        <div className="border-b border-red-900/50 py-3">
          <RichTextContent
            value={monster.stats}
            className="text-[#2c211b]! whitespace-pre-line"
          />
        </div>
      )}
      <p className="my-3 text-sm">
        <strong className="text-red-950">Challenge </strong>
        {monster.challengeRating || "—"}
        {challenge
          ? ` (${challenge.xp.toLocaleString("en")} XP; PB ${formatModifier(
              proficiencyForChallenge(challenge.value),
            )})`
          : ""}
        {monster.source ? ` · ${monster.source}` : ""}
      </p>
      {abilitySections(token.abilities).map((section, index) => (
        <BlockSection key={index} title={section.title} value={section.value} />
      ))}
      <BlockSection title="Spellcasting" value={monster.spells} spells />
      {!!monster.spellSlots.some((value) => value > 0) && (
        <p className="my-2 text-sm">
          {monster.spellSlots
            .map((count, index) =>
              count > 0 ? `Level ${index + 1}: ${count} slots` : "",
            )
            .filter(Boolean)
            .join(" · ")}
        </p>
      )}
      <BlockSection title="Notes" value={monster.notes} />
    </section>
  );
}
function BlockSection({
  title,
  value,
  spells = false,
}: {
  title: string;
  value: string;
  /** Link the spell names to the rules lookup. */
  spells?: boolean;
}) {
  if (
    !value ||
    value === "No spells" ||
    value === "No special actions or traits."
  )
    return null;
  return (
    <div className="mt-4 ">
      <h4 className="mb-2 border-b border-red-900/40 font-serif text-xl font-bold text-red-950">
        {title}
      </h4>
      {spells && linkableSpellcasting(value) ? (
        <SpellcastingText value={value} />
      ) : (
        <RichTextContent
          value={value}
          className="text-[#2c211b]! whitespace-pre-line"
        />
      )}
    </div>
  );
}

function TokenImage({
  url,
  previewUrl,
  name,
}: {
  url?: string;
  previewUrl?: string;
  name: string;
}) {
  const [preview, setPreview] = useState<string>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (url || !previewUrl) return;
    let active = true,
      objectUrl: string | undefined;
    void downloadMonsterToken(previewUrl).then((blob) => {
      if (active && blob) {
        objectUrl = URL.createObjectURL(blob);
        setPreview(objectUrl);
      }
    });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [url, previewUrl]);
  if (failed || !(url || preview)) return null;
  // Local media is already decoded/re-encoded by the authenticated upload service.
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={url || preview}
      alt={`${name} token`}
      onError={() => setFailed(true)}
      className="float-right mb-3 ml-3 h-20 w-20 rounded-full object-contain sm:h-28 sm:w-28"
    />
  );
}

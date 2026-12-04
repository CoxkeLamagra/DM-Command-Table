import type { AbilityScores, MonsterCombatStats } from "./monster-stats";
export type PreparedMonster = {
  id: string;
  monsterId: string;
  displayNumber: number | null;
  quantity: number;
  sortOrder: number;
};

export type PreparedEncounter = {
  id: string;
  sessionId: string;
  name: string;
  notes: string;
  sortOrder: number;
  monsters: PreparedMonster[];
  combatants?: PreparedCombatant[];
  revision: number;
  createdAt: string;
  updatedAt: string;
};

export type CombatCondition = {
  id: string;
  name: string;
  remainingTurns: number | null;
  timing?: "start-turn" | "end-turn" | "manual";
  requiresSave?: boolean;
  saveDue?: boolean;
};

export type CombatResource = {
  id: string;
  name: string;
  maximum: number;
  remaining: number;
  reset: "manual" | "start-turn";
};
export type CombatRuntime = {
  temporaryHitPoints: number;
  concentration: string | null;
  deathSaves: { successes: number; failures: number };
  resources: CombatResource[];
};
export type CombatSnapshot = {
  name: string;
  type: string;
  challengeRating: string;
  speed: string;
  stats: string;
  token?: string;
  abilities: string;
  spells: string;
  notes: string;
  source: string;
  hitPoints: number;
  armorClass: number;
  spellSlots: number[];
  tags?: Array<{ id: string; name: string; color: string | null }>;
  abilityScores?: AbilityScores | null;
  combatStats?: MonsterCombatStats;
};

export type Combatant = {
  id: string;
  playerId: string | null;
  monsterId: string | null;
  name: string;
  displayNumber: number | null;
  kind: "player" | "monster" | "npc";
  notes: string;
  initiative: number;
  hitPoints: number;
  maximumHitPoints: number;
  armorClass: number;
  sortOrder: number;
  conditions: CombatCondition[];
  revision: number;
  runtime?: CombatRuntime;
  snapshot?: CombatSnapshot | null;
};

export type CombatEncounter = {
  id: string;
  campaignId: string;
  name: string;
  round: number;
  turn: number;
  combatants: Combatant[];
  revision: number;
  createdAt: string;
  updatedAt: string;
};

export type PreparedCombatant = Omit<
  Combatant,
  "playerId" | "monsterId" | "conditions" | "revision" | "runtime" | "snapshot"
>;

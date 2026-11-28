export type AbilityStat = "str" | "dex" | "con" | "int" | "wis" | "cha" | "def";

export type AbilityTarget = "single_enemy" | "all_enemies" | "self" | "single_ally" | "all_allies";

export type AbilityEffect =
  | { type: "damage"; amount: number; scaling?: "str" | "dex" | "int" | "wis" }
  | { type: "heal"; amount: number; scaling?: "wis" | "int" }
  | {
      type: "buff";
      stat: AbilityStat;
      amount: number;
      duration: number;
    }
  | {
      type: "debuff";
      stat: "str" | "dex" | "def";
      amount: number;
      duration: number;
    };

export type PassiveEffect =
  | { type: "stat"; stat: AbilityStat; amount: number }
  | { type: "damage"; amount: number; mode: "flat" | "percent" }
  | { type: "resist"; amount: number; mode: "flat" | "percent" }
  | { type: "crit"; chance: number }
  | { type: "dodge"; chance: number };

type AbilityNodeBase = {
  id: string;
  name: string;
  description: string;
  tier: number;
  prerequisites: string[];
  minLevel: number;
  cost: number;
};

export type ActiveAbilityNode = AbilityNodeBase & {
  kind: "active";
  target: AbilityTarget;
  manaCost: number;
  cooldown: number;
  image?: string;
  effects: AbilityEffect[];
};

export type PassiveAbilityNode = AbilityNodeBase & {
  kind: "passive";
  passives: PassiveEffect[];
};

export type UnimplementedAbilityNode = AbilityNodeBase & {
  kind: "unimplemented";
};

export type AbilityNode = ActiveAbilityNode | PassiveAbilityNode | UnimplementedAbilityNode;

export type ClassAbilityTree = {
  className: string;
  nodes: AbilityNode[];
};

export type PassiveBonuses = {
  stats: Partial<Record<AbilityStat, number>>;
  damageFlat: number;
  damagePercent: number;
  resistFlat: number;
  resistPercent: number;
  critChance: number;
  dodgeChance: number;
};

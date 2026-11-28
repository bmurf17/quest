import type { CharacterData } from "@/types/Character";
import type {
  AbilityNode,
  AbilityStat,
  ActiveAbilityNode,
  ClassAbilityTree,
  PassiveAbilityNode,
  PassiveBonuses,
} from "@/types/Ability";

export function isActiveAbility(node: AbilityNode): node is ActiveAbilityNode {
  return node.kind === "active";
}

export function isPassiveAbility(node: AbilityNode): node is PassiveAbilityNode {
  return node.kind === "passive";
}

export function getAbilityById(tree: ClassAbilityTree | null, id: string): AbilityNode | null {
  return tree?.nodes.find((node) => node.id === id) ?? null;
}

export function getLearnedAbilityNodes(
  character: CharacterData,
  tree: ClassAbilityTree | null,
): AbilityNode[] {
  if (!tree) return [];
  const learned = new Set(character.learnedAbilities ?? []);
  return tree.nodes.filter((node) => learned.has(node.id));
}

export function getLearnedActiveAbilities(
  character: CharacterData,
  tree: ClassAbilityTree | null,
): ActiveAbilityNode[] {
  return getLearnedAbilityNodes(character, tree).filter(isActiveAbility);
}

export type LearnCheck =
  | { ok: true }
  | { ok: false; reason: "already_learned" | "coming_soon" | "wrong_class" | "level" | "prerequisite" | "points"; missing?: string[] };

export function canLearnAbility(
  character: CharacterData,
  node: AbilityNode,
  tree: ClassAbilityTree | null,
): LearnCheck {
  if (!tree || !tree.nodes.some((candidate) => candidate.id === node.id)) {
    return { ok: false, reason: "wrong_class" };
  }
  if ((character.learnedAbilities ?? []).includes(node.id)) {
    return { ok: false, reason: "already_learned" };
  }
  if (node.kind === "unimplemented") {
    return { ok: false, reason: "coming_soon" };
  }
  if (character.level < node.minLevel) {
    return { ok: false, reason: "level" };
  }

  const learned = new Set(character.learnedAbilities ?? []);
  const missing = node.prerequisites.filter((id) => !learned.has(id));
  if (missing.length > 0) {
    return { ok: false, reason: "prerequisite", missing };
  }

  if ((character.abilityPoints ?? 0) < node.cost) {
    return { ok: false, reason: "points" };
  }

  return { ok: true };
}

export function learnAbility(
  character: CharacterData,
  node: AbilityNode,
  tree: ClassAbilityTree | null,
): CharacterData | null {
  if (!canLearnAbility(character, node, tree).ok) return null;
  return {
    ...character,
    abilityPoints: Math.max(0, (character.abilityPoints ?? 0) - node.cost),
    learnedAbilities: [...(character.learnedAbilities ?? []), node.id],
  };
}

export function emptyPassiveBonuses(): PassiveBonuses {
  return {
    stats: {},
    damageFlat: 0,
    damagePercent: 0,
    resistFlat: 0,
    resistPercent: 0,
    critChance: 0,
    dodgeChance: 0,
  };
}

export function getPassiveBonuses(
  character: CharacterData,
  tree: ClassAbilityTree | null,
): PassiveBonuses {
  const bonuses = emptyPassiveBonuses();

  for (const node of getLearnedAbilityNodes(character, tree)) {
    if (!isPassiveAbility(node)) continue;

    for (const passive of node.passives) {
      switch (passive.type) {
        case "stat":
          bonuses.stats[passive.stat] = (bonuses.stats[passive.stat] ?? 0) + passive.amount;
          break;
        case "damage":
          if (passive.mode === "flat") bonuses.damageFlat += passive.amount;
          else bonuses.damagePercent += passive.amount;
          break;
        case "resist":
          if (passive.mode === "flat") bonuses.resistFlat += passive.amount;
          else bonuses.resistPercent += passive.amount;
          break;
        case "crit":
          bonuses.critChance += passive.chance;
          break;
        case "dodge":
          bonuses.dodgeChance += passive.chance;
          break;
      }
    }
  }

  return bonuses;
}

export function getEffectiveAbilityScore(
  character: CharacterData,
  stat: AbilityStat,
  bonuses: PassiveBonuses,
): number {
  const base = character.abilities[stat]?.score ?? 0;
  return base + (bonuses.stats[stat] ?? 0);
}

export function getAbilityCooldown(
  cooldowns: Map<string, Map<string, number>> | undefined,
  characterName: string,
  abilityId: string,
): number {
  return cooldowns?.get(characterName)?.get(abilityId) ?? 0;
}

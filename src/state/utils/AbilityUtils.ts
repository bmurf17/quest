import type { Enemy } from "@/types/Enemy";
import type { CharacterData } from "@/types/Character";
import type { ActiveBuff } from "@/types/EnemyMove";
import type { GameStatus } from "@/types/GameStatus";
import type { Room } from "@/types/Room";
import type { ActiveAbilityNode, AbilityEffect, AbilityStat } from "@/types/Ability";
import {
  addBuff,
  getEffectiveBuffAmount,
  getEnemyRewards,
  handleCombatCompletion,
  isEnemy,
} from "./CombatUtils";
import type { Item } from "@/types/Item";
import { getAbilityTree } from "@/data/abilityTrees";
import { getEffectiveAbilityScore, getPassiveBonuses } from "@/lib/abilities";

export type AbilityHandlerResult = {
  updatedParty: CharacterData[];
  updatedEnemies: Enemy[];
  combatOrder: (CharacterData | Enemy)[];
  nextIndex: number;
  newAccumulatedExp: number;
  goldGained: number;
  itemsGained: Item[];
  gameStatus: GameStatus;
  activeBuffs: Map<string, ActiveBuff[]>;
  earlyCompletion?: {
    completion: ReturnType<typeof handleCombatCompletion>;
  };
};

export type AbilityState = {
  party: CharacterData[];
  room: Room;
  roomInstances: Map<number, Room>;
  combatOrder: (CharacterData | Enemy)[];
  activeFighterIndex: number;
  accumulatedExp: number;
  gameStatus: GameStatus;
  activeBuffs?: Map<string, ActiveBuff[]>;
};

const BUFF_STAT: Record<AbilityStat, string> = {
  str: "strength",
  dex: "dex",
  con: "constitution",
  int: "intelligence",
  wis: "wisdom",
  cha: "charisma",
  def: "defense",
};

function toBuffStat(stat: AbilityStat): string {
  return BUFF_STAT[stat];
}

function rollD20(): number {
  return Math.floor(Math.random() * 20) + 1;
}

function casterBonuses(caster: CharacterData) {
  return getPassiveBonuses(caster, getAbilityTree(caster.class));
}

function effectiveCasterScore(
  caster: CharacterData,
  stat: AbilityStat,
  activeBuffs: Map<string, ActiveBuff[]>,
): number {
  const bonuses = casterBonuses(caster);
  return (
    getEffectiveAbilityScore(caster, stat, bonuses) +
    getEffectiveBuffAmount(activeBuffs, caster.name, toBuffStat(stat))
  );
}

function resolveDamage(
  caster: CharacterData,
  target: Enemy,
  effect: Extract<AbilityEffect, { type: "damage" }>,
  activeBuffs: Map<string, ActiveBuff[]>,
): { hit: boolean; critical: boolean; damage: number } {
  const stat = effect.scaling ?? "str";
  const attackScore = effectiveCasterScore(caster, stat, activeBuffs);
  const targetDefense = target.defense + getEffectiveBuffAmount(activeBuffs, target.name, "defense");

  // Abilities use the caster's chosen stat for accuracy.
  const hitRoll = rollD20() + attackScore;
  if (hitRoll < targetDefense) {
    return { hit: false, critical: false, damage: 0 };
  }

  const bonuses = casterBonuses(caster);
  const abilityModifier = Math.max(0, Math.floor((attackScore - 10) / 2));
  let damage = effect.amount + abilityModifier + bonuses.damageFlat;
  damage = Math.round(damage * (1 + bonuses.damagePercent));
  damage = Math.max(1, damage - Math.floor(targetDefense / 2));

  const critical = bonuses.critChance > 0 && Math.random() < bonuses.critChance;
  if (critical) damage *= 2;

  return { hit: true, critical, damage };
}

function resolveHeal(
  caster: CharacterData,
  effect: Extract<AbilityEffect, { type: "heal" }>,
  activeBuffs: Map<string, ActiveBuff[]>,
): number {
  const stat = effect.scaling ?? "wis";
  const score = effectiveCasterScore(caster, stat, activeBuffs);
  return effect.amount + Math.max(0, Math.floor((score - 10) / 2));
}

function abilityTargetsForBuffs(
  ability: ActiveAbilityNode,
  caster: CharacterData,
  target: Enemy | CharacterData | undefined,
  party: CharacterData[],
): CharacterData[] {
  switch (ability.target) {
    case "self":
      return [caster];
    case "single_ally":
      return target && "hp" in target ? [target] : [caster];
    case "all_allies":
      return party.filter((member) => member.alive && member.hp > 0);
    default:
      return [];
  }
}

function abilityTargetsForDebuffs(
  ability: ActiveAbilityNode,
  target: Enemy | CharacterData | undefined,
  enemies: Enemy[],
): Enemy[] {
  if (ability.target === "single_enemy") {
    return target && isEnemy(target) ? [target] : [];
  }
  if (ability.target === "all_enemies") {
    return enemies;
  }
  return [];
}

/**
 * Resolve one player ability. Pure with respect to zustand: the caller applies
 * the returned updates. Weapon attacks remain a separate, always-available
 * action and never flow through this function.
 */
export function handleAbility(
  ability: ActiveAbilityNode,
  caster: CharacterData,
  target: Enemy | CharacterData | undefined,
  state: AbilityState,
  logBuilder: { add: (s: string) => unknown },
): AbilityHandlerResult {
  let updatedParty: CharacterData[] = state.party;
  let updatedEnemies: Enemy[] = (state.roomInstances.get(state.room.id) || state.room).enemies;
  let combatOrder: (CharacterData | Enemy)[] = state.combatOrder;
  let nextIndex = (state.activeFighterIndex + 1) % Math.max(1, combatOrder.length);
  let newAccumulatedExp = state.accumulatedExp;
  let goldGained = 0;
  const itemsGained: Item[] = [];
  const gameStatus: GameStatus = state.gameStatus;
  let activeBuffs: Map<string, ActiveBuff[]> =
    state.activeBuffs ?? new Map<string, ActiveBuff[]>();

  const defeatedIds = new Set<number>();
  const defeatedNames = new Set<string>();
  const defeatedIndices: number[] = [];

  // Damage first so secondary effects do not land on corpses.
  for (const effect of ability.effects) {
    if (effect.type !== "damage") continue;

    const targets: Enemy[] =
      ability.target === "single_enemy"
        ? target && isEnemy(target)
          ? [target]
          : []
        : ability.target === "all_enemies"
          ? updatedEnemies
          : [];

    for (const enemy of targets) {
      if (defeatedIds.has(enemy.id)) continue;

      const result = resolveDamage(caster, enemy, effect, activeBuffs);
      if (!result.hit) {
        logBuilder.add(`${ability.name} misses ${enemy.name}.`);
        continue;
      }

      const newHealth = Math.max(0, enemy.health - result.damage);
      const criticalText = result.critical ? " Critical hit!" : "";

      if (newHealth <= 0) {
        const defeatedIndex = combatOrder.findIndex((fighter) => fighter.name === enemy.name);
        if (defeatedIndex >= 0) defeatedIndices.push(defeatedIndex);
        defeatedIds.add(enemy.id);
        defeatedNames.add(enemy.name);
        updatedEnemies = updatedEnemies.filter((candidate) => candidate.id !== enemy.id);
        combatOrder = combatOrder.filter((fighter) => fighter.name !== enemy.name);
        newAccumulatedExp += enemy.expGain ?? 10;
        const reward = getEnemyRewards(enemy);
        goldGained += reward.gold;
        itemsGained.push(...reward.items);
        logBuilder.add(`${enemy.name} takes ${result.damage} damage and is defeated!${criticalText}`);
      } else {
        updatedEnemies = updatedEnemies.map((candidate) =>
          candidate.id === enemy.id ? { ...candidate, health: newHealth } : candidate,
        );
        logBuilder.add(`${enemy.name} takes ${result.damage} damage!${criticalText}`);
      }
    }
  }

  // Heals and buffs after damage.
  for (const effect of ability.effects) {
    if (effect.type === "damage") continue;

    if (effect.type === "heal") {
      const healAmount = resolveHeal(caster, effect, activeBuffs);
      const allies =
        ability.target === "all_allies"
          ? updatedParty.filter((member) => member.alive && member.hp > 0)
          : target && "hp" in target
            ? [target]
            : ability.target === "self"
              ? [caster]
              : [];

      for (const ally of allies) {
        const newCombatOrder = [...combatOrder];
        updatedParty = updatedParty.map((member) => {
          if (member.name !== ally.name) return member;
          const wasDead = !member.alive || member.hp <= 0;
          const newHp = Math.min(member.maxHp, member.hp + healAmount);
          if (wasDead && newHp > 0) {
            logBuilder.add(`${member.name} has been revived!`);
            if (!newCombatOrder.find((fighter) => fighter.name === member.name)) {
              newCombatOrder.push({ ...member, hp: newHp, alive: true });
            }
          } else {
            logBuilder.add(`${member.name} recovers ${healAmount} HP!`);
          }
          return { ...member, hp: newHp, alive: newHp > 0 };
        });
        combatOrder = newCombatOrder;
      }
      continue;
    }

    if (effect.type === "buff") {
      const buffTargets = abilityTargetsForBuffs(ability, caster, target, updatedParty);
      for (const buffTarget of buffTargets) {
        activeBuffs = addBuff(activeBuffs, buffTarget.name, {
          stat: toBuffStat(effect.stat),
          amount: effect.amount,
          remainingTurns: effect.duration,
          source: ability.name,
        });
        logBuilder.add(`${buffTarget.name} gains ${effect.amount} ${effect.stat.toUpperCase()}.`);
      }
      continue;
    }

    if (effect.type === "debuff") {
      const debuffTargets = abilityTargetsForDebuffs(ability, target, updatedEnemies).filter(
        (enemy) => !defeatedIds.has(enemy.id),
      );
      for (const debuffTarget of debuffTargets) {
        activeBuffs = addBuff(activeBuffs, debuffTarget.name, {
          stat: toBuffStat(effect.stat),
          amount: effect.amount,
          remainingTurns: effect.duration,
          source: ability.name,
        });
        logBuilder.add(
          `${debuffTarget.name}'s ${effect.stat.toUpperCase()} is reduced by ${Math.abs(effect.amount)}.`,
        );
      }
    }
  }

  if (defeatedIndices.length > 0) {
    const defeatedBeforeOrAtCurrent = defeatedIndices.filter(
      (index) => index <= state.activeFighterIndex,
    ).length;
    if (defeatedBeforeOrAtCurrent > 0) {
      nextIndex = state.activeFighterIndex % Math.max(1, combatOrder.length);
    } else {
      nextIndex = (state.activeFighterIndex + 1) % Math.max(1, combatOrder.length);
    }
  }

  if (updatedEnemies.length === 0) {
    const completion = handleCombatCompletion(
      updatedEnemies,
      nextIndex,
      updatedParty,
      newAccumulatedExp,
    );
    return {
      updatedParty,
      updatedEnemies,
      combatOrder,
      nextIndex,
      newAccumulatedExp,
      goldGained,
      itemsGained,
      gameStatus,
      activeBuffs,
      earlyCompletion: { completion },
    };
  }

  return {
    updatedParty,
    updatedEnemies,
    combatOrder,
    nextIndex,
    newAccumulatedExp,
    goldGained,
    itemsGained,
    gameStatus,
    activeBuffs,
  };
}

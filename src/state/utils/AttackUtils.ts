import type { Enemy } from "@/types/Enemy";
import { GameStatus } from "@/types/GameStatus";
import {
  calcDamage,
  finalizeAttackState,
  getEffectiveBuffAmount,
  getEnemyRewards,
  getWeaponDamage,
  handleCombatCompletion,
  safeNextIndex,
} from "./CombatUtils";
import type { GameState } from "@/state/slices/types";
import { getPassiveBonuses } from "@/lib/abilities";
import { getAbilityTree } from "@/data/abilityTrees";

export type AttackState = Pick<
  GameState,
  | "combatOrder"
  | "activeFighterIndex"
  | "activeBuffs"
  | "accumulatedExp"
  | "lastHitCounter"
  | "lastDefeatedCounter"
  | "activityLog"
  | "room"
  | "roomInstances"
  | "party"
  | "quests"
  | "inventory"
  | "goldPieces"
>;

/**
 * Resolve a player attack. Pure with respect to zustand: the caller applies
 * the returned updates or schedules the next enemy turn.
 */
export function resolveAttack(state: AttackState, enemy: Enemy): Partial<GameState> {
  const currentAttacker = state.combatOrder[state.activeFighterIndex];
  const attackerName = currentAttacker?.name || "Unknown";

  const bonuses = "abilities" in currentAttacker
    ? getPassiveBonuses(currentAttacker, getAbilityTree(currentAttacker.class))
    : null;

  let currentDex =
    "abilities" in currentAttacker ? currentAttacker.abilities.dex.score : currentAttacker.dex;
  let currentStr =
    "abilities" in currentAttacker ? currentAttacker.abilities.str.score : currentAttacker.strength;

  currentDex +=
    (bonuses?.stats.dex ?? 0) + getEffectiveBuffAmount(state.activeBuffs, currentAttacker.name, "dex");
  currentStr +=
    (bonuses?.stats.str ?? 0) +
    getEffectiveBuffAmount(state.activeBuffs, currentAttacker.name, "strength");

  const effectiveDef =
    enemy.defense + getEffectiveBuffAmount(state.activeBuffs, enemy.name, "defense");

  const weaponDmg = getWeaponDamage(currentAttacker) + (bonuses?.damageFlat ?? 0);
  const critical = !!bonuses && bonuses.critChance > 0 && Math.random() < bonuses.critChance;
  let damage = calcDamage(effectiveDef, currentStr, currentDex, weaponDmg);
  if (critical) damage *= 2;
  const newHealth = enemy.health - damage;
  const hitEnemyId = enemy.id;
  const hitCount = state.lastHitCounter + 1;

  let nextIndex = safeNextIndex(state.activeFighterIndex, state.combatOrder.length);
  let combatOrder = state.combatOrder;
  let updatedEnemies: Enemy[];

  const currentRoomInstance = state.roomInstances.get(state.room.id) || state.room;

  if (newHealth <= 0) {
    updatedEnemies = currentRoomInstance.enemies.filter((e) => e.id !== enemy.id);
    combatOrder = combatOrder.filter((x) => x.name !== enemy.name);

    nextIndex = safeNextIndex(state.activeFighterIndex, combatOrder.length);

    const expMultiplier =
      enemy.type === "boss" ? Math.max(enemy.phaseThresholds?.length ?? 1, 2) : 1;
    const newAccumulatedExp = state.accumulatedExp + (enemy.expGain ?? 10) * expMultiplier;

    const completion = handleCombatCompletion(
      updatedEnemies,
      nextIndex,
      state.party,
      newAccumulatedExp,
    );
    nextIndex = completion.nextIndex;
    const status = completion.status;

    const logMessage = `${attackerName} defeated ${enemy.name}!${critical ? " Critical hit!" : ""}${completion.logSuffix}`;
    const defeatedCount = state.lastDefeatedCounter + 1;
    const rewards = getEnemyRewards(enemy);

    return {
      ...finalizeAttackState(
        state,
        updatedEnemies,
        status,
        nextIndex,
        combatOrder,
        logMessage,
        hitEnemyId.toString(),
        hitCount,
        true,
        defeatedCount,
        state.quests,
      ),
      party: completion.updatedParty,
      accumulatedExp: status === GameStatus.Exploring ? 0 : newAccumulatedExp,
      goldPieces: state.goldPieces + rewards.gold,
      inventory: [...state.inventory, ...rewards.items],
      isTargeting: false,
      levelingUpChars: completion.levelingUpChars || [],
      isLevelingUp: (completion.levelingUpChars || []).length > 0,
      currentLevelingCharIndex: (completion.levelingUpChars || []).length > 0 ? 0 : -1,
    };
  }

  updatedEnemies = currentRoomInstance.enemies.map((e) =>
    e.id === enemy.id ? { ...e, health: newHealth } : e,
  );
  const logMessage = `${attackerName} attacked ${enemy.name} for ${damage} damage!${critical ? " Critical hit!" : ""}`;

  return {
    ...finalizeAttackState(
      state,
      updatedEnemies,
      GameStatus.Combat,
      nextIndex,
      combatOrder,
      logMessage,
      hitEnemyId.toString(),
      hitCount,
      false,
      0,
      state.quests,
    ),
    isTargeting: false,
  };
}

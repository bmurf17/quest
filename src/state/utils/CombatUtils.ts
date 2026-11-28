import type { Enemy } from "@/types/Enemy";
import { GameStatus } from "@/types/GameStatus";
import type { GameState } from "@/state/GameState";
import type { CharacterData } from "@/types/Character";
import { rollDamageDice } from "@/lib/dice";
import type { Quest } from "@/types/RoomInteractions";
import type { ActiveBuff, EnemyMove } from "@/types/EnemyMove";
import type { Item } from "@/types/Item";

export interface EnemyReward {
  gold: number;
  items: Item[];
}

/** Rewards owed for a single kill. Each enemy pays out exactly once. */
export const getEnemyRewards = (enemy: Enemy): EnemyReward => ({
  gold: Math.max(0, enemy.goldReward ?? 0),
  items: (enemy.rewardItems ?? []).flatMap(({ item, quantity }) =>
    Array.from({ length: Math.max(0, Math.floor(quantity)) }, () => ({ ...item })),
  ),
});

export const mergeEnemyRewards = (rewards: EnemyReward[]): EnemyReward => ({
  gold: rewards.reduce((total, reward) => total + reward.gold, 0),
  items: rewards.flatMap((reward) => reward.items),
});

export const handleCombatCompletion = (
  enemies: Enemy[],
  currentNextIndex: number,
  party: CharacterData[],
  accumulatedExp?: number,
) => {
  const isVictory = enemies.length === 0;

  if (isVictory) {
    const totalExpGained = accumulatedExp ?? 10;

    const levelingUpChars: CharacterData[] = [];

    const updatedParty = party.map((char) => {
      if (char.alive) {
        const newExp = char.exp + totalExpGained;

        if (newExp >= char.nextLevelExp) {
          levelingUpChars.push({ ...char, exp: newExp });
        }

        return {
          ...char,
          exp: newExp,
        };
      }
      return char;
    });

    return {
      nextIndex: 0,
      status: GameStatus.Exploring,
      logSuffix: ` All enemies defeated! Party gained ${totalExpGained} exp!`,
      updatedParty,
      levelingUpChars,
    };
  }

  return {
    nextIndex: currentNextIndex,
    status: GameStatus.Combat,
    logSuffix: "",
    updatedParty: party,
    levelingUpChars: [],
  };
};

export type AttackFinalizeState = Pick<
  GameState,
  "activityLog" | "roomInstances" | "room" | "lastDefeatedCounter" | "quests"
>;

export const finalizeAttackState = (
  state: AttackFinalizeState,
  updatedEnemies: Enemy[],
  newStatus: GameStatus,
  nextIndex: number,
  combatOrder: (CharacterData | Enemy)[],
  logMessage: string,
  hitEnemyId: string,
  lastHitCounter: number,
  isDefeated: boolean = false,
  defeatedCount: number = 0,
  quests: Quest[],
) => {
  const currentRoomInstance = state.roomInstances.get(state.room.id) || state.room;

  const updatedRoom = {
    ...currentRoomInstance,
    enemies: updatedEnemies,
  };

  const originalTemplateId = [...state.roomInstances.entries()].find(
    ([templateId, instance]) => instance === currentRoomInstance || templateId === state.room.id,
  )?.[0];

  const newRoomInstances = new Map(state.roomInstances);
  if (originalTemplateId !== undefined) {
    newRoomInstances.set(originalTemplateId, updatedRoom);
  }
  const lastDefeatedEnemyId = isDefeated ? hitEnemyId : null;

  const updatedQuests = quests.map((quest) => {
    if (quest.type.type === "defeat" && quest.type.enemy.id.toString() === lastDefeatedEnemyId) {
      return {
        ...quest,
        status: "completed",
      };
    }
    return quest;
  });

  return {
    room: updatedRoom,
    roomInstances: newRoomInstances,
    gameStatus: newStatus,
    activityLog: [...state.activityLog, logMessage],
    activeFighterIndex: nextIndex,
    combatOrder: combatOrder,
    lastHitEnemyId: hitEnemyId,
    lastHitCounter: lastHitCounter,
    lastDefeatedEnemyId: isDefeated ? hitEnemyId : null,
    lastDefeatedCounter: isDefeated ? defeatedCount : state.lastDefeatedCounter,
    quests: updatedQuests,
  };
};

export function getWeaponDamage(attacker: CharacterData | Enemy): number {
  if ("equipment" in attacker && attacker.equipment.weapon?.action) {
    return rollDamageDice(attacker.equipment.weapon.action.damage);
  }
  return 0;
}

export function isEnemy(f: CharacterData | Enemy | undefined): f is Enemy {
  return !!f && "health" in f && "id" in f;
}

export function safeNextIndex(currentIndex: number, length: number): number {
  if (!length || length <= 0) return 0;
  return (currentIndex + 1) % length;
}

export type EnemyTurnState = Pick<
  GameState,
  "gameStatus" | "isCurrentFighterEnemy" | "performEnemyTurn" | "isLevelingUp"
>;

export function scheduleEnemyTurn(getState: () => EnemyTurnState, delay = 500) {
  setTimeout(() => {
    const { gameStatus, isCurrentFighterEnemy, performEnemyTurn, isLevelingUp } = getState();
    if (gameStatus === GameStatus.Combat && isCurrentFighterEnemy() && !isLevelingUp) {
      performEnemyTurn();
    }
  }, delay);
}

export function calcDamage(
  defense: number,
  strength: number,
  dex: number,
  weaponDamage: number = 0,
): number {
  const hitChance = dex + Math.floor(Math.random() * 20) + 1;
  if (hitChance >= defense) {
    const baseDamage = strength + Math.floor(Math.random() * 6) + 1;
    const totalDamage = baseDamage + weaponDamage;
    return Math.max(1, totalDamage - defense);
  }
  return 0;
}

export function getDefaultEnemyMove(): EnemyMove {
  return {
    name: "Basic Attack",
    description: "A standard attack",
    cooldown: 0,
    weight: 10,
    effect: { type: "damage", target: "single" },
  };
}

export function getEnemyMaxHealth(enemy: Enemy): number {
  return enemy.maxHealth ?? enemy.health;
}

export function pickEnemyMove(enemy: Enemy, cooldowns?: Map<string, number>): EnemyMove {
  const rawMoves = enemy.moves;
  const allMoves = Array.isArray(rawMoves) ? rawMoves : [];
  if (allMoves.length === 0) {
    return getDefaultEnemyMove();
  }

  const currentPhase = enemy.phase ?? 1;

  const available = allMoves.filter((m) => {
    const onCooldown = cooldowns ? (cooldowns.get(m.name) ?? 0) > 0 : false;
    const wrongPhase = m.phase !== undefined && m.phase !== currentPhase;
    return !onCooldown && !wrongPhase;
  });

  if (available.length === 0) {
    return getDefaultEnemyMove();
  }

  const totalWeight = available.reduce((sum, m) => sum + m.weight, 0);
  if (totalWeight <= 0) {
    return available[0];
  }

  let roll = Math.random() * totalWeight;
  for (const move of available) {
    roll -= move.weight;
    if (roll <= 0) {
      return move;
    }
  }

  return available[available.length - 1];
}

export function checkBossPhaseChange(enemy: Enemy): {
  phaseChanged: boolean;
  newPhase: number;
  oldPhase: number;
} {
  if (!enemy.phaseThresholds || enemy.phaseThresholds.length === 0) {
    return { phaseChanged: false, newPhase: 1, oldPhase: 1 };
  }

  const currentPhase = enemy.phase ?? 1;
  const hpPercent = (enemy.health / getEnemyMaxHealth(enemy)) * 100;

  let newPhase = currentPhase;
  for (let i = 0; i < enemy.phaseThresholds.length; i++) {
    if (hpPercent <= enemy.phaseThresholds[i]) {
      const thresholdPhase = i + 2;
      if (thresholdPhase > newPhase) {
        newPhase = thresholdPhase;
      }
    }
  }

  return {
    phaseChanged: newPhase !== currentPhase,
    newPhase,
    oldPhase: currentPhase,
  };
}

export function getEffectiveBuffAmount(
  activeBuffs: Map<string, ActiveBuff[]>,
  fighterName: string,
  stat: string,
): number {
  const buffs = activeBuffs.get(fighterName);
  if (!buffs) return 0;
  return buffs.filter((b) => b.stat === stat).reduce((sum, b) => sum + b.amount, 0);
}

export function addBuff(
  activeBuffs: Map<string, ActiveBuff[]>,
  targetName: string,
  buff: ActiveBuff,
): Map<string, ActiveBuff[]> {
  const updated = new Map(activeBuffs);
  const existing = updated.get(targetName) ?? [];
  updated.set(targetName, [...existing, buff]);
  return updated;
}

export function tickBuffs(activeBuffs: Map<string, ActiveBuff[]>): Map<string, ActiveBuff[]> {
  const updated = new Map<string, ActiveBuff[]>();
  for (const [name, buffs] of activeBuffs) {
    const remaining = buffs
      .map((b) => ({ ...b, remainingTurns: b.remainingTurns - 1 }))
      .filter((b) => b.remainingTurns > 0);
    if (remaining.length > 0) {
      updated.set(name, remaining);
    }
  }
  return updated;
}

/** Tick buffs/debuffs for one fighter when their turn begins. */
export function tickBuffsFor(
  activeBuffs: Map<string, ActiveBuff[]>,
  fighterName: string,
): Map<string, ActiveBuff[]> {
  const buffs = activeBuffs.get(fighterName);
  if (!buffs) return activeBuffs;

  const remaining = buffs
    .map((buff) => ({ ...buff, remainingTurns: buff.remainingTurns - 1 }))
    .filter((buff) => buff.remainingTurns > 0);

  const updated = new Map(activeBuffs);
  if (remaining.length > 0) updated.set(fighterName, remaining);
  else updated.delete(fighterName);
  return updated;
}

/** Tick a character's ability cooldowns at the start of their turn. */
export function tickAbilityCooldowns(
  cooldowns: Map<string, Map<string, number>>,
  characterName: string,
): Map<string, Map<string, number>> {
  const characterCooldowns = cooldowns.get(characterName);
  if (!characterCooldowns) return cooldowns;

  const ticked = new Map<string, number>();
  for (const [abilityId, remaining] of characterCooldowns) {
    if (remaining > 1) ticked.set(abilityId, remaining - 1);
  }

  const updated = new Map(cooldowns);
  if (ticked.size > 0) updated.set(characterName, ticked);
  else updated.delete(characterName);
  return updated;
}

/** Start a new cooldown for an ability after it has been used. */
export function startAbilityCooldown(
  cooldowns: Map<string, Map<string, number>>,
  characterName: string,
  abilityId: string,
  duration: number,
): Map<string, Map<string, number>> {
  if (duration <= 0) return cooldowns;

  const updated = new Map(cooldowns);
  const characterCooldowns = new Map(updated.get(characterName) ?? []);
  characterCooldowns.set(abilityId, duration);
  updated.set(characterName, characterCooldowns);
  return updated;
}

export function tickCooldowns(
  cooldowns: Map<number, Map<string, number>>,
  enemyId: number,
): Map<number, Map<string, number>> {
  const updated = new Map(cooldowns);
  const enemyCds = updated.get(enemyId);
  if (!enemyCds) return updated;

  const ticked = new Map<string, number>();
  for (const [moveName, cd] of enemyCds) {
    if (cd > 0) {
      ticked.set(moveName, cd - 1);
    }
  }
  updated.set(enemyId, ticked);
  return updated;
}

export function setCooldown(
  cooldowns: Map<number, Map<string, number>>,
  enemyId: number,
  moveName: string,
  cooldown: number,
): Map<number, Map<string, number>> {
  if (cooldown <= 0) return cooldowns;
  const updated = new Map(cooldowns);
  const enemyCds = new Map(updated.get(enemyId) ?? []);
  enemyCds.set(moveName, cooldown);
  updated.set(enemyId, enemyCds);
  return updated;
}

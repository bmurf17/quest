import type { CharacterData } from "@/types/Character";
import type { Enemy } from "@/types/Enemy";
import type { ActiveBuff } from "@/types/EnemyMove";
import { GameStatus } from "@/types/GameStatus";
import { startRoom } from "@/data/fixtures/rooms";
import type { ActiveAbilityNode } from "@/types/Ability";
import {
  handleCombatCompletion,
  isEnemy,
  scheduleEnemyTurn,
  startAbilityCooldown,
  tickAbilityCooldowns,
  tickBuffsFor,
} from "@/state/utils/CombatUtils";
import { resolveAttack } from "@/state/utils/AttackUtils";
import { resolveEnemyTurn } from "@/state/utils/EnemyTurnUtils";
import { handleAbility } from "@/state/utils/AbilityUtils";
import { ActivityLogBuilder } from "@/state/utils/ActivityLogUtils";
import { getAbilityCooldown, getLearnedActiveAbilities } from "@/lib/abilities";
import { getAbilityTree } from "@/data/abilityTrees";
import type { GameState, GameSlice } from "./types";

export type CombatSlice = Pick<
  GameState,
  | "combatOrder"
  | "activeFighterIndex"
  | "enemyCooldowns"
  | "abilityCooldowns"
  | "activeBuffs"
  | "accumulatedExp"
  | "attack"
  | "enterCombat"
  | "normalizeCombatOrder"
  | "isCurrentFighterEnemy"
  | "performEnemyTurn"
  | "beginTurn"
  | "useAbility"
  | "lastHitEnemyId"
  | "lastHitCounter"
  | "lastDefeatedEnemyId"
  | "lastDefeatedCounter"
  | "isTargeting"
  | "setTargeting"
  | "targetingAbility"
  | "setTargetingAbility"
>;

export const createCombatSlice: GameSlice<CombatSlice> = (set, get) => ({
  combatOrder: [],
  activeFighterIndex: 0,
  enemyCooldowns: new Map<number, Map<string, number>>(),
  abilityCooldowns: new Map<string, Map<string, number>>(),
  activeBuffs: new Map<string, ActiveBuff[]>(),
  accumulatedExp: 0,
  lastHitEnemyId: null,
  lastHitCounter: 0,
  lastDefeatedEnemyId: null,
  lastDefeatedCounter: 0,
  isTargeting: false,
  targetingAbility: null,

  setTargeting: (targeting: boolean) => set({ isTargeting: targeting }),

  setTargetingAbility: (ability: ActiveAbilityNode | null) => set({ targetingAbility: ability }),

  isCurrentFighterEnemy: () => {
    const state = get();
    const currentFighter = state.combatOrder[state.activeFighterIndex];
    return isEnemy(currentFighter);
  },

  /**
   * Called when a fighter becomes active. Ticks only that fighter's buffs and
   * ability cooldowns so durations are measured in turns rather than in enemy
   * actions.
   */
  beginTurn: () =>
    set((state) => {
      const fighter = state.combatOrder[state.activeFighterIndex];
      if (!fighter) return state;

      const activeBuffs = tickBuffsFor(state.activeBuffs, fighter.name);
      const abilityCooldowns = tickAbilityCooldowns(state.abilityCooldowns, fighter.name);

      if (activeBuffs === state.activeBuffs && abilityCooldowns === state.abilityCooldowns) {
        return state;
      }

      return { activeBuffs, abilityCooldowns };
    }),

  performEnemyTurn: () => {
    get().beginTurn();
    const result = resolveEnemyTurn(get());
    if (result.kind !== "resolved") return;
    set(result.updates);
    scheduleEnemyTurn(get);
  },

  attack: (enemy: Enemy) => {
    get().beginTurn();
    set((state) => resolveAttack(state, enemy));
    scheduleEnemyTurn(get);
  },

  enterCombat: () =>
    set((state) => {
      const room = state.room !== null && state.room !== undefined ? state.room : startRoom;

      return {
        combatOrder: [...state.party, ...room.enemies],
        enemyCooldowns: new Map<number, Map<string, number>>(),
        abilityCooldowns: new Map<string, Map<string, number>>(),
        activeBuffs: new Map<string, ActiveBuff[]>(),
      };
    }),

  normalizeCombatOrder: () =>
    set((state) => {
      if (state.gameStatus !== GameStatus.Combat) return state;

      const order = state.combatOrder;
      const partyNames = new Set(
        order.filter((fighter) => !isEnemy(fighter)).map((fighter) => fighter.name),
      );
      const enemyIds = new Set(
        order.filter((fighter): fighter is Enemy => isEnemy(fighter)).map((enemy) => enemy.id),
      );

      const nextOrder = [...order];
      let changed = false;

      for (const member of state.party) {
        if (member.alive && member.hp > 0 && !partyNames.has(member.name)) {
          nextOrder.push(member);
          changed = true;
        }
      }

      const room = state.roomInstances.get(state.room.id) ?? state.room;
      for (const enemy of room.enemies) {
        if (!enemyIds.has(enemy.id)) {
          nextOrder.push(enemy);
          changed = true;
        }
      }

      return changed ? { combatOrder: nextOrder } : state;
    }),

  useAbility: (abilityId: string, target?: Enemy | CharacterData) => {
    get().beginTurn();
    set((state) => {
      const currentCaster = state.combatOrder[state.activeFighterIndex];
      if (!currentCaster || isEnemy(currentCaster)) return state;

      const tree = getAbilityTree(currentCaster.class);
      const ability = getLearnedActiveAbilities(currentCaster, tree).find(
        (candidate) => candidate.id === abilityId,
      );

      if (!ability) {
        return {
          activityLog: [...state.activityLog, `${currentCaster.name} has not learned that ability.`],
        };
      }

      if (currentCaster.mp < ability.manaCost) {
        return {
          activityLog: [...state.activityLog, `Not enough mana to use ${ability.name}!`],
        };
      }

      const cooldown = getAbilityCooldown(
        state.abilityCooldowns,
        currentCaster.name,
        ability.id,
      );
      if (cooldown > 0) {
        return {
          activityLog: [
            ...state.activityLog,
            `${ability.name} is on cooldown for ${cooldown} more turn${cooldown === 1 ? "" : "s"}.`,
          ],
        };
      }

      if (ability.target === "single_enemy" && (!target || !isEnemy(target))) {
        return { activityLog: [...state.activityLog, `${ability.name} needs an enemy target.`] };
      }
      if (ability.target === "single_ally" && (!target || isEnemy(target))) {
        return { activityLog: [...state.activityLog, `${ability.name} needs an ally target.`] };
      }

      const logBuilder = new ActivityLogBuilder().add(
        `${currentCaster.name} uses ${ability.name}!`,
      );

      const updatedParty = state.party.map((member) =>
        member.name === currentCaster.name
          ? { ...member, mp: Math.max(0, member.mp - ability.manaCost) }
          : member,
      );
      const updatedCombatOrder = state.combatOrder.map((fighter) =>
        !isEnemy(fighter) && fighter.name === currentCaster.name
          ? { ...fighter, mp: Math.max(0, fighter.mp - ability.manaCost) }
          : fighter,
      );

      const result = handleAbility(
        ability,
        currentCaster,
        target,
        { ...state, party: updatedParty, combatOrder: updatedCombatOrder },
        logBuilder,
      );

      let abilityCooldowns = startAbilityCooldown(
        state.abilityCooldowns,
        currentCaster.name,
        ability.id,
        ability.cooldown,
      );

      const currentRoomInstance = state.roomInstances.get(state.room.id) || state.room;
      const updatedRoom = { ...currentRoomInstance, enemies: result.updatedEnemies };
      const newRoomInstances = new Map(state.roomInstances);
      newRoomInstances.set(state.room.id, updatedRoom);

      if (result.earlyCompletion) {
        const completion = result.earlyCompletion.completion;

        setTimeout(() => {
          const { gameStatus, isCurrentFighterEnemy, performEnemyTurn } = get();
          if (gameStatus === GameStatus.Combat && isCurrentFighterEnemy()) {
            performEnemyTurn();
          }
        }, 500);

        return {
          party: completion.updatedParty,
          activityLog: [...state.activityLog, ...logBuilder.build()],
          combatOrder: result.combatOrder,
          activeFighterIndex: completion.nextIndex,
          gameStatus: completion.status,
          room: updatedRoom,
          roomInstances: newRoomInstances,
          accumulatedExp: completion.status === GameStatus.Exploring ? 0 : result.newAccumulatedExp,
          goldPieces: state.goldPieces + result.goldGained,
          inventory: [...state.inventory, ...result.itemsGained],
          activeBuffs: result.activeBuffs,
          abilityCooldowns,
          isTargeting: false,
          targetingAbility: null,
          levelingUpChars: completion.levelingUpChars || [],
          isLevelingUp: (completion.levelingUpChars || []).length > 0,
          currentLevelingCharIndex: (completion.levelingUpChars || []).length > 0 ? 0 : -1,
        };
      }

      if (result.updatedEnemies.length === 0 && state.gameStatus === GameStatus.Combat) {
        const completion = handleCombatCompletion(
          result.updatedEnemies,
          result.nextIndex,
          result.updatedParty,
          result.newAccumulatedExp,
        );
        abilityCooldowns = startAbilityCooldown(
          state.abilityCooldowns,
          currentCaster.name,
          ability.id,
          ability.cooldown,
        );

        return {
          party: completion.updatedParty,
          activityLog: [...state.activityLog, ...logBuilder.build()],
          combatOrder: result.combatOrder,
          activeFighterIndex: completion.nextIndex,
          gameStatus: completion.status,
          room: updatedRoom,
          roomInstances: newRoomInstances,
          accumulatedExp: completion.status === GameStatus.Exploring ? 0 : result.newAccumulatedExp,
          goldPieces: state.goldPieces + result.goldGained,
          inventory: [...state.inventory, ...result.itemsGained],
          activeBuffs: result.activeBuffs,
          abilityCooldowns,
          isTargeting: false,
          targetingAbility: null,
        };
      }

      setTimeout(() => {
        const { gameStatus, isCurrentFighterEnemy, performEnemyTurn } = get();
        if (gameStatus === GameStatus.Combat && isCurrentFighterEnemy()) {
          performEnemyTurn();
        }
      }, 500);

      return {
        party: result.updatedParty,
        activityLog: [...state.activityLog, ...logBuilder.build()],
        combatOrder: result.combatOrder,
        activeFighterIndex: result.nextIndex,
        room: updatedRoom,
        roomInstances: newRoomInstances,
        accumulatedExp: result.newAccumulatedExp,
        goldPieces: state.goldPieces + result.goldGained,
        inventory: [...state.inventory, ...result.itemsGained],
        activeBuffs: result.activeBuffs,
        abilityCooldowns,
        isTargeting: false,
        targetingAbility: null,
      };
    });
  },
});

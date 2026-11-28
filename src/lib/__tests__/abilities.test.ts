import { describe, expect, it } from "vitest";
import { tempWarrior } from "@/data/fixtures/characters";
import { getAbilityTree } from "@/data/abilityTrees";
import {
  canLearnAbility,
  getAbilityById,
  getPassiveBonuses,
  learnAbility,
} from "@/lib/abilities";
import {
  startAbilityCooldown,
  tickAbilityCooldowns,
} from "@/state/utils/CombatUtils";

const warriorTree = getAbilityTree("Warrior")!;

function node(id: string) {
  const found = getAbilityById(warriorTree, id);
  if (!found) throw new Error(`Missing ability ${id}`);
  return found;
}

describe("ability learning", () => {
  it("gates abilities by level, points, and prerequisites", () => {
    const warrior = { ...tempWarrior, level: 1, abilityPoints: 2 };

    expect(canLearnAbility(warrior, node("war_cry"), warriorTree)).toEqual({
      ok: false,
      reason: "level",
    });

    const secondLevel = { ...warrior, level: 2 };
    expect(canLearnAbility(secondLevel, node("war_cry"), warriorTree).ok).toBe(true);

    const higherLevel = { ...warrior, level: 3 };
    expect(canLearnAbility(higherLevel, node("war_cry"), warriorTree).ok).toBe(true);

    const broke = { ...higherLevel, abilityPoints: 1 };
    expect(canLearnAbility(broke, node("war_cry"), warriorTree)).toEqual({
      ok: false,
      reason: "points",
    });

    const noPrereq = {
      ...higherLevel,
      learnedAbilities: [],
    };
    const check = canLearnAbility(noPrereq, node("war_cry"), warriorTree);
    expect(check.ok).toBe(false);
    if (!check.ok) expect(check.reason).toBe("prerequisite");
  });

  it("marks unimplemented abilities as coming soon", () => {
    const warrior = { ...tempWarrior, level: 10, abilityPoints: 10 };
    expect(canLearnAbility(warrior, node("shield_bash"), warriorTree)).toEqual({
      ok: false,
      reason: "coming_soon",
    });
  });

  it("spends points and records the learned ability", () => {
    const warrior = { ...tempWarrior, level: 3, abilityPoints: 2 };
    const updated = learnAbility(warrior, node("war_cry"), warriorTree);

    expect(updated).not.toBeNull();
    expect(updated?.abilityPoints).toBe(0);
    expect(updated?.learnedAbilities).toContain("war_cry");
  });

  it("applies passive bonuses from learned abilities", () => {
    const warrior = {
      ...tempWarrior,
      learnedAbilities: [...tempWarrior.learnedAbilities, "battle_fury"],
    };
    expect(getPassiveBonuses(warrior, warriorTree).damageFlat).toBe(2);
  });
});

describe("ability cooldowns", () => {
  it("starts, ticks, and clears cooldowns per character", () => {
    let cooldowns = new Map<string, Map<string, number>>();
    cooldowns = startAbilityCooldown(cooldowns, "Warrior", "war_cry", 2);
    expect(cooldowns.get("Warrior")?.get("war_cry")).toBe(2);

    cooldowns = tickAbilityCooldowns(cooldowns, "Warrior");
    expect(cooldowns.get("Warrior")?.get("war_cry")).toBe(1);

    cooldowns = tickAbilityCooldowns(cooldowns, "Warrior");
    expect(cooldowns.get("Warrior")).toBeUndefined();
  });
});

import type { CharacterData } from "@/types/Character";
import { formatDamageDice } from "@/lib/dice";
import { getAbilityTree } from "@/data/abilityTrees";
import { getAbilityCooldown, getLearnedActiveAbilities } from "@/lib/abilities";
import { useGameStore } from "@/state/GameState";
import { AbilitySlot } from "./AbilitySlot";
import { SectionLabel } from "./SectionLabel";
import { useCombatActions } from "./useCombatActions";
import type { CSSProperties } from "react";

export function CombatActions({ fighter }: { fighter: CharacterData }) {
  const { handleAttackClick, handleAbilityClick } = useCombatActions();
  const abilityCooldowns = useGameStore((state) => state.abilityCooldowns);

  const tree = getAbilityTree(fighter.class);
  const abilities = getLearnedActiveAbilities(fighter, tree);

  // Basic weapon attacks are always available: they cost no mana, have no
  // cooldown, and are never replaced by the ability bar.
  const weapon = fighter.equipment?.weapon;
  const weaponAction = weapon?.action;

  return (
    <div>
      {weapon && weaponAction && (
        <>
          <SectionLabel>Weapon</SectionLabel>
          <div style={combatActionsStyle}>
            <AbilitySlot
              img={weapon.img}
              alt={weapon.name}
              title={`${weapon.name} — Basic attack. Hit: ${weaponAction.hitDC} · Dmg: ${formatDamageDice(weaponAction.damage)}`}
              onClick={handleAttackClick}
            />
          </div>
        </>
      )}

      {abilities.length > 0 && (
        <>
          <SectionLabel>Abilities</SectionLabel>
          <div style={combatActionsStyle2}>
            {abilities.map((ability) => {
              const remainingCooldown = getAbilityCooldown(
                abilityCooldowns,
                fighter.name,
                ability.id,
              );
              const notEnoughMana = fighter.mp < ability.manaCost;
              const disabled = notEnoughMana || remainingCooldown > 0;
              const badge = remainingCooldown > 0 ? remainingCooldown : ability.manaCost;
              const badgeColor =
                remainingCooldown > 0 ? "#374151" : notEnoughMana ? "#374151" : "#4F46E5";

              return (
                <AbilitySlot
                  key={ability.id}
                  img={ability.image}
                  alt={ability.name}
                  badge={badge}
                  badgeColor={badgeColor}
                  disabled={disabled}
                  title={`${ability.name} (${ability.manaCost} MP${
                    ability.cooldown > 0 ? `, ${ability.cooldown} turn cooldown` : ""
                  }) — ${ability.description}`}
                  onClick={() => handleAbilityClick(ability)}
                />
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

// Static style objects hoisted out of the render path.
const combatActionsStyle: CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(4, 1fr)",
  gap: 6,
  marginBottom: 4,
  marginLeft: 4,
};
const combatActionsStyle2: CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(4, 1fr)",
  gap: 6,
  marginLeft: 4,
};

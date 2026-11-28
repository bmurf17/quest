import { useGameStore } from "@/state/GameState";
import type { CharacterData } from "@/types/Character";
import type { ActiveAbilityNode } from "@/types/Ability";

export function useCombatActions() {
  const attack = useGameStore((state) => state.attack);
  const triggerAbility = useGameStore((state) => state.useAbility);
  const setTargeting = useGameStore((state) => state.setTargeting);
  const setTargetingAbility = useGameStore((state) => state.setTargetingAbility);
  const combatOrder = useGameStore((state) => state.combatOrder);
  const index = useGameStore((state) => state.activeFighterIndex);
  const room = useGameStore((state) => state.room);
  const party = useGameStore((state) => state.party);

  const handleAttackClick = () => {
    if (room.enemies.length === 1) {
      attack(room.enemies[0]);
    } else {
      setTargeting(true);
      setTargetingAbility(null);
    }
  };

  const handleAbilityClick = (ability: ActiveAbilityNode) => {
    const currentCaster = combatOrder[index] as CharacterData;
    if (!currentCaster || currentCaster.mp < ability.manaCost) return;

    if (ability.target === "single_enemy") {
      if (room.enemies.length === 1) {
        triggerAbility(ability.id, room.enemies[0]);
      } else {
        setTargeting(true);
        setTargetingAbility(ability);
      }
      return;
    }

    if (ability.target === "single_ally") {
      const livingAllies = party.filter((member) => member.alive && member.hp > 0);
      if (livingAllies.length === 1) {
        triggerAbility(ability.id, livingAllies[0]);
      } else {
        setTargeting(true);
        setTargetingAbility(ability);
      }
      return;
    }

    triggerAbility(ability.id);
  };

  return { handleAttackClick, handleAbilityClick };
}

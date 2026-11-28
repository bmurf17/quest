import { oppositeDirection } from "@/lib/directions";
import { resolveStartRoom } from "@/lib/roomLayout";
import type { Room, Section } from "@/types/Room";

/**
 * Structural warnings shown on Realm Map nodes. This is intentionally pure so
 * the same rules can be unit tested and reused by other admin surfaces.
 */

export type RoomWarningKind = "duplicate-name" | "isolated" | "one-way" | "missing-start";

export interface RoomWarning {
  kind: RoomWarningKind;
  message: string;
}

/** Count room names case-insensitively so "Cave" and "cave " collide. */
function nameCounts(rooms: Room[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const room of rooms) {
    const key = room.name.trim().toLowerCase();
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

/**
 * Sections without a configured (and valid) start room fall back to their
 * lowest-id room at runtime. Flag that fallback room so the implicit choice is
 * visible on the map instead of silently looking intentional.
 */
function roomsWithImplicitStart(rooms: Room[], sections: Section[]): Set<number> {
  const implicit = new Set<number>();
  const knownSectionIds = new Set(sections.map((section) => section.id));

  for (const section of sections) {
    const members = rooms.filter((room) => room.sectionId === section.id);
    if (members.length === 0) continue;

    const configuredIsValid =
      section.startRoomId != null && members.some((room) => room.id === section.startRoomId);
    if (!configuredIsValid) {
      const fallback = resolveStartRoom(members, section);
      if (fallback) implicit.add(fallback.id);
    }
  }

  // Rooms outside any known section share the "Unassigned" layout; its start
  // is also implicit.
  const unassigned = rooms.filter((room) => !knownSectionIds.has(room.sectionId));
  if (unassigned.length > 0) {
    const fallback = resolveStartRoom(unassigned, null);
    if (fallback) implicit.add(fallback.id);
  }

  return implicit;
}

/** Build a map of room id -> structural warnings for the Realm Map nodes. */
export function computeRoomWarnings(
  rooms: Room[],
  sections: Section[],
): Map<number, RoomWarning[]> {
  const counts = nameCounts(rooms);
  const implicitStarts = roomsWithImplicitStart(rooms, sections);
  const warningsByRoom = new Map<number, RoomWarning[]>();

  for (const room of rooms) {
    const warnings: RoomWarning[] = [];

    if ((counts.get(room.name.trim().toLowerCase()) ?? 0) > 1) {
      warnings.push({
        kind: "duplicate-name",
        message: "Another room shares this name.",
      });
    }

    if (room.neighboringRooms.length === 0) {
      warnings.push({
        kind: "isolated",
        message: "This room has no exits.",
      });
    }

    for (const [direction, neighbor] of room.neighboringRooms) {
      const returnDirection = oppositeDirection(direction);
      const hasReturn = neighbor.neighboringRooms.some(
        ([backDirection, backRoom]) =>
          backRoom.id === room.id && backDirection === returnDirection,
      );
      if (!hasReturn) {
        warnings.push({
          kind: "one-way",
          message: `The doorway to "${neighbor.name}" is one-way.`,
        });
      }
    }

    if (implicitStarts.has(room.id)) {
      warnings.push({
        kind: "missing-start",
        message: "This section has no explicit start room; the lowest-id room is used.",
      });
    }

    if (warnings.length > 0) warningsByRoom.set(room.id, warnings);
  }

  return warningsByRoom;
}

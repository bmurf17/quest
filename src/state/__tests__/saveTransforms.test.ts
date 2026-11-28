import { describe, expect, it } from "vitest";
import type { Room } from "@/types/Room";
import { Directions } from "@/types/Directions";
import {
  denormalizeNeighbors,
  hydrateRoomInstances,
  normalizeNeighbors,
  reconcileRoomInstances,
  type SerializedRoom,
} from "@/state/saveTransforms";
import { SaveDataError } from "@/state/saveSchema";
import type { Enemy } from "@/types/Enemy";

function enemy(id: number, name: string): Enemy {
  return {
    id,
    name,
    health: 5,
    strength: 1,
    dex: 1,
    defense: 0,
    img: "",
    expGain: 1,
  };
}

function room(id: number, name: string): Room {
  return {
    id,
    name,
    sectionId: 0,
    enemies: [],
    neighboringRooms: [],
    interaction: null,
  };
}

describe("save room transforms", () => {
  it("serializes neighbors as IDs and preserves the room shape", () => {
    const north = room(2, "North Room");
    const start = room(1, "Start Room");
    start.neighboringRooms = [[Directions.North, north]];

    const serialized = normalizeNeighbors(start);
    expect(serialized.neighboringRooms).toEqual([[Directions.North, 2]]);
    expect(serialized.id).toBe(1);
    expect(serialized.name).toBe("Start Room");
  });

  it("round-trips neighbors back to the canonical room objects", () => {
    const north = room(2, "North Room");
    const start = room(1, "Start Room");
    start.neighboringRooms = [[Directions.North, north]];
    const serialized = normalizeNeighbors(start);

    const lookup = new Map([
      [start.id, start],
      [north.id, north],
    ]);
    const restored = denormalizeNeighbors(serialized, lookup);

    expect(restored.neighboringRooms).toHaveLength(1);
    expect(restored.neighboringRooms[0][0]).toBe(Directions.North);
    expect(restored.neighboringRooms[0][1]).toBe(north);
  });

  it("throws instead of inventing an Unknown stub for missing rooms", () => {
    const serialized: SerializedRoom = {
      ...room(1, "Start Room"),
      neighboringRooms: [[Directions.North, 999]],
    };

    expect(() => denormalizeNeighbors(serialized, new Map([[1, room(1, "Start Room")]]))).toThrow(
      SaveDataError,
    );
    expect(() => denormalizeNeighbors(serialized, new Map([[1, room(1, "Start Room")]]))).toThrow(
      /missing neighboring room 999/,
    );
  });

  it("hydrates forward neighbor references in two passes", () => {
    const start = room(1, "Start Room");
    const north = room(2, "North Room");
    start.neighboringRooms = [[Directions.North, north]];
    north.neighboringRooms = [[Directions.South, start]];

    // Save order puts the room that references a later room first.
    const serialized: [number, SerializedRoom][] = [
      [1, normalizeNeighbors(start)],
      [2, normalizeNeighbors(north)],
    ];

    const instances = hydrateRoomInstances(serialized, new Map());

    const restoredStart = instances.get(1)!;
    const restoredNorth = instances.get(2)!;
    expect(restoredStart.neighboringRooms[0][1]).toBe(restoredNorth);
    expect(restoredNorth.neighboringRooms[0][1]).toBe(restoredStart);
  });

  it("raises a SaveDataError when a hydrated neighbor is missing", () => {
    const serialized: [number, SerializedRoom][] = [
      [
        1,
        {
          ...room(1, "Start Room"),
          neighboringRooms: [[Directions.North, 999]],
        },
      ],
    ];

    expect(() => hydrateRoomInstances(serialized, new Map())).toThrow(SaveDataError);
  });
});

describe("reconcileRoomInstances", () => {
  it("adds rooms that exist in the current templates but not in the save", () => {
    const start = room(1, "Start Room");
    const added = room(2, "Added Room");
    start.neighboringRooms = [[Directions.North, added]];
    added.neighboringRooms = [[Directions.South, start]];

    // The save predates room 2 and has no doorway.
    const serialized: [number, SerializedRoom][] = [
      [1, normalizeNeighbors(room(1, "Start Room"))],
    ];

    const instances = reconcileRoomInstances(serialized, [start, added]);

    expect(instances.size).toBe(2);
    const restoredStart = instances.get(1)!;
    expect(restoredStart.neighboringRooms[0][1]).toBe(instances.get(2));
  });

  it("prefers template structure while keeping saved enemies and interactions", () => {
    const savedEnemies = [enemy(7, "Goblin")];
    const serialized: [number, SerializedRoom][] = [
      [
        1,
        {
          ...normalizeNeighbors(room(1, "Old Name")),
          enemies: savedEnemies,
        },
      ],
    ];

    const template = room(1, "New Name");
    template.sectionId = 4;

    const instances = reconcileRoomInstances(serialized, [template]);
    const restored = instances.get(1)!;

    expect(restored.name).toBe("New Name");
    expect(restored.sectionId).toBe(4);
    expect(restored.enemies).toEqual(savedEnemies);
    expect(restored.interaction).toBeNull();
  });

  it("keeps saved rooms that are no longer in the templates", () => {
    const serialized: [number, SerializedRoom][] = [
      [9, normalizeNeighbors(room(9, "Archived Room"))],
    ];

    const instances = reconcileRoomInstances(serialized, []);

    expect(instances.get(9)?.name).toBe("Archived Room");
  });

  it("drops doorways that point at rooms missing everywhere", () => {
    const template = room(1, "Start Room");
    const staleNeighbor = room(99, "Gone");
    template.neighboringRooms = [[Directions.North, staleNeighbor]];

    const instances = reconcileRoomInstances([], [template]);

    expect(instances.get(1)?.neighboringRooms).toEqual([]);
  });
});

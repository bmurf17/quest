import { describe, expect, it } from "vitest";
import { Directions } from "@/types/Directions";
import { computeRoomWarnings } from "@/lib/roomDiagnostics";
import type { Room } from "@/types/Room";

function makeRoom(id: number, name: string, sectionId = 1, overrides: Partial<Room> = {}): Room {
  return {
    id,
    name,
    sectionId,
    enemies: [],
    neighboringRooms: [],
    interaction: null,
    ...overrides,
  };
}

function link(a: Room, direction: Directions, b: Room) {
  const opposite =
    direction === Directions.North
      ? Directions.South
      : direction === Directions.South
        ? Directions.North
        : direction === Directions.East
          ? Directions.West
          : Directions.East;
  a.neighboringRooms.push([direction, b]);
  b.neighboringRooms.push([opposite, a]);
}

const kinds = (warnings: ReturnType<typeof computeRoomWarnings>, roomId: number) =>
  (warnings.get(roomId) ?? []).map((warning) => warning.kind);

describe("computeRoomWarnings", () => {
  it("flags duplicate names case-insensitively", () => {
    const rooms = [makeRoom(1, "Cave"), makeRoom(2, "cave ")];
    const warnings = computeRoomWarnings(rooms, [{ id: 1, name: "One", startRoomId: 1 }]);

    expect(kinds(warnings, 1)).toContain("duplicate-name");
    expect(kinds(warnings, 2)).toContain("duplicate-name");
  });

  it("flags isolated rooms", () => {
    const rooms = [makeRoom(1, "Lonely")];
    const warnings = computeRoomWarnings(rooms, [{ id: 1, name: "One", startRoomId: 1 }]);

    expect(kinds(warnings, 1)).toContain("isolated");
  });

  it("flags one-way exits without flagging the healthy side", () => {
    const a = makeRoom(1, "A");
    const b = makeRoom(2, "B");
    a.neighboringRooms.push([Directions.North, b]);
    b.neighboringRooms.push([Directions.South, a], [Directions.North, makeRoom(3, "C")]);

    const warnings = computeRoomWarnings([a, b], [{ id: 1, name: "One", startRoomId: 1 }]);

    // A -> B is mirrored, so only B's doorway to C is one-way.
    expect(kinds(warnings, 1)).not.toContain("one-way");
    expect(kinds(warnings, 2)).toContain("one-way");
  });

  it("does not flag a section with an explicit start room", () => {
    const rooms = [makeRoom(1, "A"), makeRoom(2, "B")];
    link(rooms[0], Directions.North, rooms[1]);

    const warnings = computeRoomWarnings(rooms, [{ id: 1, name: "One", startRoomId: 2 }]);

    expect(kinds(warnings, 1)).not.toContain("missing-start");
    expect(kinds(warnings, 2)).not.toContain("missing-start");
  });

  it("flags the implicit fallback room when no start room is configured", () => {
    const rooms = [makeRoom(3, "C", 0), makeRoom(1, "A", 1), makeRoom(2, "B")];
    link(rooms[1], Directions.North, rooms[2]);

    const warnings = computeRoomWarnings(rooms, [{ id: 1, name: "One", startRoomId: null }]);

    expect(kinds(warnings, 1)).toContain("missing-start");
    expect(kinds(warnings, 2)).not.toContain("missing-start");
    expect(kinds(warnings, 3)).toContain("missing-start");
  });

  it("treats a start room from another section as missing", () => {
    const rooms = [makeRoom(1, "A", 1), makeRoom(2, "B", 1)];

    const warnings = computeRoomWarnings(rooms, [{ id: 1, name: "One", startRoomId: 99 }]);

    expect(kinds(warnings, 1)).toContain("missing-start");
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";

interface RecordedCall {
  table: string;
  values: Record<string, unknown>;
  filters: [string, unknown][];
}

const mockState = vi.hoisted(() => ({
  calls: [] as RecordedCall[],
  error: null as { message: string } | null,
}));

vi.mock("@/lib/supabase", () => {
  const from = (table: string) => {
    const record: RecordedCall = { table, values: {}, filters: [] };
    const builder = {
      update(values: Record<string, unknown>) {
        record.values = values;
        mockState.calls.push(record);
        return builder;
      },
      eq(column: string, value: unknown) {
        record.filters.push([column, value]);
        return Promise.resolve({ error: mockState.error });
      },
      in(column: string, values: unknown[]) {
        record.filters.push([column, values]);
        return Promise.resolve({ error: mockState.error });
      },
    };
    return builder;
  };

  return { supabase: { from }, default: {} };
});

import {
  clearRoomPositions,
  setSectionStartRoom,
  updateRoomPosition,
} from "@/queries/AdminQueries";

beforeEach(() => {
  mockState.calls.length = 0;
  mockState.error = null;
});

describe("updateRoomPosition", () => {
  it("writes the drag override to the room row", async () => {
    await updateRoomPosition(7, 2.5, -3);

    expect(mockState.calls).toEqual([
      {
        table: "rooms",
        values: { map_x: 2.5, map_y: -3 },
        filters: [["id", 7]],
      },
    ]);
  });

  it("throws the Supabase error", async () => {
    mockState.error = { message: "permission denied" };

    await expect(updateRoomPosition(7, 1, 1)).rejects.toEqual({ message: "permission denied" });
  });
});

describe("clearRoomPositions", () => {
  it("clears overrides for every supplied room", async () => {
    await clearRoomPositions([1, 2, 3]);

    expect(mockState.calls).toEqual([
      {
        table: "rooms",
        values: { map_x: null, map_y: null },
        filters: [["id", [1, 2, 3]]],
      },
    ]);
  });

  it("does nothing for an empty list", async () => {
    await clearRoomPositions([]);

    expect(mockState.calls).toHaveLength(0);
  });
});

describe("setSectionStartRoom", () => {
  it("writes the start room on the section", async () => {
    await setSectionStartRoom(4, 12);

    expect(mockState.calls).toEqual([
      {
        table: "sections",
        values: { start_room_id: 12 },
        filters: [["id", 4]],
      },
    ]);
  });

  it("supports clearing the configured start room", async () => {
    await setSectionStartRoom(4, null);

    expect(mockState.calls[0].values).toEqual({ start_room_id: null });
  });

  it("throws the Supabase error", async () => {
    mockState.error = { message: "section missing" };

    await expect(setSectionStartRoom(4, 12)).rejects.toEqual({ message: "section missing" });
  });
});

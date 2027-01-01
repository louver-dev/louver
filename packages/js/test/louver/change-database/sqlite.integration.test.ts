import { describe, expect, it } from "vite-plus/test";

import { editor } from "#test/setup/memory.ts";
import { createSqliteApp } from "#test/setup/sqlite.ts";

describe("changes of several servers at the same time in a SQLite file", () => {
  it("all arrive, also the ones that were too late at first", async () => {
    const { connect, refused } = createSqliteApp();
    const servers = Array.from({ length: 5 }, () => connect().as(editor));

    const addAtOnce = async (words: readonly string[]) => {
      await Promise.all(
        servers.flatMap(({ changeSegment }, index) =>
          words.map(async (word) => {
            await changeSegment("testers", (segment) => ({
              ...segment,
              description: `${segment.description}${word}${index} `,
            }));
          })
        )
      );
    };

    await addAtOnce(["a", "b", "c"]);

    const refusedAtFirst = refused();

    await addAtOnce(["d", "e", "f"]);

    const { segments, version } = await connect().as(editor).read();

    expect(
      segments["testers"]?.description.trim().split(" ").toSorted().join(" ")
    ).toBe(
      "a0 a1 a2 a3 a4 b0 b1 b2 b3 b4 c0 c1 c2 c3 c4 d0 d1 d2 d3 d4 e0 e1 e2 e3 e4 f0 f1 f2 f3 f4"
    );

    expect(version).toBe(30);

    expect(refusedAtFirst).toBeGreaterThanOrEqual(4);

    expect(refused()).toBeGreaterThanOrEqual(refusedAtFirst + 4);
  });
});

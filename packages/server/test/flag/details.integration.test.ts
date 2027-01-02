import { assert } from "@effect/vitest";
import { InvalidConfig, InvalidFlag } from "@louver/contracts/invalid-input";
import { Database } from "@louver/db/database";
import { Flags } from "@louver/server/flags";
import { eq } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as Schema from "effect/Schema";

import { onSqlite } from "#test/setup/databases.ts";
import {
  Services,
  checkout,
  createShop,
  editFlag,
  named,
  serving,
} from "#test/setup/shop.ts";

const many = (count: number) =>
  Arr.makeBy(count, (index) => ({ id: `plan-${index}`, value: index }));

const issuesOf = Fn.flow(
  Schema.encodeUnknownEffect(InvalidFlag),
  Effect.map(({ issues }) => issues)
);

const over = (most: number) => [
  {
    message: `This flag can have at most ${most} variants`,
    path: ["variants"],
  },
];

onSqlite(Services, (it) => {
  it.effect("a text that a database cannot store is refused", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;
      const { flag, inProduction, projectId } = yield* createShop;
      const ref = { flagId: flag.id, projectId };
      const variants = Arr.append(flag.variants, { id: "text", value: "a\0b" });
      const targets = [{ keys: ["a\uD83D"], kind: "user", variant: "on" }];

      const invalidFlag = yield* Effect.flip(editFlag(ref, { variants }));

      const invalidConfig = yield* flags
        .saveConfig({
          ...inProduction,
          config: { ...serving("on"), targets },
          expectedRevision: 0,
        })
        .pipe(Effect.flip);

      assert.deepStrictEqual(
        [invalidFlag, invalidConfig],
        [
          new InvalidFlag({
            issues: [
              {
                message:
                  "NUL characters and broken Unicode are not allowed in a value",
                path: ["variants", flag.variants.length, "value"],
              },
            ],
          }),
          new InvalidConfig({
            issues: [
              {
                message: "NUL characters and broken Unicode are not allowed",
                path: ["targets", 0, "keys", 0],
              },
            ],
          }),
        ]
      );
    })
  );

  it.effect("a flag can have 50 variants, and not one more", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;
      const { flag, projectId } = yield* createShop;
      const { variants: first } = flag;
      const ref = { flagId: flag.id, projectId };
      const full = Arr.appendAll(first, many(50 - first.length));
      const tooMany = Arr.appendAll(first, many(51 - first.length));
      const search = { ...checkout, ...named("search"), projectId };

      const { variants } = yield* editFlag(ref, { variants: full });

      const update = yield* editFlag(ref, { variants: tooMany }).pipe(
        Effect.flip,
        Effect.flatMap(issuesOf)
      );

      const create = yield* flags
        .create({ ...search, variants: tooMany })
        .pipe(Effect.flip, Effect.flatMap(issuesOf));

      assert.strictEqual(variants.length, 50);

      assert.deepStrictEqual([update, create], [over(50), over(50)]);
    })
  );

  it.effect("a flag that already has more can change, and get no more", () =>
    Effect.gen(function* () {
      const db = yield* Database;
      const { flag, projectId } = yield* createShop;
      const ref = { flagId: flag.id, projectId };
      const old = Arr.appendAll(flag.variants, many(57));

      yield* db
        .update(db.tables.flags)
        .set({ variants: old })
        .where(eq(db.tables.flags.id, flag.id));

      const less = Arr.appendAll(flag.variants, many(52));
      const more = Arr.append(old, { id: "more", value: 1 });
      const other = Arr.append(Arr.dropRight(old, 1), { id: "x", value: 1 });

      const changed = yield* editFlag(ref, { tags: ["shop"], variants: other });

      const error = yield* editFlag(ref, { variants: more }).pipe(
        Effect.flip,
        Effect.flatMap(issuesOf)
      );

      const fewer = yield* editFlag(ref, { variants: less });

      const again = yield* editFlag(ref, { variants: old }).pipe(
        Effect.flip,
        Effect.flatMap(issuesOf)
      );

      assert.deepStrictEqual(changed.variants, other);

      assert.deepStrictEqual([error, again], [over(60), over(55)]);

      assert.strictEqual(fewer.variants.length, 55);
    })
  );
});

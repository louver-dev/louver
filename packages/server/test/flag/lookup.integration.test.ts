import { assert } from "@effect/vitest";
import { Access } from "@louver/server/access";
import { FlagLookup } from "@louver/server/flag-lookup";
import { Flags } from "@louver/server/flags";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Predicate from "effect/Predicate";
import * as Struct from "effect/Struct";

import { onEachDatabase, onSqlite } from "#test/setup/databases.ts";
import {
  Services,
  checkout,
  createShop,
  named,
  outcomeOf,
  serving,
} from "#test/setup/shop.ts";

const foundFlag = Effect.fnUntraced(function* (
  question: Parameters<FlagLookup["Service"]["byKey"]>[0]
) {
  const { byKey } = yield* FlagLookup;

  const answer = yield* byKey(question);

  return yield* Predicate.isTagged(answer, "Flag")
    ? Effect.succeed(answer)
    : Effect.die("There is no new state of the flag");
});

const WithFlag = FlagLookup.layer.pipe(Layer.provideMerge(Services));

onEachDatabase(WithFlag, (it) => {
  it.effect("finds and counts a flag until somebody deletes it", () =>
    Effect.gen(function* () {
      const flags = yield* Flags;
      const { byKey, count } = yield* FlagLookup;
      const { flag, inProduction, projectId } = yield* createShop;
      const question = { key: flag.key, projectId };
      const all = yield* flags.overview(projectId);
      const first = yield* foundFlag(question);

      assert.deepStrictEqual([first.flag], all);

      yield* flags.create({ ...checkout, ...named("search"), projectId });

      const same = yield* byKey({ ...question, known: first.digest });

      assert.strictEqual(same._tag, "Same");

      assert.notStrictEqual(same.version, first.version);

      yield* flags.saveConfig({
        ...inProduction,
        config: serving("on"),
        expectedRevision: 0,
      });

      const saved = yield* foundFlag({ ...question, known: first.digest });

      assert.deepStrictEqual(
        Arr.map(
          Arr.filter(
            saved.flag.environments,
            ({ environmentId }) => environmentId === inProduction.environmentId
          ),
          Struct.pick(["on", "revision"])
        ),
        [{ on: true, revision: 1 }]
      );

      yield* flags.delete({ flagId: flag.id, projectId });

      const last = yield* byKey({ ...question, known: saved.digest });

      const left = yield* count({ projectId });

      assert.deepStrictEqual([last._tag, left.total], ["NoFlag", 1]);
    })
  );
});

onSqlite(WithFlag, (it) => {
  it.effect("nobody learns of a flag without access to the project", () =>
    Effect.gen(function* () {
      const { byKey, count } = yield* FlagLookup;
      const { flag, projectId } = yield* createShop;
      const question = { key: flag.key, projectId };
      const { digest } = yield* foundFlag(question);

      const refused = yield* Effect.all(
        [
          outcomeOf(byKey(question)),
          outcomeOf(byKey({ ...question, known: digest })),
          outcomeOf(count({ projectId })),
        ],
        { concurrency: 1 }
      ).pipe(
        Effect.provideService(Access, { roles: Effect.succeed(new Map()) })
      );

      assert.deepStrictEqual(
        refused,
        Arr.replicate("ProjectNotFound", refused.length)
      );
    })
  );
});

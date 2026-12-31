import { assert } from "@effect/vitest";
import { Actor } from "@louver/server/actor";
import { UserNames } from "@louver/server/audit";
import { Flags } from "@louver/server/flags";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Predicate from "effect/Predicate";
import * as Rec from "effect/Record";
import * as Ref from "effect/Ref";
import * as Struct from "effect/Struct";

import { FlagLookup } from "#server/flag/lookup.ts";
import { withoutRole } from "#test/flag/without-role.ts";
import { onEachDatabase, onSqlite } from "#test/setup/databases.ts";
import {
  Services,
  checkout,
  createShop,
  named,
  outcomeOf,
  serveFirst,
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

      yield* serveFirst(inProduction, "on");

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
  it.effect("only a new name of somebody in the flag is a new state", () =>
    Effect.gen(function* () {
      const shop = yield* createShop;
      const { flag, projectId } = shop;

      yield* Effect.forEach(
        [shop.inProduction, shop.inStaging],
        (place) => serveFirst(place, "on"),
        { concurrency: 1 }
      ).pipe(Effect.provideService(Actor, "ann"));

      const names = yield* Ref.make({ ann: "Ann", bob: "Bob" });

      const WithNames = FlagLookup.layer.pipe(
        Layer.provide(
          Layer.succeed(UserNames, () =>
            names.pipe(
              Ref.get,
              Effect.map((all) => new Map(Rec.toEntries(all)))
            )
          )
        )
      );

      yield* Effect.gen(function* () {
        const { byKey } = yield* FlagLookup;
        const question = { key: flag.key, projectId };
        const { digest: known, people } = yield* foundFlag(question);

        yield* Ref.set(names, { ann: "Ann", bob: "Robert" });

        const same = yield* byKey({ ...question, known });

        yield* Ref.set(names, { ann: "Anna", bob: "Robert" });

        const renamed = yield* foundFlag({ ...question, known });

        assert.deepStrictEqual(
          [people, same._tag, renamed.people],
          [[{ id: "ann", name: "Ann" }], "Same", [{ id: "ann", name: "Anna" }]]
        );
      }).pipe(Effect.provide(WithNames, { local: true }));
    })
  );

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
      ).pipe(withoutRole);

      assert.deepStrictEqual(
        refused,
        Arr.replicate("ProjectNotFound", refused.length)
      );
    })
  );
});

import { assert } from "@effect/vitest";
import { Environments } from "@louver/server/environments";
import { FlagLists } from "@louver/server/flag-lists";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";

import { onEachDatabase } from "#test/setup/databases.ts";
import { Services, createShop, named } from "#test/setup/shop.ts";

const environmentsOn = Effect.fnUntraced(function* (
  question: Parameters<FlagLists["Service"]["page"]>[0]
) {
  const { page } = yield* FlagLists;

  const answer = yield* page(question);

  return Predicate.isTagged(answer, "Page")
    ? answer.environmentIds.pipe(Option.getOrThrow, Arr.fromIterable)
    : [];
});

onEachDatabase(FlagLists.layer.pipe(Layer.provideMerge(Services)), (it) => {
  it.effect("a page says which environments the project has now", () =>
    Effect.gen(function* () {
      const environments = yield* Environments;
      const { inProduction, inStaging, projectId } = yield* createShop;

      const question = {
        projectId,
        environmentId: inProduction.environmentId,
        group: "auto",
        language: "en",
        maintainer: [],
        query: "",
        rows: 50,
        sort: ["", "auto"],
        state: [],
        tag: [],
      } as const;

      const atFirst = yield* environmentsOn(question);

      const canary = yield* environments.create({
        ...named("canary"),
        projectId,
      });

      const afterCreate = yield* environmentsOn(question);

      yield* environments.delete({
        environmentId: inStaging.environmentId,
        projectId,
      });

      const afterDelete = yield* environmentsOn(question);

      const { environmentId: productionId } = inProduction;
      const { environmentId: stagingId } = inStaging;

      assert.sameMembers(atFirst, [productionId, stagingId]);

      assert.sameMembers(afterCreate, [productionId, stagingId, canary.id]);

      assert.sameMembers(afterDelete, [productionId, canary.id]);
    })
  );
});

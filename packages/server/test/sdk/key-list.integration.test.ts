import { assert } from "@effect/vitest";
import { SameSchema } from "@louver/contracts/list/answer";
import { SdkKeys } from "@louver/server/sdk-keys";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { SdkKeyList } from "#server/sdk/key-list.ts";
import { onSqlite } from "#test/setup/databases.ts";
import { Services, createShop, named, outcomeOf } from "#test/setup/shop.ts";

const { name } = named("backend");
const { name: nameInStaging } = named("website");
const everything = { query: "", rows: 50 };

const createKeys = Effect.gen(function* () {
  const { create } = yield* SdkKeys;
  const { inProduction, inStaging, projectId } = yield* createShop;
  const production = { environmentId: inProduction.environmentId, projectId };
  const staging = { environmentId: inStaging.environmentId, projectId };

  return {
    production,
    client: yield* create({ ...production, kind: "client", name }),
    inStaging: yield* create({
      ...staging,
      kind: "server",
      name: nameInStaging,
    }),
    server: yield* create({ ...production, kind: "server", name }),
  };
});

onSqlite(SdkKeyList.layer.pipe(Layer.provideMerge(Services)), (it) => {
  it.effect(
    "a page has only keys of its environment, and counts no other",
    () =>
      Effect.gen(function* () {
        const list = yield* SdkKeyList;
        const { client, inStaging, production, server } = yield* createKeys;

        const all = yield* list.page({ ...production, ...everything });

        assert.deepInclude(all, {
          count: 2,
          rows: [client.key, server.key],
          total: 2,
        });

        const query = inStaging.key.name;
        const searched = yield* list.page({ ...production, query, rows: 50 });

        assert.deepInclude(searched, { count: 0, rows: [], total: 2 });
      })
  );

  it.effect("an environment of another project is like one that is gone", () =>
    Effect.gen(function* () {
      const list = yield* SdkKeyList;
      const { production } = yield* createKeys;
      const { projectId } = yield* createShop;

      const outcome = yield* outcomeOf(
        list.page({ ...production, ...everything, projectId })
      );

      assert.strictEqual(outcome, "EnvironmentNotFound");
    })
  );

  it.effect("does not send a page again that is still right", () =>
    Effect.gen(function* () {
      const list = yield* SdkKeyList;
      const { delete: remove } = yield* SdkKeys;
      const { client, production, server } = yield* createKeys;
      const question = { ...production, ...everything };
      const first = yield* list.page(question);
      const known = "digest" in first ? first.digest : "";

      const same = yield* list.page({ ...question, known });

      assert.deepStrictEqual(same, SameSchema.make({}));

      yield* remove({ ...production, sdkKeyId: client.key.id });

      const rest = yield* list.page({ ...question, known });

      assert.deepInclude(rest, { count: 1, rows: [server.key], total: 1 });
    })
  );
});

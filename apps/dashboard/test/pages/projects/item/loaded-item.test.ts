import { describe, expect, it } from "@effect/vitest";
import { NoFlagSchema } from "@louver/contracts/flag/by-key";
import { EntityKeySchema } from "@louver/contracts/key";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";

import { unasked } from "#dashboard/api/known-items.ts";
import { loadedItem } from "#dashboard/pages/projects/item/loaded-item.ts";
import { GetFlag } from "#dashboard/projects/queries/flags/get-flag.ts";

const page = loadedItem({
  alsoStale: [],
  itemOf: () => Option.none(),
  keyOf: () => EntityKeySchema.make("flag-1"),
  query: GetFlag,
});

describe("the question about one thing", () => {
  it.each([
    {
      answer: "a new one that nobody has asked for",
      version: unasked,
      waiting: false,
    },
    { answer: "a missing one that loads again", version: "3", waiting: true },
  ])("still loads for $answer", ({ version, waiting }) => {
    const { itemStatus } = page.read({
      model: page.init,
      queries: {
        environments: AsyncResult.initial(),
        item: AsyncResult.success(NoFlagSchema.make({ version }), {
          waiting,
        }),
        now: AsyncResult.initial(),
        people: AsyncResult.initial(),
        version: AsyncResult.initial(),
      },
    });

    expect(itemStatus).toBe("loading");
  });
});

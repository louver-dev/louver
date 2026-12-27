import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { nameAfter } from "../../setup/component-stories.ts";

const names = { saved: Schema.String, start: Schema.String };

describe("the field for a name", () => {
  it.effect.prop(
    "shows the new saved name while nobody typed",
    names,
    ({ saved, start }) =>
      Effect.sync(() => {
        assert.strictEqual(nameAfter({ start, saved: [saved] }), saved);
      })
  );

  it.effect.prop(
    "keeps every text that a person typed",
    { ...names, typed: Schema.String },
    ({ saved, start, typed }) =>
      Effect.sync(() => {
        assert.strictEqual(nameAfter({ start, typed, saved: [saved] }), typed);
      })
  );

  it.effect.prop(
    "keeps the old name that a person typed again",
    names,
    ({ saved, start }) =>
      Effect.sync(() => {
        assert.strictEqual(
          nameAfter({ start, saved: [saved], typed: start }),
          start
        );
      })
  );

  it.effect.prop(
    "follows the next name after the typed one is saved",
    { ...names, typed: Schema.String },
    ({ saved, start, typed }) =>
      Effect.sync(() => {
        assert.strictEqual(
          nameAfter({ start, typed, saved: [typed, saved] }),
          saved
        );
      })
  );
});

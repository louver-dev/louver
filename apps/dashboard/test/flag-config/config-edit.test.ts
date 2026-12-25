import { describe, expect, it } from "@effect/vitest";
import { FlagConfigSchema } from "@louver/contracts/ruleset/flag";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { editConfig } from "../../src/flag-config/config-edit.ts";
import { editable, finish } from "../../src/flag-config/editable-config.ts";
import { AnyEditSchema, anyConfig, editAll } from "../setup/flag-config.ts";

const isValid = Schema.is(FlagConfigSchema);

describe(editConfig, () => {
  it.effect.prop(
    "leads to a configuration that the server accepts, whatever the person does",
    { config: anyConfig, edits: Schema.Array(AnyEditSchema) },
    ({ config, edits }) =>
      Effect.sync(() => {
        const next = editAll(config, edits);

        expect(isValid(finish(next, config))).toBe(true);
      })
  );

  it.effect.prop(
    "leaves the configuration as it is without an edit",
    { config: anyConfig },
    ({ config }) =>
      Effect.sync(() => {
        expect(finish(editable(config), config)).toStrictEqual(config);
      })
  );
});

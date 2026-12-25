import { FlagConfigSchema } from "@louver/contracts/ruleset/flag";
import { ServeSchema } from "@louver/contracts/ruleset/serve";
import type { FlagConfig } from "@louver/core/ruleset/flag";
import * as Arr from "effect/Array";
import * as Equal from "effect/Equal";
import * as Fn from "effect/Function";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import {
  EditableConditionSchema,
  editCondition,
  finishCondition,
  gapOf,
} from "./editable-condition.ts";
import { withoutEmptyShares } from "./shares.ts";

/** The configuration of a flag while a person changes it. Its rules can be unfinished. */
export const EditableConfigSchema = Schema.Struct({
  ...FlagConfigSchema.fields,
  rules: Schema.Array(
    Schema.Struct({
      conditions: Schema.Array(EditableConditionSchema),
      id: Schema.String,
      serve: ServeSchema,
    })
  ),
});

export type EditableConfig = typeof EditableConfigSchema.Type;

type EditableRule = EditableConfig["rules"][number];

/** Opens a saved configuration for changes. */
export const editable = (config: FlagConfig) =>
  ({
    ...config,
    rules: Arr.map(config.rules, ({ conditions, id, serve }) => ({
      conditions: Arr.map(conditions, (condition) => editCondition(condition)),
      id,
      serve,
    })),
  }) satisfies EditableConfig;

/** The unfinished rules, with their place in the list from 1 and what the first unfinished condition needs. */
export const unfinishedRules = ({ rules }: EditableConfig) =>
  Arr.flatMap(rules, ({ conditions, id }, index) =>
    Fn.pipe(
      Arr.flatMap(conditions, (condition) => Option.toArray(gapOf(condition))),
      Arr.head,
      Option.map((gap) => ({ gap, id, place: index + 1 })),
      Option.toArray
    )
  );

/**
 * The configuration to save. An unfinished rule is not in it, so ask `unfinishedRules` first.
 *
 * What the person did not touch stays as it is in `base`. Everywhere else, a variant with 0 %
 * leaves the distribution, and one with 100 % is served without a distribution.
 */
export const finish = (config: EditableConfig, base: FlagConfig) => {
  const knownServes = [
    base.fallthrough,
    ...Arr.map(base.rules, ({ serve }) => serve),
  ];

  const knownConditions = Arr.flatMap(base.rules, ({ conditions }) =>
    Arr.map(conditions, (saved) => ({ edited: editCondition(saved), saved }))
  );

  const finishServe = (serve: EditableRule["serve"]) =>
    Arr.some(knownServes, Equal.equals(serve))
      ? serve
      : withoutEmptyShares(serve);

  const finishConditions = (conditions: EditableRule["conditions"]) =>
    Option.all(
      Arr.map(conditions, (condition) =>
        Arr.findFirst(knownConditions, ({ edited }) =>
          Equal.equals(edited, condition)
        ).pipe(
          Option.map(({ saved }) => saved),
          Option.orElse(() => finishCondition(condition))
        )
      )
    );

  return {
    ...config,
    fallthrough: finishServe(config.fallthrough),
    rules: Arr.flatMap(config.rules, ({ conditions, id, serve }) =>
      finishConditions(conditions).pipe(
        Option.map((finished) => ({
          id,
          conditions: finished,
          serve: finishServe(serve),
        })),
        Option.toArray
      )
    ),
  } satisfies FlagConfig;
};

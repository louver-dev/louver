import { FlagConfigSchema } from "@louver/contracts/ruleset/flag";
import type { FlagConfig } from "@louver/core/ruleset/flag";
import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import {
  EditableConditionSchema,
  editCondition,
  finishCondition,
  gapOf,
} from "./condition.ts";
import {
  EditableServeSchema,
  editServe,
  finishServe,
  gapOfServe,
} from "./serve.ts";

/** The configuration of a flag while a person changes it. It holds what they typed, so a part of it can be unfinished. */
export const EditableConfigSchema = Schema.Struct({
  ...FlagConfigSchema.fields,
  fallthrough: EditableServeSchema,
  rules: Schema.Array(
    Schema.Struct({
      conditions: Schema.Array(EditableConditionSchema),
      id: Schema.String,
      serve: EditableServeSchema,
    })
  ),
});

export type EditableConfig = typeof EditableConfigSchema.Type;

type EditableRule = EditableConfig["rules"][number];

/** Leaves out the exceptions for nobody, which the API accepts and which decide nothing. */
export const withoutNobody = (config: FlagConfig) => {
  const targets = Arr.filter(config.targets, ({ keys }) =>
    Arr.isReadonlyArrayNonEmpty(keys)
  );

  return targets.length === config.targets.length
    ? config
    : { ...config, targets };
};

/** Opens a saved configuration for changes, without the exceptions for nobody. */
export const editable = (config: FlagConfig) =>
  ({
    ...withoutNobody(config),
    fallthrough: editServe(config.fallthrough),
    rules: Arr.map(config.rules, ({ conditions, id, serve }) => ({
      id,
      conditions: Arr.map(conditions, (condition) => editCondition(condition)),
      serve: editServe(serve),
    })),
  }) satisfies EditableConfig;

/**
 * What nobody can save yet: the rules with an unfinished part, with their place in the list from 1,
 * and what the first such part needs. Without a `rule` it is what everybody else gets.
 */
export const unfinishedIn = ({ fallthrough, rules }: EditableConfig) => [
  ...Arr.flatMap(rules, ({ conditions, id, serve }, index) =>
    Fn.pipe(
      Arr.map(conditions, (condition) => gapOf(condition)),
      Option.firstSomeOf,
      Option.orElse(() => Option.map(gapOfServe(serve), ({ gap }) => gap)),
      Option.map((gap) => ({
        gap,
        rule: Option.some({ id, place: index + 1 }),
      })),
      Option.toArray
    )
  ),
  ...gapOfServe(fallthrough).pipe(
    Option.map(({ gap }) => ({
      gap,
      rule: Option.none<{ readonly id: string; readonly place: number }>(),
    })),
    Option.toArray
  ),
];

const finishRule = ({ conditions, id, serve }: EditableRule) =>
  Option.all({
    conditions: Option.all(
      Arr.map(conditions, (condition) => finishCondition(condition))
    ),
    id: Option.some(id),
    serve: finishServe(serve),
  });

/**
 * The configuration to save. An unfinished part is as it was in `base`, and an unfinished new rule
 * is not in it, so ask `unfinishedIn` first.
 */
export const finish = (config: EditableConfig, base: FlagConfig) =>
  ({
    ...config,
    fallthrough: Option.getOrElse(
      finishServe(config.fallthrough),
      () => base.fallthrough
    ),
    rules: Arr.flatMap(config.rules, (rule) =>
      finishRule(rule).pipe(
        Option.orElse(() =>
          Arr.findFirst(base.rules, ({ id }) => id === rule.id)
        ),
        Option.toArray
      )
    ),
  }) satisfies FlagConfig;

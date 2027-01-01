import { FlagConfigSchema } from "@louver/contracts/ruleset/flag";
import type { FlagConfig } from "@louver/core/ruleset/flag";
import type { Serve } from "@louver/core/ruleset/serve";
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
  isSameServe,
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

const keepSame = (serve: Serve, before: Serve) =>
  isSameServe(serve, before) ? before : serve;

const finishRule = ({ conditions, id, serve }: EditableRule) =>
  Option.all({
    conditions: Option.all(
      Arr.map(conditions, (condition) => finishCondition(condition))
    ),
    id: Option.some(id),
    serve: finishServe(serve),
  });

/**
 * The configuration to save. What serves the same as in `base` is as it was there. An unfinished part
 * is also as it was in `base`, and an unfinished new rule is not in it, so ask `unfinishedIn` first.
 */
export const finish = (config: EditableConfig, base: FlagConfig) =>
  ({
    ...config,
    fallthrough: Option.match(finishServe(config.fallthrough), {
      onNone: () => base.fallthrough,
      onSome: (serve) => keepSame(serve, base.fallthrough),
    }),
    rules: Arr.flatMap(config.rules, (rule) => {
      const before = Arr.findFirst(base.rules, ({ id }) => id === rule.id);

      return finishRule(rule).pipe(
        Option.map((finished) =>
          Option.match(before, {
            onNone: () => finished,
            onSome: ({ serve }) => ({
              ...finished,
              serve: keepSame(finished.serve, serve),
            }),
          })
        ),
        Option.orElse(() => before),
        Option.toArray
      );
    }),
  }) satisfies FlagConfig;

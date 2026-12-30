import { CurrentConfigSchema } from "@louver/contracts/flag/config";
import * as Fn from "effect/Function";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import {
  EditableConfigSchema,
  editable,
  finish,
  unfinishedIn,
} from "#dashboard/flag-config/editable/config.ts";

import { changesBetween } from "./config-changes.ts";

export const DraftSchema = Schema.Struct({
  base: CurrentConfigSchema,
  config: EditableConfigSchema,
  field: Schema.Option(Schema.String),
  firstVariant: Schema.Option(Schema.String),
  past: Schema.Array(EditableConfigSchema),
});

/**
 * What a person changed in one environment of a flag and did not save yet. `base` is the revision
 * that the person saw, `past` is what "undo" goes back to, and `field` is where the person types.
 * The exceptions with the `firstVariant` always come before all others.
 */
export type Draft = typeof DraftSchema.Type;

/** A draft without a change. */
export const draftOf = (base: typeof CurrentConfigSchema.Type) =>
  ({
    base,
    config: editable(base.config),
    field: Option.none(),
    firstVariant: Option.none(),
    past: [],
  }) satisfies Draft;

/** What a draft changes in the revision that it is based on, and what in it is not finished. */
export const changesIn = Fn.memoize(({ base, config }: Draft) => {
  const finished = finish(config, base.config);
  const unfinished = unfinishedIn(config);
  const changes = changesBetween(base.config, finished);

  return {
    changes,
    finished,
    unfinished,
    isChanged: changes.length + unfinished.length > 0,
  };
});

/** Whether `current` is newer than the revision that the draft is based on. */
export const isOutdated = (
  draft: Draft,
  current: typeof CurrentConfigSchema.Type
) => draft.base.revision < current.revision;

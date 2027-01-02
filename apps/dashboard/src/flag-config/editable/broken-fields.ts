import * as Arr from "effect/Array";
import * as Match from "effect/Match";
import * as Option from "effect/Option";

import { everybodyRow, ruleRow } from "#dashboard/flag-config/rows.ts";

import { gapOf } from "./condition.ts";
import type { EditableConfig } from "./config.ts";
import { gapOfServe } from "./serve.ts";
import type { EditableServe } from "./serve.ts";

type ConditionGap = Option.Option.Value<ReturnType<typeof gapOf>>;

/** A field of a condition. */
export type ConditionPart = "attribute" | "kind" | "segment" | "value";

/** The name of a field in a condition, unique in the editor. */
export const conditionField = (
  { index, rule }: { readonly index: number; readonly rule: string },
  part: ConditionPart
) => `${ruleRow(rule)}/${index}/${part}`;

/** The names of the fields for a distribution: the kind that divides it, and the share of each variant. */
export const serveFields = (row: string) => ({
  kind: `${row}/kind`,
  shareOf: (variant: string) => `${row}/share/${variant}`,
});

/** The field that a condition needs next. */
export const partOfGap = Match.type<ConditionGap>().pipe(
  Match.withReturnType<ConditionPart>(),
  Match.whenOr("attribute", "kind", "segment", (part) => part),
  Match.orElse(() => "value")
);

const brokenInServe = (row: string, serve: EditableServe) =>
  gapOfServe(serve).pipe(
    Option.map((found) =>
      found.gap === "kind"
        ? serveFields(row).kind
        : serveFields(row).shareOf(found.variant)
    ),
    Option.toArray
  );

/** The fields with a mistake in a row of the editor, by their names and from top to bottom. */
export const brokenFields = (
  { fallthrough, rules }: EditableConfig,
  row: string
) => {
  if (row === everybodyRow) {
    return brokenInServe(row, fallthrough);
  }

  return Arr.flatMap(rules, ({ conditions, id, serve }) =>
    ruleRow(id) === row
      ? [
          ...Arr.flatMap(conditions, (condition, index) =>
            gapOf(condition).pipe(
              Option.toArray,
              Arr.map((gap) =>
                conditionField({ index, rule: id }, partOfGap(gap))
              )
            )
          ),
          ...brokenInServe(row, serve),
        ]
      : []
  );
};

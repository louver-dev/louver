import type { FlagConfig } from "@louver/core/ruleset/flag";
import * as Arr from "effect/Array";

/** What has a row of its own, before the one for everybody else. */
export interface ListedRows {
  readonly rules: readonly { readonly id: string }[];
  readonly targets: FlagConfig["targets"];
}

/** The name of the row for everybody that no rule fits. */
export const everybodyRow = "everybody";

/** The name of the row of a rule. */
export const ruleRow = (id: string) => `rule ${id}`;

/** The names of the rows with exceptions, one for each list in `targets`. Two lists can have the same kind and the same variant. */
export const targetRows = (targets: FlagConfig["targets"]) =>
  Arr.map(targets, ({ kind, variant }, index) => {
    const earlier = Arr.filter(
      Arr.take(targets, index),
      (other) => other.kind === kind && other.variant === variant
    );

    return `target ${kind} ${variant} ${earlier.length}`;
  });

/** The names of all rows in the order of the page. */
export const rowsOf = ({ rules, targets }: ListedRows) => [
  ...targetRows(targets),
  ...Arr.map(rules, ({ id }) => ruleRow(id)),
  everybodyRow,
];

/** Whether everybody is in the last row, because there are no rules and no exceptions. */
export const hasOnlyFallthrough = ({ rules, targets }: ListedRows) =>
  Arr.isReadonlyArrayEmpty(rules) && Arr.isReadonlyArrayEmpty(targets);

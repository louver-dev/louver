import type { KnownAttributeSchema } from "@louver/contracts/sdk/known-attributes";
import * as Arr from "effect/Array";

import { readText } from "#dashboard/domain/written-values.ts";
import type { AttributeCondition } from "#dashboard/flag-config/editable/condition.ts";

/** What the apps of a project say about an attribute. */
export type KnownAttribute = typeof KnownAttributeSchema.Type;

/** An attribute and the kind that has it, such as the `plan` of a `user`. In a condition, the attribute is as a person writes it. */
export type AttributeRef = Pick<KnownAttribute, "attribute" | "kind">;

/** The name of an attribute in a sentence. Only the attributes of a user have no kind before it. */
export const attributeName = ({ attribute, kind }: AttributeRef) =>
  kind === "user" ? attribute : `${kind}.${attribute}`;

/** What apps say about the attribute that a condition names. */
export const knownFor = (
  known: readonly KnownAttribute[],
  { attribute, kind }: AttributeRef
) => {
  const name = readText(attribute);

  return Arr.findFirst(
    known,
    (one) => one.kind === kind && one.attribute === name
  );
};

const takesTexts = ({ types, values }: KnownAttribute) =>
  Arr.contains(types, "text") || Arr.isReadonlyArrayNonEmpty(values);

const textOperators = ["contains", "startsWith", "endsWith"] as const;

const numberOperators = [
  "greaterThanOrEqual",
  "greaterThan",
  "lessThanOrEqual",
  "lessThan",
] as const;

/** Whether an operator can fit an attribute: some are only for texts, and some only for numbers. */
export const takesOperator = (
  known: KnownAttribute,
  operator: AttributeCondition["operator"]
) => {
  if (Arr.contains(textOperators, operator)) {
    return takesTexts(known);
  }

  return (
    !Arr.contains(numberOperators, operator) ||
    Arr.contains(known.types, "number")
  );
};

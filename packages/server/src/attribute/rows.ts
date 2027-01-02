import type {
  AttributeDescriptionSchema,
  DescribedContextsSchema,
} from "@louver/contracts/sdk/contexts";
import * as Arr from "effect/Array";
import * as Predicate from "effect/Predicate";
import * as Record from "effect/Record";

/** The most rows that the apps of a project can have together, and the same for what people enter. */
export const mostRows = 2000;

/** How many rows one statement can write. */
export const rowsAtOnce = 16;

const typesIn = (description: typeof AttributeDescriptionSchema.Type) =>
  Predicate.isString(description)
    ? { type: description, values: [""] }
    : { type: "value" as const, values: Arr.dedupe(description) };

/** The rows for a description: one for each type and for each value. */
export const rowsOf = (contexts: typeof DescribedContextsSchema.Type) =>
  Arr.flatMap(Record.toEntries(contexts), ([kind, described]) =>
    Arr.flatMap(Record.toEntries(described), ([attribute, description]) => {
      const { type, values } = typesIn(description);

      return Arr.map(values, (value) => ({ attribute, kind, type, value }));
    })
  );

/** What an attribute has: one of its types, or one of its values. */
export type AttributeRow = ReturnType<typeof rowsOf>[number];

/** What makes a row different from the others of its project. */
export const identityOf = ({ attribute, kind, type, value }: AttributeRow) => [
  kind,
  attribute,
  type,
  value,
];

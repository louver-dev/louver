import type { InvalidFlag } from "@louver/contracts/invalid-input";
import * as Arr from "effect/Array";
import * as Predicate from "effect/Predicate";
import type * as Schema from "effect/Schema";
import * as SchemaIssue from "effect/SchemaIssue";

const listIssues = SchemaIssue.makeFormatterStandardSchemaV1();
const isPathPart = Predicate.or(Predicate.isString, Predicate.isNumber);

/** Lists the issues of a failed decode. `placeOfInput` is the path that the caller does not know. The function removes it from each issue. */
export const issuesOf = (
  { issue }: Schema.SchemaError,
  placeOfInput: readonly string[] = []
) =>
  Arr.map(listIssues(issue).issues, ({ message, path = [] }) => ({
    message,
    path: Arr.filter(path.slice(placeOfInput.length), (part) =>
      isPathPart(part)
    ),
  })) satisfies InvalidFlag["issues"];

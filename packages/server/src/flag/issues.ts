import type { InvalidFlag } from "@louver/contracts/invalid-input";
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
  listIssues(issue).issues.map(({ message, path = [] }) => ({
    message,
    path: path.slice(placeOfInput.length).filter((part) => isPathPart(part)),
  })) satisfies InvalidFlag["issues"];

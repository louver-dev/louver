import type { InvalidFlag } from "@louver/contracts/invalid-input";
import type { Schema } from "effect";
import { Predicate, SchemaIssue } from "effect";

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

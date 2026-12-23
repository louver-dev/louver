import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Schema from "effect/Schema";

import { runJson } from "./run.ts";

const Names = Schema.optional(Schema.Array(Schema.String));

const Config = Schema.Struct({
  bannedDependencies: Schema.Record(Schema.String, Schema.Unknown),
  boundaries: Schema.Struct({ zones: Schema.Array(Schema.Unknown) }),
  duplicates: Schema.Struct({ enabled: Schema.Boolean }),
  health: Schema.Struct({
    maxCrap: Schema.Finite,
    maxFileLines: Schema.optional(Schema.Int),
  }),
  rules: Schema.Record(Schema.String, Schema.String),
  security: Schema.Struct({
    categories: Schema.Struct({ exclude: Names, include: Names }),
  }),
});

const Registry = Schema.Struct({
  issue_types: Schema.NonEmptyArray(
    Schema.Struct({
      command: Schema.String,
      config_key: Schema.NullOr(Schema.String),
      frameworks: Schema.Array(Schema.String),
      id: Schema.String,
    })
  ),
});

type Issue = (typeof Registry.Type)["issue_types"][number];

const bareCommands = new Set(["architecture", "dead-code", "dupes", "health"]);
const includeOnly = new Set(["hardcoded-secret", "secret-to-network"]);

const nameOf = (issue: Issue) => issue.config_key ?? issue.id;

const lineFor = (issue: Issue) => {
  if (nameOf(issue).startsWith("css-")) {
    return "fallow health --css --fail-on-issues";
  }

  return bareCommands.has(issue.command)
    ? "fallow --fail-on-issues"
    : `fallow ${issue.command} --fail-on-issues`;
};

const withoutPrerequisite = (config: typeof Config.Type) =>
  Object.entries({
    "boundary-violation": config.boundaries.zones.length > 0,
    "code-duplication": config.duplicates.enabled,
    "complexity-crap": config.health.maxCrap > 0,
    "complexity-file-lines": (config.health.maxFileLines ?? 0) > 0,
    "introduced-clone-group": false,
    "policy-violation": Object.keys(config.bannedDependencies).length > 0,
  }).flatMap(([name, isMet]) => (isMet ? [] : [name]));

export const fallowOff = Effect.fnUntraced(function* (
  commands: readonly string[]
) {
  const fs = yield* FileSystem.FileSystem;
  const config = yield* runJson(Config, "fallow config --quiet -f json");

  const { issue_types: issues } = yield* fs
    .readFileString("node_modules/fallow/issue-registry.json")
    .pipe(Effect.flatMap(Schema.decodeEffect(Schema.fromJsonString(Registry))));

  const { exclude = [], include } = config.security.categories;
  const isError = (key: string) => config.rules[key] === "error";

  const included = include && new Set(include);

  const activeSinks = new Set(
    issues.flatMap(({ command, id }) =>
      command === "security" && (included?.has(id) ?? !includeOnly.has(id))
        ? [id]
        : []
    )
  );

  const on = new Set([
    ...Object.keys(config.rules).filter((rule) => isError(rule)),
    ...(isError("security-sink")
      ? activeSinks.difference(new Set(exclude))
      : []),
    "code-duplication",
    "high-complexity",
  ]);

  const notRun = issues.filter(
    (issue) =>
      issue.frameworks.length > 0 ||
      !commands.some((command) => command.startsWith(lineFor(issue)))
  );

  return new Set([
    ...issues.map((issue) => nameOf(issue)),
    ...Object.keys(config.rules),
  ])
    .difference(on)
    .union(new Set(notRun.map((issue) => nameOf(issue))))
    .union(new Set(withoutPrerequisite(config)));
});

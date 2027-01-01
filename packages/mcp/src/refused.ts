import type { RevisionConflict } from "@louver/contracts/flag/config";
import type { FlagNotFound } from "@louver/contracts/flag/flag";
import type {
  InvalidConfig,
  InvalidFlag,
} from "@louver/contracts/invalid-input";
import type { KeyTaken } from "@louver/contracts/key";
import type { Forbidden } from "@louver/contracts/project/access";
import type {
  EnvironmentNotFound,
  NameTaken,
} from "@louver/contracts/project/environment";
import type {
  InvalidProject,
  ProjectNotFound,
} from "@louver/contracts/project/project";
import type { SegmentNotFound } from "@louver/contracts/segment/segment";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Match from "effect/Match";
import * as Schema from "effect/Schema";

import { note } from "./call-log.ts";

/** Tells the assistant why a tool did nothing and what to do next. */
export class Refused extends Schema.TaggedError<
  Refused,
  { readonly brand: unique symbol }
>()("Refused", { message: Schema.String }) {}

/** An error that the server can return for a call of the assistant. */
export type ServerError =
  | EnvironmentNotFound
  | FlagNotFound
  | Forbidden
  | InvalidConfig
  | InvalidFlag
  | InvalidProject
  | KeyTaken
  | NameTaken
  | ProjectNotFound
  | RevisionConflict
  | SegmentNotFound;

const unknownKey = {
  environment: (project: string) =>
    `The project "${project}" has no environment with this key. Call list_projects to see its environments.`,
  flag: (project: string) =>
    `The project "${project}" has no flag with this key. Call list_flags with a word of the key or the name as search to find it.`,
  project: (project: string) =>
    `There is no project with the key "${project}", or you cannot use it. Call list_projects to see the projects that you can use.`,
  segment: (project: string) =>
    `The project "${project}" has no segment with this key. Call list_segments to see its segments.`,
};

const notFound = {
  environment: "EnvironmentNotFound",
  flag: "FlagNotFound",
  project: "ProjectNotFound",
  segment: "SegmentNotFound",
} as const;

const invalid = ({ issues }: InvalidConfig | InvalidFlag | InvalidProject) =>
  Arr.join(
    [
      "The input is not valid, so nothing was saved. Correct these fields and call the tool again:",
      ...Arr.map(issues, ({ message, path }) =>
        path.length === 0
          ? `- ${message}`
          : `- ${Arr.join(Arr.map(path, String), ".")}: ${message}`
      ),
    ],
    "\n"
  );

const explain = (project: string) =>
  Match.type<ServerError>().pipe(
    Match.tag("EnvironmentNotFound", () => unknownKey.environment(project)),
    Match.tag("FlagNotFound", () => unknownKey.flag(project)),
    Match.tag("Forbidden", ({ needs }) =>
      needs === "owner"
        ? "Only an owner can do this, with a connection that can use everything. Nothing was changed. Tell the user."
        : `This needs the role "${needs}" in the project "${project}", so nothing was changed. Tell the user: either they need this role from an admin of the project, or they limited what you can do.`
    ),
    Match.tag("InvalidConfig", "InvalidFlag", "InvalidProject", invalid),
    Match.tag(
      "KeyTaken",
      () =>
        "This key is already in use, so nothing was created. Choose another key, or use what already has this key."
    ),
    Match.tag(
      "NameTaken",
      () =>
        "Another environment of this project already has this name, so nothing was changed. Choose another name, or use the environment that has it."
    ),
    Match.tag("ProjectNotFound", () => unknownKey.project(project)),
    Match.tag(
      "RevisionConflict",
      () =>
        "Somebody changed this after you read it, so nothing was saved. Read it again, check that your change still fits, and call the tool again."
    ),
    Match.tag("SegmentNotFound", () => unknownKey.segment(project)),
    Match.exhaustive
  );

/**
 * Refuses a call, and logs why.
 *
 * @param failure - The name of the failure, for the log.
 * @param message - What the assistant reads. It is not in the log, because it can contain what the assistant sent.
 * @returns An effect that fails with `Refused`.
 */
export const refuseBecause = (failure: string, message: string) =>
  note({ failure }).pipe(Effect.andThen(new Refused({ message })));

/**
 * Refuses a call with a key that belongs to nothing that the assistant can see.
 *
 * @param kind - What the key should belong to.
 * @param project - The key of the project that the assistant used.
 * @returns An effect that fails with `Refused`.
 */
export const refuseUnknown = (kind: keyof typeof unknownKey, project: string) =>
  refuseBecause(notFound[kind], unknownKey[kind](project));

/**
 * Explains an error of the server to an assistant that only knows keys.
 *
 * @param project - The key of the project that the assistant used.
 * @returns A function that takes the error, and fails with `Refused`.
 */
export const refuse = (project: string) => (error: ServerError) =>
  refuseBecause(error._tag, explain(project)(error));

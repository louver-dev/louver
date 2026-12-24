import type { RevisionConflict } from "@louver/contracts/flag/config";
import type { FlagNotFound } from "@louver/contracts/flag/flag";
import type {
  InvalidConfig,
  InvalidFlag,
} from "@louver/contracts/invalid-input";
import type { KeyTaken } from "@louver/contracts/key";
import type { Forbidden } from "@louver/contracts/project/access";
import type { EnvironmentNotFound } from "@louver/contracts/project/environment";
import type { ProjectNotFound } from "@louver/contracts/project/project";
import * as Arr from "effect/Array";
import * as Match from "effect/Match";
import * as Schema from "effect/Schema";

/** Tells the assistant why a tool did nothing and what to do next. */
export class Refused extends Schema.TaggedError<
  Refused,
  { readonly brand: unique symbol }
>()("Refused", { message: Schema.String }) {}

/** An error that `Management` can return for a call of the assistant. */
export type ManagementError =
  | EnvironmentNotFound
  | FlagNotFound
  | Forbidden
  | InvalidConfig
  | InvalidFlag
  | KeyTaken
  | ProjectNotFound
  | RevisionConflict;

/**
 * Explains that the assistant used the key of a project that it cannot see.
 *
 * @param project - The key of the project that the assistant used.
 * @returns The message for the assistant.
 */
export const unknownProject = (project: string) =>
  `There is no project with the key "${project}", or you have no role in it. Call list_projects to see the projects that you can use.`;

/**
 * Explains that the project has no environment with this key.
 *
 * @param project - The key of the project.
 * @returns The message for the assistant.
 */
export const unknownEnvironment = (project: string) =>
  `The project "${project}" has no environment with this key. Call list_projects to see its environments.`;

/**
 * Explains that the project has no flag with this key.
 *
 * @param project - The key of the project.
 * @returns The message for the assistant.
 */
export const unknownFlag = (project: string) =>
  `The project "${project}" has no flag with this key. Call list_flags to see its flags.`;

const invalid = ({ issues }: InvalidConfig | InvalidFlag) =>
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
  Match.type<ManagementError>().pipe(
    Match.tag("EnvironmentNotFound", () => unknownEnvironment(project)),
    Match.tag("FlagNotFound", () => unknownFlag(project)),
    Match.tag("Forbidden", ({ needs }) =>
      needs === "owner"
        ? "Only an owner can do this. Ask an owner of this Louver installation to do it."
        : `This needs the role "${needs}" in the project "${project}", so nothing was changed. Ask an admin of the project for this role.`
    ),
    Match.tag("InvalidConfig", "InvalidFlag", invalid),
    Match.tag(
      "KeyTaken",
      () =>
        "This key is already in use, so nothing was created. Choose another key, or use what already has this key."
    ),
    Match.tag("ProjectNotFound", () => unknownProject(project)),
    Match.tag(
      "RevisionConflict",
      () =>
        "Somebody changed this after you read it, so nothing was saved. Call get_flag, check that your change still fits, and call the tool again."
    ),
    Match.exhaustive
  );

/**
 * Explains an error of `Management` to an assistant that only knows keys.
 *
 * @param project - The key of the project that the assistant used.
 * @returns A function that turns the error into a `Refused`.
 */
export const refuse = (project: string) => (error: ManagementError) =>
  new Refused({ message: explain(project)(error) });

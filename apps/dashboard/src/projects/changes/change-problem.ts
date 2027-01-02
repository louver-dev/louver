import * as Match from "effect/Match";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import * as Command from "effect/ui/Command";

import { loadAgain } from "#dashboard/components/page-state/load.ts";
import { GetOwnRole } from "#dashboard/projects/queries/project/get-own-role.ts";
import { ListAttributes } from "#dashboard/projects/queries/project/list-attributes.ts";
import { ListEntries } from "#dashboard/projects/queries/project/list-entries.ts";
import { ListEnvironments } from "#dashboard/projects/queries/project/list-environments.ts";
import { ListSdkKeys } from "#dashboard/projects/queries/project/list-sdk-keys.ts";
import { SearchAttributes } from "#dashboard/projects/queries/project/search-attributes.ts";
import { stalePeople } from "#dashboard/projects/queries/project/stale-people.ts";
import { staleProjects } from "#dashboard/projects/queries/projects/stale-projects.ts";
import { GetCurrentUser } from "#dashboard/session/queries/get-current-user.ts";

/**
 * Why the settings of a project did not change: the person may not do it, another environment has
 * the key or the name, the project has too many attributes, somebody else deleted the thing in the
 * meantime, or the server did not answer.
 */
export const ChangeProblemSchema = Schema.Literals([
  "forbidden",
  "full",
  "keyTaken",
  "missing",
  "nameTaken",
  "notEditor",
  "unavailable",
]);

/** The problem behind an error of the server. */
export const changeProblem = ({
  _tag,
  needs,
}: {
  readonly _tag: string;
  readonly needs?: string;
}) =>
  Match.value(_tag).pipe(
    Match.when("Forbidden", () =>
      needs === "editor" ? ("notEditor" as const) : ("forbidden" as const)
    ),
    Match.when("KeyTaken", () => "keyTaken" as const),
    Match.when("NameTaken", () => "nameTaken" as const),
    Match.when("TooManyAttributes", () => "full" as const),
    Match.when(Str.endsWith("NotFound"), () => "missing" as const),
    Match.orElse(() => "unavailable" as const)
  );

/** Turns the answer to a change into a message: `onProblem` says why the server refused it. */
export const answer = <A, P, S>(options: {
  readonly onProblem: (problem: typeof ChangeProblemSchema.Type) => P;
  readonly onSuccess: (result: A) => S;
}) =>
  Command.match({
    onFailure: (error: Parameters<typeof changeProblem>[0]) =>
      options.onProblem(changeProblem(error)),
    onSuccess: options.onSuccess,
  });

/** What a change of the settings makes stale, for the `invalidates` of its command: the settings, who may change them, and the audit log. */
export const staleSettings = () => [
  SearchAttributes,
  GetCurrentUser,
  GetOwnRole,
  ListAttributes,
  ListEntries,
  ListEnvironments,
  ListSdkKeys,
  ...stalePeople(),
  ...staleProjects(),
];

/** Loads the settings again, who may change them, and the audit log. */
export const ReloadSettings = loadAgain(
  "projects/ReloadSettings",
  ...staleSettings()
);

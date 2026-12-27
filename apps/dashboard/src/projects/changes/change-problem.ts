import * as Match from "effect/Match";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import * as Command from "effect/ui/Command";
import * as Query from "effect/ui/Query";

import { loadAgain } from "../../components/page-state/load.ts";
import { GetCurrentUser } from "../../session/queries/get-current-user.ts";
import { settingsTexts } from "../../texts/areas/settings/settings-texts.ts";
import type { Translator } from "../../texts/i18n.ts";
import { ListAllMembers } from "../queries/list-all-members.ts";
import { ListEnvironments } from "../queries/list-environments.ts";
import { ListMembers } from "../queries/list-members.ts";
import { ListPeople } from "../queries/list-people.ts";
import { ListProjects } from "../queries/list-projects.ts";
import { ListSdkKeys } from "../queries/list-sdk-keys.ts";

/**
 * Why the settings of a project did not change: the person may not do it, another environment has
 * the key or the name, somebody else deleted the thing in the meantime, or the server did not answer.
 */
export const ChangeProblemSchema = Schema.Literals([
  "forbidden",
  "keyTaken",
  "missing",
  "nameTaken",
  "unavailable",
]);

/** The problem behind an error of the server. */
export const changeProblem = ({ _tag }: { readonly _tag: string }) =>
  Match.value(_tag).pipe(
    Match.when("Forbidden", () => "forbidden" as const),
    Match.when("KeyTaken", () => "keyTaken" as const),
    Match.when("NameTaken", () => "nameTaken" as const),
    Match.when(Str.endsWith("NotFound"), () => "missing" as const),
    Match.orElse(() => "unavailable" as const)
  );

/** Turns the answer to a change into a message: `onProblem` says why the server refused it. */
export const answer = <A, P, S>(options: {
  readonly onProblem: (problem: typeof ChangeProblemSchema.Type) => P;
  readonly onSuccess: (result: A) => S;
}) =>
  Command.match({
    onFailure: (error: { readonly _tag: string }) =>
      options.onProblem(changeProblem(error)),
    onSuccess: options.onSuccess,
  });

/** Says in a form or a question why the change did not work. */
export const whyUnchanged = (
  i18n: Translator,
  problem: typeof ChangeProblemSchema.Type
) =>
  Match.value(problem).pipe(
    Match.whenOr("keyTaken", "nameTaken", (taken) =>
      settingsTexts(i18n).text(`environments.${taken}`)
    ),
    Match.when("unavailable", () => i18n.text("form.unanswered")),
    Match.orElse((known) => settingsTexts(i18n).text(`problem.${known}`))
  );

const settings = [
  GetCurrentUser,
  ListAllMembers,
  ListEnvironments,
  ListMembers,
  ListPeople,
  ListProjects,
  ListSdkKeys,
];

/** Loads the settings again, and who may change them. */
export const ReloadSettings = loadAgain("projects/ReloadSettings", ...settings);

/** The same as `ReloadSettings`, for the `changeLayer` of every change of the settings. */
export const reloadSettings = Query.invalidate(...settings);

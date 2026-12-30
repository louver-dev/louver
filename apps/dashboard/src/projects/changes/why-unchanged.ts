import * as Match from "effect/Match";
import * as Option from "effect/Option";

import { settingsTexts } from "#dashboard/texts/areas/settings/settings-texts.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

import type { ChangeProblemSchema } from "./change-problem.ts";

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

/** `whyUnchanged` for a form or a question that may have no problem. */
export const whyUnchangedIfAny = (
  i18n: Translator,
  problem: Option.Option<typeof ChangeProblemSchema.Type>
) =>
  problem.pipe(
    Option.map((why) => whyUnchanged(i18n, why)),
    Option.getOrUndefined
  );

import { draftParts } from "#dashboard/flags/drafts/draft-parts.ts";
import { FlagHistory } from "#dashboard/flags/history/flag-history.ts";

import { RulesExtraSchema, RulesPart } from "./rules-part.ts";

/** The rules, the variants or the history of a flag in an environment, with the draft of the person. The `aside` stands beside them, or below where there is little room. */
export const ConfigParts = draftParts({
  adminsOnly: (html, i18n, environment) =>
    i18n.rich(
      "flag.rights.adminsOnly",
      { environment: (name) => html.bdi.children(name) },
      { environment }
    ),
  editor: (html, options, extra) => RulesPart(html, options, extra),
  extra: RulesExtraSchema,
  history: FlagHistory,
  look: "grid grid-cols-[minmax(0,1fr)_18.5rem] items-start gap-8 pt-5 max-wide:grid-cols-1",
  name: "ConfigParts",
  noVersion: (html, i18n, environment) =>
    i18n.rich(
      "history.empty",
      { environment: (name) => html.bdi.children(name) },
      { environment }
    ),
});

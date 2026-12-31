import { questionOf } from "#dashboard/domain/flag-question.ts";
import { FlagList } from "#dashboard/flags/components/flag-list.ts";
import { CreateFlag } from "#dashboard/flags/details/create-flag.ts";
import { FindOptions } from "#dashboard/projects/queries/flags/find-options.ts";
import { ListFlags } from "#dashboard/projects/queries/flags/list-flags.ts";
import { AppRoute } from "#dashboard/routes.ts";

import { listPage } from "./list-page.ts";

/** The list of the flags of a project. */
export const FlagsPage = listPage({
  alsoStale: [FindOptions],
  create: CreateFlag,
  hrefOf: ({ params, search }, env) =>
    AppRoute.Flags.href({ params, search: { ...search, env } }),
  kind: "flag",
  list: (html, options) => FlagList(html, options),
  name: "FlagsPage",
  query: ListFlags,
  questionOf: ({ search }, question) => questionOf(search, question),
  route: AppRoute.subset(["Flags"]),
  texts: (i18n) => ({
    lead: i18n.text("flags.noEnvironment.lead"),
    title: i18n.text("flags.title"),
  }),
});

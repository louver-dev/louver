import { queryOf } from "@louver/contracts/list/question";
import type { SearchQuestionSchema } from "@louver/contracts/list/question";
import * as Option from "effect/Option";

import { loadAgain } from "#dashboard/components/page-state/load.ts";
import { pagedRows } from "#dashboard/projects/queries/paged/rows.ts";
import { ListUsers } from "#dashboard/projects/queries/project/list-users.ts";
import type { AppRoute } from "#dashboard/routes.ts";
import { GetCurrentUser } from "#dashboard/session/queries/get-current-user.ts";

const rows = pagedRows({
  query: ListUsers,
  questionOf: ({
    props: { route },
    reads: { i18n },
  }: {
    readonly props: { readonly route: ReturnType<typeof AppRoute.Users> };
    readonly reads: {
      readonly i18n: Pick<typeof SearchQuestionSchema.Type, "language">;
    };
  }) =>
    Option.some({
      language: i18n.language,
      query: queryOf(route.search.query),
    }),
});

/** `pagedRows` for the list of all users. `retry` also asks whether the person is still an owner, because only owners get the list. */
export const pagedUsers = {
  ...rows,
  retry: (page: Parameters<typeof rows.target>[0]) =>
    loadAgain("users/RetryUsers", rows.target(page), GetCurrentUser).make(),
};

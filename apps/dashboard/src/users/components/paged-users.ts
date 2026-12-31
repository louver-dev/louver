import { queryOf } from "@louver/contracts/list/question";
import type { SearchQuestionSchema } from "@louver/contracts/list/question";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import type * as Html from "effect/ui/html/Html";

import { ConnectionNotice } from "#dashboard/components/connection-notice.ts";
import { loadAgain } from "#dashboard/components/page-state/load.ts";
import { RetriedSearch } from "#dashboard/projects/components/kept-current.ts";
import { pagedRows } from "#dashboard/projects/queries/paged/rows.ts";
import { ListUsers } from "#dashboard/projects/queries/project/list-users.ts";
import type { AppRoute } from "#dashboard/routes.ts";
import { GetCurrentUser } from "#dashboard/session/queries/get-current-user.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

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

/** Says when the users on the page can be old, or when a search does not get through. It says nothing when the server refuses the person. After a failure it sends `onFailed` from time to time: then load the users again. */
export const KeptUsers = <M>(
  html: Html.H<M>,
  options: {
    readonly i18n: Translator;
    readonly onFailed: M;
    readonly result: Parameters<typeof RetriedSearch>[1]["results"][number];
    readonly shown: Pick<ReturnType<typeof rows.read>, "answer" | "isOld">;
  }
) => {
  const { i18n, onFailed, result, shown } = options;

  const isRefused = AsyncResult.error(result).pipe(
    Option.exists(Predicate.isTagged("Forbidden"))
  );

  return [
    ConnectionNotice(html, {
      i18n,
      isLost: shown.isOld && !isRefused,
      text:
        shown.answer === "failed"
          ? i18n.text("connection.cannotSearch")
          : undefined,
    }),
    RetriedSearch(html, { onRetry: onFailed, results: [result] }),
  ] as const;
};

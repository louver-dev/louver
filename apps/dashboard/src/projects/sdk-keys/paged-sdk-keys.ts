import { queryOf } from "@louver/contracts/list/question";
import type { EnvironmentSchema } from "@louver/contracts/project/environment";
import { SdkKeySchema } from "@louver/contracts/sdk/key";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import type * as Query from "effect/ui/Query";

import { pagedRows } from "#dashboard/projects/queries/paged/rows.ts";
import { ListSdkKeys } from "#dashboard/projects/queries/project/list-sdk-keys.ts";
import type { AppRoute } from "#dashboard/routes.ts";

/** `pagedRows` for the SDK keys of an environment. */
export const pagedSdkKeys = pagedRows({
  query: ListSdkKeys,
  questionOf: ({
    props: { environment, route },
  }: {
    readonly props: {
      readonly environment: Pick<
        typeof EnvironmentSchema.Type,
        "id" | "projectId"
      >;
      readonly route: ReturnType<typeof AppRoute.Settings>;
    };
  }) =>
    Option.some({
      environmentId: environment.id,
      projectId: environment.projectId,
      query: queryOf(route.search.query),
    }),
});

/** The SDK key that somebody made last. `isMissed` says that the list loaded after that, and did not show it. */
export const NewestKeySchema = Schema.Option(
  Schema.Struct({ isMissed: Schema.Boolean, sdkKey: SdkKeySchema })
);

/** The `newest` SDK key after an answer. It is gone once the rows have it. */
export const afterAnswer = (
  newest: typeof NewestKeySchema.Type,
  current: Query.Result<typeof ListSdkKeys>
) => {
  const hasLoaded = AsyncResult.isSuccess(current);

  return newest.pipe(
    Option.filter(
      ({ sdkKey }) =>
        !current.pipe(
          AsyncResult.value,
          Option.exists(({ rows }) =>
            Arr.some(rows, ({ id }) => id === sdkKey.id)
          )
        )
    ),
    Option.map(({ isMissed, sdkKey }) => ({
      sdkKey,
      isMissed: isMissed || hasLoaded,
    }))
  );
};

import type { SegmentUsesSchema } from "@louver/contracts/flag/list/segment-uses";
import type { EntityKey } from "@louver/contracts/key";
import type { EnvironmentSchema } from "@louver/contracts/project/environment";
import type { ListedSegmentSchema } from "@louver/contracts/segment/listed";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import type * as Html from "effect/ui/html/Html";
import type * as Query from "effect/ui/Query";

import { answerState } from "#dashboard/projects/components/kept-current.ts";
import type { WatchVersion } from "#dashboard/projects/queries/project/watch-version.ts";
import { segmentsTexts } from "#dashboard/texts/areas/segments/segments-texts.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

import { rowsInDialog } from "./find-uses.ts";
import type { FindUses } from "./find-uses.ts";
import { FlagLinks } from "./flag-links.ts";
import { UsesAnswer } from "./uses-answer.ts";

/** Asks `FindUses` for the first flags that use a segment in each environment. */
export const usesEverywhere = ({
  id: segmentId,
  projectId,
}: Pick<typeof ListedSegmentSchema.Type, "id" | "projectId">) => ({
  onlyOn: false,
  rows: rowsInDialog,
  projectId,
  segmentId,
});

const hasCountsOf = (
  { environments }: typeof ListedSegmentSchema.Type,
  { places }: typeof SegmentUsesSchema.Type
) => {
  const used = Arr.filter(environments, ({ uses }) => uses > 0);

  return (
    used.length === places.length &&
    Arr.every(places, ({ count, environmentId }) =>
      Arr.some(
        used,
        (one) => one.environmentId === environmentId && one.uses === count
      )
    )
  );
};

/**
 * Whether flags use a segment, by the answer to `usesEverywhere`. It is `unknown` until a person can
 * decide by the answer. After a change in the project, the last answer still counts while the
 * `segment` has the same number of uses, so the changes of others do not get in the way. If the server
 * `hasRefused` to delete the segment, only a newer answer counts.
 *
 * `places` has the flags that use it, by environment. `isMissingPlace` says that flags use it in a
 * place that the `environments` do not have, so they have to load again.
 */
export const usedAnywhere = (
  {
    uses,
    version,
  }: {
    readonly uses: Query.Result<typeof FindUses>;
    readonly version: Query.Result<typeof WatchVersion>;
  },
  {
    environments,
    hasRefused,
    segment,
  }: {
    readonly environments: readonly (typeof EnvironmentSchema.Type)[];
    readonly hasRefused: boolean;
    readonly segment: typeof ListedSegmentSchema.Type;
  }
) => {
  const state = answerState({ newest: version, shown: uses });

  const answer = AsyncResult.value(uses).pipe(
    Option.filter(
      (last) =>
        state === "current" ||
        (state === "old" && !hasRefused && hasCountsOf(segment, last))
    )
  );

  const found = Option.match(answer, {
    onNone: () => [],
    onSome: (known) => known.places,
  });

  const places = Arr.flatMap(found, (place) =>
    Arr.map(
      Arr.filter(environments, ({ id }) => id === place.environmentId),
      (environment) => ({ environment, place })
    )
  );

  const isUnused = Option.isSome(answer) && Arr.isReadonlyArrayEmpty(found);
  const unlessUsed = isUnused ? "unused" : "unknown";

  return {
    places,
    isMissingPlace: places.length < found.length,
    use: Arr.isReadonlyArrayNonEmpty(places) ? "used" : unlessUsed,
  } as const;
};

const answers = {
  unknown: "uses.loading",
  unused: "delete.unused",
  used: "uses.lead",
} as const;

/** The flags that keep a person from deleting a segment, by environment, or that no flag uses it. */
export const UsesEverywhere = <M>(
  html: Html.H<M>,
  options: {
    readonly i18n: Translator;
    readonly projectKey: EntityKey;
    readonly segment: typeof ListedSegmentSchema.Type;
    readonly used: ReturnType<typeof usedAnywhere>;
  }
) => {
  const { i18n, projectKey, segment } = options;
  const { places, use } = options.used;

  return [
    html.div.class("mt-3 text-soft has-[p:empty]:mt-0").children(
      UsesAnswer(html, {
        props: {
          answer: segmentsTexts(i18n).text(answers[use]),
          isSaidBeside: use === "used",
          question: usesEverywhere(segment),
        },
      })
    ),
    Arr.isReadonlyArrayNonEmpty(places) &&
      html.ul.class("mt-4 grid gap-4").children(
        Arr.map(places, ({ environment, place }) =>
          html.li.key(environment.id).children(
            html.p
              .class("mb-1.5 text-soft wrap-anywhere")
              .children(environment.name),
            FlagLinks(html, {
              environment,
              i18n,
              place,
              projectKey,
              isCounted: true,
            })
          )
        )
      ),
  ];
};

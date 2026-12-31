import type { EntityKey } from "@louver/contracts/key";
import type { EnvironmentSchema } from "@louver/contracts/project/environment";
import type { ListedSegmentSchema } from "@louver/contracts/segment/listed";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import type * as Html from "effect/ui/html/Html";
import type * as Query from "effect/ui/Query";

import { rowsInDialog } from "#dashboard/projects/queries/segments/find-uses.ts";
import type { FindUses } from "#dashboard/projects/queries/segments/find-uses.ts";
import { segmentsTexts } from "#dashboard/texts/areas/segments/segments-texts.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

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

/**
 * Whether flags use a segment, by the answer to `usesEverywhere`. It is `unknown` until a person can
 * decide by the answer: after it failed, and while the page `isAsking` because the last one is from
 * before the question or because the server refused to delete the segment. Otherwise the last answer
 * counts until the next one is there, so the changes of others do not get in the way. Only when the
 * `segment` itself says that flags use it, "nobody" has to wait for the next answer.
 *
 * `places` has the flags that use it, by environment. `isMissingPlace` says that flags use it in a
 * place that the `environments` do not have, so they have to load again.
 */
export const usedAnywhere = (
  uses: Query.Result<typeof FindUses>,
  {
    environments,
    isAsking,
    segment,
  }: {
    readonly environments: readonly (typeof EnvironmentSchema.Type)[];
    readonly isAsking: boolean;
    readonly segment: typeof ListedSegmentSchema.Type;
  }
) => {
  const answer =
    isAsking || AsyncResult.isFailure(uses)
      ? Option.none()
      : AsyncResult.value(uses);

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

  const isDoubted =
    uses.waiting && Arr.some(segment.environments, (place) => place.uses > 0);

  const isUnused =
    Option.isSome(answer) && Arr.isReadonlyArrayEmpty(found) && !isDoubted;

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

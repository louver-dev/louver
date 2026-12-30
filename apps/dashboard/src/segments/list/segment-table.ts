import type { EntityKey } from "@louver/contracts/key";
import type { EnvironmentSchema } from "@louver/contracts/project/environment";
import type { SegmentOverviewSchema } from "@louver/contracts/segment/overview";
import { Button } from "@louver/ui/button";
import { Table } from "@louver/ui/table";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Str from "effect/String";
import type * as Html from "effect/ui/html/Html";
import type * as View from "effect/ui/View";

import { Page } from "#dashboard/components/page.ts";
import { Empty } from "#dashboard/components/placeholder/empty.ts";
import { segmentsTexts } from "#dashboard/texts/areas/segments/segments-texts.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

import { segmentIn, sizeWords } from "./size-words.ts";

/** A segment as the list has it. */
export type Segment = typeof SegmentOverviewSchema.Type;

export interface SegmentTableOptions {
  readonly environment: typeof EnvironmentSchema.Type;
  /** Whether the person changed this segment here and did not save it. */
  readonly hasDraft: (segment: Segment) => boolean;
  /** The address of a segment. */
  readonly hrefOf: (segmentKey: EntityKey) => string;
  readonly i18n: Translator;
  readonly now: Date;
  readonly personOf: (userId: string | null) => string;
  readonly segments: readonly Segment[];
}

const lastChange = (
  { environment, i18n, now, personOf }: SegmentTableOptions,
  segment: Segment
) =>
  segmentIn(segment, environment.id).pipe(
    Option.flatMapNullishOr((state) => state.lastChange),
    Option.match({
      onNone: () => i18n.text("flags.state.new"),
      onSome: ({ actorId, createdAt }) => {
        const time = i18n.relativeTime(createdAt, now);

        return Option.match(Option.fromNullOr(actorId), {
          onNone: () => time,
          onSome: (userId) =>
            i18n.text("flags.changedBy", { person: personOf(userId), time }),
        });
      },
    })
  );

/** The page for a project without a segment. `create` is the button for the first one. */
export const NoSegments = <M, C extends View.Children<M>>(
  html: Html.H<M>,
  options: { readonly create: C; readonly i18n: Translator }
) => {
  const { create, i18n } = options;
  const { text } = segmentsTexts(i18n);

  return Page(html, {
    children: [
      Empty(html, {
        action: create,
        lead: text("list.none"),
        title: text("list.noneTitle"),
      }),
    ],
    title: text("title"),
  });
};

/** Takes the place of the table when a search finds nothing. */
export const NoSegmentFound = <M>(
  html: Html.H<M>,
  options: {
    readonly i18n: Translator;
    readonly onClear: M;
    readonly query: string;
  }
) => {
  const { i18n, onClear, query } = options;
  const { text } = segmentsTexts(i18n);

  return Empty(html, {
    action: [
      Button(html, { onPress: onClear }).children(
        i18n.text("flags.searchClear")
      ),
    ],
    lead: text("list.noHits", { query: Str.trim(query) }),
    title: text("list.noHitsTitle"),
  });
};

/** Segments with who is in them in an environment, how many flags use them there, and who changed them last. */
export const SegmentTable = <M>(
  html: Html.H<M>,
  options: SegmentTableOptions
) => {
  const { environment, hasDraft, hrefOf, i18n, segments } = options;
  const { text } = segmentsTexts(i18n);

  const usersOf = ({ uses }: Segment) =>
    Arr.countBy(uses, ({ environmentId }) => environmentId === environment.id);

  return html.div.children(
    html.h2
      .id("segments-heading")
      .class("sr-only")
      .children(text("list.heading", { environment: environment.name })),
    Table(html, {
      columns: [
        text("columns.segment"),
        text("columns.members"),
        text("columns.uses"),
        text("columns.changed"),
      ],
      labelledBy: "segments-heading",
      rows: Arr.map(segments, (segment) => {
        const { id, key, name } = segment;
        const users = usersOf(segment);

        return {
          cells: [
            { text: sizeWords(i18n, segment, environment.id) },
            {
              text:
                users === 0
                  ? text("list.unused")
                  : i18n.text("flags.count", { count: users }),
            },
            { text: lastChange(options, segment) },
          ],
          href: hrefOf(key),
          key: id,
          note: key,
          tag: hasDraft(segment) ? i18n.text("draft.name") : undefined,
          title: name,
        };
      }),
    })
  );
};

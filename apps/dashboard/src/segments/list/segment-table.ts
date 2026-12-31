import type { EntityKey } from "@louver/contracts/key";
import type { SegmentRowSchema } from "@louver/contracts/segment/list/answer";
import { Button } from "@louver/ui/button";
import { Table } from "@louver/ui/table";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as HtmlCommand from "effect/ui/html/HtmlCommand";
import type * as View from "effect/ui/View";

import { Page } from "#dashboard/components/page.ts";
import { Empty } from "#dashboard/components/placeholder/empty.ts";
import { MoreRows } from "#dashboard/projects/components/more-rows.ts";
import type { ShownSegmentsSchema } from "#dashboard/projects/queries/segments/list-segments.ts";
import { segmentsTexts } from "#dashboard/texts/areas/segments/segments-texts.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

import { sizeWords } from "./size-words.ts";

export type Row = typeof SegmentRowSchema.Type;

export interface SegmentTableOptions<M> {
  readonly environmentName: string;
  /** Which of all segments in the table gets a ref for `focusNextSegment`. */
  readonly firstNew: number | undefined;
  /** Whether the person changed this segment here and did not save it. */
  readonly hasDraft: (segmentId: Row["id"]) => boolean;
  /** The address of a segment. */
  readonly hrefOf: (segmentKey: EntityKey) => string;
  readonly i18n: Translator;
  readonly now: Date;
  /** The focus has to go to the segment at this place. */
  readonly onFocus: (place: number) => M;
  /** The table needs more segments. It can come several times. */
  readonly onMore: M;
  readonly page: typeof ShownSegmentsSchema.Type;
}

const NextSegment = Html.ref("NextSegment", "a");

/** Moves the focus to the segment that stands at `firstNew`. */
export const focusNextSegment = HtmlCommand.Focus.make({
  ref: NextSegment,
}).pipe(Command.asNoop);

const lastChange = (
  i18n: Translator,
  { changedAt, changedBy }: Row,
  now: Date
) =>
  Option.match(changedAt, {
    onNone: () => i18n.text("flags.state.new"),
    onSome: (at) => {
      const time = i18n.relativeTime(at, now);

      return Option.match(changedBy, {
        onNone: () => time,
        onSome: (person) => i18n.text("flags.changedBy", { person, time }),
      });
    },
  });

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
    lead: text("list.noHits", { query }),
    title: text("list.noHitsTitle"),
  });
};

/**
 * Segments with who is in them in an environment, how many flags use them there, and who changed them
 * last. The `page` has only the first segments, and the table asks for more before a person sees the
 * end of them.
 */
export const SegmentTable = <M>(
  html: Html.H<M>,
  options: SegmentTableOptions<M>
) => {
  const { environmentName, firstNew, hasDraft, hrefOf, i18n, now, page } =
    options;

  const { asked, count: found, question, rows } = page;
  const { text } = segmentsTexts(i18n);
  const count = rows.length;

  return html.div.class("@container").children(
    html.h2
      .id("segments-heading")
      .class("sr-only")
      .children(text("list.heading", { environment: environmentName })),
    Table(html, {
      columns: [
        text("columns.segment"),
        text("columns.members"),
        text("columns.uses"),
        text("columns.changed"),
      ],
      count: found,
      labelledBy: "segments-heading",
      rows: Arr.map(rows, (segment, index) => ({
        cells: [
          { text: sizeWords(i18n, segment) },
          {
            text:
              segment.uses === 0
                ? text("list.unused")
                : i18n.text("flags.count", { count: segment.uses }),
          },
          { text: lastChange(i18n, segment, now) },
        ],
        href: hrefOf(segment.key),
        key: segment.id,
        linkRef: index === firstNew ? NextSegment : undefined,
        note: segment.key,
        tag: hasDraft(segment.id) ? i18n.text("draft.name") : undefined,
        title: segment.name,
      })),
    }),
    MoreRows(html, {
      onEmit: {
        FocusedRow: ({ place }) => options.onFocus(place),
        WantedMore: () => options.onMore,
      },
      props: {
        asked,
        count,
        found,
        question,
        end: text("list.mostShown", { rows: i18n.number(count) }),
        more: text("list.more"),
        rowLook: "text-[3.8125rem] @max-2xl:text-[7.6875rem]",
      },
    })
  );
};

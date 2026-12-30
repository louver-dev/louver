import { reasonsOf } from "@louver/contracts/flag/rank";
import type { EntityKey } from "@louver/contracts/key";
import { ShareBar } from "@louver/ui/share-bar";
import { Tag } from "@louver/ui/tag";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import type * as Html from "effect/ui/html/Html";
import type * as Renderer from "effect/ui/Renderer";

import type { ListedFlag } from "../../domain/flag-list.ts";
import type { Translator } from "../../texts/i18n.ts";
import { servingWords } from "../serving-words.ts";
import { Hits, reasonHits } from "./hits.ts";
import { StateIcon } from "./state-icon.ts";

/** What all rows of the list share. */
export interface FlagRowsOptions {
  /** Whether the person changed this flag here and did not save it. */
  readonly hasDraft: (flagId: ListedFlag["flag"]["id"]) => boolean;
  /** The address of a flag. */
  readonly hrefOf: (flagKey: EntityKey) => string;
  readonly i18n: Translator;
  readonly now: Date;
  readonly personOf: (userId: string | null) => string;
  /** The search, to mark what it found. */
  readonly query: string;
}

export interface FlagRowOptions extends FlagRowsOptions {
  /** Enter in the search opens this flag. */
  readonly isBest: boolean;
  /** A list without groups shows the state in each row. */
  readonly isGrouped: boolean;
  /** A way to the link of the row, for a command that moves the focus there. */
  readonly linkRef: Option.Option<Renderer.Ref<HTMLAnchorElement>>;
  readonly listed: ListedFlag;
  /** The place of the row in the whole table, which screen readers say. */
  readonly rowIndex: number;
}

const cell =
  "tablet:border-b tablet:border-line px-2 py-2.25 align-middle max-tablet:p-0";

const quiet = "truncate text-sm text-soft";

const Shares = <M>(html: Html.H<M>, { i18n, listed }: FlagRowOptions) => {
  const { flag, serving } = listed;
  const { notes, shares, state } = servingWords(i18n, flag, serving);

  return html.span
    .class((serving.state === "off" || serving.state === "new") && "text-soft")
    .children(
      Arr.isReadonlyArrayEmpty(shares) && state,
      Arr.intersperse(
        Arr.map(shares, ({ name, percent, variant }) =>
          html.span
            .key(variant)
            .class("inline-block")
            .children(
              html.b.class("font-semibold tabular-nums").children(percent),
              ` ${name}`
            )
        ),
        ", "
      ),
      Arr.map(notes, (note) =>
        html.span.key(note).class("text-soft").children(`, ${note}`)
      )
    );
};

const reasonLooks = {
  description: "",
  maintainer: "hidden @max-[1000px]/list:block",
  tag: "hidden @max-[1080px]/list:block",
  variant: "",
};

/** A row of the flag list. The whole row leads to the flag. */
export const FlagRow = <M>(html: Html.H<M>, options: FlagRowOptions) => {
  const { hrefOf, i18n, isBest, isGrouped, listed, now, personOf, query } =
    options;

  const { flag, maintainer, serving } = listed;
  const { changedAt, changedBy, shares, state } = serving;

  const reasons = reasonsOf(listed, query);
  const time = i18n.dateTime(changedAt);
  const person = Option.map(changedBy, (userId) => personOf(userId));
  const stateName = i18n.text(`flags.state.${state}`);

  const link = html.a
    .attr("href", hrefOf(flag.key))
    .class(
      "me-1.5 scroll-mt-46 scroll-mb-6 font-semibold text-ink no-underline max-tablet:scroll-mt-28 after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:rounded-md focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-ink"
    )
    .children(Hits(html, flag.name, query));

  return html.tr
    .key(flag.id)
    .attrs({ "aria-rowindex": String(options.rowIndex), role: "row" })
    .class(
      "relative hover:bg-sunk max-tablet:grid max-tablet:border-b max-tablet:border-line max-tablet:grid-cols-[minmax(0,1fr)_auto] max-tablet:gap-x-3 max-tablet:gap-y-1 max-tablet:px-4 max-tablet:py-3",
      isBest && "group-has-[#flag-search:focus]/page:bg-sunk"
    )
    .children(
      html.th
        .attrs({ role: "rowheader", scope: "row" })
        .class(
          cell,
          "text-start font-normal wrap-anywhere tablet:ps-6 max-tablet:col-span-full"
        )
        .children(
          !isGrouped &&
            html.span
              .class("me-2 inline-block align-[-2px]")
              .children(
                StateIcon(html, state),
                html.span.class("sr-only").children(`${stateName}: `)
              ),
          Option.match(options.linkRef, {
            onNone: () => link,
            onSome: (ref) => link.ref(ref),
          }),
          " ",
          html.span
            .class("inline-block max-w-full text-sm text-soft")
            .children(Hits(html, flag.key, query)),
          options.hasDraft(flag.id) &&
            html.span
              .class("ms-1.5")
              .children(Tag(html).children(i18n.text("draft.name"))),
          isBest &&
            html.kbd
              .attr("aria-hidden", "true")
              .class(
                "ms-1.5 -my-0.5 hidden h-4.5 place-items-center rounded-sm border border-edge px-1.25 align-middle font-sans text-2xs text-soft group-has-[#flag-search:focus]/page:inline-grid pointer-coarse:hidden!"
              )
              .children("Enter"),
          Arr.map(
            reasonHits(html, { i18n, query, reasons }),
            ({ kind, parts }) =>
              html.span
                .key(kind)
                .class("block text-sm text-pretty text-soft", reasonLooks[kind])
                .children(parts)
          )
        ),
      html.td
        .attr("role", "cell")
        .class(cell, quiet, "@max-[1080px]/list:hidden")
        .children(Hits(html, Arr.join(flag.tags, ", "), query)),
      html.td
        .attr("role", "cell")
        .class(cell)
        .children(
          html.div
            .class(
              "grid grid-cols-[5.25rem_minmax(0,1fr)] items-center gap-3.5 @max-[1000px]/list:grid-cols-[3.5rem_minmax(0,1fr)] @max-[1000px]/list:gap-2.5 max-tablet:grid-cols-[4rem_minmax(0,1fr)]"
            )
            .children(
              state === "new"
                ? html.span.attr("aria-hidden", "true").class("dashed-line")
                : ShareBar(html, {
                    parts: Arr.flatMap(shares, ({ share, tone }) =>
                      tone === "stone" ? [] : [{ share, tone }]
                    ),
                  }),
              Shares(html, options)
            )
        ),
      html.td
        .attr("role", "cell")
        .class(cell, quiet, "@max-[1000px]/list:hidden")
        .children(Hits(html, maintainer, query)),
      html.td
        .attrs({
          role: "cell",
          title: Option.match(person, {
            onNone: () => time,
            onSome: (name) =>
              i18n.text("flags.changedBy", { person: name, time }),
          }),
        })
        .class(cell, quiet, "tablet:pe-6 max-tablet:self-center")
        .children(
          html.time
            .attr("datetime", changedAt.toISOString())
            .class("tabular-nums")
            .children(i18n.relativeTime(changedAt, now)),
          Option.match(person, {
            onNone: () => false,
            onSome: (name) =>
              html.span
                .class("@max-[1320px]/list:hidden")
                .children(`, ${name}`),
          })
        )
    );
};

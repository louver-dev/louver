import type { EntityKey } from "@louver/contracts/key";
import { ShareBar } from "@louver/ui/share-bar";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import type * as Html from "effect/ui/html/Html";

import type { ListedFlag } from "../../domain/flag-list.ts";
import { reasonsOf } from "../../domain/search.ts";
import { isOnAndOff } from "../../domain/serving.ts";
import type { Flag } from "../../domain/serving.ts";
import type { Translator } from "../../i18n.ts";
import { AppRoute } from "../../routes.ts";
import { Hits } from "./hits.ts";
import { StateIcon } from "./state-icon.ts";

export interface FlagRowOptions {
  readonly i18n: Translator;
  /** Enter in the search opens this flag. */
  readonly isBest: boolean;
  /** A list without groups shows the state in each row. */
  readonly isGrouped: boolean;
  readonly listed: ListedFlag;
  readonly now: Date;
  readonly personOf: (userId: string | null) => string;
  readonly projectKey: EntityKey;
  /** The search, to mark what it found. */
  readonly query: string;
}

const cell =
  "tablet:border-b tablet:border-line px-2 py-2.25 align-middle max-tablet:p-0";

const quiet = "truncate text-sm text-soft";

const variantName = (i18n: Translator, flag: Flag, id: string) => {
  if (!isOnAndOff(flag)) {
    return id;
  }

  const isOn = Arr.some(
    flag.variants,
    (variant) => variant.id === id && variant.value === true
  );

  return i18n.text(isOn ? "flags.variant.on" : "flags.variant.off");
};

const Shares = <M>(html: Html.H<M>, { i18n, listed }: FlagRowOptions) => {
  const { flag, serving } = listed;
  const { hasTargets, rules, shares, state } = serving;

  const active = Arr.filter(shares, ({ tone }) => tone !== "stone");

  if (state !== "partial") {
    return html.span
      .class(state !== "on" && "text-soft")
      .children(
        i18n.text(`flags.state.${state}`),
        !isOnAndOff(flag) &&
          Arr.map(active, ({ variant }) =>
            html.span.key(variant).class("text-soft").children(`, ${variant}`)
          )
      );
  }

  const parts = Arr.map(
    Arr.isReadonlyArrayNonEmpty(active) ? active : shares,
    ({ share, variant }) =>
      html.span
        .key(variant)
        .class("inline-block")
        .children(
          html.b
            .class("font-semibold tabular-nums")
            .children(i18n.percent(share)),
          ` ${variantName(i18n, flag, variant)}`
        )
  );

  const reasons = [
    ...(rules > 0 ? [i18n.text("flags.rules", { count: rules })] : []),
    ...(hasTargets ? [i18n.text("flags.exceptions")] : []),
  ];

  return html.span.children(
    Arr.intersperse(parts, ", "),
    Arr.map(reasons, (reason) =>
      html.span.key(reason).class("text-soft").children(`, ${reason}`)
    )
  );
};

const reasonLooks = {
  description: "",
  maintainer: "hidden @max-[1000px]/list:block",
  tag: "hidden @max-[1080px]/list:block",
  variant: "",
};

const Reasons = <M>(
  html: Html.H<M>,
  { i18n, listed, query }: FlagRowOptions
) => {
  const names = {
    description: "",
    maintainer: `${i18n.text("flags.column.maintainer")} `,
    tag: `${i18n.text("flags.column.tag")} `,
    variant: `${i18n.text("flags.variantHit")} `,
  };

  return Arr.map(reasonsOf(listed, query), ({ kind, text }) =>
    html.span
      .key(kind)
      .class("block text-sm text-pretty text-soft", reasonLooks[kind])
      .children(names[kind], Hits(html, text, query))
  );
};

/** A row of the flag list. The whole row leads to the flag. */
export const FlagRow = <M>(html: Html.H<M>, options: FlagRowOptions) => {
  const { i18n, isBest, isGrouped, listed, now, personOf, projectKey, query } =
    options;

  const { flag, maintainer, serving } = listed;
  const { changedAt, changedBy, shares, state } = serving;

  const time = i18n.dateTime(changedAt);
  const person = Option.map(changedBy, (userId) => personOf(userId));
  const stateName = i18n.text(`flags.state.${state}`);

  return html.tr
    .key(flag.id)
    .attr("role", "row")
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
          html.a
            .attr(
              "href",
              AppRoute.Flag.href({ params: { projectKey, flagKey: flag.key } })
            )
            .class(
              "me-1.5 font-semibold text-ink no-underline after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:rounded-md focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-ink"
            )
            .children(Hits(html, flag.name, query)),
          " ",
          html.span
            .class("inline-block max-w-full text-sm text-soft")
            .children(Hits(html, flag.key, query)),
          isBest &&
            html.kbd
              .attr("aria-hidden", "true")
              .class(
                "ms-1.5 -my-0.5 hidden h-4.5 place-items-center rounded-sm border border-edge px-1.25 align-middle font-sans text-[0.6875rem] text-soft group-has-[#flag-search:focus]/page:inline-grid pointer-coarse:hidden!"
              )
              .children("Enter"),
          Reasons(html, options)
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
                ? html.span
                    .attr("aria-hidden", "true")
                    .class("border-t-[1.5px] border-dashed border-edge")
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

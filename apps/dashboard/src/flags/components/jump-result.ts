import type { FlagOverviewSchema } from "@louver/contracts/flag/overview";
import type { EntityKey } from "@louver/contracts/key";
import type { EnvironmentSchema } from "@louver/contracts/project/environment";
import type { OtherUserSchema } from "@louver/contracts/user/listed-user";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import type * as Html from "effect/ui/html/Html";

import type { ListedFlag } from "../../domain/flag-list.ts";
import { jumpList } from "../../domain/jump-list.ts";
import { nameOf } from "../../projects/name-of.ts";
import type { Translator } from "../../texts/i18n.ts";
import { Hits, reasonHits } from "./hits.ts";
import { StateIcon } from "./state-icon.ts";

const everything = "/";

const JumpResult = <M>(
  html: Html.H<M>,
  options: {
    readonly current: Option.Option<EntityKey>;
    readonly i18n: Translator;
    readonly listed: ListedFlag;
    readonly query: string;
  }
) => {
  const { current, i18n, listed, query } = options;
  const { flag, serving } = listed;
  const state = i18n.text(`flags.state.${serving.state}`);

  const reasons = Arr.map(reasonHits(html, options), ({ parts }) =>
    html.span.children(parts)
  );

  const notes = Option.contains(current, flag.key)
    ? [html.span.children(i18n.text("jump.current")), ...reasons]
    : reasons;

  return [
    html.div
      .class(
        "flex items-center gap-x-3 max-tablet:flex-col max-tablet:items-stretch"
      )
      .children(
        html.span
          .class("flex min-w-0 flex-1 items-center gap-2 wrap-anywhere")
          .children(
            StateIcon(html, serving.state),
            html.span.children(
              html.span.class("sr-only").children(`${state}: `),
              Hits(html, flag.name, query)
            )
          ),
        html.span
          .class(
            "max-w-1/2 truncate text-sm text-soft max-tablet:max-w-full max-tablet:ps-5.5"
          )
          .children(Hits(html, flag.key, query))
      ),
    Arr.isArrayNonEmpty(notes) &&
      html.div
        .class("ps-5.5 text-sm text-pretty text-soft")
        .children(Arr.intersperse(notes, ", ")),
  ];
};

/**
 * The results of the search for a flag, in groups: the state of each flag, its name and key, and why
 * the search found it. The value of a result is the key of its flag. When there are more hits, the
 * last result leads to all of them, and its value is not a key.
 */
export const jumpResults = <M>(
  html: Html.H<M>,
  options: {
    /** The flag on the page. */
    readonly current: Option.Option<EntityKey>;
    readonly environment: typeof EnvironmentSchema.Type;
    readonly flags: readonly (typeof FlagOverviewSchema.Type)[];
    readonly i18n: Translator;
    /** The keys of the flags that the person opened, the last one first. */
    readonly opened: readonly EntityKey[];
    readonly people: readonly (typeof OtherUserSchema.Type)[];
    readonly query: string;
  }
) => {
  const { current, environment, flags, i18n, opened, people, query } = options;

  const { groups, total } = jumpList({
    current,
    flags,
    opened,
    query,
    environmentId: environment.id,
    language: i18n.language,
    nameOf: nameOf(people, i18n),
  });

  const results = Arr.map(groups, ({ kind, rows }) => ({
    items: Arr.map(rows, (listed) => ({
      content: JumpResult(html, { current, i18n, listed, query }),
      label: listed.flag.name,
      value: listed.flag.key,
    })),
    label: kind === "hits" ? undefined : i18n.text(`jump.${kind}`),
  }));

  const shown = Arr.flatMap(results, ({ items }) => items).length;
  const all = i18n.text("jump.all", { count: total });

  const more = {
    items: [
      {
        content: [html.span.class("font-semibold text-soft").children(all)],
        label: all,
        value: everything,
      },
    ],
  };

  return total > shown ? [...results, more] : results;
};

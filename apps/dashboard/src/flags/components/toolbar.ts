import type { ProjectSchema } from "@louver/contracts/project/project";
import type { UserSchema } from "@louver/contracts/user/user";
import { Button } from "@louver/ui/button";
import { Icon } from "@louver/ui/icon";
import * as Arr from "effect/Array";
import type * as Html from "effect/ui/html/Html";
import type * as Renderer from "effect/ui/Renderer";

import { isFiltered, withoutFilters } from "../../domain/filters.ts";
import { regrouped } from "../../domain/list-search.ts";
import { isSearch } from "../../domain/search.ts";
import { CreateFlag } from "../create/create-flag.ts";
import { FilterBar } from "./filter-bar.ts";
import type { FilterBarOptions } from "./filter-bar.ts";

/** The row above the table: the filters, how many flags there are, the groups and the new flag. */
export const Toolbar = <M>(
  html: Html.H<M>,
  options: FilterBarOptions<M> & {
    /** The number of flags has this name, to move the focus there. */
    readonly count: Renderer.Ref<HTMLParagraphElement>;
    readonly isGrouped: boolean;
    readonly project: typeof ProjectSchema.Type;
    readonly shown: number;
    readonly total: number;
    readonly user: typeof UserSchema.Type;
  }
) => {
  const { facets, i18n, isGrouped, onArrange, onReset, search, shown, total } =
    options;

  const isPart = isFiltered(search) || isSearch(search.query);

  return [
    html.div
      .class(
        "top-15 z-3 flex h-(--bar) items-start gap-2 bg-page px-6 pt-1 max-tablet:items-center max-tablet:px-4 max-tablet:pt-0 tablet:[@media(min-height:35.0625rem)]:sticky"
      )
      .children(
        FilterBar(html, options),
        html.p
          .ref(options.count)
          .attrs({ role: "status", tabindex: "-1" })
          .class(
            "me-2 rounded-sm leading-8 whitespace-nowrap text-soft tabular-nums tablet:ms-auto pointer-coarse:leading-11 max-tablet:me-auto"
          )
          .children(
            isPart
              ? i18n.text("flags.countOf", {
                  count: total,
                  shown: i18n.number(shown),
                })
              : i18n.text("flags.count", { count: total })
          ),
        Button(html, {
          onPress: onArrange({ ...search, ...regrouped(search) }),
          variant: "quiet",
        })
          .class(
            "text-soft aria-pressed:border-line aria-pressed:bg-sunk aria-pressed:text-ink max-tablet:hidden @max-[1180px]/list:px-1.75"
          )
          .attrs({
            "aria-pressed": `${isGrouped}`,
            title: i18n.text("flags.group"),
          })
          .children(
            Icon(html, "rows"),
            html.span
              .class("@max-[1180px]/list:sr-only")
              .children(i18n.text("flags.group"))
          ),
        CreateFlag(html, {
          props: { projectId: options.project.id, user: options.user },
        })
      ),
    isFiltered(search) &&
      html.div
        .class("flex items-center gap-3 px-4 pb-2 tablet:hidden")
        .children(
          html.p
            .class("min-w-0 flex-1 text-sm wrap-anywhere text-soft")
            .children(
              Arr.join(
                Arr.map(
                  Arr.filter(facets, ({ picked }) =>
                    Arr.isArrayNonEmpty(picked)
                  ),
                  ({ name, picked }) => `${name}: ${Arr.join(picked, ", ")}`
                ),
                " · "
              )
            ),
          Button(html, {
            onPress: onReset({ ...search, ...withoutFilters }),
            variant: "quiet",
          })
            .class("-me-3")
            .children(i18n.text("flags.filter.reset"))
        ),
  ];
};

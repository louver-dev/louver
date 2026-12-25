import type { EnvironmentId } from "@louver/contracts/id";
import type { EnvironmentSchema } from "@louver/contracts/project/environment";
import { CardLinks } from "@louver/ui/card-links";
import { TabLinks } from "@louver/ui/tab-links";
import { Tag } from "@louver/ui/tag";
import * as Arr from "effect/Array";
import * as Struct from "effect/Struct";
import type * as Html from "effect/ui/html/Html";

import { AppRoute } from "../../routes.ts";
import { segmentsTexts } from "../../texts/areas/segments/segments-texts.ts";
import type { Translator } from "../../texts/i18n.ts";

const searchOf = {
  history: { view: "history" },
  members: {},
  uses: { view: "uses" },
} as const;

/** The links to the same segment in other environments, and to its other parts. */
export const SegmentTabs = <M>(
  html: Html.H<M>,
  options: {
    /** How much each part has. */
    readonly counts: {
      readonly history: number | undefined;
      readonly uses: number;
    };
    readonly current: typeof EnvironmentSchema.Type;
    readonly environments: readonly (typeof EnvironmentSchema.Type)[];
    readonly hasDraft: (environmentId: EnvironmentId) => boolean;
    readonly i18n: Translator;
    readonly route: ReturnType<typeof AppRoute.Segment>;
    /** Who is in the segment in an environment. */
    readonly sizeIn: (environmentId: EnvironmentId) => string;
  }
) => {
  const { counts, current, environments, hasDraft, i18n, route, sizeIn } =
    options;

  const { params, search } = route;
  const { text } = segmentsTexts(i18n);

  return [
    html.div.class("mt-5").children(
      CardLinks(html, {
        items: Arr.map(environments, ({ id, key, name }) => ({
          children: [
            html.span
              .class(
                "flex items-center gap-x-1.75 gap-y-0.5 font-semibold max-tablet:flex-wrap"
              )
              .children(
                html.span.class("min-w-0 wrap-anywhere").children(name),
                hasDraft(id) && Tag(html).children(i18n.text("draft.name"))
              ),
            html.span
              .class("text-sm font-normal text-soft wrap-anywhere hyphens-auto")
              .children(sizeIn(id)),
          ],
          href: AppRoute.Segment.href({
            params,
            search: { ...search, env: key },
          }),
          isCurrent: id === current.id,
        })),
        label: i18n.text("flags.environment"),
      })
    ),
    html.div.class("mt-5").children(
      TabLinks(html, {
        items: Arr.map(["members", "uses", "history"] as const, (name) => ({
          count: name === "members" ? undefined : counts[name],
          href: AppRoute.Segment.href({
            params,
            search: { ...Struct.pick(search, ["env"]), ...searchOf[name] },
          }),
          isCurrent: name === (search.view ?? "members"),
          label: text(`view.${name}`),
        })),
        label: text("view.label"),
      })
    ),
  ];
};

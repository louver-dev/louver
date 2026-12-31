import type { SegmentUsesSchema } from "@louver/contracts/flag/list/segment-uses";
import type { EntityKey } from "@louver/contracts/key";
import type { EnvironmentSchema } from "@louver/contracts/project/environment";
import { TextLink } from "@louver/ui/text-link";
import * as Arr from "effect/Array";
import type * as Html from "effect/ui/html/Html";
import type * as Renderer from "effect/ui/Renderer";

import { StateIcon } from "#dashboard/flags/components/state-icon.ts";
import { AppRoute, flagRoute } from "#dashboard/routes.ts";
import { segmentsTexts } from "#dashboard/texts/areas/segments/segments-texts.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

export interface FlagLinksOptions {
  readonly environment: typeof EnvironmentSchema.Type;
  /** The link at this place gets the `ref`, to move the focus there. */
  readonly focus?: {
    readonly place: number;
    readonly ref: Renderer.Ref<HTMLAnchorElement>;
  };
  readonly i18n: Translator;
  /** Whether a line below the links says how many flags are left out. */
  readonly isCounted: boolean;
  /** The flags of an answer in this environment. */
  readonly place: (typeof SegmentUsesSchema.Type)["places"][number];
  readonly projectKey: EntityKey;
}

/** Links to flags in an environment, each with what the flag does there. */
export const FlagLinks = <M>(html: Html.H<M>, options: FlagLinksOptions) => {
  const { environment, focus, i18n, isCounted, place, projectKey } = options;
  const { count, flags } = place;
  const left = count - flags.length;

  return html.div.children(
    html.ul.class("grid gap-1.5").children(
      Arr.map(flags, ({ id, key, name, state }, index) => {
        const link = TextLink(html, {
          href: AppRoute.print(
            flagRoute({
              projectKey,
              flagKey: key,
              search: { env: environment.key },
            })
          ),
        });

        return html.li
          .key(id)
          .class("flex min-w-0 items-center gap-2 pointer-coarse:py-3")
          .children(
            StateIcon(html, state),
            (index === focus?.place ? link.ref(focus.ref) : link)
              .class("min-w-0 font-semibold wrap-anywhere")
              .children(name),
            html.span
              .class("flex-none text-sm text-soft")
              .children(i18n.text(`flags.state.${state}`))
          );
      })
    ),
    isCounted &&
      left > 0 &&
      html.p
        .class("mt-1.5 text-soft")
        .children(segmentsTexts(i18n).text("uses.left", { count: left }))
  );
};

import { servingIn } from "@louver/contracts/flag/serving";
import type { Flag } from "@louver/contracts/flag/serving";
import type { EnvironmentSchema } from "@louver/contracts/project/environment";
import { CardLinks } from "@louver/ui/card-links";
import * as Arr from "effect/Array";
import type * as Html from "effect/ui/html/Html";

import type { AllDraftsSchema } from "#dashboard/flag-config/drafts/all-drafts.ts";
import { DraftTag } from "#dashboard/flag-config/drafts/draft-marks.ts";
import { environmentHref } from "#dashboard/flag-config/page-address.ts";
import { StateIcon } from "#dashboard/flags/components/state-icon.ts";
import { servingWords } from "#dashboard/flags/serving-words.ts";
import type { AppRoute } from "#dashboard/routes.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

/** The environments with what the flag serves in each. A press shows the flag in that environment. */
export const EnvironmentTabs = <M>(
  html: Html.H<M>,
  options: {
    readonly current: typeof EnvironmentSchema.Type;
    readonly drafts: typeof AllDraftsSchema.Type;
    readonly environments: readonly (typeof EnvironmentSchema.Type)[];
    readonly flag: Flag;
    readonly i18n: Translator;
    readonly route: ReturnType<typeof AppRoute.Flag>;
  }
) => {
  const { current, drafts, environments, flag, i18n, route } = options;

  return CardLinks(html, {
    items: Arr.map(environments, ({ id, key, name }) => {
      const serving = servingIn(flag, id);
      const { notes, shares, state } = servingWords(i18n, flag, serving);

      const served = Arr.isReadonlyArrayEmpty(shares)
        ? [state]
        : Arr.map(shares, (share) => `${share.percent} ${share.name}`);

      return {
        children: [
          html.span
            .class(
              "flex items-center gap-x-1.75 gap-y-0.5 font-semibold max-tablet:flex-wrap"
            )
            .children(
              html.span
                .class("contents max-tablet:hidden")
                .children(StateIcon(html, serving.state)),
              html.span.class("min-w-0 wrap-anywhere").children(name),
              DraftTag(html, {
                drafts,
                i18n,
                place: {
                  environmentId: id,
                  flagId: flag.id,
                  projectId: flag.projectId,
                },
              })
            ),
          html.span
            .class(
              "ps-5.25 text-sm font-normal text-soft wrap-anywhere max-tablet:hidden"
            )
            .children(Arr.join([...served, ...notes], ", ")),
          html.span
            .class(
              "flex items-center gap-1 text-sm font-normal text-soft wrap-anywhere tablet:hidden"
            )
            .children(StateIcon(html, serving.state), state),
        ],
        href: environmentHref(route, key),
        isCurrent: id === current.id,
      };
    }),
    label: i18n.text("flags.environment"),
  });
};

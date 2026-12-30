import { servingIn } from "@louver/contracts/flag/serving";
import type { EntityKey } from "@louver/contracts/key";
import type { EnvironmentSchema } from "@louver/contracts/project/environment";
import * as Arr from "effect/Array";
import type * as Html from "effect/ui/html/Html";

import type { Flags } from "../../domain/live-flags.ts";
import { StateIcon } from "../../flags/components/state-icon.ts";
import { AppRoute, flagRoute } from "../../routes.ts";
import type { Translator } from "../../texts/i18n.ts";

export interface FlagLinksOptions {
  readonly environment: typeof EnvironmentSchema.Type;
  readonly flags: Flags;
  readonly i18n: Translator;
  readonly projectKey: EntityKey;
}

/** Links to flags in an environment, each with what the flag does there. */
export const FlagLinks = <M>(html: Html.H<M>, options: FlagLinksOptions) => {
  const { environment, flags, i18n, projectKey } = options;

  return html.ul.class("grid gap-1.5").children(
    Arr.map(flags, (flag) => {
      const { state } = servingIn(flag, environment.id);

      return html.li
        .key(flag.id)
        .class("flex min-w-0 items-center gap-2")
        .children(
          StateIcon(html, state),
          html.a
            .attr(
              "href",
              AppRoute.print(
                flagRoute({
                  projectKey,
                  flagKey: flag.key,
                  search: { env: environment.key },
                })
              )
            )
            .class(
              "min-w-0 font-semibold wrap-anywhere underline decoration-edge underline-offset-3 hover:decoration-ink pointer-coarse:py-2.5"
            )
            .children(flag.name),
          html.span
            .class("flex-none text-sm text-soft")
            .children(i18n.text(`flags.state.${state}`))
        );
    })
  );
};

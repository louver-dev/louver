import type { VariantInUse } from "@louver/contracts/flag/flag";
import type { EnvironmentSchema } from "@louver/contracts/project/environment";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import type * as Html from "effect/ui/html/Html";

import type { Translator } from "#dashboard/texts/i18n.ts";

/** Says where a variant is still in use that the form takes away. */
export const UsesNote = <M>(
  html: Html.H<M>,
  options: {
    readonly environments: readonly (typeof EnvironmentSchema.Type)[];
    readonly i18n: Translator;
    readonly uses: VariantInUse["uses"];
  }
) => {
  const { environments, i18n, uses } = options;

  const isolate = (text: string) =>
    html.bdi.class("font-semibold").children(text);

  return html.ul
    .attr("role", "alert")
    .class("text-danger")
    .children(
      Arr.map(uses, ({ environmentId, variant }) =>
        html.li.key(`${environmentId} ${variant}`).children(
          i18n.rich(
            "details.inUse",
            { environment: isolate, variant: isolate },
            {
              environment: Arr.findFirst(
                environments,
                ({ id }) => id === environmentId
              ).pipe(
                Option.map(({ name }) => name),
                Option.getOrElse(() => environmentId)
              ),
              variant,
            }
          )
        )
      )
    );
};

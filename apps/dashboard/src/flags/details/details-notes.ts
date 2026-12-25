import type { VariantInUse } from "@louver/contracts/flag/flag";
import type { EnvironmentSchema } from "@louver/contracts/project/environment";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Str from "effect/String";
import type * as Html from "effect/ui/html/Html";

import type { Translator } from "../../texts/i18n.ts";
import type { FlagFormState } from "../flag-form.ts";
import type { FormPartSchema } from "./rebase-form.ts";

/** Says what somebody else saved while the form was open, and which of it the form would replace. */
export const OthersNote = <M>(
  html: Html.H<M>,
  options: {
    readonly contested: readonly (typeof FormPartSchema.Type)[];
    readonly i18n: Translator;
    /** The details that are saved now. */
    readonly now: FlagFormState;
    readonly personOf: (userId: string | null) => string;
  }
) => {
  const { contested, i18n, now, personOf } = options;
  const { values } = now.fields;

  const valueNow = (part: typeof FormPartSchema.Type) => {
    if (part === "clientSide" || part === "variants") {
      return Option.none();
    }

    const text =
      part === "maintainer" ? personOf(now.maintainerId) : values[part];

    return Option.some(Str.isEmpty(text) ? i18n.text("details.empty") : text);
  };

  return html.div
    .class("rounded-md border border-line bg-sunk px-3 py-2.5 text-pretty")
    .children(
      html.p.children(
        i18n.text(
          Arr.isReadonlyArrayEmpty(contested)
            ? "details.updated"
            : "details.contested"
        )
      ),
      Arr.isReadonlyArrayNonEmpty(contested) &&
        html.ul.class("mt-1 list-disc ps-5").children(
          Arr.map(contested, (part) =>
            html.li
              .key(part)
              .class("wrap-anywhere")
              .children(
                i18n.text(`details.part.${part}`),
                Option.match(valueNow(part), {
                  onNone: () => false,
                  onSome: (value) =>
                    html.span
                      .class("text-soft")
                      .children(
                        ", ",
                        html.bdi.children(
                          i18n.text("details.contestedNow", { value })
                        )
                      ),
                })
              )
          )
        )
    );
};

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

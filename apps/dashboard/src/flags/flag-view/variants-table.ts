import { ShareSign } from "@louver/ui/share-bar";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import type * as Html from "effect/ui/html/Html";

import { tonedVariants } from "../../domain/variants.ts";
import type { WithVariants } from "../../domain/variants.ts";
import type { Translator } from "../../i18n.ts";
import { variantName } from "../variant-words.ts";

const encodeJson = Schema.encodeOption(
  Schema.fromJsonString(Schema.Json, { space: "  " })
);

const writeJson = (value: Schema.Json) =>
  Option.getOrElse(encodeJson(value), () => "");

const cell = "border-b border-line px-4 py-3 text-start align-top font-normal";

/** Every variant of a flag with the value that the code gets. */
export const VariantsTable = <M>(
  html: Html.H<M>,
  options: {
    readonly flag: WithVariants;
    readonly i18n: Translator;
    readonly offVariant: string;
  }
) => {
  const { flag, i18n, offVariant } = options;

  const findVariant = (id: string) =>
    Arr.filter(flag.variants, (variant) => variant.id === id);

  return html.div.class("rounded-lg border border-line bg-panel").children(
    html.table
      .attr("aria-label", i18n.text("flag.view.variants"))
      .class("w-full border-separate border-spacing-0")
      .children(
        html.thead
          .class("text-sm text-soft")
          .children(
            html.tr.children(
              html.th
                .attr("scope", "col")
                .class(cell, "w-2/5 py-2")
                .children(i18n.text("variants.name")),
              html.th
                .attr("scope", "col")
                .class(cell, "py-2")
                .children(i18n.text("variants.value"))
            )
          ),
        html.tbody.class("[&>tr:last-child>*]:border-b-0").children(
          Arr.flatMap(tonedVariants(flag, offVariant), ({ tone, variant }) =>
            Arr.map(findVariant(variant), ({ id, value }) =>
              html.tr.key(id).children(
                html.th
                  .attr("scope", "row")
                  .class(cell)
                  .children(
                    html.span
                      .class("flex items-baseline gap-2 font-semibold")
                      .children(
                        ShareSign(html, tone),
                        html.bdi
                          .class("min-w-0 wrap-anywhere")
                          .children(variantName(i18n, flag, id))
                      )
                  ),
                html.td
                  .class(cell)
                  .children(
                    html.code
                      .attr("translate", "no")
                      .class(
                        "block max-h-80 overflow-auto font-mono text-sm whitespace-pre-wrap wrap-anywhere"
                      )
                      .children(writeJson(value))
                  )
              )
            )
          )
        )
      )
  );
};

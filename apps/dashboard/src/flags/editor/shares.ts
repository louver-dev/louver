import type { Serve } from "@louver/core/ruleset/serve";
import { PercentInput } from "@louver/ui/percent-input";
import { ShareSign } from "@louver/ui/share-bar";
import * as Arr from "effect/Array";
import * as Equal from "effect/Equal";
import * as Option from "effect/Option";
import * as Result from "effect/Result";

import { tonedVariants } from "../../domain/variants.ts";
import { weightsOf, wholeWeight } from "../../flag-config/shares.ts";
import { readShare } from "../../flag-config/written-share.ts";
import { Outcomes } from "../rules/outcomes.ts";
import { variantName } from "../variant-words.ts";
import { EditorMessage } from "./editor-message.ts";
import type { EditorHtml, EditorView } from "./editor-view.ts";

const ShareFields = (
  html: EditorHtml,
  view: EditorView,
  options: {
    readonly place: Option.Option<string>;
    readonly serve: Extract<Serve, { readonly type: "rollout" }>;
  }
) => {
  const { config, flag, i18n, model } = view;
  const { place, serve } = options;

  const weights = weightsOf(
    serve,
    Arr.map(flag.variants, ({ id }) => id)
  );

  const typed = Option.filter(model.typedShare, (share) =>
    Equal.equals(share.place, place)
  );

  const problem = typed.pipe(
    Option.filter(({ hasLeft }) => hasLeft),
    Option.flatMap(({ text }) => Result.getFailure(readShare(text))),
    Option.map((found) => i18n.text(`editor.share.${found}`))
  );

  const errorId = `share-error-${Option.getOrElse(place, () => "everybody")}`;

  const fields = Arr.flatMap(
    tonedVariants(flag, config.offVariant),
    ({ tone, variant }) =>
      Arr.map(
        Arr.filter(weights, (share) => share.variant === variant),
        ({ weight }) => {
          const name = variantName(i18n, flag, variant);

          const own = Option.filter(
            typed,
            (share) => share.variant === variant
          );

          const isWrong = Option.isSome(own) && Option.isSome(problem);

          return html.li
            .key(variant)
            .class("flex min-h-8 items-center gap-2")
            .children(
              ShareSign(html, tone),
              html.bdi
                .class(
                  "min-w-0 flex-1 font-semibold wrap-anywhere",
                  weight === 0 && "text-soft"
                )
                .children(name),
              PercentInput(html, {
                errorId: isWrong ? errorId : undefined,
                key: variant,
                label: i18n.text("editor.share.label", { variant: name }),
                onLeave: EditorMessage.LeftShare(),
                onUpdate: (text) =>
                  EditorMessage.TypedShare({ place, text, variant }),
                value: own.pipe(
                  Option.map(({ text }) => text),
                  Option.getOrElse(() =>
                    i18n.percentNumber(weight / wholeWeight)
                  )
                ),
              })
            );
        }
      )
  );

  return html.div.children(
    html.ul.class("grid gap-1").children(fields),
    html.p
      .attr("id", errorId)
      .attr("role", "alert")
      .class("text-sm text-danger not-empty:pt-1")
      .children(Option.getOrElse(problem, () => "")),
    serve.kind !== "user" &&
      html.p
        .class("py-1 text-sm text-soft wrap-anywhere")
        .children(i18n.text("rules.byKind", { kind: serve.kind }))
  );
};

/**
 * What a row serves. A distribution has a field for the percent of every variant. When one share
 * changes, the others follow, so that all add up to 100.
 */
export const Shares = (
  html: EditorHtml,
  view: EditorView,
  options: { readonly place: Option.Option<string>; readonly serve: Serve }
) => {
  const { config, flag, i18n } = view;
  const { place, serve } = options;

  return serve.type === "rollout"
    ? ShareFields(html, view, { place, serve })
    : Outcomes(html, { flag, i18n, serve, offVariant: config.offVariant });
};

import type { Serve } from "@louver/core/ruleset/serve";
import { Choices } from "@louver/ui/choices";
import { TextField } from "@louver/ui/field";
import { SegmentedControl } from "@louver/ui/segmented-control";
import { ShareSign } from "@louver/ui/share-bar";
import * as Arr from "effect/Array";
import * as Equal from "effect/Equal";
import * as Option from "effect/Option";

import { tonedVariants } from "../../domain/variants.ts";
import { ConfigEdit } from "../../flag-config/config-edit.ts";
import { isKind } from "../../flag-config/targets.ts";
import { variantName } from "../variant-words.ts";
import { EditorMessage } from "./editor-message.ts";
import type { EditorHtml, EditorView } from "./editor-view.ts";

const heaviest = (
  { split }: Extract<Serve, { readonly type: "rollout" }>,
  fallback: string
) =>
  Arr.reduce(split, { variant: fallback, weight: 0 }, (best, share) =>
    share.weight > best.weight ? share : best
  ).variant;

/** What a rule serves: one variant for everybody, or a distribution whose shares stand beside the rule. */
export const ServeFields = (
  html: EditorHtml,
  view: EditorView,
  options: { readonly place: Option.Option<string>; readonly serve: Serve }
) => {
  const { config, flag, i18n, model } = view;
  const { place, serve } = options;
  const { offVariant } = config;
  const name = `serve-${Option.getOrElse(place, () => "everybody")}`;

  const alone =
    serve.type === "variant" ? serve.variant : heaviest(serve, offVariant);

  const typedKind = Option.filter(model.typedKind, (typed) =>
    Equal.equals(typed.place, place)
  );

  const isKindWrong = Option.exists(
    typedKind,
    ({ hasLeft, text }) => hasLeft && !isKind(text)
  );

  const pick = (variant: string) =>
    EditorMessage.Edited({
      edit: ConfigEdit.PickedVariant({ place, variant }),
    });

  return html.div.class("grid justify-items-start gap-3").children(
    html.div.class("flex flex-wrap items-center gap-x-3 gap-y-2").children(
      html.span
        .class("font-semibold")
        .children(
          i18n.text(
            Option.isNone(place) ? "editor.everybodyGets" : "editor.theyGet"
          )
        ),
      SegmentedControl(html, {
        items: [
          { label: i18n.text("editor.oneVariant"), value: "variant" },
          { label: i18n.text("editor.distribution"), value: "rollout" },
        ],
        key: name,
        label: i18n.text("editor.serveLabel"),
        onPick: (type) =>
          type === "rollout"
            ? EditorMessage.Edited({
                edit: ConfigEdit.DividedShares({ place }),
              })
            : pick(alone),
        value: serve.type,
      })
    ),
    serve.type === "variant"
      ? Choices(html, {
          name,
          isLabelHidden: true,
          items: Arr.map(
            tonedVariants(flag, offVariant),
            ({ tone, variant }) => ({
              isPicked: serve.variant === variant,
              label: variantName(i18n, flag, variant),
              sign: ShareSign(html, tone),
              value: variant,
            })
          ),
          label: i18n.text("editor.oneVariant"),
          onPick: pick,
        })
      : html.div.class("grid gap-1.5").children(
          html.p
            .class("max-w-[60ch] text-pretty text-soft")
            .children(i18n.text("editor.distributionHint")),
          html.div.class("w-48").children(
            TextField(html, {
              element: html.input
                .attrs({
                  autocapitalize: "none",
                  autocomplete: "off",
                  autocorrect: "off",
                  list: "known-kinds",
                  spellcheck: "false",
                })
                .on("blur", EditorMessage.LeftKind()),
              error: isKindWrong ? i18n.text("editor.gap.kind") : undefined,
              key: `${name}-kind`,
              label: i18n.text("editor.divideBy"),
              onUpdate: (text) => EditorMessage.TypedKind({ place, text }),
              value: typedKind.pipe(
                Option.map(({ text }) => text),
                Option.getOrElse(() => serve.kind)
              ),
            })
          )
        )
  );
};

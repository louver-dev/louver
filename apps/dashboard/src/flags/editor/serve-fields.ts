import { tonedVariants } from "@louver/contracts/flag/variants";
import { Choices } from "@louver/ui/choices";
import { TextField } from "@louver/ui/field";
import { SegmentedControl } from "@louver/ui/segmented-control";
import { ShareSign } from "@louver/ui/share-bar";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";

import { ConfigEdit } from "#dashboard/flag-config/config-edit.ts";
import { serveFields } from "#dashboard/flag-config/editable/broken-fields.ts";
import { gapOfServe } from "#dashboard/flag-config/editable/serve.ts";
import type { EditableServe } from "#dashboard/flag-config/editable/serve.ts";
import { isKind } from "#dashboard/flag-config/targets/targets.ts";
import { variantName } from "#dashboard/flags/variant-words.ts";
import { editorTexts } from "#dashboard/texts/areas/editor/editor-texts.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

import { EditorMessage } from "./editor-message.ts";
import type { EditorHtml, EditorView } from "./editor-view.ts";
import { nextField } from "./next-focus.ts";

const heaviest = (
  { split }: Extract<EditableServe, { readonly type: "rollout" }>,
  fallback: string
) =>
  Arr.reduce(split, { variant: fallback, weight: 0 }, (best, share) =>
    share.weight > best.weight ? share : best
  ).variant;

const staysText = (i18n: Translator, kind: string) =>
  kind === "user"
    ? editorTexts(i18n).text("distributionStays.person")
    : editorTexts(i18n).text("distributionStays.kind", { kind });

/** What a rule serves: one variant for everybody, or a distribution whose shares stand beside the rule. */
export const ServeFields = (
  html: EditorHtml,
  view: EditorView,
  options: {
    readonly place: Option.Option<string>;
    readonly row: string;
    readonly serve: EditableServe;
  }
) => {
  const { config, flag, i18n, model } = view;
  const { place, row, serve } = options;
  const { offVariant } = config;
  const name = `serve ${row}`;
  const field = serveFields(row).kind;

  const alone =
    serve.type === "variant" ? serve.variant : heaviest(serve, offVariant);

  const isKindWrong =
    Option.exists(gapOfServe(serve), ({ gap }) => gap === "kind") &&
    Arr.contains(model.left, field);

  const pick = (variant: string) =>
    EditorMessage.EditedConfig({
      edit: ConfigEdit.PickedVariant({ place, variant }),
    });

  return html.div.class("grid justify-items-start gap-3").children(
    html.div.class("flex flex-wrap items-center gap-x-3 gap-y-2").children(
      html.span
        .class("font-semibold")
        .children(
          editorTexts(i18n).text(
            Option.isNone(place) ? "everybodyGets" : "theyGet"
          )
        ),
      (flag.variants.length > 1 || serve.type === "rollout") &&
        SegmentedControl(html, {
          items: [
            { label: editorTexts(i18n).text("oneVariant"), value: "variant" },
            { label: editorTexts(i18n).text("distribution"), value: "rollout" },
          ],
          key: name,
          label: editorTexts(i18n).text("serveLabel"),
          onPick: (type) =>
            type === "rollout"
              ? EditorMessage.EditedConfig({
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
          label: editorTexts(i18n).text("oneVariant"),
          onPick: pick,
        })
      : html.div.class("grid gap-1.5").children(
          html.p
            .class("max-w-[60ch] text-pretty text-soft")
            .children(
              Arr.join(
                [
                  editorTexts(i18n).text("distributionHint"),
                  ...(isKind(serve.kind) ? [staysText(i18n, serve.kind)] : []),
                ],
                " "
              )
            ),
          html.div.class("w-48").children(
            TextField(html, {
              element: nextField(html, view, { field, row }).input.attr(
                "list",
                "known-kinds"
              ),
              error: isKindWrong
                ? editorTexts(i18n).text("gap.kind")
                : undefined,
              key: `${name}-kind`,
              label: editorTexts(i18n).text("divideBy"),
              onUpdate: (kind) =>
                EditorMessage.EditedConfig({
                  edit: ConfigEdit.PickedKind({ kind, place }),
                }),
              value: serve.kind,
            })
          )
        )
  );
};

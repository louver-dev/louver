import { tonedVariants } from "@louver/contracts/flag/variants";
import { wholeWeight } from "@louver/contracts/ruleset/serve";
import { ErrorText } from "@louver/ui/error-text";
import { PercentInput } from "@louver/ui/percent-input";
import { ShareSign } from "@louver/ui/share-bar";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";

import { ConfigEdit } from "#dashboard/flag-config/config-edit.ts";
import { serveFields } from "#dashboard/flag-config/editable/broken-fields.ts";
import { gapOfServe } from "#dashboard/flag-config/editable/serve.ts";
import type { EditableServe } from "#dashboard/flag-config/editable/serve.ts";
import { weightsOf } from "#dashboard/flag-config/shares.ts";
import { Outcomes } from "#dashboard/flags/rules/outcomes.ts";
import { variantName } from "#dashboard/flags/variant-words.ts";
import { editorTexts } from "#dashboard/texts/areas/editor/editor-texts.ts";

import { EditorMessage } from "./editor-message.ts";
import type { EditorHtml, EditorView } from "./editor-view.ts";
import { nextField } from "./next-focus.ts";

/** What a row serves, and its place: the id of its rule, or nothing for everybody else. */
export interface SharesOptions<S extends EditableServe> {
  readonly place: Option.Option<string>;
  readonly row: string;
  readonly serve: S;
}

const ShareFields = (
  html: EditorHtml,
  view: EditorView,
  options: SharesOptions<Extract<EditableServe, { readonly type: "rollout" }>>
) => {
  const { config, flag, i18n, model } = view;
  const { place, row, serve } = options;
  const errorId = `share-error-${encodeURIComponent(row)}`;

  const weights = weightsOf(
    serve,
    Arr.map(flag.variants, ({ id }) => id)
  );

  const wrong = Option.flatMap(gapOfServe(serve), (found) =>
    found.gap === "share" &&
    Arr.contains(model.left, serveFields(row).shareOf(found.variant))
      ? Option.some(found)
      : Option.none()
  );

  const Share = ({
    tone,
    variant,
  }: ReturnType<typeof tonedVariants>[number]) => {
    const field = serveFields(row).shareOf(variant);
    const name = variantName(i18n, flag, variant);

    const weight = Arr.findFirst(
      weights,
      (share) => share.variant === variant
    ).pipe(
      Option.map((share) => share.weight),
      Option.getOrElse(() => 0)
    );

    const typed = Option.filter(
      serve.typed,
      (share) => share.variant === variant
    );

    const isWrong = Option.exists(wrong, (found) => found.variant === variant);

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
          element: nextField(html, view, { field, row }).input,
          errorId: isWrong ? errorId : undefined,
          key: variant,
          label: editorTexts(i18n).text("share.label", { variant: name }),
          onUpdate: (text) =>
            EditorMessage.EditedConfig({
              edit: ConfigEdit.ChangedShare({ place, text, variant }),
            }),
          value: Option.match(typed, {
            onNone: () => i18n.percentNumber(weight / wholeWeight),
            onSome: ({ text }) => text,
          }),
        })
      );
  };

  return html.div.children(
    html.ul
      .class("grid gap-1")
      .children(
        Arr.map(tonedVariants(flag, config.offVariant), (toned) => Share(toned))
      ),
    ErrorText(html)
      .attr("id", errorId)
      .class("pt-1 text-sm")
      .children(
        Option.map(wrong, ({ problem }) =>
          editorTexts(i18n).text(`share.${problem}`)
        ).pipe(Option.getOrUndefined)
      ),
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
  { place, row, serve }: SharesOptions<EditableServe>
) => {
  const { config, flag, i18n } = view;

  return serve.type === "rollout" && flag.variants.length > 1
    ? ShareFields(html, view, { place, row, serve })
    : Outcomes(html, { flag, i18n, serve, offVariant: config.offVariant });
};

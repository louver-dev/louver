import { Button } from "@louver/ui/button";
import { ErrorText } from "@louver/ui/error-text";
import { Tag } from "@louver/ui/tag";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import type * as Html from "effect/ui/html/Html";

import { BusyStatus } from "#dashboard/components/form/busy-status.ts";
import { canUndo, undoDraft } from "#dashboard/flag-config/draft-edit.ts";
import { changesIn } from "#dashboard/flag-config/draft.ts";
import type { Draft } from "#dashboard/flag-config/draft.ts";
import { everybodyRow, ruleRow } from "#dashboard/flag-config/rows.ts";
import type { changeWords } from "#dashboard/flags/change-words.ts";
import { everybodyText } from "#dashboard/flags/condition-words.ts";
import { editorTexts } from "#dashboard/texts/areas/editor/editor-texts.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

/** Whether the button to undo is still there after the next undo. */
export const canUndoTwice = (draft: Draft) => canUndo(undoDraft(draft));

/** What a draft changes in one line, and what a person can do with it. */
export const DraftBar = <M>(
  html: Html.H<M>,
  options: {
    readonly draft: Draft;
    readonly i18n: Translator;
    readonly isSaving: boolean;
    readonly onComplete: (row: string) => M;
    readonly onDiscard: M;
    readonly onReview: M;
    readonly onUndo: M;
    readonly problem: Option.Option<string>;
    readonly words: readonly ReturnType<typeof changeWords>[];
  }
) => {
  const { draft, i18n, isSaving, problem, words } = options;
  const everybody = everybodyText(i18n, draft.config);
  const gap = Arr.head(changesIn(draft).unfinished);
  const more = words.length - 1;

  const line = Option.match(gap, {
    onNone: () =>
      html.span.children(
        Arr.map(Arr.take(words, 1), ({ after, before, title }) => {
          const values = Arr.getSomes([before, after]);

          return html.span.key("first").children(
            html.span.class("font-semibold").children(title),
            Arr.map(values, (value, index) =>
              html.span
                .key(`${index}`)
                .class("text-soft")
                .children(
                  index === 0 ? ": " : " → ",
                  html.bdi
                    .class(index === values.length - 1 && "text-ink")
                    .children(value)
                )
            )
          );
        }),
        more > 0 &&
          html.span
            .class("text-soft")
            .children(
              ` ${editorTexts(i18n).text("draft.more", { count: more })}`
            )
      ),
    onSome: ({ gap: missing, rule }) =>
      html.span.children(
        editorTexts(i18n).text(`draft.unfinished.${missing}`, {
          row: Option.match(rule, {
            onNone: () =>
              editorTexts(i18n).text("draft.unfinished.everybody", {
                everybody,
              }),
            onSome: ({ place }) =>
              editorTexts(i18n).text("draft.unfinished.rule", {
                place: `${place}`,
              }),
          }),
        })
      ),
  });

  return html.div
    .class("flex flex-wrap items-center gap-x-3 gap-y-2.5")
    .children(
      BusyStatus(html, { i18n, isBusy: isSaving }),
      Tag(html).children(i18n.text("draft.name")),
      html.div
        .class("min-w-52 flex-1 text-pretty")
        .children(
          html.p.class("line-clamp-2 wrap-anywhere").children(line),
          ErrorText(html).class("mt-1").children(Option.getOrUndefined(problem))
        ),
      html.div.class("flex flex-wrap gap-1.5 max-tablet:w-full").children(
        Button(html, {
          busy: isSaving,
          onPress: options.onDiscard,
          variant: "quiet",
        }).children(editorTexts(i18n).text("draft.discard")),
        canUndo(draft) &&
          Button(html, { onPress: options.onUndo, variant: "quiet" }).children(
            editorTexts(i18n).text("draft.undo")
          ),
        Option.match(gap, {
          onNone: () =>
            Button(html, {
              onPress: options.onReview,
              variant: "primary",
            })
              .key("review")
              .attr("aria-keyshortcuts", "Control+Enter Meta+Enter")
              .children(
                words.length === 1
                  ? editorTexts(i18n).text("draft.change")
                  : editorTexts(i18n).text("draft.changes", {
                      count: words.length,
                    })
              ),
          onSome: ({ rule }) =>
            Button(html, {
              onPress: options.onComplete(
                Option.match(rule, {
                  onNone: () => everybodyRow,
                  onSome: ({ id }) => ruleRow(id),
                })
              ),
              variant: "primary",
            })
              .key("complete")
              .children(
                Option.match(rule, {
                  onNone: () =>
                    editorTexts(i18n).text("draft.completeEverybody", {
                      everybody,
                    }),
                  onSome: ({ place }) =>
                    editorTexts(i18n).text("draft.complete", {
                      place: `${place}`,
                    }),
                })
              ),
        })
      )
    );
};

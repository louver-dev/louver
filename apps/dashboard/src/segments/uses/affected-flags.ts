import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";

import {
  FindUses,
  rowsInDialog,
} from "#dashboard/projects/queries/segments/find-uses.ts";
import { segmentsTexts } from "#dashboard/texts/areas/segments/segments-texts.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

import { FlagLinks } from "./flag-links.ts";
import { UsesAnswer } from "./uses-answer.ts";
import { UsesPlaceSchema, usesFound, usesQuestion } from "./uses-place.ts";

const activeUses = (place: typeof UsesPlaceSchema.Type) =>
  usesQuestion(place, { onlyOn: true, rows: rowsInDialog });

/** What a change of the segment does right after the save: it changes who gets what from these flags, unless they are off. */
export const AffectedFlags = Html.component({
  message: Schema.Never,
  model: Schema.Struct({}),
  name: "AffectedFlags",
  props: UsesPlaceSchema,
  queries: {
    uses: {
      args: ({ props }) => activeUses(props),
      query: FindUses,
      restore: false,
    },
  },
  reads: { i18n: Texts },
}).make({
  init: () => ({}),
  update: (state) => state.model,
  view: (html) => {
    const { environment, projectKey } = html.props;
    const { i18n } = html.reads;
    const { text } = segmentsTexts(i18n);
    const { uses } = html.queries;
    const place = AsyncResult.isFailure(uses) ? Option.none() : usesFound(uses);

    const answer = Option.match(place, {
      onNone: () => text("uses.activeNone"),
      onSome: ({ count }) => text("uses.active", { count }),
    });

    return html.section.class("mt-4 border-t border-line pt-4").children(
      html.div.class("not-last:mb-2").children(
        UsesAnswer(html, {
          props: { answer, question: activeUses(html.props) },
        })
      ),
      Option.match(place, {
        onNone: () => false,
        onSome: (known) =>
          FlagLinks(html, {
            environment,
            i18n,
            projectKey,
            isCounted: true,
            place: known,
          }),
      })
    );
  },
});

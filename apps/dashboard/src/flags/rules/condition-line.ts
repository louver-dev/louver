import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import type * as Html from "effect/ui/html/Html";

import type { EditableCondition } from "#dashboard/flag-config/editable/condition.ts";
import { conditionWords } from "#dashboard/flags/condition-words.ts";
import type { ConditionWordsOptions } from "#dashboard/flags/condition-words.ts";

/** The conditions of a rule as one sentence, with the values in bold. */
export const ConditionLine = <M>(
  html: Html.H<M>,
  options: ConditionWordsOptions & {
    readonly conditions: readonly EditableCondition[];
  }
) => {
  const { conditions, i18n } = options;

  if (Arr.isReadonlyArrayEmpty(conditions)) {
    return html.span.class("text-soft").children(i18n.text("rules.always"));
  }

  return html.span.children(
    Arr.map(conditions, (condition, index) => {
      const { operator, subject, value } = conditionWords(condition, options);

      return html.span.key(`${index}`).children(
        index > 0 &&
          html.span
            .class("text-soft")
            .children(` ${i18n.text("condition.and")} `),
        html.bdi.children(subject),
        ` ${operator}`,
        Option.match(value, {
          onNone: () => [],
          onSome: (text) => [
            " ",
            html.b.class("font-bold").children(html.bdi.children(text)),
          ],
        })
      );
    })
  );
};

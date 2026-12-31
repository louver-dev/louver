import { isMatch } from "@louver/contracts/list/search";
import { Button } from "@louver/ui/button";
import { TextField } from "@louver/ui/field";
import { Icon } from "@louver/ui/icon";
import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as Option from "effect/Option";
import * as Str from "effect/String";
import * as Html from "effect/ui/html/Html";

import { readTexts, writeTexts } from "#dashboard/domain/written-values.ts";
import { FlagForm } from "#dashboard/flags/flag-form.ts";
import type { FlagFormState } from "#dashboard/flags/flag-form.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

const mostSuggestions = 6;

/** The input for the tags. It gets the focus back after a person took a suggestion. */
export const TagsInput = Html.ref("TagsInput", "input");

/** The last tag that a person typed, unless they have put a comma after it. */
export const begunTag = (text: string) =>
  Arr.last(readTexts(text)).pipe(
    Option.filter(() => !/,\s*$/u.test(text)),
    Option.getOrElse(() => "")
  );

const suggestTags = (text: string, tags: readonly string[]) => {
  const words = readTexts(text);
  const last = begunTag(text);
  const begun = Arr.contains(tags, last) ? "" : last;
  const fits = isMatch(begun);
  const finished = Str.isEmpty(begun) ? words : Arr.dropRight(words, 1);

  return Fn.pipe(
    Arr.filter(tags, (tag) => !Arr.contains(finished, tag) && fits(tag)),
    Arr.take(mostSuggestions),
    Arr.map((tag) => ({ tag, text: writeTexts([...finished, tag]) }))
  );
};

/** The tags of a flag with commas between them, and the ones of other flags to add with one press. */
export const TagsField = <M>(
  html: Html.H<M>,
  options: {
    readonly form: FlagFormState;
    readonly i18n: Translator;
    readonly onEdit: (edit: typeof FlagForm.Edit.Type) => M;
    /** The tags of the project that have what the person has begun to type. */
    readonly tags: readonly string[];
  }
) => {
  const { form, i18n, onEdit, tags } = options;
  const text = form.fields.values.tags;
  const suggestions = suggestTags(text, tags);

  return html.div.children(
    TextField(html, {
      element: html.input.attr("autocomplete", "off").ref(TagsInput),
      error: FlagForm.problem(form, "tags").pipe(
        Option.map((problem) => i18n.text(`createFlag.${problem}`)),
        Option.getOrUndefined
      ),
      hint: i18n.text("details.tagsHint"),
      key: "tags",
      label: i18n.text("createFlag.tags"),
      onUpdate: (typed) =>
        onEdit(FlagForm.Edit.Typed({ field: "tags", text: typed })),
      value: text,
    }),
    Arr.isReadonlyArrayNonEmpty(suggestions) &&
      html.div
        .attrs({
          "aria-label": i18n.text("details.projectTags"),
          role: "group",
        })
        .class("mt-1 -ms-3 flex flex-wrap")
        .children(
          Arr.map(suggestions, ({ tag, text: next }) =>
            Button(html, {
              onPress: onEdit(FlagForm.Edit.TookTag({ text: next })),
              variant: "quiet",
            })
              .key(tag)
              .class("max-w-full text-soft")
              .children(
                Icon(html, "plus"),
                html.bdi.class("truncate").children(tag)
              )
          )
        )
  );
};

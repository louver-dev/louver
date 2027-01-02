import { TextField } from "@louver/ui/field";
import { Form } from "@louver/ui/form";
import * as Option from "effect/Option";
import * as Str from "effect/String";
import type * as Html from "effect/ui/html/Html";

import { FormEnd } from "#dashboard/components/form/form-end.ts";
import { writeTexts } from "#dashboard/domain/written-values.ts";
import { contextKeysTexts } from "#dashboard/texts/areas/context-keys/context-keys-texts.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

import { KeyForm } from "./key-form.ts";
import type { KeyFormState } from "./key-form.ts";
import { searchProblemText } from "./search-problem.ts";
import type { SearchProblemSchema } from "./search-problem.ts";

/** The form that asks for a key and its kind. Its button says "Search". */
export const KeyFields = <M>(
  html: Html.H<M>,
  options: {
    readonly form: KeyFormState;
    readonly i18n: Translator;
    /** Whether Louver deletes a key now. Until then, the person cannot change the fields. */
    readonly isDeleting: boolean;
    readonly isSearching: boolean;
    readonly onChange: (change: {
      readonly field: "key" | "kind";
      readonly value: string;
    }) => M;
    readonly onSubmit: M;
    /** Why the last search did not work. */
    readonly problem: Option.Option<typeof SearchProblemSchema.Type>;
  }
) => {
  const { form, i18n, isDeleting, isSearching } = options;
  const { onChange, onSubmit, problem } = options;
  const { text } = contextKeysTexts(i18n);

  const field = (name: "key" | "kind") => ({
    element: html.input
      .attrs({
        autocapitalize: "none",
        autocomplete: "off",
        autocorrect: "off",
        readonly: isDeleting ? "" : undefined,
        spellcheck: "false",
      })
      .class("font-mono"),
    error: KeyForm.problem(form, name).pipe(
      Option.map((wrong) => text(wrong)),
      Option.getOrUndefined
    ),
    key: name,
    label: text(name),
    onUpdate: (value: string) => onChange({ field: name, value }),
    value: form.values[name],
  });

  return Form(html, {
    children: [
      html.div
        .class(
          "grid grid-cols-[minmax(0,1fr)_9rem] items-start gap-4 max-tablet:grid-cols-1"
        )
        .children(
          TextField(html, {
            ...field("key"),
            hint: text("keyHint"),
            note:
              Str.trim(form.values.key) === form.values.key
                ? ""
                : text("keySpaces", { key: writeTexts([form.values.key]) }),
          }),
          TextField(html, field("kind"))
        ),
      FormEnd(html, {
        i18n,
        error: problem.pipe(
          Option.map((one) => searchProblemText(i18n, one)),
          Option.getOrUndefined
        ),
        isBusy: isDeleting || isSearching,
        submit: text("search"),
        variant: "primary",
      }),
    ],
    element: html.form
      .attrs({ "aria-label": text("title"), novalidate: "" })
      .class("grid max-w-150 gap-4"),
    onSubmit,
  });
};

import { TextField } from "@louver/ui/field";
import * as Option from "effect/Option";
import type * as Html from "effect/ui/html/Html";

import { NameForm } from "#dashboard/components/form/name-form.ts";
import type { NameFormState } from "#dashboard/components/form/name-form.ts";
import { settingsTexts } from "#dashboard/texts/areas/settings/settings-texts.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

/** The field of a `NameForm` for the name of the project or of something in it. */
export const NameField = <M>(
  html: Html.H<M>,
  options: Pick<
    Parameters<typeof TextField<M>>[1],
    "hint" | "isLabelHidden"
  > & {
    readonly form: NameFormState;
    readonly i18n: Translator;
    readonly onChange: (name: string) => M;
    /** Why the server refused the name. */
    readonly refused?: string | undefined;
  }
) => {
  const { form, hint, i18n, isLabelHidden, onChange, refused } = options;

  return TextField(html, {
    hint,
    isLabelHidden,
    element: html.input.attr("autocomplete", "off"),
    error: NameForm.problem(form).pipe(
      Option.map((why) => settingsTexts(i18n).text(why)),
      Option.getOrElse(() => refused)
    ),
    key: "name",
    label: i18n.text("form.name"),
    onUpdate: onChange,
    value: form.values.name,
  });
};

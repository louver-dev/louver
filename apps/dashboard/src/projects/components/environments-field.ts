import { CheckList } from "@louver/ui/choices";
import * as Arr from "effect/Array";
import type * as Html from "effect/ui/html/Html";

import { newProjectTexts } from "../../texts/areas/new-project/new-project-texts.ts";
import type { Translator } from "../../texts/i18n.ts";
import { environmentNames } from "../first-environments.ts";

const without = (names: readonly string[], name: string) =>
  Arr.filter(names, (other) => other !== name);

/** The question with which environments a project starts. `picked` has the names of the checked ones. */
export const EnvironmentsField = <M>(
  html: Html.H<M>,
  options: {
    readonly i18n: Translator;
    readonly onPick: (names: readonly string[]) => M;
    readonly picked: readonly string[];
  }
) => {
  const { i18n, onPick, picked } = options;
  const texts = newProjectTexts(i18n);
  const isPicked = (name: string) => Arr.contains(picked, name);

  return html.fieldset
    .attr("aria-describedby", "environments-hint")
    .class("min-w-0")
    .children(
      html.legend.class("font-semibold").children(texts.text("environments")),
      html.p
        .id("environments-hint")
        .class("mb-1.5 text-pretty text-soft")
        .children(texts.text("environmentsHint")),
      CheckList(html, {
        items: Arr.map(environmentNames, (name) => ({
          isPicked: isPicked(name),
          label: name,
          value: name,
        })),
        onPick: (name) =>
          onPick(
            isPicked(name) ? without(picked, name) : Arr.append(picked, name)
          ),
      })
    );
};

import * as Schema from "effect/Schema";
import * as Head from "effect/ui/Head";
import * as Html from "effect/ui/html/Html";

import { Page } from "#dashboard/components/page.ts";
import { CreateProject } from "#dashboard/projects/components/create-project.ts";
import { newProjectTexts } from "#dashboard/texts/areas/new-project/new-project-texts.ts";
import { Texts } from "#dashboard/texts/i18n.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

const titleOf = (
  i18n: Translator,
  { isFirst }: { readonly isFirst: boolean }
) => newProjectTexts(i18n).text(isFirst ? "first" : "title");

/** Creates a project. `isFirst` is for an installation that has none. */
export const NewProjectPage = Html.component({
  message: Schema.Never,
  model: Schema.Struct({}),
  name: "NewProjectPage",
  props: Schema.Struct({ isFirst: Schema.Boolean }),
  reads: { i18n: Texts },
}).make({
  head: ({ props, reads }) => [Head.title(titleOf(reads.i18n, props))],
  init: () => ({}),
  update: (state) => state.model,
  view: (html) => {
    const { i18n } = html.reads;

    return Page(html, {
      children: [
        html.p
          .class("mb-6 max-w-[68ch] text-pretty text-soft")
          .children(newProjectTexts(i18n).text("lead")),
        CreateProject(html, {}),
      ],
      title: titleOf(i18n, html.props),
    });
  },
});

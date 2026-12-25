import { EntityKeySchema } from "@louver/contracts/key";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Head from "effect/ui/Head";
import * as Html from "effect/ui/html/Html";
import * as Router from "effect/ui/Router";

import { Page } from "../components/page.ts";
import { CreateProject } from "../projects/components/create-project.ts";
import { AppRoute } from "../routes.ts";
import { Texts } from "../texts/i18n.ts";
import type { Translator } from "../texts/i18n.ts";

const titleOf = (
  i18n: Translator,
  { canCreate }: { readonly canCreate: boolean }
) => i18n.text(canCreate ? "createProject.title" : "createProject.none");

/** Leads to the flags of the first project. An installation without a project starts here. */
export const HomePage = Html.component({
  message: Schema.Never,
  model: Schema.Struct({}),
  name: "HomePage",
  props: Schema.Struct({
    canCreate: Schema.Boolean,
    firstProjectKey: Schema.optional(EntityKeySchema),
  }),
  reads: { i18n: Texts },
}).make({
  head: ({ props, reads }) => [Head.title(titleOf(reads.i18n, props))],
  init: (state) =>
    state.props.firstProjectKey === undefined
      ? {}
      : state.set({}).run(
          Router.replace(
            AppRoute,
            AppRoute.Flags({
              params: { projectKey: state.props.firstProjectKey },
            })
          ).pipe(Command.asNoop)
        ),
  update: (state) => state.model,
  view: (html) => {
    const { canCreate, firstProjectKey } = html.props;
    const { i18n } = html.reads;

    return firstProjectKey === undefined
      ? Page(html, {
          children: [
            html.p
              .class("mb-6 max-w-[68ch] text-soft")
              .children(
                i18n.text(
                  canCreate ? "createProject.lead" : "createProject.waiting"
                )
              ),
            canCreate && CreateProject(html, {}),
          ],
          title: titleOf(i18n, html.props),
        })
      : html.div();
  },
});

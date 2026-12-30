import { EntityKeySchema } from "@louver/contracts/key";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Head from "effect/ui/Head";
import * as Html from "effect/ui/html/Html";
import * as Router from "effect/ui/Router";

import { Page } from "#dashboard/components/page.ts";
import { AppRoute } from "#dashboard/routes.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

/** Leads to the flags of the project. A person without a project learns whom to ask. */
export const HomePage = Html.component({
  message: Schema.Never,
  model: Schema.Struct({}),
  name: "HomePage",
  props: Schema.Struct({ projectKey: Schema.optional(EntityKeySchema) }),
  reads: { i18n: Texts },
}).make({
  head: ({ reads }) => [Head.title(reads.i18n.text("noProject.title"))],
  init: (state) =>
    state.props.projectKey === undefined
      ? {}
      : state
          .set({})
          .run(
            Router.replace(
              AppRoute,
              AppRoute.Flags({ params: { projectKey: state.props.projectKey } })
            ).pipe(Command.asNoop)
          ),
  update: (state) => state.model,
  view: (html) => {
    const { i18n } = html.reads;

    return html.props.projectKey === undefined
      ? Page(html, {
          children: [
            html.p
              .class("max-w-[68ch] text-soft")
              .children(i18n.text("noProject.text")),
          ],
          title: i18n.text("noProject.title"),
        })
      : html.div();
  },
});

import { EntityKeySchema } from "@louver/contracts/key";
import { LinkButton } from "@louver/ui/button";
import * as Schema from "effect/Schema";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";

import { Notice } from "#dashboard/components/notice.ts";
import { StateFrame } from "#dashboard/components/page-state/state-frame.ts";
import { reportMissingPage } from "#dashboard/components/placeholder/missing-page.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

const MissingEnvironmentNoDeps = Html.component({
  message: Schema.Never,
  model: Schema.Struct({}),
  name: "MissingEnvironment",
  props: Schema.Struct({
    environmentKey: EntityKeySchema,
    href: Schema.String,
    otherName: Schema.String,
  }),
  reads: { i18n: Texts },
}).make({
  init: () => ({}),
  update: (state) => state.model,
  view: (html) => {
    const { environmentKey, href, otherName } = html.props;
    const { i18n } = html.reads;

    return StateFrame(html, {
      children: [
        Notice(html, {
          action: [
            LinkButton(html, { href }).children(
              i18n.text("flags.missingEnvironment.open", { name: otherName })
            ),
          ],
          lead: i18n.text("flags.missingEnvironment.lead", {
            key: environmentKey,
          }),
          size: "page",
          title: i18n.text("flags.missingEnvironment.title"),
        }),
      ],
      size: "page",
      state: "missing",
    });
  },
});

/**
 * Takes the place of the flags when the address names an environment that the project does not have.
 * The link to `href` shows the same page in the environment `otherName`. The server answers with the
 * status 404.
 */
export const MissingEnvironment = MissingEnvironmentNoDeps.pipe(
  Component.provide(reportMissingPage)
);

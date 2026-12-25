import { ProjectSchema } from "@louver/contracts/project/project";
import { UserSchema } from "@louver/contracts/user/user";
import * as Schema from "effect/Schema";
import * as Head from "effect/ui/Head";
import * as Html from "effect/ui/html/Html";

import { Page } from "../../components/page.ts";
import { Upcoming } from "../../components/upcoming.ts";
import { CreateFlag } from "../../flags/components/create-flag.ts";
import { Texts } from "../../i18n.ts";

export const FlagsPage = Html.component({
  message: Schema.Never,
  model: Schema.Struct({}),
  name: "FlagsPage",
  props: Schema.Struct({ project: ProjectSchema, user: UserSchema }),
  reads: { i18n: Texts },
}).make({
  head: ({ reads }) => [Head.title(reads.i18n.text("upcoming.flags.title"))],
  init: () => ({}),
  update: (state) => state.model,
  view: (html) => {
    const { project, user } = html.props;
    const { i18n } = html.reads;

    return Page(html, {
      children: [
        html.div.class("mb-5 flex justify-end").children(
          CreateFlag(html, {
            props: { projectId: project.id, userId: user.id },
          })
        ),
        Upcoming(html, { i18n, area: "flags" }),
      ],
      title: i18n.text("upcoming.flags.title"),
    });
  },
});

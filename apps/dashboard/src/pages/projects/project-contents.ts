import { ProjectSchema } from "@louver/contracts/project/project";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";

import { liveItems } from "../../api/known-items.ts";
import { WatchFlags } from "../../flags/queries/watch-flags.ts";
import { ListEnvironments } from "../../projects/queries/list-environments.ts";
import { settingsTexts } from "../../texts/areas/settings/settings-texts.ts";
import { Texts } from "../../texts/i18n.ts";

/** Says how many flags and environments a project has. It stays empty until both are known. */
export const ProjectContents = Html.component({
  message: Schema.Never,
  model: Schema.Struct({}),
  name: "ProjectContents",
  props: Schema.Struct({ project: ProjectSchema }),
  queries: {
    environments: {
      args: ({ props }) => ({ projectId: props.project.id }),
      query: ListEnvironments,
    },
    flags: {
      args: ({ props }) => ({ projectId: props.project.id }),
      query: WatchFlags,
      restore: false,
    },
  },
  reads: { i18n: Texts },
}).make({
  init: () => ({}),
  update: (state) => state.model,
  view: (html) => {
    const { environments, flags } = html.queries;
    const texts = settingsTexts(html.reads.i18n);

    return html.p
      .attr("role", "status")
      .class("mt-3 font-semibold text-pretty empty:hidden")
      .children(
        AsyncResult.all({ environments, flags: liveItems(flags) }).pipe(
          AsyncResult.value,
          Option.map((known) =>
            texts.text("project.contents", {
              environments: texts.text("project.environments", {
                count: known.environments.length,
              }),
              flags: texts.text("project.flags", { count: known.flags.length }),
            })
          ),
          Option.getOrUndefined
        )
      );
  },
});

import { ProjectSchema } from "@louver/contracts/project/project";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { loadAgain } from "#dashboard/components/page-state/load.ts";
import { CountFlags } from "#dashboard/flags/queries/count-flags.ts";
import { KeptCurrent } from "#dashboard/projects/components/kept-current.ts";
import {
  ListEnvironments,
  ofProject,
} from "#dashboard/projects/queries/project/list-environments.ts";
import { WatchVersion } from "#dashboard/projects/queries/project/watch-version.ts";
import { settingsTexts } from "#dashboard/texts/areas/settings/settings-texts.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

const Message = UiSchema.TaggedEnum({ FoundOutdated: {} });

const RefreshCount = loadAgain("settings/RefreshCount", CountFlags);

/** Says how many flags and environments a project has. It stays empty until both are known. */
export const ProjectContents = Html.component({
  message: Message,
  model: Schema.Struct({}),
  name: "ProjectContents",
  props: Schema.Struct({ project: ProjectSchema }),
  queries: {
    environments: { args: ofProject, query: ListEnvironments },
    flags: { args: ofProject, query: CountFlags, restore: false },
    version: { args: ofProject, query: WatchVersion, restore: false },
  },
  reads: { i18n: Texts },
}).make({
  init: () => ({}),
  update: { FoundOutdated: (state) => state.run(RefreshCount.make()) },
  view: (html) => {
    const { environments, flags, version } = html.queries;
    const texts = settingsTexts(html.reads.i18n);

    return html.div.class("contents").children(
      html.p
        .attr("role", "status")
        .class("mt-3 font-semibold text-pretty empty:hidden")
        .children(
          AsyncResult.all({ environments, flags }).pipe(
            AsyncResult.value,
            Option.map((known) =>
              texts.text("project.contents", {
                environments: texts.text("project.environments", {
                  count: known.environments.length,
                }),
                flags: texts.text("project.flags", {
                  count: known.flags.total,
                }),
              })
            ),
            Option.getOrUndefined
          )
        ),
      KeptCurrent(html, {
        newest: version,
        onOutdated: Message.FoundOutdated(),
        shown: flags,
      })
    );
  },
});

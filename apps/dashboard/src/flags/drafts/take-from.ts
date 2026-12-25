import { FlagOverviewSchema } from "@louver/contracts/flag/overview";
import { EnvironmentIdSchema } from "@louver/contracts/id";
import { EnvironmentSchema } from "@louver/contracts/project/environment";
import { FlagConfigSchema } from "@louver/contracts/ruleset/flag";
import { Button } from "@louver/ui/button";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { Texts } from "../../i18n.ts";
import { RunLoadConfig } from "./run-load-config.ts";

const Events = UiSchema.TaggedEnum({ Took: { config: FlagConfigSchema } });

const Message = UiSchema.TaggedEnum({
  Failed: {},
  Loaded: { config: FlagConfigSchema },
  PressedEnvironment: { id: EnvironmentIdSchema },
});

const TakeFromNoDeps = Html.component({
  events: Events,
  message: Message,
  model: Schema.Struct({
    hasFailed: Schema.Boolean,
    source: Schema.Option(EnvironmentIdSchema),
  }),
  name: "TakeFrom",
  props: Schema.Struct({
    environments: Schema.Array(EnvironmentSchema),
    flag: FlagOverviewSchema,
  }),
  reads: { i18n: Texts },
}).make({
  init: () => ({ hasFailed: false, source: Option.none() }),
  update: {
    Failed: (state) => state.evolve({ hasFailed: true }),
    Loaded: (state, { config }) => state.emit(Events.Took({ config })),
    PressedEnvironment: (state, { id }) => {
      const { flag } = state.props;

      return state.set({ hasFailed: false, source: Option.some(id) }).run(
        RunLoadConfig.make({
          environmentId: id,
          flagId: flag.id,
          projectId: flag.projectId,
        }).pipe(
          Command.match({
            onFailure: () => Message.Failed(),
            onSuccess: ({ config }) => Message.Loaded({ config }),
          })
        )
      );
    },
  },
  view: (html, { hasFailed, source }) => {
    const { environments } = html.props;
    const { i18n } = html.reads;
    const isLoading = html.isRunning(RunLoadConfig);

    return html.div
      .attrs({ "aria-label": i18n.text("draft.takeFrom"), role: "group" })
      .class("mt-3 flex flex-wrap items-center gap-1.5")
      .children(
        html.span
          .class("me-1 text-sm text-soft")
          .children(i18n.text("draft.takeFrom")),
        Arr.map(environments, ({ id, name }) =>
          Button(html, {
            busy: isLoading && Option.contains(source, id),
            onPress: Message.PressedEnvironment({ id }),
            variant: "quiet",
          })
            .key(id)
            .children(name)
        ),
        html.p
          .attr("role", "alert")
          .class("text-danger")
          .children(hasFailed && i18n.text("draft.takeFromFailed"))
      );
  },
});

/** Puts the saved configuration of another environment into the draft. `environments` are the other ones of the project. */
export const TakeFrom = TakeFromNoDeps.pipe(
  Component.provide(RunLoadConfig.live)
);

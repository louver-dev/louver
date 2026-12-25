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

import { isSameConfig } from "../../flag-config/config-changes.ts";
import { Texts } from "../../i18n.ts";
import { RunLoadConfig } from "./run-load-config.ts";

const Events = UiSchema.TaggedEnum({ Took: { config: FlagConfigSchema } });

const Message = UiSchema.TaggedEnum({
  Failed: {},
  Loaded: { config: FlagConfigSchema },
  PressedEnvironment: { id: EnvironmentIdSchema },
});

const isSameAs = (
  present: Option.Option<typeof FlagConfigSchema.Type>,
  config: typeof FlagConfigSchema.Type
) => Option.exists(present, (known) => isSameConfig(known, config));

const TakeFromNoDeps = Html.component({
  events: Events,
  message: Message,
  model: Schema.Struct({
    hasFailed: Schema.Boolean,
    same: Schema.Option(FlagConfigSchema),
    source: Schema.Option(EnvironmentIdSchema),
  }),
  name: "TakeFrom",
  props: Schema.Struct({
    environments: Schema.Array(EnvironmentSchema),
    flag: FlagOverviewSchema,
    present: Schema.Option(FlagConfigSchema),
  }),
  reads: { i18n: Texts },
}).make({
  init: () => ({
    hasFailed: false,
    same: Option.none(),
    source: Option.none(),
  }),
  update: {
    Failed: (state) => state.evolve({ hasFailed: true }),
    Loaded: (state, { config }) =>
      isSameAs(state.props.present, config)
        ? state.evolve({ same: Option.some(config) })
        : state.emit(Events.Took({ config })),
    PressedEnvironment: (state, { id }) => {
      const { flag } = state.props;

      const next = state.set({
        hasFailed: false,
        same: Option.none(),
        source: Option.some(id),
      });

      return next.run(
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
  view: (html, { hasFailed, same, source }) => {
    const { environments, present } = html.props;
    const { i18n } = html.reads;
    const isLoading = html.isRunning(RunLoadConfig);

    const twin = same.pipe(
      Option.filter((config) => isSameAs(present, config)),
      Option.flatMap(() =>
        Arr.findFirst(environments, ({ id }) => Option.contains(source, id))
      )
    );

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
          .children(hasFailed && i18n.text("draft.takeFromFailed")),
        html.p
          .attr("role", "status")
          .class("text-soft")
          .children(
            twin.pipe(
              Option.map(({ name }) =>
                i18n.text("draft.takeFromSame", { name })
              ),
              Option.getOrElse(() => "")
            )
          )
      );
  },
});

/**
 * Puts the saved configuration of another environment into the draft, or says that it is the same.
 * `environments` are the other ones of the project, and `present` is what the person sees now, or
 * nothing while the draft is not finished.
 */
export const TakeFrom = TakeFromNoDeps.pipe(
  Component.provide(RunLoadConfig.live)
);

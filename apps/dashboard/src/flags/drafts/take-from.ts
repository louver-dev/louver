import { FlagOverviewSchema } from "@louver/contracts/flag/overview";
import { EnvironmentIdSchema } from "@louver/contracts/id";
import { EnvironmentSchema } from "@louver/contracts/project/environment";
import { FlagConfigSchema } from "@louver/contracts/ruleset/flag";
import { Button } from "@louver/ui/button";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { revisionIn } from "../../domain/serving.ts";
import { Texts } from "../../i18n.ts";
import { GetConfig } from "../queries/get-config.ts";

const Events = UiSchema.TaggedEnum({ Took: { config: FlagConfigSchema } });

const Message = UiSchema.TaggedEnum({
  Loaded: { config: FlagConfigSchema },
  PressedEnvironment: { id: EnvironmentIdSchema },
});

/** Puts the saved configuration of another environment into the draft. */
export const TakeFrom = Html.component({
  events: Events,
  message: Message,
  model: Schema.Struct({ source: Schema.optionalKey(EnvironmentIdSchema) }),
  name: "TakeFrom",
  props: Schema.Struct({
    /** The other environments of the project. */
    environments: Schema.Array(EnvironmentSchema),
    flag: FlagOverviewSchema,
  }),
  queries: {
    source: {
      args: ({ model: { source }, props: { flag } }) =>
        source === undefined
          ? undefined
          : {
              environmentId: source,
              flagId: flag.id,
              projectId: flag.projectId,
              revision: revisionIn(flag, source),
            },
      onChange: (result) =>
        result.waiting
          ? undefined
          : AsyncResult.value(result).pipe(
              Option.map(({ config }) => Message.Loaded({ config })),
              Option.getOrUndefined
            ),
      query: GetConfig,
    },
  },
  reads: { i18n: Texts },
}).make({
  init: () => ({}),
  update: {
    Loaded: (state, { config }) => state.set({}).emit(Events.Took({ config })),
    PressedEnvironment: (state, { id }) => state.set({ source: id }),
  },
  view: (html, { source }) => {
    const { environments } = html.props;
    const { i18n } = html.reads;
    const { source: loaded } = html.queries;

    return html.div
      .attrs({ "aria-label": i18n.text("draft.takeFrom"), role: "group" })
      .class("mt-3 flex flex-wrap items-center gap-1.5")
      .children(
        html.span
          .class("me-1 text-sm text-soft")
          .children(i18n.text("draft.takeFrom")),
        Arr.map(environments, ({ id, name }) =>
          Button(html, {
            busy: source === id && loaded.waiting,
            onPress: Message.PressedEnvironment({ id }),
            variant: "quiet",
          })
            .key(id)
            .children(name)
        ),
        html.p
          .attr("role", "alert")
          .class("text-danger")
          .children(
            AsyncResult.isFailure(loaded) &&
              !loaded.waiting &&
              i18n.text("draft.takeFromFailed")
          )
      );
  },
});

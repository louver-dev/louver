import { FlagOverviewSchema } from "@louver/contracts/flag/overview";
import { EnvironmentIdSchema } from "@louver/contracts/id";
import { EnvironmentSchema } from "@louver/contracts/project/environment";
import { FlagConfigSchema } from "@louver/contracts/ruleset/flag";
import { Button } from "@louver/ui/button";
import { ErrorText } from "@louver/ui/error-text";
import * as Arr from "effect/Array";
import * as Equal from "effect/Equal";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as HtmlCommand from "effect/ui/html/HtmlCommand";
import * as UiSchema from "effect/ui/UiSchema";

import { BusyStatus } from "#dashboard/components/form/busy-status.ts";
import { WhenChanged } from "#dashboard/components/page-state/when-changed.ts";
import { isSameConfig } from "#dashboard/flag-config/config-changes.ts";
import { DraftSchema, changesIn } from "#dashboard/flag-config/draft.ts";
import type { Draft } from "#dashboard/flag-config/draft.ts";
import { EditableConfigSchema } from "#dashboard/flag-config/editable/config.ts";
import { editorTexts } from "#dashboard/texts/areas/editor/editor-texts.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

import { RunLoadConfig } from "./run-load-config.ts";

const Group = Html.ref("TakeFrom", "div");

const Events = UiSchema.TaggedEnum({
  TookConfig: { config: FlagConfigSchema },
});

const Message = UiSchema.TaggedEnum({
  ChangedWork: {},
  FailedRunLoadConfig: {},
  PressedAnyway: { config: FlagConfigSchema },
  PressedEnvironment: { id: EnvironmentIdSchema },
  SucceededRunLoadConfig: { config: FlagConfigSchema },
});

const Answer = UiSchema.TaggedEnum({
  Changed: { config: FlagConfigSchema },
  Failed: {},
  Same: { config: FlagConfigSchema },
});

const isSameAs = (draft: Draft, config: typeof FlagConfigSchema.Type) => {
  const { finished, unfinished } = changesIn(draft);

  return Arr.isReadonlyArrayEmpty(unfinished) && isSameConfig(finished, config);
};

const workIn = (draft: Draft) =>
  changesIn(draft).isChanged ? Option.some(draft.config) : Option.none();

const TakeFromNoDeps = Html.component({
  events: Events,
  message: Message,
  model: Schema.Struct({
    answer: Schema.Option(Answer),
    source: Schema.Option(EnvironmentIdSchema),
    work: Schema.Option(EditableConfigSchema),
  }),
  name: "TakeFrom",
  props: Schema.Struct({
    draft: DraftSchema,
    environments: Schema.Array(EnvironmentSchema),
    flag: FlagOverviewSchema,
  }),
  reads: { i18n: Texts },
  restore: false,
}).make({
  init: () => ({
    answer: Option.none(),
    source: Option.none(),
    work: Option.none(),
  }),
  update: {
    ChangedWork: (state) =>
      state.evolve({
        answer: Option.filter(
          (answer) =>
            !Answer.guards.Changed(answer) ||
            changesIn(state.props.draft).isChanged
        ),
      }),
    FailedRunLoadConfig: (state) =>
      state.evolve({ answer: Option.some(Answer.Failed()) }),
    PressedAnyway: (state, { config }) =>
      state
        .evolve({ answer: Option.none() })
        .emit(Events.TookConfig({ config }))
        .run(HtmlCommand.focus(Group, () => Component.noop)),
    PressedEnvironment: (state, { id }) => {
      const { draft, flag } = state.props;

      const next = state.set({
        answer: Option.none(),
        source: Option.some(id),
        work: workIn(draft),
      });

      return next.run(
        RunLoadConfig.make({
          environmentId: id,
          flagId: flag.id,
          projectId: flag.projectId,
        }).pipe(
          Command.match({
            onFailure: () => Message.FailedRunLoadConfig(),
            onSuccess: ({ config }) =>
              Message.SucceededRunLoadConfig({ config }),
          })
        )
      );
    },
    SucceededRunLoadConfig: (state, { config }) => {
      const { draft } = state.props;
      const work = workIn(draft);

      if (isSameAs(draft, config)) {
        return state.evolve({ answer: Option.some(Answer.Same({ config })) });
      }

      return Option.isSome(work) && !Equal.equals(work, state.model.work)
        ? state.evolve({ answer: Option.some(Answer.Changed({ config })) })
        : state.emit(Events.TookConfig({ config }));
    },
  },
  view: (html, { answer, source }) => {
    const { draft, environments } = html.props;
    const { i18n } = html.reads;
    const isLoading = html.isRunning(RunLoadConfig);

    const from = Arr.findFirst(environments, ({ id }) =>
      Option.contains(source, id)
    ).pipe(
      Option.map(({ name }) => name),
      Option.getOrElse(() => "")
    );

    const same = answer.pipe(
      Option.filter(Answer.guards.Same),
      Option.filter(({ config }) => isSameAs(draft, config)),
      Option.map(() =>
        editorTexts(i18n).text("draft.takeFromSame", { name: from })
      )
    );

    const changed = Option.filter(answer, Answer.guards.Changed);

    return html.div
      .ref(Group)
      .attrs({
        "aria-label": editorTexts(i18n).text("draft.takeFrom"),
        role: "group",
        tabindex: "-1",
      })
      .class(
        "mt-3 flex flex-wrap items-center gap-1.5 wrap-anywhere outline-none"
      )
      .children(
        WhenChanged(html, {
          onEmit: { ChangedValue: () => Message.ChangedWork() },
          props: { value: changesIn(draft).isChanged },
        }),
        BusyStatus(html, { i18n, isBusy: isLoading }),
        html.span
          .class("me-1 text-sm text-soft")
          .children(editorTexts(i18n).text("draft.takeFrom")),
        Arr.map(environments, ({ id, name }) =>
          Button(html, {
            busy: isLoading && Option.contains(source, id),
            onPress: Message.PressedEnvironment({ id }),
            variant: "quiet",
          })
            .key(id)
            .children(name)
        ),
        ErrorText(html).children(
          Option.exists(answer, Answer.guards.Failed) &&
            editorTexts(i18n).text("draft.takeFromFailed")
        ),
        html.div
          .attr("role", "status")
          .class(
            "flex flex-wrap items-center gap-x-3 gap-y-1.5 text-soft",
            Option.isSome(changed) && "w-full"
          )
          .children(
            Option.getOrElse(same, () => ""),
            Option.isSome(changed) && [
              html.p.children(editorTexts(i18n).text("draft.takeFromChanged")),
              Button(html, {
                onPress: Message.PressedAnyway({
                  config: changed.value.config,
                }),
              }).children(
                editorTexts(i18n).text("draft.takeFromAnyway", { name: from })
              ),
            ]
          )
      );
  },
});

/**
 * Puts the saved configuration of another environment into the draft, or says that it is the same.
 * When the person changes something while it loads, their changes stay until they decide. The
 * `environments` are the other ones of the project, and `draft` is what the person sees now.
 */
export const TakeFrom = TakeFromNoDeps.pipe(
  Component.provide(RunLoadConfig.live)
);

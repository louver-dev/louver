import { ProjectFlagSchema, VariantInUse } from "@louver/contracts/flag/flag";
import { FlagOverviewSchema } from "@louver/contracts/flag/overview";
import { EnvironmentSchema } from "@louver/contracts/project/environment";
import { MentionedPeopleSchema } from "@louver/contracts/user/person-name";
import { Button } from "@louver/ui/button";
import { Dialog } from "@louver/ui/dialog";
import { Form, focusInvalid } from "@louver/ui/form";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { DialogButtons } from "#dashboard/components/form/dialog-buttons.ts";
import { WhenChanged } from "#dashboard/components/page-state/when-changed.ts";
import { FlagForm } from "#dashboard/flags/flag-form.ts";
import { SayUnsaved } from "#dashboard/session/take-back.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

import { DetailsFields, showNotes } from "./details-fields.ts";
import { focusAddVariant, focusAfter } from "./focus-after.ts";
import {
  RefreshTags,
  RetriedTags,
  loadedTags,
  tagQueries,
} from "./project-tags.ts";
import {
  FormPartSchema,
  catchUp,
  send,
  stillContested,
} from "./rebase-form.ts";
import {
  FlagProblem,
  RefusalSchema,
  flagProblemOf,
  refusalText,
  refuseForm,
} from "./refusal.ts";
import { RunUpdateFlag } from "./run-update-flag.ts";
import { spareVariants } from "./variant-fields.ts";

const { uses } = VariantInUse.fields;

const Message = UiSchema.TaggedEnum({
  ArrivedRevision: {},
  EditedForm: { edit: FlagForm.Edit },
  FailedRunUpdateFlag: { problem: FlagProblem },
  SubmittedForm: {},
  SucceededRunUpdateFlag: { flag: ProjectFlagSchema },
  Toggled: { isOpen: Schema.Boolean },
  WaitedLong: {},
});

const FormElement = Html.ref("EditDetailsForm", "form");

const done = { isSaving: false, sent: Option.none() };

const start = (flag: typeof FlagOverviewSchema.Type) => ({
  base: flag,
  contested: Option.none(),
  form: FlagForm.open(flag),
  isPartlySaved: false,
  refusal: Option.none(),
  uses: [],
  ...done,
});

const ModelSchema = Schema.Struct({
  base: FlagOverviewSchema,
  contested: FormPartSchema.pipe(Schema.Array, Schema.Option),
  form: FlagForm.Schema,
  isOpen: Schema.Boolean,
  isPartlySaved: Schema.Boolean,
  isSaving: Schema.Boolean,
  refusal: Schema.Option(RefusalSchema),
  sent: Schema.Option(
    Schema.Struct({
      base: FlagOverviewSchema,
      form: FlagForm.Schema,
      parts: Schema.Array(FormPartSchema),
    })
  ),
  uses,
});

const newest = (
  known: typeof FlagOverviewSchema.Type,
  saved: typeof ProjectFlagSchema.Type
) => (saved.revision > known.revision ? { ...known, ...saved } : known);

const EditDetailsNoDeps = Html.component({
  message: Message,
  model: ModelSchema,
  name: "EditDetails",
  props: Schema.Struct({
    environments: Schema.Array(EnvironmentSchema),
    flag: FlagOverviewSchema,
    people: MentionedPeopleSchema,
  }),
  queries: tagQueries,
  reads: { i18n: Texts },
  restore: (model) =>
    model.isOpen
      ? { ...model, isSaving: false }
      : { ...start(model.base), isOpen: false },
}).make({
  init: ({ props }) => ({ ...start(props.flag), isOpen: false }),
  update: {
    ArrivedRevision: (state) => {
      const { base, isOpen } = state.model;
      const { flag } = state.props;

      if (!isOpen || flag.revision <= base.revision) {
        return state.model;
      }

      const { hasNews, isSaved, model } = catchUp(state.model, flag);

      const next = state.set({
        ...model,
        isOpen: !isSaved,
        refusal: Option.none(),
      });

      return hasNews ? next.run(showNotes) : next;
    },
    EditedForm: (state, { edit }) =>
      state
        .evolve({ form: FlagForm.edit(edit) })
        .run(...focusAfter(state, edit)),
    FailedRunUpdateFlag: (state, { problem }) => {
      const { base, form, isOpen, sent } = state.model;

      if (!isOpen) {
        const { isSaved } = catchUp(state.model, state.props.flag);
        const closed = state.set({ ...start(base), isOpen });

        return isSaved || Option.isNone(sent)
          ? closed
          : closed.run(SayUnsaved.make());
      }

      const next = state.evolve({
        ...refuseForm(form, problem),
        isSaving: false,
        uses: FlagProblem.is("UsedVariants")(problem) ? problem.uses : [],
      });

      return FlagProblem.is("Invalid")(problem)
        ? next.run(focusInvalid(FormElement))
        : next.run(showNotes);
    },
    SubmittedForm: (state) => {
      const { base } = state.model;
      const form = FlagForm.submit(state.model.form);

      const next = state.evolve({
        form,
        isPartlySaved: false,
        refusal: Option.none(),
        uses: [],
      });

      if (spareVariants(form, FlagForm.open(base)) > 0) {
        return next.run(focusAddVariant);
      }

      return Option.match(FlagForm.details(form), {
        onNone: () => next,
        onSome: ({ key: _, ...details }) =>
          next
            .evolve({
              isSaving: true,
              sent: Option.some(send(state.model, form)),
            })
            .run(
              RunUpdateFlag.make({
                ...details,
                expectedRevision: base.revision,
                flagId: base.id,
                projectId: base.projectId,
              }).pipe(
                Command.match({
                  onFailure: (error) =>
                    Message.FailedRunUpdateFlag({
                      problem: flagProblemOf(error),
                    }),
                  onSuccess: (flag) => Message.SucceededRunUpdateFlag({ flag }),
                })
              )
            ),
      });
    },
    SucceededRunUpdateFlag: (state, { flag }) => {
      const { base, isOpen, sent } = state.model;

      if (Option.isNone(sent)) {
        return state.model;
      }

      const saved = newest(base, flag);

      if (!isOpen) {
        return state.set({ ...start(saved), isOpen });
      }

      const { isSaved, model } = catchUp(state.model, saved, {
        isAnswered: true,
      });

      const next = state.set({
        ...model,
        isOpen: !isSaved,
        isPartlySaved: !isSaved,
        ...done,
      });

      return isSaved ? next : next.run(showNotes);
    },
    Toggled: (state, { isOpen }) => {
      const { base, isSaving, sent } = state.model;

      if (!isOpen) {
        return state.set({
          ...start(base),
          ...(isSaving &&
            sent.pipe(
              Option.map((save) => ({ base: save.base, form: save.form })),
              Option.getOrUndefined
            )),
          isOpen,
          isSaving,
          sent: Option.filter(sent, () => isSaving),
        });
      }

      const flag = newest(state.props.flag, base);
      const { hasNews, isSaved, model } = catchUp(state.model, flag);

      if (isSaved || Option.isNone(sent)) {
        return state.set({ ...start(flag), isOpen }).run(RefreshTags.make());
      }

      const next = state.set({ ...model, isOpen }).run(RefreshTags.make());

      return hasNews ? next.run(showNotes) : next;
    },
    WaitedLong: (state) => state.run(RefreshTags.make()),
  },
  view: (html, { uses: found, ...model }) => {
    const { base, form, isOpen, isPartlySaved, refusal } = model;
    const { environments, flag, people } = html.props;
    const { i18n } = html.reads;

    return html.div.class("contents").children(
      WhenChanged(html, {
        onEmit: { ChangedValue: () => Message.ArrivedRevision() },
        props: { value: flag.revision },
      }),
      RetriedTags(html, { onRetry: Message.WaitedLong(), tags: html.queries }),
      Dialog(html, {
        isOpen,
        children: (close) => [
          Form(html, {
            children: [
              ...DetailsFields(html, {
                environments,
                form,
                i18n,
                isPartlySaved,
                people,
                projectId: flag.projectId,
                refusal: Option.map(refusal, (text) =>
                  refusalText(i18n, text, environments)
                ),
                contested: stillContested(model),
                now: FlagForm.open(base),
                tags: loadedTags(html.queries),
                onEdit: (edit) => Message.EditedForm({ edit }),
                uses: found,
              }),
              DialogButtons(html, {
                close,
                i18n,
                confirm: i18n.text("details.save"),
                isBusy: html.isRunning(RunUpdateFlag),
              }),
            ],
            element: html.form
              .ref(FormElement)
              .attr("novalidate", "")
              .class("mt-4 grid gap-4"),
            onSubmit: Message.SubmittedForm(),
          }),
        ],
        onToggle: (isNextOpen) => Message.Toggled({ isOpen: isNextOpen }),
        title: i18n.text("details.open"),
        trigger: (open) =>
          Button(html, { element: open }).children(i18n.text("details.open")),
      })
    );
  },
});

/**
 * The button that opens the form for what is the same in every environment: the name, the tags,
 * the variants and so on. When somebody else saves meanwhile, the form keeps what the person
 * changed, takes over the rest, and says so. A person who closes the form gives up what they
 * typed. Only while the server still saves is what they sent there again.
 * `people` are the ones that the flag mentions.
 */
export const EditDetails = EditDetailsNoDeps.pipe(
  Component.provide(RunUpdateFlag.live)
);

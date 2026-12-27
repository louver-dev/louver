import { ProjectFlagSchema, VariantInUse } from "@louver/contracts/flag/flag";
import { FlagOverviewSchema } from "@louver/contracts/flag/overview";
import { InvalidFlag } from "@louver/contracts/invalid-input";
import { EnvironmentSchema } from "@louver/contracts/project/environment";
import { OtherUserSchema } from "@louver/contracts/user/listed-user";
import { Button } from "@louver/ui/button";
import { Dialog } from "@louver/ui/dialog";
import { Form, focusInvalid } from "@louver/ui/form";
import * as Arr from "effect/Array";
import * as Match from "effect/Match";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { DialogButtons } from "../../components/form/dialog-buttons.ts";
import { Texts } from "../../texts/i18n.ts";
import { FlagForm } from "../flag-form.ts";
import { DetailsFields, showNotes } from "./details-fields.ts";
import { focusAfter } from "./focus-after.ts";
import { FormPartSchema, rebaseForm } from "./rebase-form.ts";
import {
  RefusalSchema,
  refusalOf,
  refusalText,
  refuseForm,
} from "./refusal.ts";
import { RunUpdateFlag } from "./run-update-flag.ts";

const { uses } = VariantInUse.fields;

const Message = UiSchema.TaggedEnum({
  ArrivedRevision: {},
  EditedForm: { edit: FlagForm.Edit },
  FailedRunUpdateFlag: { refusal: RefusalSchema },
  FoundInvalidFlag: { issues: InvalidFlag.fields.issues },
  FoundUses: { uses },
  SubmittedForm: {},
  SucceededRunUpdateFlag: { flag: ProjectFlagSchema },
  Toggled: { isOpen: Schema.Boolean },
});

const failed = (refusal: typeof RefusalSchema.Type) =>
  Message.FailedRunUpdateFlag({ refusal });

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
    Schema.Struct({ base: FlagOverviewSchema, form: FlagForm.Schema })
  ),
  uses,
});

const newest = (
  known: typeof FlagOverviewSchema.Type,
  saved: typeof ProjectFlagSchema.Type
) => (saved.revision > known.revision ? { ...known, ...saved } : known);

const catchUp = (
  model: typeof ModelSchema.Type,
  flag: typeof FlagOverviewSchema.Type
) => {
  const { base, contested, form, sent } = model;

  const { hasNews, isSaved, ...rebased } = rebaseForm(form, {
    known: [
      FlagForm.open(base),
      ...sent.pipe(
        Option.map((save) => save.form),
        Option.toArray
      ),
    ],
    now: FlagForm.open(flag),
  });

  return {
    hasNews,
    isSaved,
    model: {
      ...model,
      base: flag,
      contested: hasNews
        ? Option.some(
            Arr.union(
              Option.getOrElse(contested, () => []),
              rebased.contested
            )
          )
        : contested,
      form: rebased.form,
    },
  };
};

const EditDetailsNoDeps = Html.component({
  message: Message,
  model: ModelSchema,
  name: "EditDetails",
  props: Schema.Struct({
    environments: Schema.Array(EnvironmentSchema),
    flag: FlagOverviewSchema,
    maintainers: Schema.Array(OtherUserSchema),
    people: Schema.Array(OtherUserSchema),
    tags: Schema.Array(Schema.String),
  }),
  reads: { i18n: Texts },
  restore: (model) =>
    model.isOpen
      ? { ...model, isSaving: false }
      : { ...start(model.base), isOpen: false },
}).make({
  init: ({ props }) => ({ ...start(props.flag), isOpen: false }),
  onPropsChange: ({ flag }, previous) =>
    flag.revision === previous.flag.revision
      ? undefined
      : Message.ArrivedRevision(),
  update: {
    ArrivedRevision: (state) => {
      const { base, isOpen, sent } = state.model;
      const { flag } = state.props;

      if (!isOpen || flag.revision <= base.revision) {
        return state.model;
      }

      const { hasNews, isSaved, model } = catchUp(state.model, flag);

      const next = state.set({
        ...model,
        isOpen: !isSaved || Option.isNone(sent),
        refusal: Option.none(),
      });

      return hasNews ? next.run(showNotes) : next;
    },
    EditedForm: (state, { edit }) =>
      state
        .evolve({ form: FlagForm.edit(edit) })
        .run(...focusAfter(state, edit)),
    FailedRunUpdateFlag: (state, { refusal }) => {
      const isLost = refusal === "form.unanswered";

      return state
        .evolve({
          isSaving: false,
          refusal: Option.some(refusal),
          sent: isLost ? state.model.sent : Option.none(),
        })
        .run(showNotes);
    },
    FoundInvalidFlag: (state, { issues }) =>
      state
        .evolve({ ...refuseForm(state.model.form, issues), ...done })
        .run(focusInvalid(FormElement)),
    FoundUses: (state, found) =>
      state.evolve({ ...done, uses: found.uses }).run(showNotes),
    SubmittedForm: (state) => {
      const { base } = state.model;
      const form = FlagForm.submit(state.model.form);

      const next = state.evolve({
        form,
        isPartlySaved: false,
        refusal: Option.none(),
        uses: [],
      });

      return Option.match(FlagForm.details(form), {
        onNone: () => next,
        onSome: (details) =>
          next
            .evolve({ isSaving: true, sent: Option.some({ base, form }) })
            .run(
              RunUpdateFlag.make({
                ...Struct.omit(details, ["key"]),
                expectedRevision: base.revision,
                flagId: base.id,
                projectId: base.projectId,
              }).pipe(
                Command.match({
                  onFailure: (error) =>
                    Match.value(error).pipe(
                      Match.tag("InvalidFlag", ({ issues }) =>
                        Message.FoundInvalidFlag({ issues })
                      ),
                      Match.tag("VariantInUse", (found) =>
                        Message.FoundUses({ uses: found.uses })
                      ),
                      Match.tag("RevisionConflict", () =>
                        failed("details.conflict")
                      ),
                      Match.orElse((other) =>
                        failed(refusalOf(other, "details.adminsOnly"))
                      )
                    ),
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

      const { isSaved, model } = catchUp(state.model, saved);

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
          ...(isSaving && Option.getOrUndefined(sent)),
          isOpen,
          isSaving,
          sent: Option.filter(sent, () => isSaving),
        });
      }

      const flag = newest(state.props.flag, base);
      const { hasNews, isSaved, model } = catchUp(state.model, flag);

      if (isSaved || Option.isNone(sent)) {
        return state.set({ ...start(flag), isOpen });
      }

      const next = state.set({ ...model, isOpen });

      return hasNews ? next.run(showNotes) : next;
    },
  },
  view: (html, { uses: found, ...model }) => {
    const { base, contested, form, isOpen, isPartlySaved, refusal } = model;
    const { environments, maintainers, people, tags } = html.props;
    const { i18n } = html.reads;

    return Dialog(html, {
      isOpen,
      children: (close) => [
        Form(html, {
          children: [
            ...DetailsFields(html, {
              contested,
              environments,
              form,
              i18n,
              maintainers,
              people,
              tags,
              isPartlySaved,
              refusal: Option.map(refusal, (text) =>
                refusalText(i18n, text, environments)
              ),
              now: FlagForm.open(base),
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
    });
  },
});

/**
 * The button that opens the form for what is the same in every environment: the name, the tags,
 * the variants and so on. When somebody else saves meanwhile, the form keeps what the person
 * changed, takes over the rest, and says so. A person who closes the form gives up what they
 * typed. Only while the server still saves is what they sent there again.
 * `tags` are the ones of the project, as suggestions, and `maintainers` are the people who can look
 * after the flag.
 */
export const EditDetails = EditDetailsNoDeps.pipe(
  Component.provide(RunUpdateFlag.live)
);

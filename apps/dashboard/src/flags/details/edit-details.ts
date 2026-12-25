import { VariantInUse } from "@louver/contracts/flag/flag";
import { FlagOverviewSchema } from "@louver/contracts/flag/overview";
import { InvalidFlag } from "@louver/contracts/invalid-input";
import { EnvironmentSchema } from "@louver/contracts/project/environment";
import { UserSchema } from "@louver/contracts/user/user";
import { Button } from "@louver/ui/button";
import { Dialog, DialogActions } from "@louver/ui/dialog";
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

import { Texts } from "../../i18n.ts";
import { FlagForm } from "../flag-form.ts";
import { DetailsFields, showNotes } from "./details-fields.ts";
import { focusAfter } from "./focus-after.ts";
import { FormPartSchema, rebaseForm } from "./rebase-form.ts";
import { RefusalSchema, refusalOf, refuseForm } from "./refusal.ts";
import { RunUpdateFlag } from "./run-update-flag.ts";

const { uses } = VariantInUse.fields;

const Message = UiSchema.TaggedEnum({
  Arrived: {},
  Edited: { edit: FlagForm.Edit },
  Failed: { refusal: RefusalSchema },
  FoundInvalid: { issues: InvalidFlag.fields.issues },
  FoundUses: { uses },
  Saved: {},
  Submitted: {},
  Toggled: { isOpen: Schema.Boolean },
});

const FormElement = Html.ref("EditDetailsForm", "form");

const start = (flag: typeof FlagOverviewSchema.Type) => ({
  base: flag,
  contested: Option.none(),
  form: FlagForm.open(flag),
  refusal: Option.none(),
  uses: [],
});

const EditDetailsNoDeps = Html.component({
  message: Message,
  model: Schema.Struct({
    base: FlagOverviewSchema,
    contested: FormPartSchema.pipe(Schema.Array, Schema.Option),
    form: FlagForm.Schema,
    isOpen: Schema.Boolean,
    refusal: Schema.Option(RefusalSchema),
    uses,
  }),
  name: "EditDetails",
  props: Schema.Struct({
    environments: Schema.Array(EnvironmentSchema),
    flag: FlagOverviewSchema,
    people: Schema.Array(UserSchema),
    tags: Schema.Array(Schema.String),
  }),
  reads: { i18n: Texts },
}).make({
  init: ({ props }) => ({ ...start(props.flag), isOpen: false }),
  onPropsChange: ({ flag }, previous) =>
    flag.revision === previous.flag.revision ? undefined : Message.Arrived(),
  update: {
    Arrived: (state) => {
      const { base, contested, form: mine, isOpen } = state.model;
      const { flag } = state.props;

      if (!isOpen) {
        return state.model;
      }

      const rebased = rebaseForm(mine, {
        before: FlagForm.open(base),
        now: FlagForm.open(flag),
      });

      const next = state.evolve({
        base: flag,
        contested: rebased.hasNews
          ? Option.some(
              Arr.union(
                Option.getOrElse(contested, () => []),
                rebased.contested
              )
            )
          : contested,
        form: rebased.form,
        refusal: Option.none(),
      });

      return rebased.hasNews ? next.run(showNotes) : next;
    },
    Edited: (state, { edit }) =>
      state.evolve({ form: FlagForm.edit(edit) }).run(focusAfter(state, edit)),
    Failed: (state, { refusal }) =>
      state.evolve({ refusal: Option.some(refusal) }).run(showNotes),
    FoundInvalid: (state, { issues }) =>
      state
        .evolve(refuseForm(state.model.form, issues))
        .run(focusInvalid(FormElement)),
    FoundUses: (state, found) =>
      state.evolve({ uses: found.uses }).run(showNotes),
    Saved: (state) => state.evolve({ isOpen: false }),
    Submitted: (state) => {
      const { base } = state.model;
      const form = FlagForm.submit(state.model.form);
      const next = state.evolve({ form, refusal: Option.none(), uses: [] });

      return FlagForm.details(form).pipe(
        Option.match({
          onNone: () => next,
          onSome: (details) =>
            next.run(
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
                        Message.FoundInvalid({ issues })
                      ),
                      Match.tag("VariantInUse", (found) =>
                        Message.FoundUses({ uses: found.uses })
                      ),
                      Match.tag("RevisionConflict", () =>
                        Message.Failed({ refusal: "details.conflict" })
                      ),
                      Match.orElse((other) =>
                        Message.Failed({ refusal: refusalOf(other) })
                      )
                    ),
                  onSuccess: () => Message.Saved(),
                })
              )
            ),
        })
      );
    },
    Toggled: (state, { isOpen }) =>
      isOpen
        ? state.set({ ...start(state.props.flag), isOpen })
        : state.evolve({ isOpen }),
  },
  view: (html, { base, contested, form, isOpen, refusal, uses: found }) => {
    const { environments, people, tags } = html.props;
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
              people,
              tags,
              refusal: Option.map(refusal, (text) => i18n.text(text)),
              now: FlagForm.open(base),
              onEdit: (edit) => Message.Edited({ edit }),
              uses: found,
            }),
            DialogActions(html).children(
              Button(html, { element: close }).children(
                i18n.text("question.cancel")
              ),
              Button(html, {
                busy: html.isRunning(RunUpdateFlag),
                type: "submit",
                variant: "primary",
              }).children(i18n.text("details.save"))
            ),
          ],
          element: html.form
            .ref(FormElement)
            .attr("novalidate", "")
            .class("mt-4 grid gap-4"),
          onSubmit: Message.Submitted(),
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
 * changed, takes over the rest, and says so. `tags` are the ones of the project, as suggestions.
 */
export const EditDetails = EditDetailsNoDeps.pipe(
  Component.provide(RunUpdateFlag.live)
);

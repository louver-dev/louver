import { FlagOverviewSchema } from "@louver/contracts/flag/overview";
import { EntityKeySchema } from "@louver/contracts/key";
import { EnvironmentSchema } from "@louver/contracts/project/environment";
import { SegmentIdSchema } from "@louver/contracts/segment/id";
import { SegmentOverviewSchema } from "@louver/contracts/segment/overview";
import { SegmentInUse } from "@louver/contracts/segment/segment";
import { Button } from "@louver/ui/button";
import { Dialog, DialogActions } from "@louver/ui/dialog";
import * as Arr from "effect/Array";
import * as Match from "effect/Match";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { segmentsTexts } from "../../texts/areas/segments/segments-texts.ts";
import { Texts } from "../../texts/i18n.ts";
import { FlagLinks } from "../uses/flag-links.ts";
import { flagsUsing } from "../uses/uses-part.ts";
import { RunDeleteSegment } from "./run-delete-segment.ts";

const UsesSchema = SegmentInUse.fields.uses;

const Events = UiSchema.TaggedEnum({
  Closed: {},
  Deleted: { segmentId: SegmentIdSchema },
});

const RefusalSchema = Schema.Literals([
  "createFlag.forbidden",
  "form.unavailable",
]);

const Message = UiSchema.TaggedEnum({
  Closed: {},
  Deleted: {},
  FoundUses: { uses: UsesSchema },
  PressedDelete: {},
  Refused: { refusal: RefusalSchema },
});

const DeleteSegmentNoDeps = Html.component({
  events: Events,
  message: Message,
  model: Schema.Struct({
    refusal: Schema.Option(RefusalSchema),
    uses: Schema.Option(UsesSchema),
  }),
  name: "DeleteSegment",
  props: Schema.Struct({
    environments: Schema.Array(EnvironmentSchema),
    flags: Schema.Array(FlagOverviewSchema),
    isOpen: Schema.Boolean,
    projectKey: EntityKeySchema,
    segment: SegmentOverviewSchema,
  }),
  reads: { i18n: Texts },
}).make({
  init: () => ({ refusal: Option.none(), uses: Option.none() }),
  update: {
    Closed: (state) =>
      state
        .evolve({ refusal: Option.none(), uses: Option.none() })
        .emit(Events.Closed()),
    Deleted: (state) =>
      state.emit(Events.Deleted({ segmentId: state.props.segment.id })),
    FoundUses: (state, { uses }) => state.evolve({ uses: Option.some(uses) }),
    PressedDelete: (state) => {
      const { id, projectId } = state.props.segment;

      return state.evolve({ refusal: Option.none() }).run(
        RunDeleteSegment.make({ projectId, segmentId: id }).pipe(
          Command.match({
            onFailure: (error) =>
              Match.value(error).pipe(
                Match.tag("SegmentInUse", ({ uses }) =>
                  Message.FoundUses({ uses })
                ),
                Match.tag("SegmentNotFound", () => Message.Deleted()),
                Match.tag("Forbidden", () =>
                  Message.Refused({ refusal: "createFlag.forbidden" })
                ),
                Match.orElse(() =>
                  Message.Refused({ refusal: "form.unavailable" })
                )
              ),
            onSuccess: () => Message.Deleted(),
          })
        )
      );
    },
    Refused: (state, { refusal }) =>
      state.evolve({ refusal: Option.some(refusal) }),
  },
  view: (html, { refusal, uses: found }) => {
    const { environments, flags, isOpen, projectKey, segment } = html.props;
    const { i18n } = html.reads;
    const { text } = segmentsTexts(i18n);
    const uses = Option.getOrElse(found, () => segment.uses);
    const isUsed = Arr.isReadonlyArrayNonEmpty(uses);
    const { name } = segment;

    const places = Arr.filter(
      Arr.map(environments, (environment) => ({
        environment,
        users: flagsUsing(uses, { environment, flags }),
      })),
      ({ users }) => Arr.isReadonlyArrayNonEmpty(users)
    );

    return Dialog(html, {
      isOpen,
      children: (close) => [
        isUsed &&
          html.ul.class("mt-4 grid gap-4").children(
            Arr.map(places, ({ environment, users }) =>
              html.li.key(environment.id).children(
                html.p
                  .class("mb-1.5 text-soft wrap-anywhere")
                  .children(environment.name),
                FlagLinks(html, {
                  environment,
                  i18n,
                  projectKey,
                  flags: users,
                })
              )
            )
          ),
        html.p
          .attr("role", "alert")
          .class("text-danger not-empty:mt-3")
          .children(
            Option.match(refusal, {
              onNone: () => "",
              onSome: (key) => i18n.text(key),
            })
          ),
        DialogActions(html).children(
          Button(html, { element: close }).children(
            i18n.text(isUsed ? "copy.done" : "question.cancel")
          ),
          !isUsed &&
            Button(html, {
              busy: html.isRunning(RunDeleteSegment),
              isDanger: true,
              onPress: Message.PressedDelete(),
            }).children(text("delete.confirm"))
        ),
      ],
      description: text(isUsed ? "delete.inUse" : "delete.lead"),
      isQuestion: true,
      onToggle: () => Message.Closed(),
      title: text(isUsed ? "delete.inUseTitle" : "delete.title", { name }),
    });
  },
});

/**
 * Asks before a segment goes away everywhere. While flags use it, it leads to them instead. Keep it
 * on the page after `Deleted` until the page changes.
 */
export const DeleteSegment = DeleteSegmentNoDeps.pipe(
  Component.provide(RunDeleteSegment.live)
);

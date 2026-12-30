import { FlagOverviewSchema } from "@louver/contracts/flag/overview";
import { EntityKeySchema } from "@louver/contracts/key";
import { EnvironmentSchema } from "@louver/contracts/project/environment";
import { SegmentOverviewSchema } from "@louver/contracts/segment/overview";
import { SegmentInUse } from "@louver/contracts/segment/segment";
import { Button } from "@louver/ui/button";
import { Dialog, DialogActions } from "@louver/ui/dialog";
import { ErrorText } from "@louver/ui/error-text";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { DialogButtons } from "#dashboard/components/form/dialog-buttons.ts";
import {
  RefusalSchema,
  refusalOf,
  refusalText,
} from "#dashboard/flags/details/refusal.ts";
import { FlagLinks } from "#dashboard/segments/uses/flag-links.ts";
import {
  KnownUsesSchema,
  knownWith,
} from "#dashboard/segments/uses/known-uses.ts";
import { UsesAnswer } from "#dashboard/segments/uses/uses-answer.ts";
import { flagsUsing } from "#dashboard/segments/uses/uses-part.ts";
import { segmentsTexts } from "#dashboard/texts/areas/segments/segments-texts.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

import { RunDeleteSegment } from "./run-delete-segment.ts";

const UsesSchema = SegmentInUse.fields.uses;

const about = { segmentId: SegmentOverviewSchema.fields.id };

const Events = UiSchema.TaggedEnum({
  DeletedSegment: about,
  RequestedClose: {},
});

const Message = UiSchema.TaggedEnum({
  FailedRunDeleteSegment: { ...about, refusal: RefusalSchema },
  FoundUses: { ...about, uses: UsesSchema },
  PressedDelete: {},
  RequestedClose: {},
  SucceededRunDeleteSegment: about,
});

const PropsSchema = Schema.Struct({
  environments: Schema.Array(EnvironmentSchema),
  flags: Schema.Array(FlagOverviewSchema),
  knownUses: KnownUsesSchema,
  isOpen: Schema.Boolean,
  projectKey: EntityKeySchema,
  segment: SegmentOverviewSchema,
});

const isAsking = (
  { isOpen, segment }: typeof PropsSchema.Type,
  segmentId: (typeof SegmentOverviewSchema.Type)["id"]
) => isOpen && segment.id === segmentId;

const DeleteSegmentNoDeps = Html.component({
  events: Events,
  message: Message,
  model: Schema.Struct({
    refusal: Schema.Option(RefusalSchema),
    uses: Schema.Option(UsesSchema),
  }),
  name: "DeleteSegment",
  props: PropsSchema,
  reads: { i18n: Texts },
}).make({
  init: () => ({ refusal: Option.none(), uses: Option.none() }),
  update: {
    FailedRunDeleteSegment: (state, { refusal, segmentId }) =>
      isAsking(state.props, segmentId)
        ? state.evolve({ refusal: Option.some(refusal) })
        : state.model,
    FoundUses: (state, { segmentId, uses }) =>
      isAsking(state.props, segmentId)
        ? state.evolve({ uses: Option.some(uses) })
        : state.model,
    PressedDelete: (state) => {
      const { id: segmentId, projectId } = state.props.segment;

      return state.evolve({ refusal: Option.none() }).run(
        RunDeleteSegment.make({ projectId, segmentId }).pipe(
          Command.match({
            onFailure: (error) =>
              Predicate.isTagged(error, "SegmentInUse")
                ? Message.FoundUses({ segmentId, uses: error.uses })
                : Message.FailedRunDeleteSegment({
                    refusal: refusalOf(error, "deleteFlag.adminsOnly"),
                    segmentId,
                  }),
            onSuccess: () => Message.SucceededRunDeleteSegment({ segmentId }),
          })
        )
      );
    },
    RequestedClose: (state) =>
      state
        .evolve({ refusal: Option.none(), uses: Option.none() })
        .emit(Events.RequestedClose()),
    SucceededRunDeleteSegment: (state, { segmentId }) =>
      state.emit(Events.DeletedSegment({ segmentId })),
  },
  view: (html, { refusal, uses: found }) => {
    const { environments, flags, knownUses, isOpen } = html.props;
    const { projectKey, segment } = html.props;
    const { i18n } = html.reads;
    const { text } = segmentsTexts(i18n);
    const uses = Option.getOrElse(found, () => segment.uses);
    const isUsed = Arr.isReadonlyArrayNonEmpty(uses);
    const { name } = segment;
    const known = knownWith(knownUses, segment.uses, flags);
    const unused = known === "all" ? ` ${text("delete.unused")}` : "";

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
        html.div.class("mt-3 text-soft has-[p:empty]:mt-0").children(
          UsesAnswer(html, {
            props: {
              answer: text(isUsed ? "uses.lead" : "delete.unused"),
              isSaidBeside: true,
              known,
            },
          })
        ),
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
        ErrorText(html)
          .class("mt-3")
          .children(
            Option.match(refusal, {
              onNone: () => false,
              onSome: (why) => refusalText(i18n, why, environments),
            })
          ),
        isUsed
          ? DialogActions(html).children(
              Button(html, { element: close }).children(i18n.text("copy.done"))
            )
          : DialogButtons(html, {
              close,
              i18n,
              confirm: text("delete.confirm"),
              isBusy: html.isRunning(RunDeleteSegment, {
                segmentId: segment.id,
              }),
              isDanger: true,
              onPress: Message.PressedDelete(),
            }),
      ],
      description: isUsed
        ? text("delete.inUse")
        : `${text("delete.lead")}${unused}`,
      isQuestion: true,
      onToggle: () => Message.RequestedClose(),
      title: text(isUsed ? "delete.inUseTitle" : "delete.title", { name }),
    });
  },
});

/**
 * Asks before a segment goes away everywhere. While flags use it, it leads to them instead. Keep it
 * on the page after `DeletedSegment` until the page changes. The person can close it before the answer and
 * open it for another segment, so `DeletedSegment` says which one is gone.
 */
export const DeleteSegment = DeleteSegmentNoDeps.pipe(
  Component.provide(RunDeleteSegment.live)
);

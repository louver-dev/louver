import { EntityKeySchema } from "@louver/contracts/key";
import { EnvironmentSchema } from "@louver/contracts/project/environment";
import { SegmentIdSchema } from "@louver/contracts/segment/id";
import { ListedSegmentSchema } from "@louver/contracts/segment/listed";
import { Button } from "@louver/ui/button";
import { Dialog, DialogActions } from "@louver/ui/dialog";
import { ErrorText } from "@louver/ui/error-text";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { hasArrived } from "#dashboard/api/known-items.ts";
import { DialogButtons } from "#dashboard/components/form/dialog-buttons.ts";
import { loadAgain } from "#dashboard/components/page-state/load.ts";
import {
  RefusalSchema,
  refusalOf,
  refusalText,
} from "#dashboard/flags/details/refusal.ts";
import { RefreshEnvironments } from "#dashboard/projects/queries/project/list-environments.ts";
import { WatchVersion } from "#dashboard/projects/queries/project/watch-version.ts";
import { FindUses } from "#dashboard/segments/uses/find-uses.ts";
import {
  UsesEverywhere,
  usedAnywhere,
  usesEverywhere,
} from "#dashboard/segments/uses/uses-everywhere.ts";
import { segmentsTexts } from "#dashboard/texts/areas/segments/segments-texts.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

import { RunDeleteSegment } from "./run-delete-segment.ts";

const about = { segmentId: SegmentIdSchema };

const LoadUses = loadAgain("segments/LoadUses", FindUses);

const Events = UiSchema.TaggedEnum({
  DeletedSegment: about,
  RequestedClose: {},
});

const Message = UiSchema.TaggedEnum({
  FailedRunDeleteSegment: { ...about, refusal: RefusalSchema },
  ChangedUses: {},
  FoundUses: about,
  PressedDelete: {},
  RequestedClose: {},
  SucceededRunDeleteSegment: about,
});

const PropsSchema = Schema.Struct({
  environments: Schema.Array(EnvironmentSchema),
  isOpen: Schema.Boolean,
  projectKey: EntityKeySchema,
  segment: ListedSegmentSchema,
});

const isAsking = (
  { isOpen, segment }: typeof PropsSchema.Type,
  segmentId: typeof SegmentIdSchema.Type
) => isOpen && segment.id === segmentId;

const usesNow = (
  queries: Parameters<typeof usedAnywhere>[0],
  { environments, segment }: typeof PropsSchema.Type,
  { hasFoundUses }: { readonly hasFoundUses: boolean }
) => usedAnywhere(queries, { environments, segment, hasRefused: hasFoundUses });

const DeleteSegmentNoDeps = Html.component({
  events: Events,
  message: Message,
  model: Schema.Struct({
    hasFoundUses: Schema.Boolean,
    refusal: Schema.Option(RefusalSchema),
  }),
  name: "DeleteSegment",
  props: PropsSchema,
  queries: {
    uses: {
      args: ({ props: { isOpen, segment } }) =>
        isOpen ? usesEverywhere(segment) : undefined,
      dropPrevious: true,
      onChange: () => Message.ChangedUses(),
      query: FindUses,
      restore: false,
    },
    version: {
      args: ({ props: { isOpen, segment } }) =>
        isOpen ? { projectId: segment.projectId } : undefined,
      query: WatchVersion,
      restore: false,
    },
  },
  reads: { i18n: Texts },
}).make({
  init: () => ({ hasFoundUses: false, refusal: Option.none() }),
  update: {
    ChangedUses: (state) => {
      const next = state.evolve({
        hasFoundUses: (hasFound) => hasFound && !hasArrived(state.queries.uses),
      });

      return usesNow(state.queries, state.props, next.model).isMissingPlace
        ? next.run(RefreshEnvironments.make())
        : next;
    },
    FailedRunDeleteSegment: (state, { refusal, segmentId }) =>
      isAsking(state.props, segmentId)
        ? state.evolve({ refusal: Option.some(refusal) })
        : state.model,
    FoundUses: (state, { segmentId }) => {
      const next = state.evolve({ hasFoundUses: true });

      return isAsking(state.props, segmentId)
        ? next.run(LoadUses.make())
        : next;
    },
    PressedDelete: (state) => {
      const { id: segmentId, projectId } = state.props.segment;

      return state.evolve({ refusal: Option.none() }).run(
        RunDeleteSegment.make({ projectId, segmentId }).pipe(
          Command.match({
            onFailure: (error) =>
              Predicate.isTagged(error, "SegmentInUse")
                ? Message.FoundUses({ segmentId })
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
      state.evolve({ refusal: Option.none() }).emit(Events.RequestedClose()),
    SucceededRunDeleteSegment: (state, { segmentId }) =>
      state.emit(Events.DeletedSegment({ segmentId })),
  },
  view: (html, model) => {
    const { refusal } = model;
    const { environments, isOpen, projectKey, segment } = html.props;
    const { i18n } = html.reads;
    const { text } = segmentsTexts(i18n);
    const { name } = segment;

    const used = usesNow(html.queries, html.props, model);
    const isUsed = used.use === "used";

    return Dialog(html, {
      isOpen,
      children: (close) => [
        ...UsesEverywhere(html, {
          i18n,
          projectKey,
          segment,
          used,
        }),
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
              isBlocked: used.use === "unknown",
              isBusy: html.isRunning(RunDeleteSegment, {
                segmentId: segment.id,
              }),
              isDanger: true,
              onPress: Message.PressedDelete(),
            }),
      ],
      description: text(isUsed ? "delete.inUse" : "delete.lead"),
      isQuestion: true,
      onToggle: () => Message.RequestedClose(),
      title: text(isUsed ? "delete.inUseTitle" : "delete.title", { name }),
    });
  },
});

/**
 * Asks before a segment goes away everywhere. While flags use it, it leads to them instead, and until it knows that, nobody can delete it. Keep it
 * on the page after `DeletedSegment` until the page changes. The person can close it before the answer and
 * open it for another segment, so `DeletedSegment` says which one is gone.
 */
export const DeleteSegment = DeleteSegmentNoDeps.pipe(
  Component.provide(RunDeleteSegment.live)
);

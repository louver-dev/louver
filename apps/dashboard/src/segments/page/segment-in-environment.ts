import * as Num from "effect/Number";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { LoadedSection } from "../../components/page-state/guarded-section.ts";
import { loadAgain, loadStatus } from "../../components/page-state/load.ts";
import { revisionIn } from "../../domain/serving.ts";
import type { AllDraftsSchema } from "../../flag-config/drafts/all-drafts.ts";
import { DraftStep } from "../../flag-config/drafts/draft-step.ts";
import {
  Drafts,
  DraftsMessage,
  entryAt,
} from "../../flag-config/drafts/drafts.ts";
import { loadedSegment } from "../../flag-config/drafts/segment-versions.ts";
import { rightsIn } from "../../projects/can-edit.ts";
import { CheckAccess, isRefused } from "../../projects/check-access.ts";
import { GetSegmentConfig } from "../../projects/queries/get-segment-config.ts";
import { ListMembers, roleArgs } from "../../projects/queries/list-members.ts";
import { SegmentParts } from "./segment-parts.ts";
import { SegmentPropsSchema } from "./segment-props.ts";

const Message = UiSchema.TaggedEnum({
  Arrived: {},
  PressedRetry: {},
});

const RetryConfig = loadAgain(GetSegmentConfig);

const PropsSchema = Schema.Struct(
  Struct.pick(SegmentPropsSchema.fields, [
    "environment",
    "flags",
    "people",
    "route",
    "segment",
    "user",
  ])
);

const placeOf = ({
  environment,
  segment,
}: Pick<typeof PropsSchema.Type, "environment" | "segment">) => ({
  environmentId: environment.id,
  projectId: segment.projectId,
  segmentId: segment.id,
});

const currentOf = (
  config: AsyncResult.AsyncResult<
    typeof GetSegmentConfig.success.Type,
    unknown
  >,
  options: {
    readonly drafts: typeof AllDraftsSchema.Type;
    readonly props: typeof PropsSchema.Type;
  }
) =>
  AsyncResult.value(config).pipe(
    Option.map((current) =>
      loadedSegment(current, entryAt(options.drafts, placeOf(options.props)))
    )
  );

/** Loads who belongs to a segment in an environment, and tells the drafts about every new revision. */
export const SegmentInEnvironment = Html.component({
  message: Message,
  model: Schema.Struct({ attempt: Schema.Natural }),
  name: "SegmentInEnvironment",
  props: PropsSchema,
  queries: {
    config: {
      args: ({ props }) => ({
        ...placeOf(props),
        revision: revisionIn(props.segment, props.environment.id),
      }),
      onChange: () => Message.Arrived(),
      query: GetSegmentConfig,
    },
    members: {
      args: ({ props }) => roleArgs(props.user, props.segment.projectId),
      query: ListMembers,
    },
  },
  reads: { drafts: Drafts },
}).make({
  init: () => ({ attempt: 0 }),
  update: {
    Arrived: (state) => {
      const { props, queries, reads } = state;
      const { config } = queries;
      const next = isRefused(config) ? state.run(CheckAccess.make()) : state;

      return Option.match(currentOf(config, { drafts: reads.drafts, props }), {
        onNone: () => next,
        onSome: (current) =>
          next.send(
            Drafts,
            DraftsMessage.Stepped({
              current,
              flagKey: props.segment.key,
              place: placeOf(props),
              step: DraftStep.Looked(),
            })
          ),
      });
    },
    PressedRetry: (state) =>
      state.evolve({ attempt: Num.increment }).run(RetryConfig.make()),
  },
  view: (html, { attempt }) => {
    const { environment, flags, people, route, segment, user } = html.props;
    const { config, members } = html.queries;

    const view = currentOf(config, {
      drafts: html.reads.drafts,
      props: html.props,
    }).pipe(
      Option.map((current) =>
        SegmentParts(html, {
          props: {
            current,
            environment,
            flags,
            people,
            route,
            segment,
            place: placeOf(html.props),
            rights: rightsIn(environment, user, members),
          },
        })
      )
    );

    return LoadedSection(html, view, {
      attempt,
      onRetry: Message.PressedRetry(),
      status: loadStatus(config),
    });
  },
});

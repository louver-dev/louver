import * as Num from "effect/Number";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { isRefused } from "../../api/known-items.ts";
import { inBrowser } from "../../components/page-state/in-browser.ts";
import { loadAgain } from "../../components/page-state/load.ts";
import { revisionIn } from "../../domain/revision-in.ts";
import {
  DraftSection,
  versionToLoad,
} from "../../flag-config/drafts/draft-marks.ts";
import { DraftStep } from "../../flag-config/drafts/draft-step.ts";
import {
  Drafts,
  DraftsMessage,
  entryAt,
} from "../../flag-config/drafts/drafts.ts";
import { loadedSegment } from "../../flag-config/drafts/segment-versions.ts";
import { rightsIn } from "../../projects/can-edit.ts";
import { CheckAccess } from "../../projects/check-access.ts";
import { GetSegmentConfig } from "../../projects/queries/get-segment-config.ts";
import { ListMembers, roleArgs } from "../../projects/queries/list-members.ts";
import { SegmentParts } from "./segment-parts.ts";
import { SegmentPropsSchema } from "./segment-props.ts";

const Message = UiSchema.TaggedEnum({
  ArrivedConfig: {},
  PressedRetry: {},
  RequestedRevision: {},
});

const RetryConfig = loadAgain("segments/RetryConfig", GetSegmentConfig);

const PropsSchema = Schema.Struct(
  Struct.pick(SegmentPropsSchema.fields, [
    "environment",
    "flags",
    "knownUses",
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

const Definition = Html.component({
  message: Message,
  model: Schema.Struct({ attempt: Schema.Natural, hasStarted: Schema.Boolean }),
  name: "SegmentInEnvironment",
  props: PropsSchema,
  queries: {
    config: {
      args: ({ props, reads }) =>
        versionToLoad(
          reads.drafts,
          placeOf(props),
          revisionIn(props.segment, props.environment.id)
        ),
      onChange: () => Message.ArrivedConfig(),
      query: GetSegmentConfig,
    },
    members: {
      args: ({ props }) => roleArgs(props.user, props.segment.projectId),
      query: ListMembers,
    },
  },
  reads: { drafts: Drafts },
});

const tellDrafts = Definition.update((state) => {
  const { props, queries, reads } = state;
  const next = state.evolve({ hasStarted: true });
  const place = placeOf(props);

  return AsyncResult.value(queries.config).pipe(
    Option.match({
      onNone: () => next,
      onSome: (loaded) =>
        next.send(
          Drafts,
          DraftsMessage.SteppedDraft({
            place,
            current: loadedSegment(loaded, entryAt(reads.drafts, place)),
            flagKey: props.segment.key,
            step: DraftStep.Looked(),
          })
        ),
    })
  );
});

/**
 * Loads who belongs to a segment in an environment, and tells the drafts about every new revision.
 * It starts with that in the browser, so that the first HTML has the keys of the segment only once.
 */
export const SegmentInEnvironment = Definition.make({
  init: () => ({ attempt: 0, hasStarted: false }),
  subscriptions: () => [inBrowser(Message.RequestedRevision())],
  update: {
    ArrivedConfig: (state, message) => {
      const next = state.model.hasStarted ? tellDrafts(state, message) : state;

      return isRefused(state.queries.config)
        ? next.run(CheckAccess.make())
        : next;
    },
    PressedRetry: (state) =>
      state.evolve({ attempt: Num.increment }).run(RetryConfig.make()),
    RequestedRevision: tellDrafts,
  },
  view: (html, { attempt }) => {
    const { environment, flags, knownUses, people } = html.props;
    const { route, segment, user } = html.props;
    const { config, members } = html.queries;
    const { drafts } = html.reads;
    const place = placeOf(html.props);

    return DraftSection(
      html,
      {
        attempt,
        drafts,
        place,
        loaded: config,
        onAsked: Message.RequestedRevision(),
        onRetry: Message.PressedRetry(),
      },
      (loaded) =>
        SegmentParts(html, {
          props: {
            environment,
            flags,
            knownUses,
            people,
            place,
            route,
            segment,
            current: loadedSegment(loaded, entryAt(drafts, place)),
            rights: rightsIn(environment, user, members),
          },
        })
    );
  },
});

import * as Num from "effect/Number";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { loadAgain } from "#dashboard/components/page-state/load.ts";
import { revisionIn } from "#dashboard/domain/revision-in.ts";
import {
  DraftSection,
  lookedAt,
  versionToLoad,
} from "#dashboard/flag-config/drafts/draft-marks.ts";
import { Drafts, entryAt } from "#dashboard/flag-config/drafts/drafts.ts";
import { loadedSegment } from "#dashboard/flag-config/drafts/segment-versions.ts";
import { rightsIn } from "#dashboard/projects/can-edit.ts";
import { GetSegmentConfig } from "#dashboard/projects/queries/get-segment-config.ts";
import {
  ListMembers,
  roleArgs,
} from "#dashboard/projects/queries/list-members.ts";

import { SegmentParts } from "./segment-parts.ts";
import { SegmentPropsSchema } from "./segment-props.ts";

const Message = UiSchema.TaggedEnum({ ArrivedConfig: {}, PressedRetry: {} });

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

/** Loads who belongs to a segment in an environment, and tells the drafts about every new revision. */
export const SegmentInEnvironment = Html.component({
  message: Message,
  model: Schema.Struct({ attempt: Schema.Natural }),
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
    ArrivedConfig: (state) => {
      const { props, queries, reads } = state;
      const place = placeOf(props);

      return AsyncResult.value(queries.config).pipe(
        Option.map((loaded) =>
          loadedSegment(loaded, entryAt(reads.drafts, place))
        ),
        Option.match({
          onNone: () => state.model,
          onSome: (current) =>
            state.send(Drafts, lookedAt(place, props.segment.key, current)),
        })
      );
    },
    PressedRetry: (state) =>
      state.evolve({ attempt: Num.increment }).run(RetryConfig.make()),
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
        onNews: Message.ArrivedConfig(),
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

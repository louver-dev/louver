import { revisionIn } from "@louver/contracts/ruleset/revision-in";
import * as Num from "effect/Number";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { loadAgain } from "#dashboard/components/page-state/load.ts";
import {
  DraftSection,
  lookedAt,
  versionToLoad,
} from "#dashboard/flag-config/drafts/draft-marks.ts";
import { Drafts, entryAt } from "#dashboard/flag-config/drafts/drafts.ts";
import { loadedSegment } from "#dashboard/flag-config/drafts/segment-versions.ts";
import { rightsIn } from "#dashboard/projects/can-edit.ts";
import { GetOwnRole } from "#dashboard/projects/queries/project/get-own-role.ts";
import { GetSegmentConfig } from "#dashboard/projects/queries/segments/get-segment-config.ts";
import { segmentOwner } from "#dashboard/segments/members/segment-owner.ts";
import { AffectedFlags } from "#dashboard/segments/uses/affected-flags.ts";
import { UsesPart } from "#dashboard/segments/uses/uses-part.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

import { SegmentParts } from "./segment-parts.ts";
import { SegmentPropsSchema } from "./segment-props.ts";

const Message = UiSchema.TaggedEnum({ ArrivedConfig: {}, PressedRetry: {} });

const RetryConfig = loadAgain("segments/RetryConfig", GetSegmentConfig);

const PropsSchema = Schema.Struct(
  Struct.pick(SegmentPropsSchema.fields, [
    "environment",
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
    role: {
      args: ({ props }) => ({ projectId: props.segment.projectId }),
      query: GetOwnRole,
    },
  },
  reads: { drafts: Drafts, i18n: Texts },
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
    const { environment, route, segment, user } = html.props;
    const { config, role } = html.queries;
    const { drafts, i18n } = html.reads;
    const place = placeOf(html.props);

    const uses = {
      environment,
      projectKey: route.params.projectKey,
      segmentId: segment.id,
    };

    return DraftSection(
      html,
      {
        attempt,
        place,
        loaded: config,
        onNews: Message.ArrivedConfig(),
        onRetry: Message.PressedRetry(),
      },
      (loaded) =>
        SegmentParts(html, {
          props: {
            environment,
            place,
            route,
            current: loadedSegment(loaded, entryAt(drafts, place)),
            decidingRow: Option.none(),
            extra: {},
            flag: segmentOwner(i18n, segment),
            isOwner: user.owner,
            rights: rightsIn(environment, user, role),
            segments: [],
            used: [],
          },
          slots: {
            other: UsesPart(html, { props: { ...uses, route } }),
            review: AffectedFlags(html, { props: uses }),
          },
        })
    );
  },
});

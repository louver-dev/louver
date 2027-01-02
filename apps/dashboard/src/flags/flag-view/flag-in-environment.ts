import { FlagOverviewSchema } from "@louver/contracts/flag/overview";
import { EnvironmentSchema } from "@louver/contracts/project/environment";
import { revisionIn } from "@louver/contracts/ruleset/revision-in";
import { MentionedPeopleSchema } from "@louver/contracts/user/person-name";
import { UserSchema } from "@louver/contracts/user/user";
import * as Num from "effect/Number";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import type * as Query from "effect/ui/Query";
import * as UiSchema from "effect/ui/UiSchema";

import { loadAgain } from "#dashboard/components/page-state/load.ts";
import {
  DraftSection,
  lookedAt,
  versionToLoad,
} from "#dashboard/flag-config/drafts/draft-marks.ts";
import { Drafts, entryAt } from "#dashboard/flag-config/drafts/drafts.ts";
import { heldSegments } from "#dashboard/flags/rules/held-segments.ts";
import {
  followsSegments,
  knownSegments,
  segmentKeysIn,
  shownVersions,
} from "#dashboard/flags/rules/rule-segments.ts";
import { rightsIn } from "#dashboard/projects/can-edit.ts";
import { KeptCurrent } from "#dashboard/projects/components/kept-current.ts";
import { GetConfig } from "#dashboard/projects/queries/flags/get-config.ts";
import { GetOwnRole } from "#dashboard/projects/queries/project/get-own-role.ts";
import { WatchVersion } from "#dashboard/projects/queries/project/watch-version.ts";
import { SegmentsByKey } from "#dashboard/projects/queries/segments/segments-by-key.ts";
import { AppRoute } from "#dashboard/routes.ts";

import { ConfigView } from "./config-view.ts";

const Message = UiSchema.TaggedEnum({
  ArrivedConfig: {},
  ArrivedSegments: {},
  FoundOutdated: {},
  PressedRetry: {},
});

const RetryConfig = loadAgain("flags/RetryConfig", GetConfig, SegmentsByKey);

/** What the page of a flag needs to show the flag in one environment. */
export const InEnvironmentPropsSchema = Schema.Struct({
  environment: EnvironmentSchema,
  environments: Schema.Array(EnvironmentSchema),
  flag: FlagOverviewSchema,
  people: MentionedPeopleSchema,
  route: AppRoute.subset(["Flag"]),
  user: UserSchema,
});

const placeOf = ({
  environment,
  flag,
}: Pick<typeof InEnvironmentPropsSchema.Type, "environment" | "flag">) => ({
  environmentId: environment.id,
  flagId: flag.id,
  projectId: flag.projectId,
});

const askedBy = ({
  props,
  queries,
  reads,
}: {
  readonly props: typeof InEnvironmentPropsSchema.Type;
  readonly queries: { readonly config: Query.Result<typeof GetConfig> };
  readonly reads: { readonly drafts: Parameters<typeof entryAt>[0] };
}) => {
  const { environmentId, projectId } = placeOf(props);
  const { draft } = entryAt(reads.drafts, placeOf(props));
  const current = AsyncResult.value(queries.config);

  return Option.isNone(current)
    ? undefined
    : {
        environmentId,
        projectId,
        keys: segmentKeysIn(shownVersions(current, draft)),
      };
};

/** Loads what a flag serves in an environment, and tells the drafts about every new revision. */
export const FlagInEnvironment = Html.component({
  message: Message,
  model: Schema.Struct({ attempt: Schema.Natural, held: heldSegments.model }),
  name: "FlagInEnvironment",
  props: InEnvironmentPropsSchema,
  queries: {
    config: {
      args: ({ props, reads }) =>
        versionToLoad(
          reads.drafts,
          placeOf(props),
          revisionIn(props.flag, props.environment.id)
        ),
      query: GetConfig,
    },
    held: heldSegments.query,
    role: {
      args: ({ props }) => ({ projectId: props.flag.projectId }),
      query: GetOwnRole,
    },
    segments: {
      args: askedBy,
      onChange: () => Message.ArrivedSegments(),
      query: SegmentsByKey,
      restore: false,
    },
    version: {
      args: ({ props }) => ({ projectId: props.flag.projectId }),
      query: WatchVersion,
    },
  },
  reads: { drafts: Drafts },
  restore: ({ attempt }) => ({ attempt }),
}).make({
  init: () => ({ attempt: 0 }),
  update: {
    ArrivedConfig: (state) =>
      AsyncResult.value(state.queries.config).pipe(
        Option.match({
          onNone: () => state.model,
          onSome: (current) =>
            state.send(
              Drafts,
              lookedAt(placeOf(state.props), state.props.flag.key, current)
            ),
        })
      ),
    ArrivedSegments: (state) =>
      state.evolve(heldSegments.heard(placeOf(state.props), state)),
    FoundOutdated: (state) => state.run(heldSegments.refresh(askedBy(state))),
    PressedRetry: (state) =>
      state.evolve({ attempt: Num.increment }).run(RetryConfig.make()),
  },
  view: (html, { attempt }) => {
    const { environment, environments, flag, people, route, user } = html.props;
    const { config, held, role, segments, version } = html.queries;
    const place = placeOf(html.props);

    const section = DraftSection(
      html,
      {
        attempt,
        place,
        loaded: config,
        onNews: Message.ArrivedConfig(),
        onRetry: Message.PressedRetry(),
      },
      (current) =>
        ConfigView(html, {
          props: {
            current,
            environment,
            environments,
            flag,
            people,
            place,
            route,
            rights: rightsIn(environment, user, role),
            ...knownSegments({ held, segments }, current),
          },
        })
    );

    return html.div.children(
      section,
      followsSegments(segments) &&
        KeptCurrent(html, {
          newest: version,
          onOutdated: Message.FoundOutdated(),
          shown: segments,
        })
    );
  },
});

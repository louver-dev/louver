import { FlagOverviewSchema } from "@louver/contracts/flag/overview";
import { EnvironmentSchema } from "@louver/contracts/project/environment";
import { OtherUserSchema } from "@louver/contracts/user/listed-user";
import { UserSchema } from "@louver/contracts/user/user";
import * as Num from "effect/Number";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { liveItems } from "#dashboard/api/known-items.ts";
import { loadAgain } from "#dashboard/components/page-state/load.ts";
import { revisionIn } from "#dashboard/domain/revision-in.ts";
import type { AllDraftsSchema } from "#dashboard/flag-config/drafts/all-drafts.ts";
import {
  DraftSection,
  lookedAt,
  versionToLoad,
} from "#dashboard/flag-config/drafts/draft-marks.ts";
import { Drafts } from "#dashboard/flag-config/drafts/drafts.ts";
import { rightsIn } from "#dashboard/projects/can-edit.ts";
import { GetConfig } from "#dashboard/projects/queries/flags/get-config.ts";
import {
  ListMembers,
  roleArgs,
} from "#dashboard/projects/queries/project/list-members.ts";
import { WatchSegments } from "#dashboard/projects/queries/segments/watch-segments.ts";
import { AppRoute } from "#dashboard/routes.ts";

import { ConfigView } from "./config-view.ts";

const Message = UiSchema.TaggedEnum({
  ArrivedConfig: {},
  FailedConfig: {},
  PressedRetry: {},
});

const RetryConfig = loadAgain("flags/RetryConfig", GetConfig, WatchSegments);

/** What the page of a flag needs to show the flag in one environment. */
export const InEnvironmentPropsSchema = Schema.Struct({
  environment: EnvironmentSchema,
  environments: Schema.Array(EnvironmentSchema),
  flag: FlagOverviewSchema,
  people: Schema.Array(OtherUserSchema),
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

const configOf = ({
  props,
  reads,
}: {
  readonly props: typeof InEnvironmentPropsSchema.Type;
  readonly reads: { readonly drafts: typeof AllDraftsSchema.Type };
}) =>
  versionToLoad(
    reads.drafts,
    placeOf(props),
    revisionIn(props.flag, props.environment.id)
  );

/** Loads what a flag serves in an environment, and tells the drafts about every new revision. */
export const FlagInEnvironment = Html.component({
  message: Message,
  model: Schema.Struct({ attempt: Schema.Natural }),
  name: "FlagInEnvironment",
  props: InEnvironmentPropsSchema,
  queries: {
    config: {
      args: configOf,
      query: GetConfig,
    },
    members: {
      args: ({ props }) => roleArgs(props.user, props.flag.projectId),
      query: ListMembers,
    },
    segments: {
      args: ({ props }) => ({ projectId: props.flag.projectId }),
      query: WatchSegments,
    },
  },
  reads: { drafts: Drafts },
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
    FailedConfig: (state) =>
      state.run(
        loadAgain("flags/RepeatConfig", GetConfig.entry(configOf(state))).make()
      ),
    PressedRetry: (state) =>
      state.evolve({ attempt: Num.increment }).run(RetryConfig.make()),
  },
  view: (html, { attempt }) => {
    const { environment, environments, flag, people, route, user } = html.props;
    const { config, members, segments } = html.queries;
    const place = placeOf(html.props);

    return DraftSection(
      html,
      {
        attempt,
        place,
        drafts: html.reads.drafts,
        loaded: config,
        onNews: Message.ArrivedConfig(),
        onRepeat: Message.FailedConfig(),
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
            rights: rightsIn(environment, user, members),
            segments: liveItems(segments).pipe(
              AsyncResult.value,
              Option.getOrElse(() => [])
            ),
          },
        })
    );
  },
});

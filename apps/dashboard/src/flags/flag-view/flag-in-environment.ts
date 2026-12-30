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

import { liveItems } from "../../api/known-items.ts";
import { inBrowser } from "../../components/page-state/in-browser.ts";
import { loadAgain } from "../../components/page-state/load.ts";
import { revisionIn } from "../../domain/revision-in.ts";
import {
  DraftSection,
  versionToLoad,
} from "../../flag-config/drafts/draft-marks.ts";
import { DraftStep } from "../../flag-config/drafts/draft-step.ts";
import { Drafts, DraftsMessage } from "../../flag-config/drafts/drafts.ts";
import { rightsIn } from "../../projects/can-edit.ts";
import { CheckAccess, whenRefused } from "../../projects/check-access.ts";
import { GetConfig } from "../../projects/queries/get-config.ts";
import { ListMembers, roleArgs } from "../../projects/queries/list-members.ts";
import { WatchSegments } from "../../projects/queries/watch-segments.ts";
import { AppRoute } from "../../routes.ts";
import { ConfigView } from "./config-view.ts";

const Message = UiSchema.TaggedEnum({
  ArrivedConfig: {},
  LostAccess: {},
  PressedRetry: {},
  RequestedRevision: {},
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

const Definition = Html.component({
  message: Message,
  model: Schema.Struct({ attempt: Schema.Natural, hasStarted: Schema.Boolean }),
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
      onChange: (result) =>
        whenRefused(() => Message.LostAccess())(result) ??
        Message.ArrivedConfig(),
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
});

const tellDrafts = Definition.update((state) => {
  const next = state.evolve({ hasStarted: true });

  return AsyncResult.value(state.queries.config).pipe(
    Option.match({
      onNone: () => next,
      onSome: (current) =>
        next.send(
          Drafts,
          DraftsMessage.SteppedDraft({
            current,
            flagKey: state.props.flag.key,
            place: placeOf(state.props),
            step: DraftStep.Looked(),
          })
        ),
    })
  );
});

/**
 * Loads what a flag serves in an environment, and tells the drafts about every new revision. It
 * starts with that in the browser, so that the first HTML has the exceptions of the flag only once.
 */
export const FlagInEnvironment = Definition.make({
  init: () => ({ attempt: 0, hasStarted: false }),
  subscriptions: () => [inBrowser(Message.RequestedRevision())],
  update: {
    ArrivedConfig: (state, message) =>
      state.model.hasStarted ? tellDrafts(state, message) : state.model,
    LostAccess: (state) => state.run(CheckAccess.make()),
    PressedRetry: (state) =>
      state.evolve({ attempt: Num.increment }).run(RetryConfig.make()),
    RequestedRevision: tellDrafts,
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
        onAsked: Message.RequestedRevision(),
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

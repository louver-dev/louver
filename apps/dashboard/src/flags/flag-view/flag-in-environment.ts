import { CurrentConfigSchema } from "@louver/contracts/flag/config";
import { FlagOverviewSchema } from "@louver/contracts/flag/overview";
import { EnvironmentSchema } from "@louver/contracts/project/environment";
import { UserSchema } from "@louver/contracts/user/user";
import * as Num from "effect/Number";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { guardedSection } from "../../components/page-state/guarded-section.ts";
import { loadAgain, loadStatus } from "../../components/page-state/load.ts";
import { PageState } from "../../components/page-state/page-state.ts";
import { revisionIn } from "../../domain/serving.ts";
import { DraftStep } from "../../flag-config/drafts/draft-step.ts";
import { Drafts, DraftsMessage } from "../../flag-config/drafts/drafts.ts";
import { GetConfig } from "../../flag-config/drafts/get-config.ts";
import { rightsIn } from "../../projects/can-edit.ts";
import { CheckAccess, whenRefused } from "../../projects/check-access.ts";
import { ListMembers } from "../../projects/queries/list-members.ts";
import { ListSegments } from "../../projects/queries/list-segments.ts";
import { AppRoute } from "../../routes.ts";
import { ConfigView } from "./config-view.ts";

const Message = UiSchema.TaggedEnum({
  Arrived: { current: CurrentConfigSchema },
  LostAccess: {},
  PressedRetry: {},
});

const RetryConfig = loadAgain(GetConfig, ListSegments);

const PropsSchema = Schema.Struct({
  environment: EnvironmentSchema,
  environments: Schema.Array(EnvironmentSchema),
  flag: FlagOverviewSchema,
  people: Schema.Array(UserSchema),
  route: AppRoute.subset(["Flag"]),
  user: UserSchema,
});

const placeOf = ({
  environment,
  flag,
}: Pick<typeof PropsSchema.Type, "environment" | "flag">) => ({
  environmentId: environment.id,
  flagId: flag.id,
  projectId: flag.projectId,
});

/** Loads what a flag serves in an environment, and tells the drafts about every new revision. */
export const FlagInEnvironment = Html.component({
  message: Message,
  model: Schema.Struct({ attempt: Schema.Natural }),
  name: "FlagInEnvironment",
  props: PropsSchema,
  queries: {
    config: {
      args: ({ props }) => ({
        ...placeOf(props),
        revision: revisionIn(props.flag, props.environment.id),
      }),
      onChange: (result) =>
        whenRefused(() => Message.LostAccess())(result) ??
        AsyncResult.value(result).pipe(
          Option.map((current) => Message.Arrived({ current })),
          Option.getOrUndefined
        ),
      query: GetConfig,
    },
    members: {
      args: ({ props }) =>
        props.user.owner ? undefined : { projectId: props.flag.projectId },
      query: ListMembers,
    },
    segments: {
      args: ({ props }) => ({ projectId: props.flag.projectId }),
      query: ListSegments,
    },
  },
}).make({
  init: () => ({ attempt: 0 }),
  update: {
    Arrived: (state, { current }) =>
      state.send(
        Drafts,
        DraftsMessage.Stepped({
          current,
          flagKey: state.props.flag.key,
          place: placeOf(state.props),
          step: DraftStep.Looked(),
        })
      ),
    LostAccess: (state) => state.run(CheckAccess.make()),
    PressedRetry: (state) =>
      state.evolve({ attempt: Num.increment }).run(RetryConfig.make()),
  },
  view: (html, { attempt }) => {
    const { environment, environments, flag, people, route, user } = html.props;
    const { config, members, segments } = html.queries;

    const page = AsyncResult.value(config).pipe(
      Option.map((current) =>
        guardedSection(
          html,
          ConfigView(html, {
            props: {
              current,
              environment,
              environments,
              flag,
              people,
              route,
              place: placeOf(html.props),
              rights: rightsIn(environment, user, members),
              segments: AsyncResult.value(segments).pipe(
                Option.getOrElse(() => [])
              ),
            },
          }),
          { attempt, onRetry: Message.PressedRetry() }
        )
      ),
      Option.getOrUndefined
    );

    return PageState(html, {
      onEmit: { Retried: () => Message.PressedRetry() },
      props: { size: "page", status: loadStatus(config) },
      slots: { page },
    });
  },
});

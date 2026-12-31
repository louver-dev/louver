import { ProjectIdSchema } from "@louver/contracts/id";
import { EntityKeySchema } from "@louver/contracts/key";
import { UserSchema } from "@louver/contracts/user/user";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as Router from "effect/ui/Router";
import * as UiSchema from "effect/ui/UiSchema";

import { rightsIn } from "#dashboard/projects/can-edit.ts";
import {
  ListMembers,
  roleArgs,
} from "#dashboard/projects/queries/project/list-members.ts";
import { AppRoute } from "#dashboard/routes.ts";
import { NewSegment } from "#dashboard/segments/details/new-segment.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

const Message = UiSchema.TaggedEnum({
  CreatedSegment: { key: EntityKeySchema },
});

/** The button for a new segment, whose page opens after that. People who can only read the project learn why it is not there. */
export const CreateSegment = Html.component({
  message: Message,
  model: Schema.Struct({}),
  name: "CreateSegment",
  props: Schema.Struct({
    projectId: ProjectIdSchema,
    route: AppRoute.subset(["Segments"]),
    user: UserSchema,
  }),
  queries: {
    members: {
      args: ({ props }) => roleArgs(props.user, props.projectId),
      query: ListMembers,
    },
  },
  reads: { i18n: Texts },
}).make({
  init: () => ({}),
  update: {
    CreatedSegment: (state, { key }) => {
      const { params, search } = state.props.route;

      return state.run(
        Router.push(
          AppRoute,
          AppRoute.Segment({
            params: { ...params, segmentKey: key },
            search: Struct.pick(search, ["env"]),
          })
        ).pipe(Command.asNoop)
      );
    },
  },
  view: (html) => {
    const { projectId, user } = html.props;

    const rights = rightsIn({ adminsOnly: false }, user, html.queries.members);

    return html.div.children(
      rights === "edit" &&
        NewSegment(html, {
          onEmit: {
            CreatedSegment: ({ key }) => Message.CreatedSegment({ key }),
          },
          props: { projectId },
        }),
      rights === "read" &&
        html.p
          .class("text-pretty text-soft")
          .children(html.reads.i18n.text("flag.rights.viewer"))
    );
  },
});

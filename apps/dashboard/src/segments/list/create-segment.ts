import { ProjectIdSchema } from "@louver/contracts/id";
import { EntityKeySchema } from "@louver/contracts/key";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as Router from "effect/ui/Router";
import * as UiSchema from "effect/ui/UiSchema";

import { RightsSchema } from "../../projects/can-edit.ts";
import { AppRoute } from "../../routes.ts";
import { Texts } from "../../texts/i18n.ts";
import { SegmentDialog } from "../details/segment-dialog.ts";

const Message = UiSchema.TaggedEnum({ Created: { key: EntityKeySchema } });

/** The button for a new segment, whose page then opens. People who can only read the project learn why it is not there. */
export const CreateSegment = Html.component({
  message: Message,
  model: Schema.Struct({}),
  name: "CreateSegment",
  props: Schema.Struct({
    projectId: ProjectIdSchema,
    route: AppRoute.subset(["Segments"]),
    rights: RightsSchema,
  }),

  reads: { i18n: Texts },
}).make({
  init: () => ({}),
  update: {
    Created: (state, { key }) => {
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
    const { projectId, rights } = html.props;

    return html.div.children(
      rights === "edit" &&
        SegmentDialog(html, {
          onEmit: { Saved: ({ key }) => Message.Created({ key }) },
          props: { projectId },
        }),
      rights === "read" &&
        html.p
          .class("text-pretty text-soft")
          .children(html.reads.i18n.text("flag.rights.viewer"))
    );
  },
});

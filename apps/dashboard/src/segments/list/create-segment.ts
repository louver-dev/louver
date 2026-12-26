import { ProjectIdSchema } from "@louver/contracts/id";
import { EntityKeySchema } from "@louver/contracts/key";
import type { EntityKey } from "@louver/contracts/key";
import { SegmentOverviewSchema } from "@louver/contracts/segment/overview";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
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

const Message = UiSchema.TaggedEnum({
  Created: { key: EntityKeySchema },
  Listed: {},
});

const PropsSchema = Schema.Struct({
  projectId: ProjectIdSchema,
  route: AppRoute.subset(["Segments"]),
  rights: RightsSchema,
  segments: Schema.Array(SegmentOverviewSchema),
});

const openListed = (
  { route: { params, search }, segments }: typeof PropsSchema.Type,
  created: Option.Option<EntityKey>
) =>
  Arr.findFirst(segments, ({ key }) => Option.contains(created, key)).pipe(
    Option.match({
      onNone: () => ({ commands: [], created }),
      onSome: ({ key: segmentKey }) => ({
        commands: [
          Router.push(
            AppRoute,
            AppRoute.Segment({
              params: { ...params, segmentKey },
              search: Struct.pick(search, ["env"]),
            })
          ).pipe(Command.asNoop),
        ],
        created: Option.none(),
      }),
    })
  );

/** The button for a new segment, whose page opens as soon as the segment is in `segments`. People who can only read the project learn why it is not there. */
export const CreateSegment = Html.component({
  message: Message,
  model: Schema.Struct({ created: Schema.Option(EntityKeySchema) }),
  name: "CreateSegment",
  props: PropsSchema,
  reads: { i18n: Texts },
}).make({
  init: () => ({ created: Option.none() }),
  onPropsChange: ({ segments }, previous) =>
    segments === previous.segments ? undefined : Message.Listed(),
  update: {
    Created: (state, { key }) => {
      const { commands, created } = openListed(state.props, Option.some(key));

      return state.evolve({ created }).run(...commands);
    },
    Listed: (state) => {
      const { commands, created } = openListed(
        state.props,
        state.model.created
      );

      return state.evolve({ created }).run(...commands);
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

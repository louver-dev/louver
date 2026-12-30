import { ProjectIdSchema } from "@louver/contracts/id";
import { EntityKeySchema } from "@louver/contracts/key";
import { SegmentOverviewSchema } from "@louver/contracts/segment/overview";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as Router from "effect/ui/Router";
import * as UiSchema from "effect/ui/UiSchema";

import { WhenChanged } from "#dashboard/components/page-state/when-changed.ts";
import { RightsSchema } from "#dashboard/projects/can-edit.ts";
import { AppRoute } from "#dashboard/routes.ts";
import { NewSegment } from "#dashboard/segments/details/new-segment.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

const Message = UiSchema.TaggedEnum({
  ChangedList: {},
  CreatedSegment: { key: EntityKeySchema },
});

/** The button for a new segment, whose page opens as soon as the segment is in `segments`. People who can only read the project learn why it is not there. */
export const CreateSegment = Html.component({
  message: Message,
  model: Schema.Struct({ created: Schema.Option(EntityKeySchema) }),
  name: "CreateSegment",
  props: Schema.Struct({
    projectId: ProjectIdSchema,
    route: AppRoute.subset(["Segments"]),
    rights: RightsSchema,
    segments: Schema.Array(SegmentOverviewSchema),
  }),
  reads: { i18n: Texts },
}).make({
  init: () => ({ created: Option.none() }),
  update: {
    ChangedList: (state) =>
      Option.match(state.model.created, {
        onNone: () => state.model,
        onSome: (segmentKey) => {
          const { params, search } = state.props.route;

          return state.evolve({ created: Option.none() }).run(
            Router.push(
              AppRoute,
              AppRoute.Segment({
                params: { ...params, segmentKey },
                search: Struct.pick(search, ["env"]),
              })
            ).pipe(Command.asNoop)
          );
        },
      }),
    CreatedSegment: (state, { key }) =>
      state.evolve({ created: Option.some(key) }),
  },
  view: (html, { created }) => {
    const { projectId, rights, segments } = html.props;

    return html.div.children(
      WhenChanged(html, {
        onEmit: { ChangedValue: () => Message.ChangedList() },
        props: {
          value: Arr.some(segments, ({ key }) => Option.contains(created, key)),
        },
      }),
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

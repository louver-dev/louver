import { SegmentIdSchema } from "@louver/contracts/segment/id";
import { SegmentOverviewSchema } from "@louver/contracts/segment/overview";
import * as Arr from "effect/Array";
import * as Num from "effect/Number";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as Router from "effect/ui/Router";
import * as UiSchema from "effect/ui/UiSchema";

import { guardedSection } from "../../components/page-state/guarded-section.ts";
import { PageState } from "../../components/page-state/page-state.ts";
import { Drafts, DraftsMessage } from "../../flag-config/drafts/drafts.ts";
import { AppRoute } from "../../routes.ts";
import { DeleteSegment } from "../details/delete-segment.ts";
import { MissingSegment } from "./missing-segment.ts";
import { SegmentPropsSchema } from "./segment-props.ts";
import { SegmentView } from "./segment-view.ts";

const Message = UiSchema.TaggedEnum({
  DeletedSegment: { segmentId: SegmentIdSchema },
  PressedDelete: { segment: SegmentOverviewSchema },
  PressedRetry: {},
  RequestedCloseQuestion: {},
});

const segmentOfRoute = (
  segments: readonly (typeof SegmentOverviewSchema.Type)[],
  { params: { segmentKey } }: typeof SegmentPropsSchema.fields.route.Type
) => Arr.findFirst(segments, ({ key }) => key === segmentKey);

const closeQuestion = Option.map(Struct.assign({ isOpen: false }));

/** The segment that the address names, or a page that says that it does not exist. A person who deletes it gets back to the list. */
export const SegmentAt = Html.component({
  message: Message,
  model: Schema.Struct({
    attempt: Schema.Natural,
    question: Schema.Option(
      Schema.Struct({ isOpen: Schema.Boolean, segment: SegmentOverviewSchema })
    ),
  }),
  name: "SegmentAt",
  props: Schema.Struct({
    ...Struct.omit(SegmentPropsSchema.fields, ["segment"]),
    /** Whether newer `segments` are on their way. One that is not there yet may be new. */
    isLoading: Schema.Boolean,
    segments: Schema.Array(SegmentOverviewSchema),
  }),
  restore: false,
}).make({
  init: () => ({ attempt: 0, question: Option.none() }),
  update: {
    DeletedSegment: (state, { segmentId }) => {
      const { route, segments } = state.props;

      const next = state.send(
        Drafts,
        DraftsMessage.LostSubject({ id: segmentId })
      );

      if (
        Option.exists(
          segmentOfRoute(segments, route),
          ({ id }) => id !== segmentId
        )
      ) {
        return next.evolve({
          question: (question) =>
            Option.exists(question, ({ segment }) => segment.id === segmentId)
              ? closeQuestion(question)
              : question,
        });
      }

      return next.run(
        Router.push(
          AppRoute,
          AppRoute.Segments({
            params: Struct.pick(route.params, ["projectKey"]),
            search: { ...Struct.pick(route.search, ["env"]), query: "" },
          })
        ).pipe(Command.asNoop)
      );
    },
    PressedDelete: (state, { segment }) =>
      state.evolve({ question: Option.some({ isOpen: true, segment }) }),
    PressedRetry: (state) => state.evolve({ attempt: Num.increment }),
    RequestedCloseQuestion: (state) =>
      state.evolve({ question: closeQuestion }),
  },
  view: (html, { attempt, question }) => {
    const { isLoading, segments, ...props } = html.props;
    const { environment, environments, flags, knownUses, route } = props;

    const segment = segmentOfRoute(segments, route);

    const missing = () =>
      isLoading
        ? PageState(html, { props: { size: "page", status: "loading" } })
        : MissingSegment(html, {
            props: { route, projectId: environment.projectId },
          });

    return html.div.children(
      Option.match(segment, {
        onNone: () =>
          !Option.exists(question, ({ isOpen }) => isOpen) && missing(),
        onSome: (known) =>
          guardedSection(
            html,
            SegmentView(html, {
              onEmit: {
                PressedDelete: () => Message.PressedDelete({ segment: known }),
              },
              props: { ...props, segment: known },
            }),
            { attempt, onRetry: Message.PressedRetry() }
          ),
      }),
      Option.match(question, {
        onNone: () => false,
        onSome: (asked) =>
          DeleteSegment(html, {
            onEmit: {
              DeletedSegment: ({ segmentId }) =>
                Message.DeletedSegment({ segmentId }),
              RequestedClose: () => Message.RequestedCloseQuestion(),
            },
            props: {
              environments,
              flags,
              knownUses,
              isOpen: asked.isOpen,
              projectKey: route.params.projectKey,
              segment: Arr.findFirst(
                segments,
                ({ id }) => id === asked.segment.id
              ).pipe(Option.getOrElse(() => asked.segment)),
            },
          }),
      })
    );
  },
});

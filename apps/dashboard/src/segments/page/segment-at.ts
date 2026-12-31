import { SegmentIdSchema } from "@louver/contracts/segment/id";
import { ListedSegmentSchema } from "@louver/contracts/segment/listed";
import { Button } from "@louver/ui/button";
import * as Arr from "effect/Array";
import * as Num from "effect/Number";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as Router from "effect/ui/Router";
import * as UiSchema from "effect/ui/UiSchema";

import { OneThing } from "#dashboard/components/page-state/guarded-section.ts";
import { PageState } from "#dashboard/components/page-state/page-state.ts";
import { Drafts, DraftsMessage } from "#dashboard/flag-config/drafts/drafts.ts";
import { AppRoute } from "#dashboard/routes.ts";
import { DeleteSegment } from "#dashboard/segments/details/delete-segment.ts";
import { segmentsTexts } from "#dashboard/texts/areas/segments/segments-texts.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

import { MissingSegment } from "./missing-segment.ts";
import { SegmentPropsSchema } from "./segment-props.ts";
import { SegmentView } from "./segment-view.ts";

const Message = UiSchema.TaggedEnum({
  DeletedSegment: { segmentId: SegmentIdSchema },
  PressedDelete: { segment: ListedSegmentSchema },
  PressedRetry: {},
  RequestedCloseQuestion: {},
});

const segmentOfRoute = (
  segments: readonly (typeof ListedSegmentSchema.Type)[],
  { params: { segmentKey } }: typeof SegmentPropsSchema.fields.route.Type
) => Arr.findFirst(segments, ({ key }) => key === segmentKey);

const closeQuestion = Option.map(Struct.assign({ isOpen: false }));

/** The segment that the address names, or a page that says that it does not exist. A person who deletes it gets back to the list. */
export const SegmentAt = Html.component({
  message: Message,
  model: Schema.Struct({
    attempt: Schema.Natural,
    question: Schema.Option(
      Schema.Struct({ isOpen: Schema.Boolean, segment: ListedSegmentSchema })
    ),
  }),
  name: "SegmentAt",
  props: Schema.Struct({
    ...Struct.omit(SegmentPropsSchema.fields, ["segment"]),
    /** Whether newer `segments` are on their way. One that is not there yet may be new. */
    isLoading: Schema.Boolean,
    segments: Schema.Array(ListedSegmentSchema),
  }),
  reads: { i18n: Texts },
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
    const { environment, environments, route } = props;

    return OneThing(html, {
      isAsking: Option.exists(question, ({ isOpen }) => isOpen),
      missing: () =>
        isLoading
          ? PageState(html, { props: { size: "page", status: "loading" } })
          : MissingSegment(html, {
              props: { route, projectId: environment.projectId },
            }),
      onRetry: Message.PressedRetry(),
      question: (asked) =>
        DeleteSegment(html, {
          onEmit: {
            DeletedSegment: ({ segmentId }) =>
              Message.DeletedSegment({ segmentId }),
            RequestedClose: () => Message.RequestedCloseQuestion(),
          },
          props: {
            environments,
            isOpen: asked.isOpen,
            projectKey: route.params.projectKey,
            segment: Arr.findFirst(
              segments,
              ({ id }) => id === asked.segment.id
            ).pipe(Option.getOrElse(() => asked.segment)),
          },
        }),
      section: (known) =>
        SegmentView(html, {
          props: { ...props, segment: known },
          slots: {
            deletion: Button(html, {
              isDanger: true,
              onPress: Message.PressedDelete({ segment: known }),
              variant: "quiet",
            }).children(segmentsTexts(html.reads.i18n).text("delete.open")),
          },
        }),
      thing: segmentOfRoute(segments, route),
      toDelete: question,
      attempt,
    });
  },
});

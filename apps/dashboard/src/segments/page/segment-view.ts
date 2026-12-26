import { Button } from "@louver/ui/button";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";
import * as Head from "effect/ui/Head";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { SubPage } from "../../components/page.ts";
import { Drafts, hasDraft } from "../../flag-config/drafts/drafts.ts";
import { FlagSummary } from "../../flags/flag-view/flag-summary.ts";
import { canDelete } from "../../projects/can-edit.ts";
import { nameOf } from "../../projects/name-of.ts";
import { ListMembers, roleArgs } from "../../projects/queries/list-members.ts";
import { AppRoute } from "../../routes.ts";
import { segmentsTexts } from "../../texts/areas/segments/segments-texts.ts";
import { Texts } from "../../texts/i18n.ts";
import { SegmentDialog } from "../details/segment-dialog.ts";
import { segmentIn, sizeWords } from "../list/size-words.ts";
import { flagsUsing } from "../uses/uses-part.ts";
import { SegmentInEnvironment } from "./segment-in-environment.ts";
import { SegmentPropsSchema } from "./segment-props.ts";
import { SegmentTabs } from "./segment-tabs.ts";

const Events = UiSchema.TaggedEnum({ PressedDelete: {} });
const Message = UiSchema.TaggedEnum({ PressedDelete: {} });

/** A segment in the environment of the address, with links to its other environments and parts. */
export const SegmentView = Html.component({
  events: Events,
  message: Message,
  model: Schema.Struct({}),
  name: "SegmentView",
  props: SegmentPropsSchema,
  queries: {
    members: {
      args: ({ props }) => roleArgs(props.user, props.segment.projectId),
      query: ListMembers,
    },
  },
  reads: { drafts: Drafts, i18n: Texts },
}).make({
  head: ({ props }) => [Head.title(props.segment.name)],
  init: () => ({}),
  update: {
    PressedDelete: (state) => state.emit(Events.PressedDelete()),
  },
  view: (html) => {
    const { environment, environments, flags, now, people } = html.props;
    const { rights, route, segment, user } = html.props;
    const { drafts, i18n } = html.reads;
    const { params, search } = route;
    const { text } = segmentsTexts(i18n);
    const state = Option.getOrUndefined(segmentIn(segment, environment.id));

    return SubPage(html, {
      actions:
        rights === "edit"
          ? [
              SegmentDialog(html, {
                key: segment.id,
                props: { projectId: segment.projectId, segment },
              }),
              canDelete(environments, user, html.queries.members) &&
                Button(html, {
                  isDanger: true,
                  onPress: Message.PressedDelete(),
                  variant: "quiet",
                }).children(text("delete.open")),
            ]
          : undefined,
      back: {
        href: AppRoute.Segments.href({
          params: Struct.pick(params, ["projectKey"]),
          search: Struct.pick(search, ["env"]),
        }),
        label: text("title"),
      },
      children: [
        ...SegmentTabs(html, {
          environments,
          i18n,
          route,
          counts: {
            history: state?.revision,
            uses: flagsUsing(segment.uses, { environment, flags }).length,
          },
          current: environment,
          hasDraft: (environmentId) =>
            hasDraft(drafts, {
              environmentId,
              projectId: segment.projectId,
              segmentId: segment.id,
            }),
          sizeIn: (environmentId) => sizeWords(i18n, segment, environmentId),
        }),
        SegmentInEnvironment(html, {
          key: `${segment.id} ${environment.id}`,
          props: { environment, flags, people, route, segment, user },
        }),
      ],
      lead: [
        FlagSummary(html, {
          environment,
          i18n,
          now,
          lastChange: state?.lastChange,
          personOf: nameOf(people, i18n),
          subject: segment,
        }),
      ],
      title: segment.name,
    });
  },
});

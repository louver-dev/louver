import { Button } from "@louver/ui/button";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Head from "effect/ui/Head";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { SubPage } from "#dashboard/components/page/sub-page.ts";
import { Drafts } from "#dashboard/flag-config/drafts/drafts.ts";
import { FlagSummary } from "#dashboard/flags/flag-view/flag-summary.ts";
import { Visits } from "#dashboard/flags/visits.ts";
import { canDelete } from "#dashboard/projects/can-edit.ts";
import { nameOf } from "#dashboard/projects/name-of.ts";
import {
  ListMembers,
  roleArgs,
} from "#dashboard/projects/queries/list-members.ts";
import { EditSegment } from "#dashboard/segments/details/edit-segment.ts";
import { segmentIn, sizeWords } from "#dashboard/segments/list/size-words.ts";
import { knownWith } from "#dashboard/segments/uses/known-uses.ts";
import { flagsUsing } from "#dashboard/segments/uses/uses-part.ts";
import { segmentsTexts } from "#dashboard/texts/areas/segments/segments-texts.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

import { SegmentInEnvironment } from "./segment-in-environment.ts";
import { SegmentPropsSchema } from "./segment-props.ts";
import { SegmentTabs } from "./segment-tabs.ts";
import { segmentsHref } from "./segments-href.ts";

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
  reads: { drafts: Drafts, i18n: Texts, visits: Visits },
}).make({
  head: ({ props }) => [Head.title(props.segment.name)],
  init: () => ({}),
  update: {
    PressedDelete: (state) => state.emit(Events.PressedDelete()),
  },
  view: (html) => {
    const { environment, environments, flags, now, people } = html.props;
    const { knownUses, rights, route, segment, user } = html.props;
    const { drafts, i18n, visits } = html.reads;
    const { params, search } = route;
    const { text } = segmentsTexts(i18n);
    const state = Option.getOrUndefined(segmentIn(segment, environment.id));
    const known = knownWith(knownUses, segment.uses, flags);

    return SubPage(html, {
      actions:
        rights === "edit"
          ? [
              EditSegment(html, { key: segment.id, props: { segment } }),
              canDelete(environments, user, html.queries.members) &&
                Button(html, {
                  isDanger: true,
                  onPress: Message.PressedDelete(),
                  variant: "quiet",
                }).children(text("delete.open")),
            ]
          : undefined,
      back: {
        href: segmentsHref(visits, {
          env: search.env,
          projectKey: params.projectKey,
        }),
        label: text("title"),
      },
      children: [
        ...SegmentTabs(html, {
          drafts,
          environments,
          i18n,
          route,
          segment,
          counts: {
            history: state?.revision,
            uses:
              known === "all" || known === "last"
                ? flagsUsing(segment.uses, { environment, flags }).length
                : undefined,
          },
          current: environment,
          sizeIn: (environmentId) => sizeWords(i18n, segment, environmentId),
        }),
        SegmentInEnvironment(html, {
          key: `${segment.id} ${environment.id}`,
          props: {
            environment,
            flags,
            knownUses,
            people,
            route,
            segment,
            user,
          },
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

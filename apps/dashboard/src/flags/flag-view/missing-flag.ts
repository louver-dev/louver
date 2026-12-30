import { EnvironmentSchema } from "@louver/contracts/project/environment";
import { LinkButton } from "@louver/ui/button";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { Notice } from "#dashboard/components/notice.ts";
import { LoadStatusSchema } from "#dashboard/components/page-state/load.ts";
import { PageState } from "#dashboard/components/page-state/page-state.ts";
import { StateFrame } from "#dashboard/components/page-state/state-frame.ts";
import { reportMissingPage } from "#dashboard/components/placeholder/missing-page.ts";
import { Drafts, hasLostDraft } from "#dashboard/flag-config/drafts/drafts.ts";
import { Visits, listHref } from "#dashboard/flags/visits.ts";
import { AppRoute } from "#dashboard/routes.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

const NoFlagPropsSchema = Schema.Struct({
  projectId: EnvironmentSchema.fields.projectId,
  route: AppRoute.subset(["Flag"]),
});

const NoFlagNoDeps = Html.component({
  message: Schema.Never,
  model: Schema.Struct({}),
  name: "NoFlag",
  props: NoFlagPropsSchema,
  reads: { drafts: Drafts, i18n: Texts, visits: Visits },
}).make({
  init: () => ({}),
  update: (state) => state.model,
  view: (html) => {
    const { drafts, i18n, visits } = html.reads;
    const { projectId, route } = html.props;
    const { params, search } = route;
    const flag = { flagKey: params.flagKey, projectId };

    return StateFrame(html, {
      children: [
        Notice(html, {
          action: [
            LinkButton(html, {
              href: listHref(visits, {
                env: search.env,
                projectKey: params.projectKey,
              }),
            }).children(i18n.text("flag.missing.toList")),
          ],
          lead: i18n.text(
            hasLostDraft(drafts, flag)
              ? "flag.missing.withDraft"
              : "flag.missing.lead"
          ),
          size: "page",
          title: i18n.text("flag.missing.title"),
        }),
      ],
      size: "page",
      state: "missing",
    });
  },
});

const NoFlag = NoFlagNoDeps.pipe(Component.provide(reportMissingPage));

const Events = UiSchema.TaggedEnum({ PressedRetry: {} });

const Message = UiSchema.TaggedEnum({ ChangedStatus: {}, PressedRetry: {} });

/**
 * Takes the place of a flag that does not exist, or that somebody deletes while its page is open.
 * The server answers with the status 404. An answer from before can be old, and the flag may be new:
 * only an answer that is `ready` says that the flag does not exist.
 */
export const MissingFlag = Html.component({
  events: Events,
  message: Message,
  model: Schema.Struct({ isMissing: Schema.Boolean }),
  name: "MissingFlag",
  props: Schema.Struct({
    ...NoFlagPropsSchema.fields,
    /** What the page knows about the flag. */
    status: LoadStatusSchema,
  }),
  restore: false,
}).make({
  init: ({ props }) => ({ isMissing: props.status === "ready" }),
  onPropsChange: () => Message.ChangedStatus(),
  update: {
    ChangedStatus: (state) =>
      state.evolve({
        isMissing: (isMissing) => isMissing || state.props.status === "ready",
      }),
    PressedRetry: (state) => state.emit(Events.PressedRetry()),
  },
  view: (html, { isMissing }) =>
    isMissing
      ? NoFlag(html, { props: Struct.omit(html.props, ["status"]) })
      : PageState(html, {
          onEmit: { Retried: () => Message.PressedRetry() },
          props: { size: "page", status: html.props.status },
        }),
});

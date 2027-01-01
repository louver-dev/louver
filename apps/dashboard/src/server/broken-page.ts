import { LinkButton } from "@louver/ui/button";
import { Louver } from "@louver/ui/louver";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as Head from "effect/ui/Head";
import * as Html from "effect/ui/html/Html";
import * as HtmlHead from "effect/ui/html/HtmlHead";
import * as HtmlServer from "effect/ui/html/HtmlServer";
import * as Router from "effect/ui/Router";

import { EntranceFrame } from "#dashboard/components/entrance/entrance.ts";
import { Notice } from "#dashboard/components/notice.ts";
import { ProblemSchema } from "#dashboard/components/page-state/load.ts";
import { ThemeSchema, themeHead } from "#dashboard/components/theme/theme.ts";
import { AppRoute } from "#dashboard/routes.ts";
import { PreferencesSchema, translator } from "#dashboard/texts/i18n.ts";

const BrokenPage = Html.component({
  message: Schema.Never,
  model: Schema.Struct({}),
  name: "BrokenPage",
  props: Schema.Struct({
    ...PreferencesSchema.fields,
    problem: ProblemSchema,
    requestId: Schema.optional(Schema.String),
    theme: ThemeSchema,
  }),
}).make({
  head: ({ props }) => [
    Head.title(`${translator(props).text("unavailable.title")} · Louver`),
    HtmlHead.lang(props.language),
    ...themeHead(props.theme),
  ],
  init: () => ({}),
  update: (state) => state.model,
  view: (html) => {
    const { problem, requestId } = html.props;
    const i18n = translator(html.props);

    return EntranceFrame(html, {
      children: [
        Notice(html, {
          action: [
            LinkButton(html, { href: "" })
              .attr("rel", "external")
              .children(i18n.text("unavailable.reload")),
          ],
          lead: i18n.text(`unavailable.${problem}`),
          title: i18n.text("unavailable.title"),
        }),
        requestId !== undefined &&
          html.p
            .class("mt-6 text-pretty wrap-anywhere text-soft")
            .children(
              i18n.text("unavailable.errorId"),
              " ",
              html.code.attr("translate", "no").children(requestId)
            ),
      ],
      drawing: Louver(html, { props: { size: "window", state: "error" } }),
      footer: [],
      stage: "closed",
    });
  },
});

/** Renders the page for an error that leaves nothing else to show. It needs no browser app. With a `requestId`, it says under which ID the log has the error. */
export const renderBrokenPage = Effect.fnUntraced(function* (
  props: typeof BrokenPage.props.Type
) {
  const router = yield* Layer.build(
    Router.static({ routes: AppRoute, url: "/" })
  );

  return yield* HtmlServer.renderToHtml(BrokenPage, props).pipe(
    Effect.provideContext(router)
  );
}, Effect.scoped);

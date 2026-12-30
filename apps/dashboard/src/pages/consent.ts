import * as Schema from "effect/Schema";
import * as Head from "effect/ui/Head";
import * as Html from "effect/ui/html/Html";

import { AnswerRequest } from "#dashboard/assistants/consent/answer-request.ts";
import { RequestNotice } from "#dashboard/assistants/consent/request-notice.ts";
import { AppRoute } from "#dashboard/routes.ts";
import { consentTexts } from "#dashboard/texts/areas/consent/consent-texts.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

/** Better Auth sends people here when an assistant asks for access. The address is the request of the assistant, with a signature of the server. */
export const ConsentPage = Html.component({
  message: Schema.Never,
  model: Schema.Struct({}),
  name: "ConsentPage",
  props: AppRoute.cases.Consent.fields.search,
  reads: { i18n: Texts },
}).make({
  head: ({ reads }) => [Head.title(consentTexts(reads.i18n).text("title"))],
  init: () => ({}),
  update: (state) => state.model,
  view: (html) => {
    const { client_id: clientId, sig, ...request } = html.props;

    return clientId === undefined || sig === undefined
      ? RequestNotice(html, { i18n: html.reads.i18n, outcome: "lost" })
      : AnswerRequest(html, { props: { ...request, client_id: clientId } });
  },
});

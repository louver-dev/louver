import type { UserSchema } from "@louver/contracts/user/user";
import { Panel } from "@louver/ui/panel";
import * as Arr from "effect/Array";
import * as Url from "effect/http/Url";
import * as Option from "effect/Option";
import * as Result from "effect/Result";
import * as Str from "effect/String";
import type * as Html from "effect/ui/html/Html";

import type {
  ChosenState,
  LimitsAnswers,
} from "#dashboard/assistants/limits/chosen-state.ts";
import { LimitsFields } from "#dashboard/assistants/limits/limits-fields.ts";
import type {
  LimitsChange,
  LimitsFormState,
} from "#dashboard/assistants/limits/limits-form.ts";
import type { ApplicantSchema } from "#dashboard/assistants/services/consent.ts";
import { PageHeading } from "#dashboard/components/page/page-heading.ts";
import { consentTexts } from "#dashboard/texts/areas/consent/consent-texts.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

/** The parts of the page address that say what an assistant wants. */
export interface AccessRequest {
  readonly redirect_uri?: string | undefined;
  readonly scope?: string | undefined;
}

const ownHosts = ["127.0.0.1", "[::1]", "localhost"];

const destinationOf = (texts: ReturnType<typeof consentTexts>, address = "") =>
  Url.fromString(address).pipe(
    Result.getSuccess,
    Option.map(({ host, hostname, protocol }) => {
      if (Arr.contains(ownHosts, hostname)) {
        return texts.text("thisDevice");
      }

      return protocol === "https:" || protocol === "http:"
        ? host
        : texts.text("app", { name: Str.slice(0, -1)(protocol) });
    })
  );

/** The title, who asks for access, and what it means, before the user answers. Everything that the assistant wrote about itself is marked as its own words. */
export const Applicant = <M>(
  html: Html.H<M>,
  options: {
    readonly answers: LimitsAnswers;
    readonly applicant: typeof ApplicantSchema.Type;
    /** What the user lets the assistant do. */
    readonly form: LimitsFormState;
    readonly i18n: Translator;
    readonly known: ChosenState;
    readonly onChange: (change: typeof LimitsChange.Type) => M;
    readonly onRetry: M;
    readonly request: AccessRequest;
    readonly user: typeof UserSchema.Type;
  }
) => {
  const { applicant, form, i18n, known, onChange, onRetry } = options;
  const { request, user } = options;
  const texts = consentTexts(i18n);
  const isLasting = Str.includes("offline_access")(request.scope ?? "");

  const row = (label: string, value: string) =>
    html.div
      .key(label)
      .class("grid grid-cols-[6.5rem_minmax(0,1fr)] gap-x-3 px-3.5 py-2.5")
      .children(
        html.dt.class("text-soft").children(label),
        html.dd
          .class("line-clamp-3 font-semibold wrap-anywhere")
          .children(html.bdi(value))
      );

  return html.div.children(
    PageHeading(html)
      .class("text-4xl font-bold tracking-tight text-balance")
      .children(texts.text("title")),
    html.p.class("mt-3.5 text-soft").children(texts.text("lead")),
    Panel(html)
      .class("mt-5")
      .children(
        html.dl.class("divide-y divide-line").children(
          row(texts.text("website"), applicant.website),
          row(texts.text("name"), applicant.name),
          ...Option.match(destinationOf(texts, request.redirect_uri), {
            onNone: () => [],
            onSome: (place) => [row(texts.text("destination"), place)],
          }),
          row(texts.text("account"), user.email)
        )
      ),
    html.p.class("mt-2.5 text-sm text-soft").children(texts.text("unverified")),
    html.div.class("mt-6").children(
      LimitsFields(html, {
        form,
        i18n,
        known,
        onChange,
        onRetry,
        answers: options.answers,
      })
    ),
    html.p
      .class("mt-5")
      .children(texts.text(isLasting ? "untilDisconnected" : "untilSignOut")),
    html.p.class("mt-1.5 font-semibold").children(texts.text("caution"))
  );
};

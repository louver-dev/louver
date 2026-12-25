import type { UserSchema } from "@louver/contracts/user/user";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Str from "effect/String";
import type * as Html from "effect/ui/html/Html";

import type { Translator } from "../../texts/i18n.ts";
import type { ApplicantSchema } from "../services/consent.ts";

/** The parts of the page address that say what an assistant wants. */
export interface AccessRequest {
  readonly redirect_uri?: string | undefined;
  readonly scope?: string | undefined;
}

const ownHosts = ["127.0.0.1", "[::1]", "localhost"];

const destinationOf = (i18n: Translator, address = "") =>
  Option.liftThrowable(() => new URL(address))().pipe(
    Option.map(({ host, hostname, protocol }) => {
      if (Arr.contains(ownHosts, hostname)) {
        return i18n.text("consent.thisDevice");
      }

      return protocol === "https:" || protocol === "http:"
        ? host
        : i18n.text("consent.app", { name: Str.slice(0, -1)(protocol) });
    })
  );

/** Says who asks for access and what it means, before the user answers. Everything that the assistant wrote about itself is marked as its own words. */
export const Applicant = <M>(
  html: Html.H<M>,
  options: {
    readonly applicant: typeof ApplicantSchema.Type;
    readonly i18n: Translator;
    readonly request: AccessRequest;
    readonly user: typeof UserSchema.Type;
  }
) => {
  const { applicant, i18n, request, user } = options;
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
    html.p.class("mt-3.5 text-soft").children(i18n.text("consent.lead")),
    html.dl
      .class("mt-5 divide-y divide-line rounded-lg border border-line bg-panel")
      .children(
        row(i18n.text("consent.website"), applicant.website),
        row(i18n.text("consent.name"), applicant.name),
        ...Option.match(destinationOf(i18n, request.redirect_uri), {
          onNone: () => [],
          onSome: (place) => [row(i18n.text("consent.destination"), place)],
        }),
        row(i18n.text("consent.account"), user.email)
      ),
    html.p
      .class("mt-2.5 text-sm text-soft")
      .children(i18n.text("consent.unverified")),
    html.h2.class("mt-6 font-bold").children(i18n.text("consent.rightsTitle")),
    html.ul
      .class("mt-1.5 grid list-disc gap-1 pl-4.5")
      .children(
        html.li(i18n.text("consent.rightToAct")),
        html.li(
          i18n.text(isLasting ? "consent.rightToStay" : "consent.untilSignOut")
        )
      ),
    html.p.class("mt-4 font-semibold").children(i18n.text("consent.caution"))
  );
};

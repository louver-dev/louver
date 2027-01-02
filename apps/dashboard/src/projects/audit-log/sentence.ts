import { defaultEntryTimes } from "@louver/contracts/audit/entry-times";
import { subjectOf } from "@louver/contracts/audit/event";
import type {
  AuditEventSchema,
  AuditSubject,
} from "@louver/contracts/audit/event";
import { TextLink } from "@louver/ui/text-link";
import * as Arr from "effect/Array";
import * as Match from "effect/Match";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import * as Str from "effect/String";
import type * as Html from "effect/ui/html/Html";

import type { LogSearch } from "#dashboard/domain/log-search.ts";
import { AppRoute } from "#dashboard/routes.ts";
import { auditLogTexts } from "#dashboard/texts/areas/audit-log/audit-log-texts.ts";
import type { auditLogTextsEn } from "#dashboard/texts/areas/audit-log/en.ts";
import { installationLogTexts } from "#dashboard/texts/areas/installation-log/installation-log-texts.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

import type { AuditRecord, Directory, Found, Things } from "./directory.ts";

type AuditEvent = typeof AuditEventSchema.Type;

type LogTexts = ReturnType<typeof auditLogTexts>;

type Thing = Exclude<keyof Things, "actor">;

type Named = Exclude<Thing, "project"> | "theUser";

type Phrase = Exclude<keyof typeof auditLogTextsEn.part, Named | "person">;

const sentenceKey = (
  event: AuditEvent,
  options: { readonly isSelf: boolean; readonly scope: LogSearch["scope"] }
) => {
  const { isSelf, scope } = options;

  return Match.value(event).pipe(
    Match.tag(
      "accessToken.created",
      "accessToken.deleted",
      "assistant.connected",
      "assistant.disconnected",
      "auditLog.timesSet",
      "project.created",
      "mailBrand.saved",
      "project.deleted",
      "project.renamed",
      "user.backupCodesRenewed",
      "user.created",
      "user.dataRequested",
      "user.nameRemoved",
      "user.passwordChanged",
      "user.passwordLinkCreated",
      "user.passwordLinkUsed",
      "user.removed",
      ({ _tag }) => `anywhere.${_tag}` as const
    ),
    Match.tag(
      "accessToken.limited",
      "assistant.limited",
      ({ _tag, limits }) =>
        `anywhere.${_tag}.${limits.readOnly ? "readOnly" : "full"}` as const
    ),
    Match.tag("user.renamed", () =>
      isSelf
        ? ("anywhere.user.renamedSelf" as const)
        : ("anywhere.user.renamed" as const)
    ),
    Match.tag(
      "user.ownerSet",
      ({ owner }) =>
        `anywhere.user.ownerSet.${owner ? "given" : "taken"}` as const
    ),
    Match.tag(
      "user.signedIn",
      ({ method }) => `anywhere.user.signedIn.${method}` as const
    ),
    Match.tag("user.twoFactorSet", ({ enabled }) => {
      const change = enabled ? "on" : "off";

      return `anywhere.user.twoFactorSet.${isSelf ? change : "removed"}` as const;
    }),
    Match.tag(
      "environment.adminsOnlySet",
      ({ adminsOnly }) =>
        `${scope}.environment.adminsOnlySet.${adminsOnly ? "on" : "off"}` as const
    ),
    Match.tag(
      "sdkKey.created",
      "sdkKey.deleted",
      ({ _tag, kind, lastCharacters }) =>
        `${scope}.${_tag}.${lastCharacters === undefined ? "unknown" : (kind ?? "unknown")}` as const
    ),
    Match.orElse(({ _tag }) => `${scope}.${_tag}` as const)
  );
};

const searchOf = <S extends object>({ environment }: Things, search: S) =>
  Option.match(environment.key, {
    onNone: () => ({}),
    onSome: (env) => ({ ...search, env }),
  });

const hrefOf = (event: AuditEvent, things: Things, isOwner: boolean) => {
  const { environment, flag, project, segment, user } = things;

  const search = searchOf(
    things,
    "revision" in event
      ? { revision: event.revision, view: "history" as const }
      : {}
  );

  const settings = (
    { state }: Found,
    part: Omit<Parameters<typeof AppRoute.Settings.href>[0], "params">
  ) =>
    project.key.pipe(
      Option.filter(() => state === "here"),
      Option.map((projectKey) =>
        AppRoute.Settings.href({ params: { projectKey }, ...part })
      )
    );

  const targets = {
    accessToken: Option.none,
    assistant: Option.none,
    attribute: () =>
      Predicate.isTagged(event, "attribute.entered")
        ? settings(project, {
            search: { query: event.attribute, view: "attributes" },
          })
        : Option.none(),
    auditLog: Option.none,
    environment: () => settings(environment, {}),
    flag: () =>
      Option.map(
        Option.all({ flagKey: flag.key, projectKey: project.key }),
        (params) => AppRoute.Flag.href({ params, search })
      ),
    mail: Option.none,
    member: () => settings(user, { search: { view: "members" } }),
    project: () =>
      Option.map(project.key, (projectKey) =>
        AppRoute.Flags.href({ params: { projectKey } })
      ),
    sdkKey: () =>
      settings(environment, {
        search: searchOf(things, { view: "sdk-keys" as const }),
      }),
    segment: () =>
      Option.map(
        Option.all({ projectKey: project.key, segmentKey: segment.key }),
        (params) => AppRoute.Segment.href({ params, search })
      ),
    signIn: Option.none,
    user: () =>
      isOwner && user.state === "here"
        ? Option.some(AppRoute.Users.href())
        : Option.none(),
  } satisfies Record<AuditSubject, () => Option.Option<string>>;

  return targets[subjectOf(event)]();
};

const linkedThing: Readonly<Partial<Record<AuditSubject, Thing>>> = {
  accessToken: "user",
  assistant: "user",
  environment: "environment",
  flag: "flag",
  member: "user",
  project: "project",
  sdkKey: "environment",
  segment: "segment",
  signIn: "user",
  user: "user",
};

const personIn = (texts: LogTexts, actorId: string | null, actor: Found) => {
  if (actorId === null) {
    return texts.text("part.person.nobody");
  }

  const isGone = actor.state === "gone";

  return Option.match(actor.name, {
    onNone: () => texts.text(`part.person.${isGone ? "gone" : "unknown"}`),
    onSome: (name) =>
      isGone ? texts.text("part.person.removed", { name }) : name,
  });
};

const countsIn = (event: AuditEvent, i18n: Translator) => {
  const { flags, olderVersions, segments } = Predicate.isTagged(
    event,
    "contextKey.deleted"
  )
    ? event
    : { flags: 0, olderVersions: 0, segments: 0 };

  return {
    flags: i18n.number(flags),
    olderVersions: i18n.number(olderVersions),
    segments: i18n.number(segments),
  };
};

const timesIn = (event: AuditEvent, i18n: Translator) => {
  const { text } = installationLogTexts(i18n);

  const { others, signIns } = Predicate.isTagged(event, "auditLog.timesSet")
    ? event
    : defaultEntryTimes;

  return {
    others: Str.uncapitalize(text(`entryTimes.choices.${others}`)),
    signIns: Str.uncapitalize(text(`entryTimes.choices.${signIns}`)),
  };
};

const BoldWord = <M>(html: Html.H<M>, text: string) =>
  html.bdi.class("font-semibold wrap-anywhere").children(text);

/** Says in one sentence who changed what. The name of what it is about leads there, if it still exists. */
export const sentenceOf = <M>(
  html: Html.H<M>,
  options: {
    readonly directory: Directory;
    readonly entry: AuditRecord;
    readonly i18n: Translator;
    readonly isOwner: boolean;
    readonly scope: LogSearch["scope"];
  }
) => {
  const { directory, entry, i18n, isOwner, scope } = options;
  const { actorId, event } = entry;
  const texts = auditLogTexts(i18n);
  const things = directory(entry);
  const href = hrefOf(event, things, isOwner);
  const linked = linkedThing[subjectOf(event)];

  const isDeletion =
    Predicate.isTagged(event, "user.removed") ||
    Str.endsWith(".deleted")(event._tag);

  const missing = (thing: Thing) =>
    things[thing].state === "gone" && !isDeletion ? "gone" : "unknown";

  const draw = (thing: Thing, name: string) => () => {
    const isRemoved = thing === "user" && missing(thing) === "gone";

    const text = html.bdi
      .class("font-semibold wrap-anywhere")
      .children(isRemoved ? texts.text("part.person.removed", { name }) : name);

    return href.pipe(
      Option.filter(() => linked === thing),
      Option.match({
        onNone: () => text,
        onSome: (address) => TextLink(html, { href: address }).children(text),
      })
    );
  };

  const name = (role: Named, thing: Thing) => () => [
    Option.match(things[thing].name, {
      onNone: () => texts.text(`part.${role}.${missing(thing)}`),
      onSome: (known) => draw(thing, known)(),
    }),
  ];

  const phrase = (role: Phrase, thing: Thing) => () =>
    Option.match(things[thing].name, {
      onNone: () => [texts.text(`part.${role}.${missing(thing)}`)],
      onSome: (known) =>
        texts.rich(`part.${role}.named`, {
          name: draw(thing, known),
        }),
    });

  const characters = "lastCharacters" in event ? event.lastCharacters : "";
  const isSelf = "userId" in event && event.userId === actorId;

  const parts = texts.rich(
    sentenceKey(event, { isSelf, scope }),
    {
      attribute: () =>
        "attribute" in event
          ? [
              Option.match(href, {
                onNone: () => BoldWord(html, event.attribute),
                onSome: (address) =>
                  TextLink(html, { href: address }).children(
                    BoldWord(html, event.attribute)
                  ),
              }),
            ]
          : [],
      characters: () => [
        html.bdi.class("font-mono").children(`…${characters}`),
      ],
      environment: name("environment", "environment"),
      flag: name("flag", "flag"),
      kind: () => ("attribute" in event ? [BoldWord(html, event.kind)] : []),
      project: phrase("project", "project"),
      role: () => ("role" in event ? [texts.text(`role.${event.role}`)] : []),
      segment: name("segment", "segment"),
      theEnvironment: phrase("theEnvironment", "environment"),
      theFlag: phrase("theFlag", "flag"),
      theProject: phrase("theProject", "project"),
      theSegment: phrase("theSegment", "segment"),
      theUser: name("theUser", "user"),
      user: name("user", "user"),
    },
    {
      ...countsIn(event, i18n),
      ...timesIn(event, i18n),
      person: personIn(texts, actorId, things.actor),
    }
  );

  return Arr.flatMap(parts, (one) => (Predicate.isString(one) ? [one] : one));
};

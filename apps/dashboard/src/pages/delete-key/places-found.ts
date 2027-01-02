import type {
  PlacesSchema,
  ThingSchema,
  UnwantedKeySchema,
} from "@louver/contracts/ruleset/key-places";
import { Choices } from "@louver/ui/choices";
import { Icon } from "@louver/ui/icon";
import { Panel } from "@louver/ui/panel";
import { TextButton, TextLink } from "@louver/ui/text-link";
import * as Arr from "effect/Array";
import * as Num from "effect/Number";
import type * as Html from "effect/ui/html/Html";

import { writeTexts } from "#dashboard/domain/written-values.ts";
import { AppRoute, flagRoute } from "#dashboard/routes.ts";
import { contextKeysTexts } from "#dashboard/texts/areas/context-keys/context-keys-texts.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

type Places = typeof PlacesSchema.Type;

type LosingThing = Places["things"][number];

type Thing = typeof ThingSchema.Type;

type Unwanted = typeof UnwantedKeySchema.Type;

type Attribute = Places["attributes"][number];

const idOf = ({ attribute, kind }: Attribute) => `${kind} ${attribute}`;

const isMeant = ({ attributes }: Unwanted, attribute: Attribute) =>
  attributes === "all" ||
  Arr.some(attributes, (meant) => idOf(meant) === idOf(attribute));

/** Whether a deletion leaves something that the search found: the key in other places, or keys that look like it. */
export const hasRest = ({
  places,
  unwanted,
}: {
  readonly places: typeof PlacesSchema.Type;
  readonly unwanted: typeof UnwantedKeySchema.Type;
}) =>
  Arr.isReadonlyArrayNonEmpty(places.similar) ||
  Arr.isReadonlyArrayNonEmpty(places.texts) ||
  Arr.some(places.attributes, (attribute) => !isMeant(unwanted, attribute));

const attributesAfter = (
  {
    places,
    unwanted,
  }: { readonly places: Places; readonly unwanted: Unwanted },
  picked: string
) =>
  Arr.filter(
    places.attributes,
    (attribute) => isMeant(unwanted, attribute) !== (idOf(attribute) === picked)
  );

const hrefOf = ({ key, project, type }: Thing) =>
  type === "flag"
    ? AppRoute.print(
        flagRoute({ flagKey: key, projectKey: project.key, search: {} })
      )
    : AppRoute.Segment.href({
        params: { projectKey: project.key, segmentKey: key },
      });

const lossesIn = (
  i18n: Translator,
  { environment, ...loss }: LosingThing["inUse"][number]
) => {
  const { text } = contextKeysTexts(i18n);
  const names = ["entries", "changedRules", "deletedRules"] as const;

  const losses = Arr.flatMap(names, (name) =>
    loss[name] > 0 ? [text(`losses.${name}`, { count: loss[name] })] : []
  );

  return text("loses", { environment, losses: i18n.list(losses) });
};

const ThingRow = <M>(
  html: Html.H<M>,
  i18n: Translator,
  thing: Pick<LosingThing, "inUse" | "olderVersions"> & Thing
) => {
  const { inUse, name, olderVersions, project, type } = thing;

  return html.li
    .key(hrefOf(thing))
    .class("flex gap-2.5 border-b border-line px-4 py-3 last:border-b-0")
    .children(
      html.span.class("text-soft").children(Icon(html, type)),
      html.div.class("min-w-0 wrap-anywhere").children(
        html.p.children(
          TextLink(html, { href: hrefOf(thing) }).children(name),
          html.span.class("text-soft").children(` ${project.name}`)
        ),
        Arr.map(inUse, (loss) =>
          html.p
            .key(loss.environment)
            .class("text-pretty text-soft")
            .children(lossesIn(i18n, loss))
        ),
        olderVersions > 0 &&
          html.p
            .class("text-pretty text-soft")
            .children(
              contextKeysTexts(i18n).text("older", { count: olderVersions })
            )
      )
    );
};

const ThingList = <M>(
  html: Html.H<M>,
  i18n: Translator,
  things: readonly Parameters<typeof ThingRow<M>>[2][]
) =>
  Panel(html).children(
    html.ul.children(Arr.map(things, (thing) => ThingRow(html, i18n, thing)))
  );

const sumIn = ({ things }: Places, name: "deletedRules" | "rulesAboutParts") =>
  Num.sumAll(
    Arr.flatMap(things, ({ inUse }) => Arr.map(inUse, (loss) => loss[name]))
  );

/** What goes with a key, what the person can take away with it, and what only looks like it and stays. */
export const PlacesFound = <M>(
  html: Html.H<M>,
  options: {
    readonly i18n: Translator;
    /** Gives the other attributes to delete the key from, after the person picked one. */
    readonly onPickAttributes: (
      attributes: (typeof PlacesSchema.Type)["attributes"]
    ) => M;
    /** Searches for another key that looks like this one. */
    readonly onPickKey: (
      key: (typeof PlacesSchema.Type)["similar"][number]
    ) => M;
    readonly places: typeof PlacesSchema.Type;
    /** What the person looks for, with the attributes that they picked last. */
    readonly unwanted: typeof UnwantedKeySchema.Type;
  }
) => {
  const { i18n, onPickAttributes, onPickKey, places, unwanted } = options;
  const { attributes, similar, texts, things } = places;
  const { text } = contextKeysTexts(i18n);
  const rulesAboutParts = sumIn(places, "rulesAboutParts");

  const note = (content: string) =>
    html.p.class("max-w-[68ch] text-pretty text-soft").children(content);

  return html.div.class("grid gap-5").children(
    Arr.isReadonlyArrayNonEmpty(attributes) &&
      Choices(html, {
        items: Arr.map(attributes, (attribute) => ({
          isPicked: isMeant(unwanted, attribute),
          label: writeTexts([attribute.attribute]),
          note: attribute.kind,
          value: idOf(attribute),
        })),
        children: [note(text("attributesNote")).class("mb-2")],
        label: text("attributes"),
        onPick: (picked) =>
          onPickAttributes(attributesAfter({ places, unwanted }, picked)),
      }),
    Arr.isReadonlyArrayNonEmpty(things) && ThingList(html, i18n, things),
    sumIn(places, "deletedRules") > 0 && note(text("wholeRules")),
    rulesAboutParts > 0 &&
      html.p
        .class("max-w-[68ch] font-semibold text-pretty")
        .children(text("rulesAboutParts", { count: rulesAboutParts })),
    Arr.isReadonlyArrayNonEmpty(texts) &&
      html.div.class("grid gap-2").children(
        note(text("texts")),
        ThingList(
          html,
          i18n,
          Arr.map(texts, (thing) => ({ ...thing, inUse: [], olderVersions: 0 }))
        )
      ),
    Arr.isReadonlyArrayNonEmpty(similar) &&
      html.div.class("grid gap-2").children(
        note(text("similar")),
        html.ul.class("flex flex-wrap gap-x-4 gap-y-1").children(
          Arr.map(similar, (other) =>
            html.li.key(`${other.kind} ${other.key}`).children(
              TextButton(html, { onPress: onPickKey(other) })
                .class("font-mono wrap-anywhere")
                .children(
                  text("similarKey", {
                    key: writeTexts([other.key]),
                    kind: other.kind,
                  })
                )
            )
          )
        )
      )
  );
};

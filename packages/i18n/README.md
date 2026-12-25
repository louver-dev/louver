# @louver/i18n

Texts, dates and numbers in the language of the visitor, for apps with [Effect UI](https://effect.website). The keys and the values of each text have types, so a missing translation does not compile.

## Set up

Write the texts of the first language as an object. The other languages get their type from it.

```ts
// texts/en.ts
export const en = {
  cart: {
    items_one: "One item",
    items_other: "{{count}} items",
    terms: "Read the <link>terms</link> first.",
  },
} as const;

// texts/de.ts
import type { Translation } from "@louver/i18n/i18n";

export const de: Translation<typeof en> = {
  cart: {
    items_one: "Ein Artikel",
    items_other: "{{count}} Artikel",
    terms: "Lies zuerst die <link>Bedingungen</link>.",
  },
};
```

```ts
// i18n.ts
import * as I18n from "@louver/i18n/i18n";

export const { Message, preferencesOf, Provider } = I18n.make({
  cookies: { language: "shop.language", timeZone: "shop.time-zone" },
  source: { language: "en", texts: en },
  translations: { de },
});
```

## Read texts

Put `Provider` around the app with `Component.provide`. A component reads it with `reads: { i18n: Provider }`:

```ts
const { i18n } = html.reads;

i18n.text("cart.items", { count: 3 }); // 3 items
i18n.rich("cart.terms", {
  link: (inside) => html.a.attr("href", "/terms").children(inside),
});
i18n.percent(0.25); // 25%
i18n.relativeTime(at, now); // 3 days ago
```

`date`, `dateTime`, `list`, `either` and `number` work the same way. `exactPercent` keeps up to three decimals, and `percentNumber` leaves the sign out, for a field. Dates use the time zone of the visitor.

## Texts of one area

An app with many pages can keep the texts of an area out of its first download. `I18n.make` also returns `areaTexts` for this. Take it out next to `Provider`, and give it the texts of the area in all languages:

```ts
// texts/orders/orders-texts.ts
import { areaTexts } from "../../i18n.ts";

export const ordersTexts = areaTexts({
  source: ordersEn,
  translations: { de: ordersDe },
});
```

Give the translator from `Provider` to `ordersTexts`. You get a translator for the texts of the area, in the same language and time zone:

```ts
const texts = ordersTexts(html.reads.i18n);

texts.text("title"); // Orders
texts.date(at); // Dec 25, 2026
```

Import `ordersTexts` only in the code of the area. The texts then load together with this code.

## Choose the language

On the server, `preferencesOf({ acceptLanguage, cookies })` finds the language and the time zone of a request. The cookie wins over the `Accept-Language` header, and the header wins over the first language. Give the result to `Provider` as its props.

In the browser, send `Message.ChangedLanguage({ language: "de" })` to `Provider`. All texts change without a reload. The provider also finds the time zone of the device, because a server cannot know it.

## Keep the choice

Give the app the address that saves cookies:

```ts
import { SaveCookie } from "@louver/i18n/save-cookie";

const App = ShopApp.pipe(Component.provide(SaveCookie.layer("/preferences")));
```

The browser sends `{ "name": "shop.language", "value": "de" }` to this address with `POST`. Accept only the names of your cookies, and answer with a `Set-Cookie` header. This works on HTTPS and on plain HTTP.

Run `SaveCookie.make({ name, value })` to keep other choices in the same way, for example light or dark.

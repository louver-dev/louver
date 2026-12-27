# @louver/ui

The look of Louver: colors, type, icons, and controls that work with the keyboard and with screen readers. The controls are view functions for [Effect UI](https://effect.website).

The package knows nothing about flags, routes or languages. Pass every text as an option.

## Set up

Import the styles once, in the main style sheet of the app. `@source` tells Tailwind where your own classes are.

```css
@import "@louver/ui/styles.css";

@source ".";
```

The page follows the light or dark setting of the system. To choose one, set `data-theme="light"` or `data-theme="dark"` on `<html>`.

## Use a control

Each function takes the `html` builder of your view first, then its options. The state stays in your component.

```ts
import { Button } from "@louver/ui/button";
import { TextField } from "@louver/ui/field";

TextField(html, {
  error: isMissing ? "Enter a name." : undefined,
  key: "name",
  label: "Name",
  onUpdate: (value) => Message.ChangedName({ value }),
  value: name,
});

Button(html, { onPress: Message.Saved(), variant: "primary" }).children("Save");
```

| Import | What it has |
| --- | --- |
| `avatar` | `Avatar`: the initials of a person |
| `brand` | `Brand`: the mark and the name of Louver |
| `button` | `Button`, `LinkButton`, `IconButton`, `ThemeButton`, and `buttonLook` for a button of your own |
| `card-links` | `CardLinks`: links side by side like `SwitchLinks`, with room for more than a name |
| `choices` | `Choices`: options side by side, of which a person picks one or several, `CheckList`: options below each other, and `Check`: one option with a hint |
| `copy-line` | `CopyLine`: a command, an address, a secret or a list of codes with a button that copies it |
| `copy-text` | `CopyText`: a short text, such as a key, that a press copies |
| `dialog` | `Dialog`: a form, a question or a secret over the page, and `DialogActions` for its buttons |
| `drawer` | `Drawer`: a panel from the left for small screens |
| `field` | `TextField`, `TextAreaField`, `PasswordField`, `SelectField`, with label, hint and error |
| `filter-menu` | `FilterMenu`: a button that opens the options of a filter and says which ones are picked |
| `form` | `Form`, and `focusInvalid` for errors that the server finds |
| `icon` | `Icon` and the names of all icons |
| `louver` | `Louver`: the window with its blades for a page that is `missing`, `loading` or has an `error` |
| `louver-mark` | `LouverMark`: the same three states as a small sign beside a text |
| `menu` | `Menu`: a button with a list of actions and links, which can mark the one in use |
| `percent-input` | `PercentInput`: a small input for a percent, for a list of shares |
| `qr-code` | `QrCode`: a text for the camera of a phone |
| `radio-list` | `RadioList`: options below each other, each with a hint, of which a person picks one |
| `search-field` | `SearchField`: an input with a button that empties it |
| `search-menu` | `SearchMenu`: a search with its results in a list below the input |
| `segmented-control` | `SegmentedControl`: a few choices in one row, for a choice that works at once |
| `share-bar` | `ShareBar`: a thin bar that shows how a whole is divided, and `ShareSign` for the names of its parts |
| `sortable-rows` | `SortableRows`: a list whose rows a person moves with the pointer or the keyboard |
| `switch` | `Switch`: turns one thing on or off, and shows while the change is on its way |
| `switch-links` | `SwitchLinks`: links side by side that show the same page for something else |
| `tab-links` | `TabLinks`: links in a row above the part of the page that they switch |
| `table` | `Table`: a short table that becomes a list of cards when there is little room. A cell has a text or a control, and the title of a row can be a link |
| `tag` | `Tag`: a short word on something that waits for a person, such as a draft |

## Tailwind classes

The theme replaces the colors, text sizes, corners, shadows and window widths of Tailwind. A class such as `text-red-500` does not exist.

| Kind | Names |
| --- | --- |
| Surfaces | `page`, `panel`, `rail`, `sunk`, `press`, `scrim` |
| Text | `ink`, `soft`, `danger` |
| Lines | `line` between things, `edge` around things, `field` around inputs |
| Main action | `primary`, `primary-hover`, `on-primary` |
| Selected text | `sky` |
| Signs | `green` for what is on, `mark` for what is not, `amber` for what waits for a person |
| Parts of a whole | `green`, `sky`, `rust`, and `stone` for the rest |
| Text sizes | `sm` 13 px, `base` 14 px, `md` 16 px, `lg` 18 px, `xl` 20 px, `4xl` 34 px |
| Window widths | `tablet` from 721 px, `desktop` from 861 px, `wide` from 1241 px |

Each color has a light and a dark value, so you rarely need `dark:`.

## Add a control

Take the headless part from `effect/ui/kit` and give it its look here. Other packages cannot import the kit. Animate popups with transitions, and turn movement off with `motion-reduce:`.

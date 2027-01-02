import { MemberSchema } from "@louver/contracts/project/member";
import { NameSchema } from "@louver/contracts/text";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Str from "effect/String";
import type * as Component from "effect/ui/Component";
import * as HtmlMount from "effect/ui/html/HtmlMount";
import type * as Locator from "effect/ui/testing/Locator";

import type { openApp } from "#test/setup/browser.ts";
import { jonas, kiosk, lena, personOf } from "#test/setup/kiosk.ts";
import type { EndOfList } from "#test/setup/list-stories.ts";
import type { Start } from "#test/setup/louver.ts";
import { withAccess } from "#test/setup/louver/access.ts";
import { segmentOf } from "#test/setup/louver/segments/known.ts";

import { button, link, rowheader } from "./by-name.ts";

type App = Effect.Success<typeof openApp>;

type Row = (number: number) => Locator.Locator;

/** Checks that the list ends with this row. */
export const expectEnd = Effect.fnUntraced(function* (
  app: App,
  row: Row,
  last: number
) {
  yield* app.expect(row(last)).toExist();

  yield* app.expect(row(last + 1)).toBeAbsent();
});

/** Scrolls through the whole list. Checks after which row each part ends, and that the last one offers no more. */
export const scrollThrough = Effect.fnUntraced(function* (
  app: App,
  {
    ends: [first, ...others],
    more,
    row,
  }: {
    readonly ends: readonly [number, ...number[]];
    readonly more: Locator.Locator;
    readonly row: Row;
  }
) {
  yield* expectEnd(app, row, first);

  for (const last of others) {
    yield* app.mounted(HtmlMount.OnScreen, true);

    yield* expectEnd(app, row, last);
  }

  yield* app.expect(more).toBeAbsent();
});

/** Asks twice for more rows of a list with more than 100 rows, and checks that the first new one has the focus. */
export const askTwiceForMore = Effect.fnUntraced(function* (
  app: App,
  { more, row }: { readonly more: Locator.Locator; readonly row: Row }
) {
  yield* app.click(more);

  yield* app.expect(row(51)).toBeFocused();

  yield* app.click(more);

  yield* app.expect(row(101)).toBeFocused();
});

interface InLanguages {
  readonly de: string;
  readonly en: string;
}

/** A list, with what it shows and says itself. */
export interface ListStory {
  /** The address of the page without a search. */
  readonly address: string;
  /** The name of the call for its rows. */
  readonly call: string;
  /** What it says below the last row that a page can get. */
  readonly end: InLanguages;
  /** The address after somebody typed the `query`. */
  readonly found: string;
  readonly headings: {
    /** Its title with 120 rows, which also names the table. */
    readonly all: string;
    /** Its title with eleven rows. */
    readonly eleven: string;
    /** What it says when a search finds nothing. */
    readonly none: string;
    /** Its title with ten rows. */
    readonly ten: string;
  };
  /** A link to a search that finds the rows with the numbers 2 and 20 to 29. */
  readonly link: {
    readonly address: string;
    /** What it says beside the search when the list has 120 rows. */
    readonly counted: InLanguages;
    /** The place of the row with the number 2. */
    readonly first: number;
  };
  /** The name of the button for more rows. */
  readonly more: InLanguages;
  /** A text that only the row at place 117 has. */
  readonly query: string;
  /** What has the focus when a person comes to the row at this place. The first place is 1. */
  readonly row: Row;
  /** The name of its search. */
  readonly search: string;
  /** Whether it has its search with ten rows. */
  readonly searchOfTen: "toBeAbsent" | "toExist";
  /** Whether its title stays when a search finds nothing. */
  readonly titleOfNone: "toBeAbsent" | "toExist";
  /** A server that has so many rows for it. */
  readonly withRows: (size: number) => Start;
}

const peopleOf = (size: number) =>
  Arr.makeBy(size, (index) => personOf(index + 1));

const memberOf = ({ id }: typeof jonas) =>
  MemberSchema.make({ projectId: kiosk.id, role: "viewer", userId: id });

const segmentsTitle = "Segments in Production";

/** Every list with a table that loads in parts, without the flags, which have rows and tests of their own. `row` has Jonas and Lena first in the members, and Lena first in the users. */
export const lists = {
  assistants: {
    address: "/assistants",
    call: "assistants.page",
    end: {
      de: "Die Liste endet nach 50 Assistenten. Die übrigen findest du mit der Suche.",
      en: "This list ends after 50 assistants. Search to find the others.",
    },
    found: "/assistants?assistants=ASSISTANT+117",
    headings: {
      all: "Connected 120",
      eleven: "Connected 11",
      none: "No assistant found",
      ten: "Connected 10",
    },
    link: {
      address: "/assistants?assistants=ASSISTANT+2",
      counted: { de: "11 von 120 Assistenten", en: "11 of 120 assistants" },
      first: 2,
    },
    more: { de: "Mehr Assistenten zeigen", en: "Show more assistants" },
    query: "ASSISTANT 117",
    row: (place) => rowheader(new RegExp(`^Assistant ${place}(?!\\d)`, "u")),
    search: "Search assistants",
    searchOfTen: "toBeAbsent",
    titleOfNone: "toExist",
    withRows: (assistants) => withAccess({ assistants, tokens: 3 }),
  },
  members: {
    address: "/projects/kiosk/settings?view=members",
    call: "users.ofProject",
    end: {
      de: "Die Liste endet nach 50 Mitgliedern. Die übrigen findest du mit der Suche.",
      en: "This list ends after 50 members. Search to find the others.",
    },
    found: "/projects/kiosk/settings?query=PERSON-115%40&view=members",
    headings: {
      all: "Members 120",
      eleven: "Members 11",
      none: "No member found",
      ten: "Members",
    },
    link: {
      address: "/projects/kiosk/settings?query=PERSON-2&view=members",
      counted: { de: "11 von 120 Mitgliedern", en: "11 of 120 members" },
      first: 4,
    },
    more: { de: "Mehr Mitglieder zeigen", en: "Show more members" },
    query: "PERSON-115@",
    row: (place) => rowheader(new RegExp(`person-${place - 2}@`, "u")),
    search: "Search members",
    searchOfTen: "toBeAbsent",
    titleOfNone: "toExist",
    withRows: (size) => ({
      isSignedIn: true,
      members: Arr.map([jonas, ...peopleOf(size - 2)], (person) =>
        memberOf(person)
      ),
      people: [lena, jonas, ...peopleOf(size - 2)],
    }),
  },
  sdkKeys: {
    address: "/projects/kiosk/settings?view=sdk-keys",
    call: "sdkKeys.page",
    end: {
      de: "Die Liste endet nach 50 Keys. Die übrigen findest du mit der Suche.",
      en: "This list ends after 50 keys. Search to find the others.",
    },
    found: "/projects/kiosk/settings?query=Q117&view=sdk-keys",
    headings: {
      all: "SDK keys 120",
      eleven: "SDK keys 11",
      none: "No SDK key found",
      ten: "SDK keys",
    },
    link: {
      address: "/projects/kiosk/settings?query=APP+2&view=sdk-keys",
      counted: { de: "11 von 120 Keys", en: "11 of 120 keys" },
      first: 2,
    },
    more: { de: "Mehr Keys zeigen", en: "Show more keys" },
    query: "Q117",
    row: (place) => rowheader(new RegExp(`^App ${place}(?!\\d)`, "u")),
    search: "Search SDK keys",
    searchOfTen: "toBeAbsent",
    titleOfNone: "toExist",
    withRows: (size) => ({
      isSignedIn: true,
      sdkKeys: Arr.makeBy(size, (index) => ({
        lastCharacters: `Q${Str.padStart(3, "0")(String(index + 1))}`,
        name: NameSchema.make(`App ${index + 1}`),
      })),
    }),
  },
  segments: {
    address: "/projects/kiosk/segments",
    call: "segments.page",
    end: {
      de: "Die Liste endet nach 50 Segmenten. Die übrigen findest du mit der Suche.",
      en: "This list ends after 50 segments. Search to find the others.",
    },
    found: "/projects/kiosk/segments?query=segment+117",
    headings: {
      all: segmentsTitle,
      eleven: segmentsTitle,
      none: "No segment found",
      ten: segmentsTitle,
    },
    link: {
      address: "/projects/kiosk/segments?query=SEGMENT+2",
      counted: { de: "11 von 120 Segmenten", en: "11 of 120 segments" },
      first: 2,
    },
    more: { de: "Mehr Segmente zeigen", en: "Show more segments" },
    query: "segment 117",
    row: (place) => link(`Segment ${place}`),
    search: "Search segments",
    searchOfTen: "toExist",
    titleOfNone: "toBeAbsent",
    withRows: (size) => ({
      isSignedIn: true,
      moreSegments: Arr.makeBy(size - 1, (index) => segmentOf(index + 2)),
    }),
  },
  tokens: {
    address: "/assistants",
    call: "accessTokens.page",
    end: {
      de: "Die Liste endet nach 50 Tokens. Die übrigen findest du mit der Suche.",
      en: "This list ends after 50 tokens. Search to find the others.",
    },
    found: "/assistants?tokens=TOKEN+117",
    headings: {
      all: "Personal tokens 120",
      eleven: "Personal tokens 11",
      none: "No token found",
      ten: "Personal tokens",
    },
    link: {
      address: "/assistants?tokens=TOKEN+2",
      counted: { de: "11 von 120 Tokens", en: "11 of 120 tokens" },
      first: 2,
    },
    more: { de: "Mehr Tokens zeigen", en: "Show more tokens" },
    query: "TOKEN 117",
    row: (place) => rowheader(new RegExp(`^Token ${place}(?!\\d)`, "u")),
    search: "Search tokens",
    searchOfTen: "toBeAbsent",
    titleOfNone: "toExist",
    withRows: (tokens) => withAccess({ tokens, assistants: 3 }),
  },
  users: {
    address: "/users",
    call: "users.page",
    end: {
      de: "Die Liste endet nach 50 Nutzern. Die übrigen findest du mit der Suche.",
      en: "This list ends after 50 users. Search to find the others.",
    },
    found: "/users?query=PERSON-116%40",
    headings: {
      all: "All users 120",
      eleven: "All users 11",
      none: "No user found",
      ten: "All users 10",
    },
    link: {
      address: "/users?query=PERSON-2",
      counted: { de: "11 von 120 Nutzern", en: "11 of 120 users" },
      first: 3,
    },
    more: { de: "Mehr Nutzer zeigen", en: "Show more users" },
    query: "PERSON-116@",
    row: (place) => button(`Actions for Person ${place - 1}`),
    search: "Search users",
    searchOfTen: "toExist",
    titleOfNone: "toExist",
    withRows: (size) => ({
      isSignedIn: true,
      people: [lena, ...peopleOf(size - 1)],
    }),
  },
} satisfies Record<
  Exclude<Component.Props<typeof EndOfList>["of"], "flags">,
  ListStory
>;

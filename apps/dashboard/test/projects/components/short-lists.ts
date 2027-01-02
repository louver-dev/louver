import { flagOf } from "@louver/contracts/test-overview";
import { NameSchema } from "@louver/contracts/text";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import { lena, production } from "#test/setup/kiosk.ts";
import { withAccess } from "#test/setup/louver/access.ts";
import { withNewCheckout } from "#test/setup/new-checkout.ts";
import { heading, link } from "#test/setup/pages/by-name.ts";
import { lists } from "#test/setup/pages/long-list.ts";
import { uses, usesIn, usesPart } from "#test/setup/pages/uses-part.ts";

const { role } = HtmlLocator;

const { assistants, attributes, members, sdkKeys, segments, tokens, users } =
  lists;

const searchOf = (name: string) => role("searchbox", { name });
const signedIn = { isSignedIn: true };
const onlyLena = { ...signedIn, members: [], people: [lena] };
const oneOfEach = withAccess({ assistants: 1, tokens: 1 });

/** Every list with a search, with one row. `count` is where it says that it has one, and `empty` is what it shows without any. The users and the members always have somebody. */
export const shortLists = [
  {
    address: "/projects/kiosk/flags",
    count: Locator.text("1 flag"),
    empty: { start: { ...signedIn, flags: [] }, text: heading("No flag yet") },
    name: "flags",
    search: searchOf("Search flags"),
    start: { ...signedIn, flags: [flagOf(1)] },
  },
  {
    address: segments.address,
    count: Locator.text("1 segment"),
    empty: {
      start: { ...signedIn, withoutSegments: true },
      text: heading("No segment yet"),
    },
    name: "segments",
    search: searchOf(segments.search),
    start: signedIn,
  },
  {
    address: uses,
    count: link("Used by 1"),
    empty: {
      start: { ...withNewCheckout, segmentUses: [] },
      text: Locator.text(
        "No flag uses this segment. Add it as a condition in the rules of a flag."
      ),
    },
    name: "flags that use a segment",
    search: usesPart.search,
    start: { ...withNewCheckout, segmentUses: usesIn(production, [1]) },
  },
  {
    address: users.address,
    count: heading("All users 1"),
    name: "users",
    search: searchOf(users.search),
    start: onlyLena,
  },
  {
    address: members.address,
    count: heading("Members 1"),
    name: "members",
    search: searchOf(members.search),
    start: onlyLena,
  },
  {
    address: sdkKeys.address,
    count: heading("SDK keys 1"),
    empty: {
      start: signedIn,
      text: Locator.text(
        "Your app needs a key to read the flags of Production."
      ),
    },
    name: "SDK keys",
    search: searchOf(sdkKeys.search),
    start: {
      ...signedIn,
      sdkKeys: [{ lastCharacters: "Q001", name: NameSchema.make("App") }],
    },
  },
  {
    address: attributes.address,
    count: heading("Attributes 1"),
    empty: {
      start: signedIn,
      text: Locator.text(
        "No app has described the attributes of its users yet. Enter one here, and rules can use it without typing."
      ),
    },
    name: "attributes",
    search: searchOf(attributes.search),
    start: attributes.withRows(1),
  },
  {
    address: assistants.address,
    count: heading("Connected 1"),
    empty: {
      start: signedIn,
      text: Locator.text("No assistant is connected yet."),
    },
    name: "assistants",
    search: searchOf(assistants.search),
    start: oneOfEach,
  },
  {
    address: tokens.address,
    count: heading("Personal tokens 1"),
    empty: { start: signedIn, text: Locator.text("No tokens.") },
    name: "tokens",
    search: searchOf(tokens.search),
    start: oneOfEach,
  },
];

import { assert, describe, it } from "@effect/vitest";

import { looksAfter, menuChanges } from "../../setup/list-stories.ts";

const { ClosedMenu, ClosedSheet, Searched, ToggledMenu, ToggledSheet } =
  menuChanges;

const typed = [
  ToggledMenu.make({ filter: "tag", isOpen: true }),
  Searched.make({ filter: "tag", query: "bill" }),
];

const typedInSheet = [
  ToggledSheet.make({ isOpen: true }),
  Searched.make({ filter: "tag", query: "bill" }),
];

const closeTag = ToggledMenu.make({ filter: "tag", isOpen: false });
const tagIsGone = ClosedMenu.make({ filter: "tag" });
const openState = ToggledMenu.make({ filter: "state", isOpen: true });

describe("changedMenus", () => {
  it.each([
    ["a closing menu", [...typed, closeTag], { tag: "bill" }],
    [
      "a closing menu beside a new one",
      [...typed, openState],
      { state: "", tag: "bill" },
    ],
    ["a closed menu", [...typed, closeTag, tagIsGone], {}],
    [
      "a closed menu beside a new one",
      [...typed, openState, tagIsGone],
      { state: "" },
    ],
    [
      "a menu that opened again",
      [...typed, closeTag, ...typed, tagIsGone],
      { tag: "bill" },
    ],
    [
      "a closing sheet",
      [...typedInSheet, ToggledSheet.make({ isOpen: false })],
      { tag: "bill" },
    ],
    [
      "a closed sheet",
      [
        ...typedInSheet,
        ToggledSheet.make({ isOpen: false }),
        ClosedSheet.make({}),
      ],
      {},
    ],
  ] as const)("%s has the text that belongs to it", (_name, changes, looks) => {
    assert.deepStrictEqual(looksAfter(changes), looks);
  });
});

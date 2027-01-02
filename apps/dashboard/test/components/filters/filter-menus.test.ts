import { assert, describe, it } from "@effect/vitest";
import * as Arr from "effect/Array";

import {
  MenuChangeSchema,
  changedMenus,
  closedMenus,
} from "#dashboard/components/filters/filter-menus.ts";

const {
  ClosedMenu,
  ClosedSheet,
  Searched,
  ToggledMenu,
  ToggledSheet,
  WentBack,
} = MenuChangeSchema.cases;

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

const looksAfter = (changes: readonly (typeof MenuChangeSchema.Type)[]) =>
  Arr.reduce(changes, closedMenus, (menus, change) =>
    changedMenus(menus, change)
  ).looks;

describe(changedMenus, () => {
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
    ["a menu after Back", [...typed, WentBack.make({})], { tag: "bill" }],
    [
      "a menu that is gone after Back",
      [...typed, WentBack.make({}), tagIsGone],
      {},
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

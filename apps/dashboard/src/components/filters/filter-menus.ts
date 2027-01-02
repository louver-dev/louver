import * as Option from "effect/Option";
import * as Rec from "effect/Record";
import * as Schema from "effect/Schema";

import { afterBack } from "#dashboard/components/page-state/open-menus.ts";

/** Which menu of a `FilterBar` is open, whether the `FilterSheet` is, and in `looks` what the person looks for in a filter. A menu or a sheet that closes keeps it until it is gone from the screen. */
export const FilterMenusSchema = Schema.Struct({
  isSheetOpen: Schema.Boolean,
  looks: Schema.Record(Schema.String, Schema.String),
  open: Schema.Option(Schema.String),
});

/** What happens to the menus and the sheet. */
export const MenuChangeSchema = Schema.TaggedUnion({
  ClosedMenu: { filter: Schema.String },
  ClosedSheet: {},
  Searched: { filter: Schema.String, query: Schema.String },
  ToggledMenu: { filter: Schema.String, isOpen: Schema.Boolean },
  ToggledSheet: { isOpen: Schema.Boolean },
  WentBack: {},
});

export const closedMenus: typeof FilterMenusSchema.Type = {
  isSheetOpen: false,
  looks: {},
  open: Option.none(),
};

/** The menus after a change. */
export const changedMenus = (
  menus: typeof FilterMenusSchema.Type,
  change: typeof MenuChangeSchema.Type
) => {
  const { isSheetOpen, looks, open } = menus;

  return MenuChangeSchema.match(change, {
    ClosedMenu: ({ filter }) => ({
      ...menus,
      looks: Option.contains(open, filter) ? looks : Rec.remove(looks, filter),
    }),
    ClosedSheet: () => ({ ...menus, looks: isSheetOpen ? looks : {} }),
    Searched: ({ filter, query }) => ({
      ...menus,
      looks: Rec.set(looks, filter, query),
    }),
    ToggledMenu: ({ filter, isOpen }) =>
      isOpen
        ? {
            ...menus,
            looks: Rec.set(looks, filter, ""),
            open: Option.some(filter),
          }
        : { ...menus, open: Option.filter(open, (other) => other !== filter) },
    ToggledSheet: ({ isOpen }) => ({
      ...menus,
      isSheetOpen: isOpen,
      looks: isOpen ? {} : looks,
    }),
    WentBack: () => ({ ...menus, isSheetOpen: false, open: Option.none() }),
  });
};

/** The handlers of a `FilterBar` and a `FilterSheet`, which turn each change into a message. The `subscriptions` close all of them after Back. */
export const menuHandlers = <M>(
  onChange: (change: typeof MenuChangeSchema.Type) => M
) => {
  const {
    ClosedMenu,
    ClosedSheet,
    Searched,
    ToggledMenu,
    ToggledSheet,
    WentBack,
  } = MenuChangeSchema.cases;

  return {
    onClosed: (filter: string) => onChange(ClosedMenu.make({ filter })),
    onClosedSheet: onChange(ClosedSheet.make({})),
    onSearch: (filter: string, query: string) =>
      onChange(Searched.make({ filter, query })),
    onToggle: (filter: string, isOpen: boolean) =>
      onChange(ToggledMenu.make({ filter, isOpen })),
    onToggleSheet: (isOpen: boolean) => onChange(ToggledSheet.make({ isOpen })),
    subscriptions: () => [afterBack(onChange(WentBack.make({})))],
  };
};

import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

/** Which menu of a `FilterBar` is open, what the person looks for in it, and whether the `FilterSheet` is open. */
export const FilterMenusSchema = Schema.Struct({
  isSheetOpen: Schema.Boolean,
  open: Schema.Option(
    Schema.Struct({ filter: Schema.String, query: Schema.String })
  ),
});

/** What a person does with the menus and the sheet. */
export const MenuChangeSchema = Schema.TaggedUnion({
  Searched: { query: Schema.String },
  ToggledMenu: { filter: Schema.String, isOpen: Schema.Boolean },
  ToggledSheet: { isOpen: Schema.Boolean },
});

export type MenuChange = typeof MenuChangeSchema.Type;

export const closedMenus: typeof FilterMenusSchema.Type = {
  isSheetOpen: false,
  open: Option.none(),
};

/** The menus after a change. */
export const changedMenus = (
  menus: typeof FilterMenusSchema.Type,
  change: MenuChange
) =>
  MenuChangeSchema.match(change, {
    Searched: ({ query }) => ({
      ...menus,
      open: Option.map(menus.open, (open) => ({ ...open, query })),
    }),
    ToggledMenu: ({ filter, isOpen }) => ({
      ...menus,
      open: isOpen
        ? Option.some({ filter, query: "" })
        : Option.filter(menus.open, (other) => other.filter !== filter),
    }),
    ToggledSheet: ({ isOpen }) => ({ ...menus, isSheetOpen: isOpen }),
  });

/** The handlers of a `FilterBar` and a `FilterSheet`, which turn each change into a message. */
export const menuHandlers = <M>(onChange: (change: MenuChange) => M) => {
  const { Searched, ToggledMenu, ToggledSheet } = MenuChangeSchema.cases;

  return {
    onSearch: (query: string) => onChange(Searched.make({ query })),
    onToggle: (filter: string, isOpen: boolean) =>
      onChange(ToggledMenu.make({ filter, isOpen })),
    onToggleSheet: (isOpen: boolean) => onChange(ToggledSheet.make({ isOpen })),
  };
};

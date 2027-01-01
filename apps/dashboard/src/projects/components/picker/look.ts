import * as Schema from "effect/Schema";

/**
 * What a picker can have besides its list. With `title`, its button is the title of what stands below
 * it, and not a field. `create` is a link below the list, to the page for a new item.
 */
export const PickerLookSchema = Schema.Struct({
  create: Schema.optional(
    Schema.Struct({ href: Schema.String, label: Schema.String })
  ),
  title: Schema.optional(
    Schema.Struct({
      icon: Schema.Literal("project"),
      isRail: Schema.Boolean,
    })
  ),
});

import type { Where } from "@louver/core/change/serve";
import type { WrittenContext } from "@louver/core/ruleset/context";

/** A list has all texts that the attribute can have. `text` means any text. */
export type AttributeDescription =
  | readonly string[]
  | "boolean"
  | "number"
  | "text";

/** The attributes of a user, or of another kind such as a team. Everybody has a `key`, so it is not an attribute. */
export type Description = Readonly<Record<string, AttributeDescription>> & {
  readonly key?: never;
};

/** The descriptions by kind, such as `user` and `team`. */
export type Descriptions = Readonly<Record<string, Description>>;

/**
 * One value or several values of an attribute.
 *
 * @typeParam Attribute - The description of the attribute.
 */
export type ValuesOf<Attribute> = Attribute extends "boolean"
  ? boolean | readonly boolean[]
  : Attribute extends "number"
    ? number | readonly number[]
    : Attribute extends "text"
      ? string | readonly string[]
      : Attribute extends readonly (infer Value)[]
        ? Value | readonly Value[]
        : never;

/**
 * What `get` accepts. Without a description, it accepts every kind and attribute.
 *
 * @typeParam Described - The attributes of each kind.
 */
export type ContextFor<Described extends Descriptions | undefined> =
  Described extends Descriptions
    ? {
        readonly [Kind in keyof Described]?:
          | ({
              readonly [
                Attribute in keyof Described[Kind] as Exclude<Attribute, "key">
              ]?: ValuesOf<Described[Kind][Attribute]> | undefined;
            } & { readonly key: string })
          | undefined;
      }
    : WrittenContext;

/**
 * What `where` accepts. It is about users, so it accepts no attribute if nobody described the users. Without any description, it accepts every attribute.
 *
 * @typeParam Described - The attributes of each kind.
 */
export type WhereFor<Described extends Descriptions | undefined> =
  Described extends Descriptions
    ? Described extends { readonly user: infer User }
      ? [keyof User] extends [never]
        ? Readonly<Record<string, never>>
        : {
            readonly [Attribute in keyof User]?: ValuesOf<User[Attribute]>;
          }
      : Readonly<Record<string, never>>
    : Where;

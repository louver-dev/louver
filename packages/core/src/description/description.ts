import type { Where } from "#core/change/serve.ts";

/** A list has all texts that the attribute can have. `text` means any text. */
export type AttributeDescription =
  | readonly string[]
  | "boolean"
  | "number"
  | "text";

/** The attributes of a user, or of another kind such as a team. Everybody has a `key`, so it is not an attribute. An app that gets its flags from a Louver server sends this to it, so write no names, emails or keys of users in it. */
export type Description = Readonly<Record<string, AttributeDescription>> & {
  readonly key?: never;
};

/** The descriptions by kind, such as `user` and `team`. An app that gets its flags from a Louver server sends this to it, so write no names, emails or keys of users in it. */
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

/**
 * Describes the users of an app, or several kinds.
 *
 * @typeParam User - The attributes of a user.
 * @typeParam Contexts - The attributes of each kind.
 */
export type DescribedContexts<User, Contexts> =
  | {
      /**
       * The attributes of your users, for example `{ plan: ["free", "pro"], country: "text", seats: "number", isOwner: "boolean" }`. A list has all texts that an attribute can have. Leave out `key`, because every user has one.
       *
       * TypeScript then reports a wrong attribute or value that you write in `get`, `forClient` and `where`. It does not change what `get` returns.
       *
       * If the flags come from a Louver server, the app also sends this description to it: the name of each attribute, its type, and all texts of a list. Everybody with a role in the project will be able to see them. So write no names, emails or keys of users in it.
       *
       * If you keep it in a constant, add `as const`. A function that returns the context needs a type, or TypeScript finds no wrong attribute in it: `Parameters<typeof louver.get>[1]`, and in `@louver/effect` `Parameters<typeof Flags.Service.get>[1]`.
       */
      readonly user?: User;
      readonly contexts?: never;
    }
  | {
      /** Like `user`, for an app that also has teams or devices: `{ user: { plan: ["free", "pro"] }, team: { size: "number" } }`. Name every kind here. `where` only accepts the attributes of `user`. If the flags come from a Louver server, the app sends this to it too, as with `user`, so write no names, emails or keys of users in it. */
      readonly contexts?: Contexts;
      readonly user?: never;
    };

import type { WrittenContext } from "@louver/core/ruleset/context";

import type { Description, Descriptions, ValuesOf } from "./description.ts";

/**
 * What `get` accepts. Without a description, it accepts every kind, and every attribute that is a text, a number, a boolean or a list of them.
 *
 * @typeParam Described - The attributes of each kind.
 * @typeParam Context - What the app passes.
 */
export type ContextFor<
  Described extends Descriptions | undefined,
  Context,
> = Described extends Descriptions
  ? {
      readonly [Kind in keyof Described]?:
        | ({
            readonly [
              Attribute in keyof Described[Kind] as Exclude<Attribute, "key">
            ]?: ValuesOf<Described[Kind][Attribute]> | undefined;
          } & { readonly key: string })
        | undefined;
    }
  : Context | WrittenContext;

/**
 * The attributes of each kind, from either form.
 *
 * @typeParam User - The attributes of a user.
 * @typeParam Contexts - The attributes of each kind.
 */
export type DescribedBy<
  User extends Description | undefined,
  Contexts extends Descriptions | undefined,
> = User extends Description ? { readonly user: User } : Contexts;

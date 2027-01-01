import type {
  AttributeValue,
  WrittenContext,
} from "@louver/core/ruleset/context";

import type { Description, Descriptions, ValuesOf } from "./description.ts";

/**
 * The names of all properties. For a union, these are the ones of every member.
 *
 * @typeParam Value - What the app passes.
 */
export type NamesIn<Value> = Value extends unknown
  ? Exclude<keyof Value, symbol>
  : never;

/**
 * The value of a property. For a union, it is from each member that has it.
 *
 * @typeParam Value - What the app passes.
 * @typeParam Name - The name of the property.
 */
export type ValueAt<Value, Name> = Value extends unknown
  ? Name extends keyof Value
    ? Value[Name]
    : never
  : never;

/**
 * A user, a team or another kind, with a key and any attributes.
 *
 * @typeParam Entry - What the app passes.
 */
export type AnyEntry<Entry> = Readonly<
  Partial<Record<NamesIn<Entry>, AttributeValue | undefined>>
> & { readonly key: string };

/**
 * Any kinds with any attributes. Each can be an `interface` of the app, which TypeScript does not accept for a `Record`. It is not a function, so that TypeScript reports `getContext` without its parentheses.
 *
 * @typeParam Context - What the app passes.
 */
export type AnyContext<Context> = {
  readonly [Kind in NamesIn<Context>]?:
    | AnyEntry<ValueAt<Context, Kind>>
    | undefined;
} & { readonly apply?: never };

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

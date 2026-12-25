import type { Texts } from "./texts.ts";

export type PluralText<T extends Texts, K extends string> = {
  [P in "one" | "other"]: `${K}_${P}` extends keyof T ? T[`${K}_${P}`] : never;
}["one" | "other"];

export type TextAt<T, K extends string> = T extends Texts
  ? K extends `${infer Area}.${infer Rest}`
    ? TextAt<T[Area], Rest>
    : K extends keyof T
      ? T[K]
      : PluralText<T, K>
  : never;

export type ParameterName<S> =
  S extends `${string}{{${infer Name}}}${infer Rest}`
    ? | (Name extends `${infer Plain},${string}` ? Plain : Name)
      | ParameterName<Rest>
    : never;

/** The `{{parameters}}` of a text. */
export type Parameters<T extends Texts, K extends string> = {
  readonly [Name in ParameterName<TextAt<T, K>>]: Name extends "count"
    ? number
    : string;
};

export type TagName<S> = S extends `${string}<${infer Tag}>${infer Rest}`
  ? | (Tag extends `/${string}`
        ? never
        : Tag extends `${infer Name}/`
          ? Name
          : Tag)
    | TagName<Rest>
  : never;

/** What draws the `<elements>` of a text. Each one gets the text inside of its element. */
export type Elements<T extends Texts, K extends string, A> = Readonly<
  Record<TagName<TextAt<T, K>>, (text: string) => A>
>;

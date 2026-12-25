/** The texts of one language, grouped by area. */
export interface Texts {
  readonly [key: string]: string | Texts;
}

/** The type of another language: the same keys as `T`, with any text. */
export type Translation<T extends Texts> = {
  readonly [K in keyof T]: T[K] extends Texts ? Translation<T[K]> : string;
};

export type WithoutPlural<K extends string> =
  K extends `${infer Base}_${"one" | "other"}` ? Base : K;

/** The keys of all texts, as in `"shell.signOut"`. A text with a plural has one key, without `_one` and `_other`. */
export type TextKey<T extends Texts> = {
  [K in keyof T & string]: T[K] extends Texts
    ? `${K}.${TextKey<T[K]>}`
    : WithoutPlural<K>;
}[keyof T & string];

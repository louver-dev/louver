/** A single value of an attribute. */
export type Scalar = boolean | number | string;

/** The value of an attribute: one value, or a list. */
export type AttributeValue = Scalar | readonly Scalar[];

export interface ContextEntry {
  readonly key: string;
  readonly [attribute: string]: AttributeValue;
}

export type EvaluationContext = Readonly<Record<string, ContextEntry>>;

/** A user or another kind, as an app writes it. An attribute that is `undefined` counts as missing. */
export interface WrittenEntry {
  readonly key: string;
  readonly [attribute: string]: AttributeValue | undefined;
}

/** A context as an app writes it. A kind that is `undefined` counts as missing. */
export type WrittenContext = Readonly<Record<string, WrittenEntry | undefined>>;

export type Scalar = boolean | number | string;

export type AttributeValue = Scalar | readonly Scalar[];

export interface ContextEntry {
  readonly key: string;
  readonly [attribute: string]: AttributeValue;
}

export type EvaluationContext = Readonly<Record<string, ContextEntry>>;

/** A context as an app writes it. A kind or an attribute that is `undefined` counts as missing. */
export type WrittenContext = Readonly<
  Record<
    string,
    | {
        readonly key: string;
        readonly [attribute: string]: AttributeValue | undefined;
      }
    | undefined
  >
>;

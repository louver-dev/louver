export type Scalar = boolean | number | string;

export type AttributeValue = Scalar | readonly Scalar[];

export interface ContextEntry {
  readonly key: string;
  readonly [attribute: string]: AttributeValue;
}

export type EvaluationContext = Readonly<Record<string, ContextEntry>>;

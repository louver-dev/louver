/** Something that Louver does not accept. It never contains a key or an attribute of a user, so an app can log it. */
export interface Problem {
  /** For example `flags.new-checkout.rules[0].serve`. Empty for the whole object. */
  readonly at: string;
  /** For example `is not true or false`. */
  readonly problem: string;
}

export interface Place {
  readonly at: string;
  /** Accepts fields that Louver does not know, except `type`. Use it only for data that Louver does not write back, because it would lose them. */
  readonly allowsUnknownFields?: true;
  readonly report: (problem: Problem) => void;
}

/** Tells if a value has a type, and reports everything in it that is wrong. */
export type Check<Value> = (value: unknown, place: Place) => value is Value;

export const inside = (at: string, name: string) =>
  at === "" ? name : `${at}.${name}`;

export const refuse = ({ at, report }: Place, problem: string) => {
  report({ at, problem });

  return false;
};

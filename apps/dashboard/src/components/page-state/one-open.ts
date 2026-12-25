import * as Option from "effect/Option";

/** For parts of which only one is open at a time, such as menus: the one that is open after `part` opens or closes. */
export const oneOpen =
  <A>(part: A, isOpen: boolean) =>
  (open: Option.Option<A>) =>
    isOpen ? Option.some(part) : Option.filter(open, (other) => other !== part);

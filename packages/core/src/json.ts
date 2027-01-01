/** A value that JSON can represent. A variant of a flag has such a value. */
export type Json =
  | boolean
  | number
  | string
  | null
  | readonly Json[]
  | { readonly [key: string]: Json };

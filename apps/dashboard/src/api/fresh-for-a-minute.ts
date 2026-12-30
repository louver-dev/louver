/**
 * The `staleTime` of a query that `Router.prefetch` loads. An answer stays fresh for a minute, but an
 * error does not. So a page asks again when a person opens it after its prefetch failed.
 */
export const freshForAMinute = () => "1 minute" as const;

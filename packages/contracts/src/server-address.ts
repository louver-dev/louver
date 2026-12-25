import * as Schema from "effect/Schema";

const localOrigin =
  /^http:\/\/(?:(?:[^/]+\.)?localhost|127(?:\.\d+){3}|\[::1\])(?::\d+)?$/u;

/** The address of a Louver server. Passwords and tokens go there, so it needs `https://`, except on `localhost`. It has no path, because Louver has a host of its own. */
export const ServerAddressSchema = Schema.URLFromString.check(
  Schema.makeFilter(
    ({ href, origin, protocol }) =>
      href === `${origin}/` &&
      (protocol === "https:" || localOrigin.test(origin)),
    {
      expected:
        "an address without a path that starts with https://, or with http:// on localhost",
    }
  )
);

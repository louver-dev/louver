import type * as HttpRouter from "effect/http/HttpRouter";
import type * as Layer from "effect/Layer";

/**
 * Serves the dashboard at `basePath`, for example `"/tool"`, or at the root of the origin with
 * `""`. Add it to the router that serves `/louver/rpc` and `/louver/auth`: the pages read their
 * data from there, on the server and in the browser. Each address under `basePath` without a
 * route of its own gets the page for unknown addresses.
 *
 * If the server refuses a sign-in from every other address, give the address where it works as
 * `appUrl`. The sign-in at another address then leads there.
 *
 * The links know one base path per process, so a second one is refused.
 */
export declare const dashboardRoutes: (options: {
  readonly appUrl?: string;
  readonly basePath: "" | `/${string}`;
}) => Layer.Layer<never, never, HttpRouter.HttpRouter>;

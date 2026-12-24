/**
 * The routes that browsers and other services load flags from. Add them to the `HttpRouter` of your app.
 *
 * When a Node server stops, it waits up to 20 seconds for open connections. To change this time, set `gracefulShutdownTimeout` in `NodeHttpServer.layer`.
 *
 * @stability unstable
 */
export { sdkApiLayer as routes } from "@louver/api/sdk/routes";

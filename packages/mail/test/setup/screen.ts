import * as Effect from "effect/Effect";
import { commands } from "vite-plus/test/browser";

declare module "vite-plus/test/browser" {
  interface BrowserCommands {
    readonly useTheme: (theme: "dark" | "light") => Promise<void>;
  }
}

/** Makes the browser a light or a dark screen until the end of the scope. */
export const useScreen = (theme: "dark" | "light") =>
  Effect.acquireRelease(
    Effect.promise(() => commands.useTheme(theme)),
    () => Effect.promise(() => commands.useTheme("light"))
  );

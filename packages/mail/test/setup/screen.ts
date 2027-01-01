import * as Effect from "effect/Effect";
import { cdp } from "vite-plus/test/browser";

declare module "vite-plus/test/browser" {
  interface CDPSession {
    readonly send: (
      method: "Emulation.setEmulatedMedia",
      params: {
        readonly features: readonly {
          readonly name: "prefers-color-scheme";
          readonly value: "" | "dark" | "light";
        }[];
      }
    ) => Promise<void>;
  }
}

const show = (value: "" | "dark" | "light") =>
  Effect.promise(() =>
    cdp().send("Emulation.setEmulatedMedia", {
      features: [{ name: "prefers-color-scheme", value }],
    })
  );

/** Makes the browser a light or a dark screen until the end of the scope. */
export const useScreen = (theme: "dark" | "light") =>
  Effect.acquireRelease(show(theme), () => show(""));

import type { Plugin } from "vite-plus";

/** Builds the browser app of the dashboard into the server that uses this plugin, so one build makes one file that serves both. */
export declare const dashboardClient: () => Plugin;

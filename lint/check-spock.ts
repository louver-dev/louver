import { runChecker } from "./models.ts";

runChecker({
  args: (models) => ["check", ...models],
  extension: ".spock",
  passed: () => true,
  tool: "spock",
});

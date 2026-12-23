import { runChecker } from "./models.ts";

const notFullyChecked =
  /tla-ts (?:calls no |can't check any export|checks \d+ of the )/u;

const checked = "Model checking completed. No error has been found.";

runChecker({
  args: (models) => [...models, "-strictThrows", "-noTE"],
  extension: ".tla.ts",
  passed: (output, models) =>
    !notFullyChecked.test(output) &&
    output.split(checked).length - 1 === models.length,
  tool: "tla",
});

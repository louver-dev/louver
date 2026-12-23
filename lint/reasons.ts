import { oxlintReasons } from "./oxlint-reasons.ts";
import { zoneReasons } from "./zone-reasons.ts";
import type { Reason } from "./zones.ts";

const fallow: readonly Reason[] = [
  {
    reason:
      "Compares a pull request with its base. `fallow audit` belongs in CI, which does not exist yet.",
    rules: [
      "{added-suppression,diverged-clone-sibling,test-only-branch,weakened-tests}",
    ],
  },
  {
    reason:
      "Compares clones with a base commit. The duplication check of `fallow` reports every clone anyway.",
    rules: ["introduced-clone-group"],
  },
  {
    reason: "There is no rule pack: semguard holds the project rules.",
    rules: ["policy-violation"],
  },
  {
    reason: "max-lines of oxlint limits the length of a file.",
    rules: ["complexity-file-lines"],
  },
  {
    reason: "Announces every new dependency, which is no defect.",
    rules: ["added-dependency"],
  },
  {
    reason: "Code without risk needs no test of its own.",
    rules: ["{coverage-gaps,untested-export,untested-file}"],
  },
  {
    reason:
      "The repository has no Angular, Astro, Lit, Next.js, Pinia, React Router, Svelte or Vue.",
    rules: [
      "{dynamic-segment-name-conflict,invalid-client-export,route-collision}",
      "unprovided-injects",
      "unrendered-components",
      "unused-{component-emits,component-inputs,component-outputs,load-data-keys,server-actions,store-members,svelte-events}",
    ],
  },
  {
    reason: "Louver is a flag platform: its own code would fill the list.",
    rules: ["{feature-flags,flag-retirement-candidate}"],
  },
  {
    reason: "Betterleaks finds secrets in the pre-commit hook.",
    rules: ["hardcoded-secret"],
  },
  {
    reason: "Reports each request with a key, which every SDK sends.",
    rules: ["secret-to-network"],
  },
  {
    reason: "Reads Layer.merge as an object merge.",
    rules: ["prototype-pollution"],
  },
  {
    reason: "Needs coverage recorded in production.",
    rules: ["{coverage-intelligence,runtime}-*"],
  },
  {
    reason: "Advice in the health report, with no severity to set.",
    rules: ["{refactoring-target,shallow-directory}"],
  },
  {
    reason: "Mutation runs repeat the tests many times, too slow for a gate.",
    rules: ["mutation-survived"],
  },
];

const semguard: readonly Reason[] = [
  {
    reason: "The repository has no code in this language.",
    rules: ["pack:*"],
  },
  {
    reason:
      "The same rule of oxlint is on and can be limited to code that has Effect.",
    rules: ["anti-slop/no-runtime-typeof"],
  },
  {
    reason: "Effect.gen, layers and components nest deeper by design.",
    rules: ["typescript/nested-closures"],
  },
  {
    reason: "Does not know that `timestamp with time zone` is a timestamptz.",
    rules: ["sql-postgres/prefer-timestamptz"],
  },
  {
    reason: "Reads the statement breakpoints of Drizzle as comments.",
    rules: ["sql/comment-restates-code"],
  },
];

const tasks: readonly Reason[] = [
  {
    reason: "Helps while working and checks nothing.",
    rules: ["{skills,web-guidance}"],
  },
  { reason: "`ready` runs all tests.", rules: ["test:changed"] },
  { reason: "Runs after every install.", rules: ["prepare"] },
  { reason: "`settings` runs it.", rules: ["apps/worker#typegen"] },
  { reason: "Changes a Cloudflare account.", rules: ["infra#deploy"] },
];

export const reasons = {
  oxlint: [...zoneReasons, ...oxlintReasons],
  fallow,
  semguard,
  tasks,
};

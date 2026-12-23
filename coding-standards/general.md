# General

- When the user sets a new coding rule, propose a lint rule for approval first. Document the rule only if no tool can enforce it, the code does not already show it, and the user approves.
- **Project rules** that oxlint and Fallow cannot express go to `.semguard/rules/<rule>.dl`, each proven with a violation and an allowed case in `test/semguard.test.ts`. `vp exec semguard rules` lists every rule with its reason.
- **Deep modules**: put a lot of behaviour behind a small interface. Before you add a module, imagine deleting it. If its complexity would not reappear in its callers, leave it out. Split a long file the same way, and test through the interface.
- **Two kinds of code**: `packages/core`, `packages/client` and `packages/react` work without Effect, so their users never install it. All other packages use Effect.

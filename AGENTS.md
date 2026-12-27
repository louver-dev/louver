# Louver

Open-source feature flag platform built on Effect.

Before coding, reviewing, or debugging, use Intent to find and load skills for the installed package versions. Replace `pnpm exec` with `vp exec` in the commands below.

<!-- intent-skills:start -->

## Skill Loading

Use the repository’s installed Intent. If it is unavailable, report the missing dependency instead of downloading a replacement. Before editing files for a substantial task:

- Run `pnpm exec intent list` from the workspace root to see available local skills.
- If a listed skill matches the task, run `pnpm exec intent load <package>#<skill>` before changing files.
- Use the loaded `SKILL.md` guidance while making the change.
- Monorepos: when working across packages, run the skill check from the workspace root and prefer the local skill for the package being changed.
- Multiple matches: prefer the most specific local skill for the package or concern you are changing; load additional skills only when the task spans multiple packages or concerns.

<!-- intent-skills:end -->

## Project context

- For code changes and reviews, read the [general standards](coding-standards/general.md) and the applicable [server](coding-standards/server.md), [browser](coding-standards/browser.md), and [test](coding-standards/tests.md) standards.
- For pstack tasks, use the [project models](.agents/pstack-models.md).

## Development

- Use `vp` for workspace commands and `vpx` for TypeScript files. Read the relevant guide in `node_modules/vite-plus/docs/guide/` first.
- To debug the dashboard, start `vp run dev`, open the page in a browser, and read its messages, state and requests with the `effect-ui` MCP server. The server exists only while `vp run dev` runs. If its tools are missing, ask the user to connect it again.
- Use `vp run test:changed` while iterating. Run `vp run ready` before finishing code changes.
- Fix lint, Fallow and semguard violations. Ask before disabling rules or suppressing findings.
- Ask before adding dependencies or services. Merge, deploy, or contact others only on request.

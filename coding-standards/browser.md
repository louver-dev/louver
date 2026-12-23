---
paths:
  - "apps/dashboard/**"
  - "packages/ui/**"
---

# Browser

- Use the `modern-web-guidance` skill for web standards. Replace its `npx -y modern-web-guidance@latest` with `vp run web-guidance` and keep the same arguments.
- Use the `impeccable` skill for design work and Emil Kowalski's skills for motion and interaction, starting with `emil-design-eng`.
- **Building blocks live in `packages/ui`**: a component that needs no route, query or contract goes there. Only `packages/ui` imports `effect/ui/kit`.

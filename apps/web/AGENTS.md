# Bonsai web app

See the [repository guide](../../AGENTS.md) for setup and test commands. Run them from the repository root. The installed Next.js docs are usually at `../../node_modules/next/dist/docs/` in this Yarn workspace.

- Keep the public page metadata and canonical origin in [app/site.js](app/site.js). Add only public HTML routes to `publicPages`.
- Edit [guide answers](app/guide/content.js) and [MCP answers](app/agents/content.js) at the source. Keep section IDs stable so links in `/llms.txt` and previously cited answers still work.
- Preserve the public guides without JavaScript or live API access. Check the HTML, Markdown and JSON-LD together with `yarn test:web discovery.spec.js`.
- Keep client-only wallet code separate from server-rendered pages. The Next.js API adapter forwards requests to Fastify. Migrations and paper workers run separately.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

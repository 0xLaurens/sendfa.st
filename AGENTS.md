## Code standards

- Keep strict TypeScript checks enabled. Infer obvious types and narrow unknown values instead of using `any`.
- Use explicit branches instead of ternaries in JavaScript, TypeScript, JSX, Astro and Svelte templates.
- Keep components and services focused on one responsibility. Keep templates simple and derive state with pure transformations.
- Meet WCAG AA, including focus management, contrast and correct ARIA usage. UI changes must pass axe checks.
- Limit ESLint suppressions to one line, name the rule and explain why it is necessary.

## Agent skills

### Issue tracker

Track issues and specs in GitHub Issues. Before tracker operations, read `docs/agents/issue-tracker.md`.

### Triage labels

Before triage or label changes, read `docs/agents/triage-labels.md`.

### Domain docs

Use single-context domain documentation. Before codebase exploration, read `docs/agents/domain.md`.

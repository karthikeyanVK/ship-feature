# ship-feature

[![test](https://github.com/karthikeyanVK/ship-feature/actions/workflows/test.yml/badge.svg)](https://github.com/karthikeyanVK/ship-feature/actions/workflows/test.yml)

A [Claude Code](https://claude.com/claude-code) skill that takes a feature from a requirement to an open GitHub Pull Request you can review:

**preflight → issue → branch → implement → validate → commit → push → PR**

It reads the repo's real default branch, remote and test commands; it never force-pushes, never pushes to the default branch, never merges, and only reports checks that actually ran. It stops for your approval at three points: creating the issue, creating the branch, and opening the PR.

## Install

```bash
npx ship-feature            # for your user: ~/.claude/skills/ship-feature
npx ship-feature --project  # for one repo:  ./.claude/skills/ship-feature (commit it to share with your team)
```

Other options: `--dir <path>`, `--force` (replace a modified copy; the old one is backed up), `--uninstall`, `--help`.

Straight from GitHub (no npm needed):

```bash
npx github:karthikeyanVK/ship-feature
```

Or install by hand: copy `skills/ship-feature/` from this repo into `~/.claude/skills/`.

## Requirements

- [git](https://git-scm.com/)
- [GitHub CLI](https://cli.github.com/), signed in: `gh auth login`
- A repo with a GitHub remote you can push to (or a fork)

## Use

In Claude Code, inside your repo:

```text
/ship-feature Add a dark-mode toggle to the settings page
/ship-feature #123
/ship-feature https://github.com/owner/repo/issues/123
/ship-feature Add a responsive nav menu. No issue required.
```

Claude also uses the skill on its own when you ask it to implement a feature or an issue and open a PR.

Works in Claude Code cloud sessions too: when `gh`'s GraphQL commands are blocked, the skill falls back to the REST API.

To skip the approval stops, say so up front, e.g. "…go ahead without asking".

## What it does

| Stage | What happens |
|---|---|
| Preflight | Checks git, gh, auth, remote, default branch, push access, uncommitted changes |
| Understand | Reads CLAUDE.md / README / manifests / nearby code; writes a feature summary with acceptance criteria |
| Issue | Uses your issue, or searches for duplicates, then drafts a new one (**approval**) |
| Branch | `<login>/<issue>-<slug>` off the remote default branch; never reuses an existing branch (**approval**) |
| Implement | Follows existing patterns, adds tests, stays in scope |
| Validate | Runs the repo's own lint/type/test/build; fixes what it broke; offers a draft PR if checks fail |
| Commit & push | Stages explicit paths only, follows the repo's commit style, plain `git push -u` |
| PR | Checks for an existing PR, writes an honest Testing section, links the issue (**approval**) |

## License

MIT

## Releasing (maintainers)

1. Bump `version` in `package.json` and push.
2. Push a matching tag: `git tag v1.2.0 && git push origin v1.2.0`.
3. The **publish** workflow tests and *stages* the release on npm (the `NPM_TOKEN` secret is a stage-only granular token).
4. Approve the staged version on npmjs.com with 2FA. It's then live for `npx ship-feature`.

---
name: ship-feature
description: End-to-end GitHub feature delivery, from a requirement to a reviewable Pull Request. Checks the gh/git setup, creates or selects an issue, proposes a feature branch, implements the change, runs the repo's own validation, commits, pushes and opens a PR against the repository's real default branch. Use this whenever the user wants to ship, build or implement a feature or fix and get it into a PR, work a GitHub issue or ticket ("pick up #123", "implement this issue URL"), or go "from prompt to PR", even if they don't say "ship".
argument-hint: "[feature description or GitHub issue URL/number]"
---

# Ship Feature

Take a feature request from a requirement to an open GitHub Pull Request that a human can review. The input is a feature description, an issue number (`#123`) or an issue URL, given as arguments or in the conversation.

The stages run in order, because each one depends on facts the previous one established (the default branch, the issue number, the branch name):

1. Preflight
2. Understand the feature
3. Issue
4. Branch
5. Implement
6. Validate
7. Commit and push
8. Pull Request
9. Report

## Ground rules, and why

- **Detect, don't assume.** Repositories use `main`, `master`, `develop` and other names, have remotes that aren't called `origin`, and have their own test commands. Get these facts from `git` and `gh`. Don't ask the user for anything the tools can tell you.
- **Protect the user's work.** Never discard, stash, reset or overwrite their changes or branches, never force-push, and never push to the default branch. These actions can destroy work that can't be recovered, or skip the review this workflow exists to produce.
- **Never merge.** The deliverable is a PR for a human to review, not a merged change.
- **Report only what you verified.** Every "passed", "created" or "pushed" in your output must come from a command you ran and whose result you saw. A false green check is worse than an honest failure.
- **Three approval gates:** creating the issue, creating the branch, and creating the PR. Stop and wait for a yes at each one. These are the steps other people see or that change shared state. Everything else (reading, testing, local commits) is routine, so do it without asking. If the user has already said "go ahead without asking" or similar, that counts as approval for the gates it covers. Say so in your report.
- **Keep updates brief.** Post a short status at each gate and at milestones, not after every file you change.

---

## 1. Preflight

Run these checks together and collect the results:

```bash
git --version
git rev-parse --show-toplevel
gh --version
gh auth status
git remote -v
gh repo view --json nameWithOwner,url,defaultBranchRef,viewerPermission
git status --short
git branch --show-current
```

In some environments (Claude Code on the web, CI runners, proxies), `gh auth status` reports a failure while `gh api user` works, and GraphQL is blocked. When `gh repo view` errors, run `gh api user --jq .login`. If that succeeds, you're authenticated: carry on, using the REST commands under "When gh's GraphQL commands are blocked" at the end of this file.

How to handle each failure:

- **No git, or not a repository.** Stop and explain how to install git or open the right folder. Don't run `git init`. A new repository is almost never what the user meant.
- **No `gh`.** Point the user to https://cli.github.com/ and stop.
- **Not authenticated.** Ask the user to run `gh auth login` themselves, since it's interactive and involves their credentials. Wait, then check again.
- **No GitHub remote.** Explain this and ask the user for the remote. Never invent a URL.
- **Default branch unknown.** Take it from `defaultBranchRef.name`. If that's empty, ask the user.
- **Remote name.** Use the remote whose URL matches `nameWithOwner`. Call it `$REMOTE` below; it's usually `origin`, but don't assume so.
- **Push access.** If `viewerPermission` is `READ` or empty, the user probably can't push. Tell them they'll need a fork, and ask before setting one up.
- **Dirty working tree.** List the changed files and ask whether to continue. If they continue, those files stay out of the feature commit (see stage 7). Switching branches carries uncommitted changes along, so name this risk instead of stashing on the user's behalf.

Show a short summary:

```text
GITHUB PREFLIGHT
Repository:     owner/repo  (https://github.com/owner/repo)
Remote:         origin
Default branch: develop
Auth / gh:      OK
Working tree:   Clean   (or: 3 modified files — will not be committed)
Status:         Ready
```

If any check fails, show the exact action the user must take and stop there.

## 2. Understand the feature

Read the code before planning anything. Look at CLAUDE.md, AGENTS.md, README, CONTRIBUTING, the package or build manifests, the code near the feature, and the existing tests. Work out the stack, the conventions, the modules that are relevant, and the real lint, test and build commands.

Ask focused questions only where the request and the code together leave real ambiguity: what the user should see, edge cases, what counts as "done". If you can reasonably infer the answer, infer it and state your assumption.

Write a short feature summary that feeds the issue and the PR:

```text
FEATURE SUMMARY
Title:     Customer dashboard
Objective: Let users view and filter customer metrics.
Scope:     summary cards · charts · date filter · segmentation
Acceptance criteria:
  1. Dashboard shows customer metrics
  2. Filters update all widgets
  3. Follows existing component/data-fetching patterns
Assumptions: reuses existing <Chart> component; no new dependencies
```

Don't add frameworks or dependencies unless you have a reason you can state in the PR.

## 3. Issue

There are three paths:

- **The user gave an issue number or URL.** Run `gh issue view <n> --json number,title,body,state,url`. Check that it belongs to this repo: for a URL, compare its `owner/repo` with `nameWithOwner`, ignoring case. If they differ, stop and ask the user, because a PR here can't close an issue in another repo. If it's closed, ask before continuing. Use its acceptance criteria. Don't edit the issue.
- **The user said "no issue".** Skip this stage. The branch and PR then have no issue reference.
- **Neither of the above.** Search for duplicates first, with the feature's keywords, e.g. `gh issue list --state open --search "dashboard customer" --limit 20`. If a likely match turns up, show its number and title and ask whether to use it. Similar titles don't always mean the same requirement.

To create a new issue, draft a title and a body (problem, proposed solution, scope, acceptance criteria, technical notes) and show them.

**Gate 1: wait for approval.** Then:

```bash
body=$(mktemp) && cat > "$body" <<'EOF'
...issue body...
EOF
gh issue create --title "..." --body-file "$body"; rm -f "$body"
```

Record the issue number and URL that come back. If creating the issue fails, report the error and continue only once the user chooses a path. Never build a branch name from an issue number that doesn't exist.

## 4. Branch

**Name:** `{login}/{issue}-{slug}`, or `{login}/{slug}` when there's no issue.

- Get the login from `gh api user --jq .login`, lowercased.
- Make the slug from the title: lowercase, words joined with hyphens, `[a-z0-9-]` only, about 5 words at most.
- Follow a different convention if the repo documents one, or if its existing branches clearly use one.

Fetch first, so the availability check sees the current remote:

```bash
git fetch "$REMOTE"
git show-ref --verify --quiet "refs/heads/$BRANCH" && echo "exists locally"
git ls-remote --exit-code --heads "$REMOTE" "$BRANCH" >/dev/null && echo "exists on remote"
```

If the name is taken, propose a suffixed alternative such as `-2` or `-v2`. Never reuse or reset an existing branch.

**Gate 2: show the proposal and wait for approval.**

```text
FEATURE BRANCH
Issue:   #123 Customer dashboard
Base:    origin/develop
Branch:  octocat/123-customer-dashboard
Create this branch?
```

Only after the user says yes:

```bash
git switch -c "$BRANCH" "$REMOTE/$DEFAULT_BRANCH"
git branch --show-current   # must equal $BRANCH
```

Always branch from the remote default branch, never from whatever happens to be checked out locally. Otherwise unrelated commits can slip into the PR.

A branch made this way doesn't contain other open, unmerged PRs. If the feature builds on one of those, implement it against the code as it actually stands on the default branch. If it truly depends on the other PR, ask the user whether to wait for that merge or to stack this branch on top of it.

## 5. Implement

Before you edit, read the related components, services, API contracts and tests, so the change fits the architecture that's already there.

- Reuse existing utilities and components, and follow the repo's naming and file layout.
- Keep the change scoped to the acceptance criteria. Unrelated refactors make review harder and belong in their own PR.
- Add or update tests that cover the new behaviour wherever the repo has tests.
- Update docs when the behaviour users see, or a config option, changes.
- If a breaking change looks necessary, stop and discuss it with the user first.

**Bug fixes:** reproduce the bug first. Write a regression test, check that it fails, then fix the bug and watch the test pass. Use a `fix:` commit. In the PR, say that the test failed before the fix: that is the evidence the fix works.

At the end, check every acceptance criterion. If one can't be met, for example because it needs a decision only the user can make (a vendor, an API key, a product trade-off), build what you can behind a clean seam. Don't claim the feature is complete. In stage 8, open a draft PR that lists the decisions needed.

## 6. Validate

Use the repo's real commands, taken from `package.json` scripts, a Makefile, `pyproject.toml`, CI workflow files (`.github/workflows/*` show what CI will run), and so on. Run what applies: lint, type check, unit and integration tests, build. Don't assume npm.

When something fails:

1. Find out whether your change caused it. If you can, check the same command against the base branch.
2. Fix failures your change caused, then rerun.
3. Never weaken, skip or delete tests just to get a pass.
4. A failure that was already there before your change: note it with evidence, and keep going.
5. If the working tree had the user's own uncommitted changes, the checks ran against them as well, so their edits can break your tests or hide a failure of your own. If a failure traces to their files, say so rather than "fixing" their work. In the PR's Testing section, note that the results came from a tree that wasn't clean.

Check what each command actually covers. A lint script that targets one file, or a test glob that misses your new folder, can pass without looking at your change. If so, run the tool on your files directly and report the gap rather than a plain "lint passed".

If validation that matters still fails, or the repo has no tests to run, say so plainly. Offer a **draft** PR (`gh pr create --draft`) that records what is unverified, instead of a ready-for-review PR.

Then review the full diff:

```bash
git status --short
git diff --check
git diff
```

Look for secrets, `.env` files or tokens, debug prints, stray generated files, unrelated edits, and any of the user's files from before you started.

## 7. Commit and push

Stage your feature's files by explicit path. Don't use `git add .` or `git add -A`: they would sweep in the user's unrelated changes and any untracked files.

```bash
git add path/to/file1 path/to/file2
git diff --cached --stat     # confirm only intended files are staged
git commit -m "feat: add customer dashboard"   # match the repo's commit convention (check git log)
git log -1 --oneline
git push -u "$REMOTE" HEAD
```

If there's nothing to commit, don't create an empty commit. Report that instead.

If the push is rejected (permissions, protected branch, hooks, network), diagnose the cause and explain the fix. Never use `--force` or `--force-with-lease`.

## 8. Pull Request

First check for a PR that already exists: `gh pr list --head "$BRANCH" --state open`. If one is there, show it and check its base branch. Then push to it instead of opening a duplicate.

The base branch is the detected default branch, unless the user names a different one. In that case, check that it exists and confirm it with the user. Note that `Closes #123` only closes the issue automatically when the PR merges into the default branch. If the base is a different branch, mention this.

- **Stacked PR** (base is another PR's branch): use `Refs #n` and say the issue has to be closed by hand. State the merge order. Mention that GitHub retargets the PR to the default branch only if the parent's branch is deleted when it merges.
- **Partly done** (an acceptance criterion isn't met): open a draft. Copy the issue's criteria in as a checklist with honest ticks, list the decisions needed, and use `Refs #n` rather than `Closes`, so the issue stays open.
- **Overlap with other open PRs:** if other open PRs touch the same files, check before you tell reviewers they'll conflict. For each one, `git merge-tree --write-tree HEAD "$REMOTE/<their-branch>"` exits non-zero on a conflict and lists the files, without touching your working tree. It needs git 2.38 or later; on older git, do a trial merge on a scratch branch instead. Report only what that shows.

Write the PR body like this:

```markdown
## Summary
One or two sentences on what this does and why.

## Changes
- …

## Implementation notes
Key decisions, trade-offs, anything reviewers should look at closely.

## Testing
- [x] Unit tests (`npm test`) — 142 passed
- [x] Lint (`npm run lint`)
- [ ] Build — not run: no build script in repo

## Related issue
Closes #123
```

Check a box only for a check that actually ran and passed. List the rest as unchecked, with the reason. Leave out "Related issue" when there is no issue.

**Gate 3: show a preview (title, source → target, issue, a one-line change summary, validation results) and wait for approval.** Then:

```bash
body=$(mktemp) && cat > "$body" <<'EOF'
...PR body...
EOF
gh pr create --base "$DEFAULT_BRANCH" --head "$BRANCH" --title "..." --body-file "$body"; rm -f "$body"
gh pr view "$BRANCH" --json number,url,state,baseRefName,headRefName,isDraft
```

Confirm that the PR is open and that the head and base are right. For a fork, `--head` becomes `forkowner:branch`. If creating the PR fails, keep the branch and commits, report the error, and give the exact retry command. Don't redo earlier stages.

## 9. Report

```text
FEATURE SHIPPED
Repository:  owner/repo
Issue:       #123 Customer dashboard — <url>
Branch:      octocat/123-customer-dashboard → develop
Commit:      abc1234 feat: add customer dashboard
Validation:  tests ✓  lint ✓  build ✓
PR:          #124 Add customer dashboard — <url>
Status:      Open, ready for review   (or: Draft — build failing, see PR)
```

If the workflow stopped early, list the stages that finished, the stage that failed and why, and the one thing the user needs to do next.

## Resuming

If you're picking the workflow up after an interruption, look at the current state before doing anything. Check the current branch, `git log $REMOTE/$DEFAULT_BRANCH..HEAD`, `gh pr list --head <branch>` and any issue that was mentioned. Continue from the first stage that isn't done, and don't repeat stages blindly. This is how you avoid duplicate issues, branches and PRs.

## When gh's GraphQL commands are blocked

`gh repo view`, `gh issue list/view/create` and `gh pr list/create/view` use GitHub's GraphQL API. If they fail with a GraphQL or 403 error but `gh api user` works, use these REST equivalents (`R=owner/repo`):

| Step | REST command |
|---|---|
| Repo info | `gh api repos/$R --jq '{full_name, html_url, default_branch, push: .permissions.push}'` |
| Find duplicate issues | `gh api "search/issues?q=repo:$R+is:issue+is:open+<keywords>" --jq '.items[] \| "#\(.number) \(.title)"'` (keep `is:issue`, because search returns PRs too) |
| Read an issue | `gh api repos/$R/issues/<n> --jq '{number, title, state, body}'` |
| Create an issue | `gh api repos/$R/issues -f title="..." -F body=@"$body" --jq '.number, .html_url'` |
| Existing PR for branch | `gh api "repos/$R/pulls?head=<owner>:$BRANCH&state=open" --jq '.[] \| {number, html_url, base: .base.ref}'` |
| Create a PR | `gh api repos/$R/pulls -f title="..." -f head="$BRANCH" -f base="$DEFAULT_BRANCH" -F body=@"$body"` (add `-F draft=true` for a draft) |
| Verify a PR | `gh api repos/$R/pulls/<n> --jq '{state, draft, head: .head.ref, base: .base.ref, html_url}'` |

`-F body=@file` reads the body from a file. A newly created issue can take a few seconds to show up in search.

#!/usr/bin/env bash
# Merges finished agent branches into the current integration branch, checks the result and, with --push,
# sends it to the deploy remote for a Vercel Preview.
#
#   scripts/integrate.sh [--push] <branch>...      e.g. scripts/integrate.sh --push feat/a feat/b
#
# Steps: refuse uncommitted work (here and in each branch's worktree) → merge origin/main (repo 1, the source of
# truth) → merge each branch → typecheck, lint, test → optional push to $DEPLOY_REMOTE (default: son = repo 2).
# On a real conflict it stops: fix the files, `git commit`, then run the same command again
# (branches already merged are skipped by git as "Already up to date").
set -euo pipefail

push=false
if [[ "${1:-}" == "--push" ]]; then push=true; shift; fi
if [[ $# -eq 0 ]]; then
  echo "usage: scripts/integrate.sh [--push] <branch>..." >&2
  exit 2
fi
remote="${DEPLOY_REMOTE:-son}"

current=$(git branch --show-current)
if [[ -z "$current" || "$current" == "main" ]]; then
  echo "Run this on an integration branch (e.g. feat/review), not on main or a detached HEAD." >&2
  exit 2
fi
if [[ -n "$(git status --porcelain --untracked-files=no)" ]]; then
  echo "This worktree has uncommitted changes. Commit or stash them first." >&2
  exit 1
fi

# Merges only take commits: stop if an agent left tracked changes uncommitted in its worktree.
for branch in "$@"; do
  git rev-parse --verify --quiet "refs/heads/$branch" >/dev/null || { echo "No local branch '$branch'." >&2; exit 1; }
  path=$(git worktree list --porcelain | awk -v ref="refs/heads/$branch" '/^worktree /{p=substr($0,10)} $0=="branch " ref{print p}')
  if [[ -n "$path" && -d "$path" && -n "$(git -C "$path" status --porcelain --untracked-files=no)" ]]; then
    echo "Branch '$branch' has uncommitted changes in its worktree $path. Commit them there first." >&2
    exit 1
  fi
done

git fetch origin
echo "== merge origin/main"
git merge --no-edit origin/main
for branch in "$@"; do
  echo "== merge $branch"
  if ! git merge --no-edit "$branch"; then
    echo >&2
    echo "Conflict while merging '$branch'. Fix the files listed above, run 'git add' and 'git commit'," >&2
    echo "then run this command again. To give up instead: git merge --abort" >&2
    exit 1
  fi
done

echo "== checks"
pnpm typecheck
pnpm lint
pnpm test

if $push; then
  echo "== push $current to $remote"
  git push "$remote" "$current"
fi
echo "Done: $current contains origin/main and $*."

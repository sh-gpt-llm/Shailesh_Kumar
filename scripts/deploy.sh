#!/usr/bin/env bash
# One-command deploy: build locally to catch errors, commit, sync with remote, and push to main.
# Vercel (project "vantessence" in the vantessence team) watches the GitHub "main" branch and
# auto-builds + publishes on every push (see vercel.json). Pushing here is the ONLY step needed
# to update the live site at https://vantessence-vantessence.vercel.app/
set -euo pipefail

cd "$(dirname "$0")/.."

echo "==> Building locally to catch errors before pushing..."
npm run build

if [ -z "$(git status --porcelain)" ]; then
  echo "==> No local changes to commit."
else
  msg="${1:-Update site content}"
  echo "==> Committing: $msg"
  git add -A
  git commit -m "$msg"
fi

echo "==> Syncing with GitHub main..."
# Unset GIT_ASKPASS so VS Code's GitHub session can't override the stored PAT.
# VS Code signs in with a different account that has no push access to this repo.
GIT_ASKPASS= git pull --rebase origin main

echo "==> Pushing to GitHub main (Vercel will auto-deploy)..."
GIT_ASKPASS= git push origin main

echo "==> Done. Vercel will rebuild and publish automatically in ~30-60s:"
echo "    https://vantessence-vantessence.vercel.app/"

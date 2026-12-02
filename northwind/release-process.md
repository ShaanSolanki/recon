---
title: Release process
owner: Arjun Mehta (CTO)
updated: 2026-11-30
tags: [release, deploy, merge, rollback]
---

# Release process

Merging to `main` deploys to production. CI runs the test suite and then
ships the build to production automatically, usually within 8 minutes. That
is why the steps below happen *before* you merge.

## Normal release (Monday to Thursday)

1. Open a pull request against `main` with a short description of the change and how you tested it.
2. Get one approving review (see code-review.md).
3. Merge. CI deploys.
4. Watch the service dashboard for 15 minutes after the deploy finishes.

## Friday releases

Friday releases need sign-off from whoever is on call. The on-call engineer
is the person who gets paged if the release breaks over the weekend, so they
decide whether it goes out today or waits until Monday.

To get sign-off:

1. Find this week's on-call engineer in on-call.md or with `/oncall` in Slack.
2. Post in #releases: what the change is, what it touches, and how to roll it back.
3. Wait for the on-call engineer to reply "signed off" in the thread. Add the link to the PR description.

No sign-off means no Friday release. Ship it Monday instead.

## Rollback

Every release must have a rollback plan before it ships. For most services
this is "revert the merge commit and let CI redeploy". For billing, also
check that no invoice run started on the bad build (see ADR-007).

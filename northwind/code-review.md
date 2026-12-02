---
title: Code review
owner: Engineering
updated: 2026-09-12
tags: [review, merge]
---

# Code review

Every change to `main` needs one approving review from someone other than the author.

- Keep pull requests small enough to review in 20 minutes.
- The author writes how they tested it. "Works on my machine" is not enough for billing or auth.
- Changes under `services/billing/` need a review from the billing team (Rahul or Priya).
- Do not merge your own pull request without an approval, even for "tiny" fixes.

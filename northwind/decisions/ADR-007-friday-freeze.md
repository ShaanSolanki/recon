---
title: "ADR-007: Friday release sign-off"
status: accepted
date: 2026-11-30
tags: [release, decision, billing]
---

# ADR-007: Friday release sign-off

## Context

On Friday 27 November a fix was merged to `main` at 16:40. CI deployed it to
production with no one watching. The change broke invoice generation. The
weekend invoice run sent wrong totals to 312 customers and billing stayed
broken until Monday morning.

The engineer had asked an AI assistant how to release on a Friday. It said
"just merge to main, CI will deploy it". That is true for how our pipeline
works, but it skipped the part that matters on a Friday: someone has to be
ready to deal with it over the weekend.

## Decision

A release on Friday needs explicit sign-off from the on-call engineer before it is merged.

We did not ban Friday releases. Some fixes are urgent. The point is that the
person who will be paged agrees, knows what is going out, and knows how to
roll it back.

## Consequences

- Fewer surprise weekend pages.
- Some fixes wait until Monday. That is fine.
- AI tools used at Northwind should know about this rule (this is where Recon came from).

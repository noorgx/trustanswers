# 0002. Billing: per-seat plans plus a Stripe meter for AI answers

Date: 2026-12-16. Status: accepted.

## Context
Cost grows with seats (people) and with model calls (answers). Flat pricing either overcharges small teams or loses money on heavy ones.

## Decision
- Seat price per member (licensed price, quantity = member count). A job syncs the quantity after members change. It compares desired and actual seats and uses the job id as the idempotency key.
- Each plan includes answers per seat. Paid plans bill extra answers through Stripe Billing Meters (`ai_answer`, $0.05). The free plan stops at 25.
- `usage_ledger` has one row per answered question (unique). The quota check and insert run under a per-org advisory lock. Meter events reuse the ledger id as `identifier`, so Stripe counts a resend once.
- Webhooks go into the `stripe_events` inbox inside the same transaction as their effect. Subscription events re-fetch the subscription, because events arrive out of order.

## Rejected
- Credit packs (prepaid): more refund and expiry logic, and Credit Grants only apply to metered prices anyway.
- Counting usage from the questions table: regenerations and deletions would change past bills.

## Consequences
- Tests prove it: 10 concurrent answers at the last free slot give exactly 1 success. Without the lock all 10 succeed (checked by removing it).

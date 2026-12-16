# 0004. Drafting: evidence first, quotes checked against the passages

Date: 2026-12-16. Status: accepted.

## Context
A wrong security answer sent to a customer becomes a contract statement. Every claim must trace to a policy.

## Decision
- Structured output, with the fields in this order: citations (verbatim quotes), answer, confidence, status. With constrained decoding, the model quotes evidence before it decides whether it can answer.
- Server checks:
  - each quote must appear in a provided passage, ignoring case, whitespace and closing punctuation
  - a quote with a wrong passage number is moved to the passage that contains it
  - at most 120 words, no em dash
- Any failed check caps confidence at 0.3 and sends the answer to review. Nothing is exported until a reviewer approves it.
- Versioned prompts (`src/server/answers/prompts.ts`), scored on 60 cases split by id parity. Changes are chosen on train and reported on test.
- Local model `qwen3.5:4b` at temperature 0 with a fixed seed: runs repeat answer for answer (60/60 identical).

## Results (qwen3.5:4b)
| Prompt | Pass | Train | Test | Answers when it should | Abstains when it should |
|---|---|---|---|---|---|
| v1 verdict first | 13.3% | 13.3% | 13.3% | 0% | 100% |
| v2 evidence first | 91.7% | 90% | 93.3% | 100% | 50% |
| v3 v2 + no "No" from silence | 91.7% | 90% | 93.3% | 100% | 62.5% |

v3 is the default: same pass rate, and fewer invented answers to questions the policies do not cover.

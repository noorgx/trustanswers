# 0001. Better Auth for accounts, organizations and roles

Date: 2026-12-16. Status: accepted.

## Context
Needed: email and password, magic links, organizations, invitations, roles, platform admin. The spec named Auth.js.

## Options
| Option | Orgs and invites | Status (Dec 2026) |
|---|---|---|
| Auth.js v5 | build yourself | still beta (5.0.0-beta.32); the team joined Better Auth in Sept 2025 and recommends it for new projects |
| Better Auth 1.7 | `organization` plugin: members, invitations, custom roles | stable, Drizzle adapter |
| Clerk / WorkOS | yes | paid, data outside our database |

## Decision
Better Auth 1.7 with the `organization`, `magicLink` and `admin` plugins. Its schema comes from the `auth` CLI into `src/db/auth-schema.ts`.

## Consequences
- Roles live in one access-control file (`src/lib/permissions.ts`); server actions call the same `authorize` check.
- A session starts in the user's first organization (`session.create.before` hook). Pages and layouts render in parallel, so none of them may set it.

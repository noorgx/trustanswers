// Roles inside an organization. Better Auth checks these on its own endpoints;
// our server actions call the same `hasPermission` before every write.
import { createAccessControl } from "better-auth/plugins/access";
import { defaultStatements, adminAc, ownerAc } from "better-auth/plugins/organization/access";

export const statements = {
  ...defaultStatements,
  knowledge: ["read", "write", "delete"],
  questionnaire: ["read", "create", "answer", "approve", "export"],
  billing: ["read", "manage"],
} as const;

export const ac = createAccessControl(statements);

export const roles = {
  owner: ac.newRole({
    ...ownerAc.statements,
    knowledge: ["read", "write", "delete"],
    questionnaire: ["read", "create", "answer", "approve", "export"],
    billing: ["read", "manage"],
  }),
  admin: ac.newRole({
    ...adminAc.statements,
    knowledge: ["read", "write", "delete"],
    questionnaire: ["read", "create", "answer", "approve", "export"],
    billing: ["read"],
  }),
  // Writes answers; a reviewer or admin approves them.
  member: ac.newRole({ knowledge: ["read"], questionnaire: ["read", "create", "answer", "export"] }),
  reviewer: ac.newRole({ knowledge: ["read", "write"], questionnaire: ["read", "answer", "approve", "export"] }),
  viewer: ac.newRole({ knowledge: ["read"], questionnaire: ["read"] }),
};

export type Role = keyof typeof roles;

export type ClientRole = "admin" | "editor" | "reviewer" | "viewer";

export const ROLE_HIERARCHY: Record<ClientRole, number> = {
  admin: 4,
  editor: 3,
  reviewer: 2,
  viewer: 1,
};

export const PERMISSIONS = {
  "client.rename": ["admin"],
  "client.delete": ["admin"],
  "client.members": ["admin"],

  "datasets.write": ["admin", "editor"],
  "datasets.read": ["admin", "editor", "reviewer"],

  "dashboards.write": ["admin", "editor"],
  "dashboards.publish": ["admin", "editor"],
  "dashboards.readAll": ["admin", "editor", "reviewer"],
  "dashboards.readPublished": ["admin", "editor", "reviewer", "viewer"],

  "chat": ["admin", "editor", "reviewer", "viewer"],

  "queries.write": ["admin", "editor"],
  "queries.read": ["admin", "editor", "reviewer"],

  "connectors": ["admin", "editor"],
  "settings": ["admin", "editor"],

  "notifications": ["admin", "editor", "reviewer", "viewer"],
} as const;

export type Permission = keyof typeof PERMISSIONS;

export function canAccess(role: ClientRole, permission: Permission): boolean {
  const allowed = PERMISSIONS[permission] as readonly string[];
  return allowed.includes(role);
}

export class ForbiddenError extends Error {
  status = 403;
  constructor(message = "Forbidden") {
    super(message);
    this.name = "ForbiddenError";
  }
}

export function requireRole(role: ClientRole, permission: Permission): void {
  if (!canAccess(role, permission)) {
    throw new ForbiddenError(
      `Role '${role}' does not have permission '${permission}'`
    );
  }
}

export const VALID_ROLES: ClientRole[] = ["admin", "editor", "reviewer", "viewer"];

export function isValidRole(role: string): role is ClientRole {
  return VALID_ROLES.includes(role as ClientRole);
}

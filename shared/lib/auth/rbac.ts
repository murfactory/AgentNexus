export type Role = "admin" | "developer" | "viewer";
export type Resource = "agents" | "code_write" | "knowledge_base" | "settings";
export type Action = "read" | "write" | "delete" | "execute";

interface Permission {
    resource: Resource;
    actions: Action[];
}

const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
    admin: [
        { resource: "agents", actions: ["read", "write", "execute", "delete"] },
        { resource: "code_write", actions: ["read", "write", "execute"] },
        { resource: "knowledge_base", actions: ["read", "write", "delete"] },
        { resource: "settings", actions: ["read", "write"] }
    ],
    developer: [
        { resource: "agents", actions: ["read", "execute"] },
        { resource: "code_write", actions: ["read", "write", "execute"] }, // Developers can write code
        { resource: "knowledge_base", actions: ["read", "write"] }         // Can add to KB
        // settings: admin-only (contains API keys, endpoints, third-party tokens)
    ],
    viewer: [
        { resource: "agents", actions: ["read"] },
        { resource: "code_write", actions: ["read"] },
        { resource: "knowledge_base", actions: ["read"] }
        // settings: admin-only
    ]
};

/**
 * Checks if a role has the required permission.
 */
export function hasPermission(role: Role, resource: Resource, action: Action): boolean {
    const permissions = ROLE_PERMISSIONS[role];
    if (!permissions) return false;

    const resourcePerm = permissions.find(p => p.resource === resource);
    if (!resourcePerm) return false;

    return resourcePerm.actions.includes(action);
}

/**
 * Middleware helper to assert permission (throws error if denied).
 */
export function requirePermission(role: Role, resource: Resource, action: Action) {
    if (!hasPermission(role, resource, action)) {
        throw new Error(`Access Denied: Role '${role}' cannot perform '${action}' on '${resource}'.`);
    }
}

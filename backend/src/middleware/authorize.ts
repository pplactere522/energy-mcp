import { getRolePermissions } from '../db.js';

/**
 * Fastify preHandler factory — call after `authenticate`.
 * Returns 403 if the verified JWT role does not have the required permission.
 *
 * Usage:
 *   { preHandler: [authenticate, requirePermission('run:chat')] }
 */
export function requirePermission(permission: string) {
    return async function (request: any, reply: any) {
        const role: string | undefined = (request.user as any)?.role;
        if (!role) {
            return reply.status(403).send({ error: 'Forbidden' });
        }
        const perms = getRolePermissions(role);
        if (!perms.includes(permission)) {
            return reply.status(403).send({ error: 'Forbidden' });
        }
    };
}

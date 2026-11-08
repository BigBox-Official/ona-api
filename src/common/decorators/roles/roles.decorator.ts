import { SetMetadata } from '@nestjs/common';
import type { UserRole } from '@prisma-generated/client';

export const ROLES_KEY = 'roles';

/** Limits a route to platform roles. Wedding roles are a separate, per-wedding check. */
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES_KEY, roles);

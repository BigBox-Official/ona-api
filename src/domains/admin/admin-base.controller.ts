import { UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Roles } from '@common/decorators/roles/roles.decorator';
import { AdminGuard } from '@common/guards/admin/admin.guard';

/**
 * Every platform admin controller extends this: the token must say ADMIN
 * (`RolesGuard`, no database call for everyone else), and `AdminGuard` checks
 * the account again, so a demotion applies straight away.
 */
@ApiTags('Admin')
@ApiBearerAuth('access-token')
@Roles('ADMIN')
@UseGuards(AdminGuard)
export abstract class AdminBaseController {}

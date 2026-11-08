import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Roles } from '@common/decorators/roles/roles.decorator';

/** Every platform admin controller extends this. */
@ApiTags('Admin')
@ApiBearerAuth('access-token')
@Roles('ADMIN')
export abstract class AdminBaseController {}

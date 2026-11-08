import { Module, Type } from '@nestjs/common';
import { RouterModule } from '@nestjs/core';

/**
 * Platform admin. Feature modules (manage-users, manage-admins…) go here, and
 * every controller must extend a guarded base, so none are added before auth.
 */
const modules: Type<unknown>[] = [];

@Module({
  imports: [
    ...modules,
    RouterModule.register([
      {
        path: 'admin',
        module: AdminModule,
        children: modules.map((module) => ({ path: '', module })),
      },
    ]),
  ],
})
export class AdminModule {}

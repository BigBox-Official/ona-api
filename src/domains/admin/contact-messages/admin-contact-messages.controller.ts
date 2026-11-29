import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Query,
} from '@nestjs/common';
import { ApiDoc } from '@common/decorators/api/api.decorator';
import { CurrentUser } from '@common/decorators/current-user/current-user.decorator';
import type { AuthUser } from '@utils/types/auth-user.type';
import { AdminBaseController } from '../admin-base.controller';
import { AdminContactMessagesService } from './admin-contact-messages.service';
import {
  ContactMessageFilterDto,
  UpdateContactMessageDto,
} from './dto/contact-message.dto';
import { ContactMessageEntity } from './entities/contact-message.entity';

@Controller('contact-messages')
export class AdminContactMessagesController extends AdminBaseController {
  constructor(private readonly messages: AdminContactMessagesService) {
    super();
  }

  @Get()
  @ApiDoc({
    summary: 'List contact form messages, newest first',
    description:
      'Filter by `status` (`new`, `read`, `done`) and `topic`; `search` matches the name, email and message, ignoring case. `status=new&limit=1` gives the unread count in `pagination.total`. The message is stranger-supplied plain text: show it as text, never as HTML, and never open `weddingLink` from the server side.',
    type: ContactMessageEntity,
    isPaginated: true,
  })
  list(@Query() filter: ContactMessageFilterDto) {
    return this.messages.list(filter);
  }

  @Get(':id')
  @ApiDoc({
    summary: 'One contact form message',
    description:
      'Opening it does not mark it read: send `PATCH` with `status: read`, so a glance at the list never changes anything.',
    type: ContactMessageEntity,
  })
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.messages.get(id);
  }

  @Patch(':id')
  @ApiDoc({
    summary: 'Mark a message new, read or done',
    description:
      '`read` and `done` record who did it and when (`handledByUserId`, `handledByName`, `handledAt`); `new` clears them. Repeating the current status changes nothing. Replying is done from a mail client: the team email carries the sender as Reply-To, and `email` is here to copy.',
    type: ContactMessageEntity,
  })
  update(
    @CurrentUser() admin: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateContactMessageDto,
  ) {
    return this.messages.update(admin, id, dto);
  }

  @Delete(':id')
  @ApiDoc({
    summary: 'Delete a message for good',
    description:
      'A hard delete (it holds a stranger’s name, email and words). The audit log keeps who deleted it, its id, topic and status, never its content.',
    status: 204,
  })
  delete(
    @CurrentUser() admin: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.messages.delete(admin, id);
  }
}

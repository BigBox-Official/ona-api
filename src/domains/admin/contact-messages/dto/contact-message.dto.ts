import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';
import { CONTACT_TOPICS } from '@domains/global/contact/dto/send-contact.dto';
import { AdminSearchListDto } from '../../dto/admin-list.dto';

export const CONTACT_STATUSES = ['new', 'read', 'done'] as const;
export type ContactStatusName = (typeof CONTACT_STATUSES)[number];

export class ContactMessageFilterDto extends AdminSearchListDto {
  @ApiPropertyOptional({
    enum: CONTACT_STATUSES,
    description:
      '`status=new` with `limit=1` gives the unread count in `pagination.total`.',
  })
  @IsOptional()
  @IsIn(CONTACT_STATUSES, { message: 'Pick new, read or done.' })
  status?: ContactStatusName;

  @ApiPropertyOptional({ enum: CONTACT_TOPICS })
  @IsOptional()
  @IsIn(CONTACT_TOPICS, { message: 'Pick a topic from the list.' })
  topic?: (typeof CONTACT_TOPICS)[number];
}

export class UpdateContactMessageDto {
  @ApiProperty({ enum: CONTACT_STATUSES })
  @IsIn(CONTACT_STATUSES, { message: 'Pick new, read or done.' })
  status!: ContactStatusName;
}

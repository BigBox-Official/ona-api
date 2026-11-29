import { ApiProperty } from '@nestjs/swagger';
import { ExposeSwagger } from '@common/decorators/expose-swagger/expose-swagger.decorator';
import { CONTACT_TOPICS } from '@domains/global/contact/dto/send-contact.dto';
import { CONTACT_STATUSES } from '../dto/contact-message.dto';

@ExposeSwagger()
export class ContactMessageEntity {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ enum: CONTACT_TOPICS })
  topic!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ description: 'Where to reply. Never linked to an account.' })
  email!: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Text only: never open or fetch it from the server',
  })
  weddingLink!: string | null;

  @ApiProperty({
    description: 'Plain text, up to 4,000 characters: render it as text',
  })
  message!: string;

  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      'reCAPTCHA v3, 0 (a bot) to 1 (a person); null where it was skipped',
  })
  recaptchaScore!: number | null;

  @ApiProperty({ enum: CONTACT_STATUSES })
  status!: string;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  handledByUserId!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Their name at the time of reading, for display',
  })
  handledByName!: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  handledAt!: Date | null;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description:
      'When the email to the team went out; null means it did not (the message is still here)',
  })
  emailedAt!: Date | null;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: Date;
}

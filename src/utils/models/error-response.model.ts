import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

/** ALREADY_REPLIED: where the fresh edit link went. Only the contact that was typed, masked. */
export class ErrorSentTo {
  @ApiProperty({ enum: ['whatsapp', 'sms', 'email'] })
  channel!: 'whatsapp' | 'sms' | 'email';

  @ApiPropertyOptional({ description: 'Last 4 digits, like "4521"' })
  phoneEnding?: string;

  @ApiPropertyOptional({ description: 'Like "k•••@example.com"' })
  emailHint?: string;
}

/**
 * Every error the API sends. `message` is human copy that says what to do, so
 * show it as it is; branch on `code`.
 */
export class ErrorResponseDto {
  @ApiProperty({ type: 'boolean', enum: [false] })
  success!: false;

  @ApiProperty()
  statusCode!: number;

  @ApiProperty({ description: 'Stable, for code to branch on' })
  code!: string;

  @ApiProperty({ description: 'For people: what happened and what to do next' })
  message!: string;

  @ApiPropertyOptional({
    description: 'VALIDATION_FAILED: the request field to mark',
  })
  field?: string;

  @ApiPropertyOptional({
    description:
      'Seconds until the call can be tried again (TOO_MANY_REQUESTS, and ALREADY_REPLIED when the edit link was sent too many times already)',
  })
  retryAfter?: number;

  @ApiPropertyOptional({ type: () => ErrorSentTo })
  sentTo?: ErrorSentTo;

  @ApiPropertyOptional({
    description: 'MAINTENANCE: free text such as "about 20 minutes"',
  })
  until?: string;
}

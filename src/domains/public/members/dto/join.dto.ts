import { ApiProperty } from '@nestjs/swagger';
import { Matches } from 'class-validator';

const INVITE_TOKEN = /^[A-Za-z0-9_-]{16,64}$/;

export class JoinDto {
  @ApiProperty({ description: 'From the invite link, {domain}/h/{token}' })
  @Matches(INVITE_TOKEN, { message: 'Open the invite link again.' })
  token!: string;
}

export class InviteTokenParamsDto {
  @ApiProperty()
  @Matches(INVITE_TOKEN, { message: 'Open the invite link again.' })
  token!: string;
}

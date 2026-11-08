import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';

const LINK_TOKEN = /^[A-Za-z0-9_-]{16,64}$/;

/** Sent by the invite page once it has rendered. Never by the server. */
export class OpenedBeaconDto {
  @ApiPropertyOptional({ description: 'Personal link token' })
  @IsOptional()
  @Matches(LINK_TOKEN)
  token?: string;

  @ApiPropertyOptional({ description: 'Open link code' })
  @IsOptional()
  @Matches(LINK_TOKEN)
  openLinkCode?: string;

  @ApiProperty({
    description: 'Random per browser, so open-link views count once a day',
  })
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{8,64}$/)
  deviceId!: string;
}

export class UnlockDto {
  @ApiProperty()
  @IsUUID('all', { message: 'Open your invitation link again.' })
  invitationId!: string;

  @ApiProperty({ example: 'ADIRE-GOLD-27' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString({ message: 'Type the code from your invitation.' })
  @IsNotEmpty({ message: 'Type the code from your invitation.' })
  @MaxLength(40, { message: 'Check the code and try again.' })
  code!: string;
}

export class EditTokenParamsDto {
  @ApiProperty()
  @Matches(LINK_TOKEN, { message: 'Open the link from your message again.' })
  editToken!: string;
}

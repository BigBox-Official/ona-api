import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

export const CONTACT_TOPICS = [
  'wedding',
  'payment',
  'account',
  'privacy',
  'press',
  'support',
  'feedback',
  'other',
] as const;
export type ContactTopicName = (typeof CONTACT_TOPICS)[number];

export class SendContactDto {
  @ApiProperty({ enum: CONTACT_TOPICS, enumName: 'ContactTopic' })
  @IsIn(CONTACT_TOPICS, { message: 'Choose what your message is about.' })
  topic!: ContactTopicName;

  @ApiProperty({ minLength: 1, maxLength: 120 })
  @IsString({ message: 'Tell us your name.' })
  @MinLength(1, { message: 'Tell us your name.' })
  @MaxLength(120, { message: 'Use a shorter name, up to 120 characters.' })
  name!: string;

  @ApiProperty({ format: 'email', description: 'So we can reply' })
  @IsEmail({}, { message: 'Add an email we can reply to.' })
  @MaxLength(254, { message: 'Add an email we can reply to.' })
  email!: string;

  @ApiPropertyOptional({
    maxLength: 300,
    description: "The wedding's link, kept only as text",
  })
  @IsOptional()
  @IsString()
  @MaxLength(300, {
    message: 'That link is too long. Keep it under 300 characters.',
  })
  weddingLink?: string;

  @ApiProperty({ minLength: 10, maxLength: 4000 })
  @IsString({ message: 'Tell us a little more: at least 10 characters.' })
  @MinLength(10, { message: 'Tell us a little more: at least 10 characters.' })
  @MaxLength(4000, {
    message: 'That is a long message. Keep it under 4,000 characters.',
  })
  message!: string;

  @ApiProperty({ description: 'A reCAPTCHA v3 token for the action "contact"' })
  @IsString({ message: "We couldn't check that you're a person. Try again." })
  @MinLength(1, {
    message: "We couldn't check that you're a person. Try again.",
  })
  @MaxLength(4000)
  recaptchaToken!: string;

  @ApiPropertyOptional({
    description:
      'A hidden field people leave empty. Anything in it is dropped.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  website?: string;
}

import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ExposeSwagger } from '@common/decorators/expose-swagger/expose-swagger.decorator';
import { UserEntity } from '@domains/global/users/entities/user.entity';
import { Constants } from '@utils/constants/constants';

export const SIGN_IN_STEPS = ['change_password', 'enroll', 'totp'] as const;
export type SignInStep = (typeof SIGN_IN_STEPS)[number];

/** A correct password: what to show next. No session exists yet. */
@ExposeSwagger()
export class SignInChallengeEntity {
  @ApiProperty({
    enum: SIGN_IN_STEPS,
    description:
      'change_password: a temporary password; choose one (POST sign-in/password). enroll: set up the authenticator (sign-in/totp/setup, then confirm). totp: enter the code (sign-in/totp, or sign-in/recovery).',
  })
  next!: SignInStep;

  @ApiProperty({
    description:
      'Send with the next step. Lasts 5 minutes; each step that moves on returns a new one.',
  })
  challengeToken!: string;
}

@ExposeSwagger()
export class AdminSessionTokensEntity {
  @ApiProperty() access!: string;
  @ApiProperty() refresh!: string;

  @ApiProperty({ type: () => UserEntity })
  @Type(() => UserEntity)
  user!: UserEntity;
}

@ExposeSwagger()
export class RecoverySignInEntity extends AdminSessionTokensEntity {
  @ApiProperty({
    description: 'Unused codes left. Prompt for new ones when low.',
  })
  recoveryCodesLeft!: number;
}

@ExposeSwagger()
export class TotpSetupEntity {
  @ApiProperty({
    description: 'Draw as a QR code in the portal. Never log it.',
    example:
      'otpauth://totp/Ona%20Admin%3Aife%40onarsvp.com?secret=JBSWY3DPEHPK3PXP&issuer=Ona%20Admin&algorithm=SHA1&digits=6&period=30',
  })
  otpauthUri!: string;

  @ApiProperty({
    description:
      'The same key for typing in by hand (show it in groups of four)',
  })
  secret!: string;
}

@ExposeSwagger()
export class RecoveryCodesEntity {
  @ApiProperty({
    type: [String],
    description: `Shown once: ${Constants.APP_NAME} keeps only hashes. Each works once.`,
    example: ['K7QPM-4XWRT', 'H2ZNC-8FDQA'],
  })
  recoveryCodes!: string[];
}

@ExposeSwagger()
export class EnrolledEntity extends AdminSessionTokensEntity {
  @ApiProperty({
    type: [String],
    description:
      'Shown once. The portal asks them to save these before going on.',
  })
  recoveryCodes!: string[];
}

@ExposeSwagger()
export class AdminSecurityEntity {
  @ApiProperty() passwordChangedAt!: Date;

  @ApiProperty() totpEnabledAt!: Date;

  @ApiProperty() recoveryCodesLeft!: number;
}

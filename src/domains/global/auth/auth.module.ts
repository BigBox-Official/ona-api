import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import {
  IDENTITY_JWKS,
  IdentityTokensService,
  remoteIdentityJwks,
} from './services/identity-tokens.service';
import { AccountEmailsService } from './services/account-emails.service';
import { OtpService } from './services/otp.service';
import { SessionsService } from './services/sessions.service';

@Module({
  imports: [
    // Secret and options are passed on each call, from the validated config.
    JwtModule.register({ global: true }),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    OtpService,
    AccountEmailsService,
    SessionsService,
    IdentityTokensService,
    { provide: IDENTITY_JWKS, useFactory: remoteIdentityJwks },
  ],
  exports: [
    OtpService,
    AccountEmailsService,
    SessionsService,
    IdentityTokensService,
  ],
})
export class AuthModule {}

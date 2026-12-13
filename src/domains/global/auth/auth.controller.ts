import {
  Body,
  Controller,
  Ip,
  Post,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { ApiDoc } from '@common/decorators/api/api.decorator';
import { CurrentUser } from '@common/decorators/current-user/current-user.decorator';
import { OptionalAuth } from '@common/decorators/optional-auth/optional-auth.decorator';
import { TimeHelpers } from '@utils/functions/time-utils';
import type { AuthUser } from '@utils/types/auth-user.type';
import { AuthService } from './auth.service';
import { AuthAppleDto } from './dto/auth-apple.dto';
import { AuthEmailStartDto, AuthEmailVerifyDto } from './dto/auth-email.dto';
import { AuthGoogleDto } from './dto/auth-google.dto';
import { AuthRefreshDto } from './dto/auth-refresh.dto';
import {
  AuthorizedUserEntity,
  AuthTokensEntity,
} from './entities/authorized-user.entity';
import { OtpService } from './services/otp.service';
import { SessionsService } from './services/sessions.service';
import { AllowPendingDeletion } from '@common/decorators/allow-pending-deletion/allow-pending-deletion.decorator';
import { IsPublic } from '@common/decorators/api/is-public.decorator';

const perMinute = (limit: number) => ({
  default: { limit, ttl: TimeHelpers.minuteToMs(1) },
});

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly otp: OtpService,
    private readonly sessions: SessionsService,
  ) {}

  @IsPublic()
  @Throttle(perMinute(20))
  @Post('apple')
  @ApiDoc({ summary: 'Sign in with Apple', type: AuthorizedUserEntity })
  apple(@Body() dto: AuthAppleDto) {
    return this.auth.signInWithApple(dto);
  }

  @IsPublic()
  @Throttle(perMinute(20))
  @Post('google')
  @ApiDoc({ summary: 'Sign in with Google', type: AuthorizedUserEntity })
  google(@Body() dto: AuthGoogleDto) {
    return this.auth.signInWithGoogle(dto);
  }

  // Limits by IP here; OtpService limits by address.
  @OptionalAuth()
  @Throttle({ default: { limit: 20, ttl: TimeHelpers.hoursToMs(1) } })
  @Post('email/start')
  @ApiDoc({
    summary: 'Email a sign-in code',
    description:
      'Answers 204 whether or not the address has an account. `change-email` needs sign-in.',
    status: 204,
    raw: true,
  })
  async emailStart(
    @Body() dto: AuthEmailStartDto,
    @CurrentUser() user?: AuthUser,
    @Ip() ip?: string,
  ): Promise<void> {
    if (dto.purpose === 'change-email' && !user) {
      throw new UnauthorizedException({
        code: 'UNAUTHENTICATED',
        message: 'Sign in to continue.',
      });
    }

    await this.otp.start(
      dto.email,
      // signup and invite use the same code as signin: the account decision is
      // made at verify, after the code proves the address.
      dto.purpose === 'change-email' ? 'change-email' : 'signin',
      ip,
      dto.purpose === 'signup',
    );
  }

  @IsPublic()
  @Throttle(perMinute(10))
  @Post('email/verify')
  @ApiDoc({ summary: 'Sign in with an email code', type: AuthorizedUserEntity })
  emailVerify(@Body() dto: AuthEmailVerifyDto) {
    return this.auth.signInWithEmail(dto);
  }

  @IsPublic()
  @Throttle(perMinute(30))
  @Post('refresh')
  @ApiDoc({ summary: 'Swap a refresh token', type: AuthTokensEntity })
  refresh(@Body() dto: AuthRefreshDto) {
    // Ona Admin sessions refresh through /admin/auth/refresh.
    return this.sessions.refresh(dto.refresh, 'app');
  }

  @Post('logout')
  @AllowPendingDeletion()
  @ApiDoc({ summary: 'Sign out this device', status: 204, raw: true })
  async logout(@CurrentUser('sessionId') sessionId: string): Promise<void> {
    await this.sessions.revoke(sessionId);
  }
}

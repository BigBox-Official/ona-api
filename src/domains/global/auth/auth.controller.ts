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
import { OtpPurpose } from '@prisma-generated/client';
import { TimeHelpers } from '@utils/functions/time-utils';
import type { AuthUser } from '@utils/types/auth-user.type';
import { AuthService } from './auth.service';
import { AuthAppleDto } from './dto/auth-apple.dto';
import { AuthGoogleDto } from './dto/auth-google.dto';
import { AuthPhoneStartDto, AuthPhoneVerifyDto } from './dto/auth-phone.dto';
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

  // Phone codes cost money. This limits by IP; OtpService limits by phone.
  @OptionalAuth()
  @Throttle({ default: { limit: 20, ttl: TimeHelpers.hoursToMs(1) } })
  @Post('phone/start')
  @ApiDoc({ summary: 'Send a phone code', status: 204, raw: true })
  async phoneStart(
    @Body() dto: AuthPhoneStartDto,
    @CurrentUser() user?: AuthUser,
    @Ip() ip?: string,
  ): Promise<void> {
    if (dto.purpose === 'change-phone' && !user) {
      throw new UnauthorizedException({
        code: 'UNAUTHENTICATED',
        message: 'Sign in to continue.',
      });
    }

    await this.otp.start(
      dto.phone,
      // signup and invite use the same code as signin: the account decision
      // is made at verify, after the code proves the number.
      dto.purpose === 'change-phone'
        ? OtpPurpose.change_phone
        : OtpPurpose.signin,
      dto.channel,
      ip,
    );
  }

  @IsPublic()
  @Throttle(perMinute(10))
  @Post('phone/verify')
  @ApiDoc({ summary: 'Sign in with a phone code', type: AuthorizedUserEntity })
  phoneVerify(@Body() dto: AuthPhoneVerifyDto) {
    return this.auth.signInWithPhone(dto);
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

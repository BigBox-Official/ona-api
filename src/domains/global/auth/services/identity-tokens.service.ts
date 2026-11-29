import {
  Inject,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';
import { CustomConfigService } from '@shared/config/config.service';
import { LoggerService } from '@shared/logger/logger.service';
import { logger } from '@brakebein/prisma-generator-nestjs-dto/dist/utils';

export type SocialProvider = 'apple' | 'google';

export interface VerifiedIdentity {
  subject: string;
  email?: string;
  name?: string;
}

export const IDENTITY_JWKS = Symbol('IDENTITY_JWKS');
export type IdentityJwks = Record<SocialProvider, JWTVerifyGetKey>;

export const remoteIdentityJwks = (): IdentityJwks => ({
  apple: createRemoteJWKSet(new URL('https://appleid.apple.com/auth/keys')),
  google: createRemoteJWKSet(
    new URL('https://www.googleapis.com/oauth2/v3/certs'),
  ),
});

const ISSUERS: Record<SocialProvider, string[]> = {
  apple: ['https://appleid.apple.com'],
  google: ['https://accounts.google.com', 'accounts.google.com'],
};

/** Verifies the ID tokens that the Apple and Google native SDKs hand to the app. */
@Injectable()
export class IdentityTokensService {
  constructor(
    @Inject(IDENTITY_JWKS) private readonly jwks: IdentityJwks,
    private readonly config: CustomConfigService,
    private logger: LoggerService,
  ) {}

  async verify(
    provider: SocialProvider,
    token: string,
  ): Promise<VerifiedIdentity> {
    const { appleClientIds, googleClientIds } = this.config.env.auth;
    const audience = provider === 'apple' ? appleClientIds : googleClientIds;

    // An empty audience list would skip the check, accepting tokens for any app.
    if (!audience.length) {
      throw new ServiceUnavailableException({
        code: 'PROVIDER_UNAVAILABLE',
        message: "This sign-in option isn't available yet. Try another one.",
      });
    }

    try {
      const { payload } = await jwtVerify(token, this.jwks[provider], {
        issuer: ISSUERS[provider],
        audience,
        algorithms: ['RS256'],
        requiredClaims: ['sub', 'exp'],
      });

      // Apple sends this as the string 'true'.
      const emailVerified = String(payload.email_verified) === 'true';

      return {
        subject: payload.sub as string,
        email:
          emailVerified && typeof payload.email === 'string'
            ? payload.email.toLowerCase()
            : undefined,
        name: typeof payload.name === 'string' ? payload.name : undefined,
      };
    } catch (e) {
      this.logger.error(e, IdentityTokensService.name);
      throw new UnauthorizedException({
        code: 'INVALID_IDENTITY_TOKEN',
        message: "We couldn't confirm that sign-in. Try again.",
      });
    }
  }
}

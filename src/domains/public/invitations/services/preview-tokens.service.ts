import { createHmac } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { CustomConfigService } from '@shared/config/config.service';
import { Constants } from '@utils/constants/constants';
import { TimeHelpers } from '@utils/functions/time-utils';

const AUDIENCE = 'ona-preview';

type PreviewPayload = { inv: string };

/**
 * Short-lived tokens that let the app's WebView or the web builder's iframe
 * render a draft. Signed with a key derived from the access-token secret, so a
 * preview token can never pass as an access token, or the other way round.
 */
@Injectable()
export class PreviewTokensService {
  private readonly key: string;

  constructor(
    private readonly jwt: JwtService,
    config: CustomConfigService,
  ) {
    this.key = createHmac('sha256', config.env.auth.jwtAccessSecret)
      .update('ona-preview-token')
      .digest('hex');
  }

  async issue(
    invitationId: string,
  ): Promise<{ token: string; expiresAt: Date }> {
    const payload: PreviewPayload = { inv: invitationId };
    const token = await this.jwt.signAsync(payload, {
      secret: this.key,
      algorithm: 'HS256',
      issuer: Constants.JWT_ISSUER,
      audience: AUDIENCE,
      expiresIn: Constants.PREVIEW_TOKEN_TTL_SECONDS,
    });
    const expiresAt = new Date(
      Date.now() + TimeHelpers.secondsToMs(Constants.PREVIEW_TOKEN_TTL_SECONDS),
    );
    return { token, expiresAt };
  }

  /** The invitation a token previews, or null if it's invalid or expired. */
  async verify(token: string): Promise<string | null> {
    try {
      const { inv } = await this.jwt.verifyAsync<PreviewPayload>(token, {
        secret: this.key,
        algorithms: ['HS256'],
        issuer: Constants.JWT_ISSUER,
        audience: AUDIENCE,
      });
      return inv;
    } catch {
      return null;
    }
  }
}

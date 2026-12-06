import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Prisma } from '@prisma-generated/client';
import type { AuthProviderName } from '@ona-domain/accounts';
import type { User } from '@prisma-generated/client';
import { UserEntity } from '@domains/global/users/entities/user.entity';
import { DatabaseService } from '@shared/database/database.service';
import { sanitizeToClass } from '@utils/functions/serialization';
import type { AuthAppleDto } from './dto/auth-apple.dto';
import type { AuthGoogleDto } from './dto/auth-google.dto';
import type { AuthPhoneVerifyDto } from './dto/auth-phone.dto';
import type { DeviceDto } from './dto/device.dto';
import type { SignInPurpose } from './dto/sign-in-purpose';
import { IdentityTokensService } from './services/identity-tokens.service';
import { OtpService } from './services/otp.service';
import { SessionsService } from './services/sessions.service';
import { pendingDeletionOf } from '@domains/global/users/utils/account-deletion';
import { Constants } from '@utils/constants/constants';

const NO_ACCOUNT_SUBJECTS: Record<AuthProviderName, string> = {
  apple: 'this Apple ID',
  google: 'this Google account',
  phone: 'this number',
};

const PROVIDER_LABELS: Record<AuthProviderName, string> = {
  apple: 'Apple',
  google: 'Google',
  phone: 'your phone number',
};

export const accountSuspended = () =>
  new ForbiddenException({
    code: 'ACCOUNT_SUSPENDED',
    message:
      'Your account is paused. If you think this is a mistake, contact us.',
  });

type SignedInUser = { user: User };

type NewIdentity = {
  provider: AuthProviderName;
  subject: string;
  name?: string;
  email?: string;
  phone?: string;
};

@Injectable()
export class AuthService {
  constructor(
    private readonly db: DatabaseService,
    private readonly identityTokens: IdentityTokensService,
    private readonly otp: OtpService,
    private readonly sessions: SessionsService,
  ) {}

  async signInWithApple(dto: AuthAppleDto) {
    const identity = await this.identityTokens.verify(
      'apple',
      dto.identityToken,
    );
    return this.signIn(
      {
        provider: 'apple',
        subject: identity.subject,
        email: identity.email,
        name: dto.name,
      },
      dto,
      dto.purpose,
    );
  }

  async signInWithGoogle(dto: AuthGoogleDto) {
    const identity = await this.identityTokens.verify('google', dto.idToken);
    return this.signIn({ provider: 'google', ...identity }, dto, dto.purpose);
  }

  async signInWithPhone(dto: AuthPhoneVerifyDto) {
    await this.otp.verify(dto.phone, 'signin', dto.code);
    return this.signIn(
      { provider: 'phone', subject: dto.phone, phone: dto.phone },
      dto,
      dto.purpose,
    );
  }

  private async signIn(
    identity: NewIdentity,
    device: DeviceDto,
    purpose: SignInPurpose = 'signin',
  ) {
    const { user } = await this.findOrCreateUser(identity, purpose);
    const tokens = await this.sessions.create(user, device, identity.provider);
    const pendingDeletion = pendingDeletionOf(user);
    return {
      ...tokens,
      user: sanitizeToClass(UserEntity, { ...user, pendingDeletion }),
      pendingDeletion,
    };
  }

  /**
   * Accounts are matched by provider and subject only. A new sign-in method whose
   * email or phone already belongs to an account is turned away with how to get
   * in, never linked: connecting is always an explicit, signed-in action.
   */
  private async findOrCreateUser(
    identity: NewIdentity,
    purpose: SignInPurpose,
  ): Promise<SignedInUser> {
    const existing = await this.findByIdentity(identity);
    if (existing) return existing;

    await this.rejectIfContactTaken(identity);

    // Decided only now, after the code or token has proved they own this
    // number or identity, so it tells a stranger nothing. A plain sign-in never
    // starts an account: a mistyped number or the wrong provider would
    // otherwise quietly make an empty one.
    if (purpose === 'signin') {
      throw new NotFoundException({
        code: 'NO_ACCOUNT',
        message: `We couldn't find an ${Constants.APP_NAME} account for ${NO_ACCOUNT_SUBJECTS[identity.provider]}.`,
      });
    }

    const { provider, subject, name, email, phone } = identity;
    try {
      const user = await this.db.user.create({
        data: {
          name,
          email,
          phone,
          identities: { create: { provider, subject } },
        },
      });
      return { user };
    } catch (error) {
      // Two first sign-ins at once: if it was this identity, the other one won,
      // so use its account. If it was the email or phone, say so.
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const winner = await this.findByIdentity(identity);
        if (winner) return winner;
        await this.rejectIfContactTaken(identity);
      }
      throw error;
    }
  }

  private async rejectIfContactTaken({ provider, email, phone }: NewIdentity) {
    const taken = async (where: { email: string } | { phone: string }) =>
      this.db.user.findUnique({
        where: where as Prisma.UserWhereUniqueInput,
        select: { identities: { select: { provider: true } } },
      });

    const byEmail = email ? await taken({ email }) : null;
    const owner = byEmail ?? (phone ? await taken({ phone }) : null);
    if (!owner) return;

    // They've proved they own this email or number, so naming its sign-in
    // methods is safe.
    const methods = [...new Set(owner.identities.map((i) => i.provider))]
      .map((p) => PROVIDER_LABELS[p as AuthProviderName] ?? 'another method')
      .join(' or ');
    const what = byEmail ? 'email' : 'phone number';
    throw new ConflictException({
      code: 'ACCOUNT_EXISTS',
      message: `This ${what} already has an ${Constants.APP_NAME} account. Sign in with ${methods}, then connect ${PROVIDER_LABELS[provider]} in your account settings.`,
    });
  }

  /**
   * An account deleted within the grace period still signs in, but only to a
   * session that can restore it or sign out (`pendingDeletion`): restoring is a
   * deliberate step (`POST /me/restore`), since deleting needed DELETE typed. A
   * purged account has no sign-in methods left, so it is never found here.
   */
  private async findByIdentity({
    provider,
    subject,
  }: NewIdentity): Promise<SignedInUser | null> {
    const found = await this.db.authIdentity.findUnique({
      where: { provider_subject: { provider, subject } },
      include: { user: true },
    });
    if (!found) return null;
    if (found.user.purgedAt) {
      throw new UnauthorizedException({
        code: 'UNAUTHENTICATED',
        message: 'Sign in to continue.',
      });
    }
    if (found.user.suspendedAt) throw accountSuspended();
    return { user: found.user };
  }
}

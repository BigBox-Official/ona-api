import {
  ConflictException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { AuthProvider, OtpPurpose, Prisma } from '@prisma-generated/client';
import type { User } from '@prisma-generated/client';
import { UserEntity } from '@domains/global/users/entities/user.entity';
import { ownedBy } from '@domains/public/weddings/utils/wedding-queries';
import { DatabaseService } from '@shared/database/database.service';
import { sanitizeToClass } from '@utils/functions/serialization';
import type { AuthAppleDto } from './dto/auth-apple.dto';
import type { AuthGoogleDto } from './dto/auth-google.dto';
import type { AuthPhoneVerifyDto } from './dto/auth-phone.dto';
import type { DeviceDto } from './dto/device.dto';
import { IdentityTokensService } from './services/identity-tokens.service';
import { OtpService } from './services/otp.service';
import { SessionsService } from './services/sessions.service';

const PROVIDER_LABELS: Record<AuthProvider, string> = {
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

type SignedInUser = { user: User; restored: boolean };

type NewIdentity = {
  provider: AuthProvider;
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
        provider: AuthProvider.apple,
        subject: identity.subject,
        email: identity.email,
        name: dto.name,
      },
      dto,
    );
  }

  async signInWithGoogle(dto: AuthGoogleDto) {
    const identity = await this.identityTokens.verify('google', dto.idToken);
    return this.signIn({ provider: AuthProvider.google, ...identity }, dto);
  }

  async signInWithPhone(dto: AuthPhoneVerifyDto) {
    await this.otp.verify(dto.phone, OtpPurpose.signin, dto.code);
    return this.signIn(
      { provider: AuthProvider.phone, subject: dto.phone, phone: dto.phone },
      dto,
    );
  }

  private async signIn(identity: NewIdentity, device: DeviceDto) {
    const { user, restored } = await this.findOrCreateUser(identity);
    const tokens = await this.sessions.create(user, device, identity.provider);
    return { ...tokens, user: sanitizeToClass(UserEntity, user), restored };
  }

  /**
   * Accounts are matched by provider and subject only. A new sign-in method whose
   * email or phone already belongs to an account is turned away with how to get
   * in, never linked: connecting is always an explicit, signed-in action.
   */
  private async findOrCreateUser(identity: NewIdentity): Promise<SignedInUser> {
    const existing = await this.findByIdentity(identity);
    if (existing) return existing;

    await this.rejectIfContactTaken(identity);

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
      return { user, restored: false };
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
      .map((p) => PROVIDER_LABELS[p])
      .join(' or ');
    const what = byEmail ? 'email' : 'phone number';
    throw new ConflictException({
      code: 'ACCOUNT_EXISTS',
      message: `This ${what} already has an Ona account. Sign in with ${methods}, then connect ${PROVIDER_LABELS[provider]} in your account settings.`,
    });
  }

  /**
   * Signing in to an account deleted within the grace period restores it, with
   * the weddings deleted alongside it. A purged account has no sign-in methods
   * left, so it is never found here.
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
    // Before a restore, so a suspended account deleted in the grace period stays as it is.
    if (found.user.suspendedAt) throw accountSuspended();
    const { deletedAt } = found.user;
    if (!deletedAt) return { user: found.user, restored: false };

    const user = await this.db.$transaction(async (tx) => {
      // Only the weddings deleted with the account, which share its timestamp.
      await tx.wedding.updateMany({
        where: { deletedAt, ...ownedBy(found.user.id) },
        data: { deletedAt: null },
      });
      return tx.user.update({
        where: { id: found.user.id },
        data: { deletedAt: null },
      });
    });
    return { user, restored: true };
  }
}

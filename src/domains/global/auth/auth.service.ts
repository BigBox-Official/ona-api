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
import type { AuthEmailVerifyDto } from './dto/auth-email.dto';
import type { AuthGoogleDto } from './dto/auth-google.dto';
import type { DeviceDto } from './dto/device.dto';
import type { SignInPurpose } from './dto/sign-in-purpose';
import { AccountEmailsService } from '@shared/email/services/account-emails.service';
import { IdentityTokensService } from './services/identity-tokens.service';
import { NewAccountAlertsService } from '@shared/email/services/new-account-alerts.service';
import { OnboardingEmailsService } from '@shared/email/services/onboarding-emails.service';
import { OtpService } from './services/otp.service';
import { SessionsService } from './services/sessions.service';
import { pendingDeletionOf } from '@domains/global/users/utils/account-deletion';
import { Constants } from '@utils/constants/constants';

const NO_ACCOUNT_SUBJECTS: Record<AuthProviderName, string> = {
  apple: 'this Apple ID',
  google: 'this Google account',
  email: 'this email',
};

const PROVIDER_LABELS: Record<AuthProviderName, string> = {
  apple: 'Apple',
  google: 'Google',
  email: 'email',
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
  /** The email is proven well enough to link to the account that has it. */
  emailProven?: boolean;
};

@Injectable()
export class AuthService {
  constructor(
    private readonly db: DatabaseService,
    private readonly identityTokens: IdentityTokensService,
    private readonly otp: OtpService,
    private readonly sessions: SessionsService,
    private readonly accountEmails: AccountEmailsService,
    private readonly newAccounts: NewAccountAlertsService,
    private readonly onboarding: OnboardingEmailsService,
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
        emailProven: identity.emailProven,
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

  async signInWithEmail(dto: AuthEmailVerifyDto) {
    await this.otp.verify(dto.email, 'signin', dto.code);
    return this.signIn(
      {
        provider: 'email',
        subject: dto.email,
        email: dto.email,
        emailProven: true,
        name: dto.name,
      },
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
   * Accounts are matched by provider and subject. A new sign-in method whose
   * proven email belongs to an account is linked to it. One whose email isn't
   * proven well enough is turned away with how to get in.
   */
  private async findOrCreateUser(
    identity: NewIdentity,
    purpose: SignInPurpose,
  ): Promise<SignedInUser> {
    const existing = await this.findByIdentity(identity);
    if (existing) return existing;

    const linked = await this.linkByEmail(identity);
    if (linked) return linked;

    await this.rejectIfEmailTaken(identity);

    // Decided only now, after the code or token has proved they own this
    // address or identity, so it tells a stranger nothing. A plain sign-in never
    // starts an account: a mistyped address or the wrong provider would
    // otherwise quietly make an empty one.
    if (purpose === 'signin') {
      throw new NotFoundException({
        code: 'NO_ACCOUNT',
        message: `We couldn't find an ${Constants.APP_NAME} account for ${NO_ACCOUNT_SUBJECTS[identity.provider]}.`,
      });
    }

    const { provider, subject, name, email } = identity;
    try {
      const user = await this.db.user.create({
        data: {
          name,
          email,
          identities: { create: { provider, subject } },
          helperSignup: purpose === 'invite',
        },
      });
      void this.newAccounts.notify(user, provider, purpose);
      void this.onboarding.onNewAccount(user, purpose);
      return { user };
    } catch (error) {
      // Two first sign-ins at once: if it was this identity, the other one won,
      // so use its account. If it was the email, say so.
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const winner =
          (await this.findByIdentity(identity)) ??
          (await this.linkByEmail(identity));
        if (winner) return winner;
        await this.rejectIfEmailTaken(identity);
      }
      throw error;
    }
  }

  /** Adds this sign-in method to the account that has its proven email. */
  private async linkByEmail(
    identity: NewIdentity,
  ): Promise<SignedInUser | null> {
    const { provider, subject, name, email, emailProven } = identity;
    if (!email || !emailProven) return null;

    const owner = await this.db.user.findUnique({ where: { email } });
    if (!owner || owner.purgedAt) return null;
    if (owner.suspendedAt) throw accountSuspended();

    try {
      await this.db.authIdentity.create({
        data: { userId: owner.id, provider, subject },
      });
    } catch (error) {
      // The same sign-in twice at once: the other one linked it.
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        return this.findByIdentity(identity);
      }
      throw error;
    }
    this.accountEmails.methodAdded(owner.email, provider);

    if (owner.name || !name) return { user: owner };
    return {
      user: await this.db.user.update({
        where: { id: owner.id },
        data: { name },
      }),
    };
  }

  private async rejectIfEmailTaken({ provider, email }: NewIdentity) {
    if (!email) return;
    const owner = await this.db.user.findUnique({
      where: { email },
      select: { id: true },
    });
    if (!owner) return;

    // A code to the address proves who they are, and then Google can be added.
    throw new ConflictException({
      code: 'ACCOUNT_EXISTS',
      message: `This email already has an ${Constants.APP_NAME} account. Sign in with a code sent to it, then connect ${PROVIDER_LABELS[provider]} in your account settings.`,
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

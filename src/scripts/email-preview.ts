/**
 * Draws every email Ona sends with sample data, through the real services, so
 * you can look at them in a browser, and optionally sends them all to one inbox.
 *
 *   npm run email:preview                      writes build/email-preview/index.html
 *   npm run email:preview -- --send you@x.com  also sends each one there (needs RESEND_API_KEY)
 *   npm run email:preview -- --only "Bring them back" [--send you@x.com]  just that group, into build/email-preview-only
 *
 * Needs no database or Redis. Nothing goes to anyone but the address you give;
 * subjects are prefixed "[Preview 3/27]". Names and numbers are made up.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Global, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { replyNotice } from '@domains/global/notifications/services/event-notices.service';
import { CustomConfigModule } from '@shared/config/config.module';
import { CustomConfigService } from '@shared/config/config.service';
import { EmailService, type EmailMessage } from '@shared/email/email.service';
import type { NoticeEmail, WeeklyWedding } from '@shared/email/notice-email';
import { AccountEmailsService } from '@shared/email/services/account-emails.service';
import { AdminEmailsService } from '@shared/email/services/admin-emails.service';
import { GuestEmailsService } from '@shared/email/services/guest-emails.service';
import { NewAccountAlertsService } from '@shared/email/services/new-account-alerts.service';
import { NotificationEmailsService } from '@shared/email/services/notification-emails.service';
import { NudgeEmailsService } from '@shared/email/services/nudge-emails.service';
import { OnboardingEmailsService } from '@shared/email/services/onboarding-emails.service';
import { WeddingEmailsService } from '@shared/email/services/wedding-emails.service';
import { LoggerModule } from '@shared/logger/logger.module';
import { LoggerService } from '@shared/logger/logger.service';
import { Constants } from '@utils/constants/constants';

const MODULES = [CustomConfigModule, LoggerModule];

@Global()
@Module({ imports: MODULES, exports: MODULES })
class ScriptModule {}

interface Captured {
  group: string;
  name: string;
  message: EmailMessage;
}

let OUT = join(process.cwd(), 'build', 'email-preview');
const slug = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
const escapeHtml = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

async function main() {
  const args = process.argv.slice(2);
  const sendIndex = args.indexOf('--send');
  const sendTo = sendIndex >= 0 ? args[sendIndex + 1] : null;
  if (sendIndex >= 0 && !sendTo?.includes('@')) {
    console.error('Usage: npm run email:preview -- --send you@example.com');
    process.exitCode = 1;
    return;
  }

  const onlyIndex = args.indexOf('--only');
  const only = onlyIndex >= 0 ? args[onlyIndex + 1]?.toLowerCase() : null;
  if (onlyIndex >= 0 && !only) {
    console.error('Usage: npm run email:preview -- --only "Bring them back"');
    process.exitCode = 1;
    return;
  }
  // A partial run never overwrites the full preview.
  if (only) OUT = join(process.cwd(), 'build', 'email-preview-only');

  const app = await NestFactory.createApplicationContext(ScriptModule, {
    logger: ['error', 'warn'],
  });
  try {
    const config = app.get(CustomConfigService);
    const logger = app.get(LoggerService);
    if (sendTo && !config.env.email.resendApiKey) {
      console.error('Set RESEND_API_KEY in .env to send previews.');
      process.exitCode = 1;
      return;
    }

    // Everything the services "send" is caught here instead.
    const caught: Captured[] = [];
    let group = '';
    let name = '';
    const fakeDb = {
      user: {
        findMany: async () => [{ email: 'team@example.com' }],
        count: async () => 1284,
        findUnique: async () => ({
          name: 'Tolu Adeyemi',
          email: 'tolu@example.com',
          deletedAt: null,
          purgedAt: null,
          suspendedAt: null,
        }),
      },
      weddingMember: {
        findUnique: async () => ({
          role: 'contributor',
          quota: 40,
          plusOneCap: 2,
          requiresApproval: true,
          allowedInvitationIds: ['t'],
          displayName: 'Uncle Dele',
          invitedBy: { displayName: 'Tolu', user: { name: 'Tolu Adeyemi' } },
          wedding: {
            nameA: 'Tolu',
            nameB: 'Marco',
            invitations: [
              {
                id: 't',
                kind: 'traditional',
                name: null,
                date: new Date('2027-06-10T00:00:00Z'),
              },
            ],
          },
        }),
      },
    };
    const email = new EmailService(config, logger, fakeDb as never);
    const capture = async (message: EmailMessage) => {
      caught.push({ group, name, message });
    };
    email.send = capture;
    const memory = (incr: number) => ({
      set: async () => 'OK',
      getdel: async () => '1',
      incr: async () => incr,
      expire: async () => 1,
    });
    const jobs = { register: () => undefined, add: async () => undefined };

    const account = new AccountEmailsService(email, config, logger);
    const guest = new GuestEmailsService(email, config);
    const wedding = new WeddingEmailsService(email, config);
    const admin = new AdminEmailsService(email, config, logger);
    const notices = new NotificationEmailsService(config);
    const onboarding = new OnboardingEmailsService(
      email,
      fakeDb as never,
      jobs as never,
      config,
      logger,
      memory(1) as never,
    );
    const alerts = (incr: number) =>
      new NewAccountAlertsService(
        email,
        fakeDb as never,
        memory(incr) as never,
        logger,
      );
    const later = () => new Promise((resolve) => setTimeout(resolve, 50));
    const step = async (g: string, n: string, run: () => unknown) => {
      group = g;
      name = n;
      await run();
      await later();
    };

    // Account
    await step('Account', 'Sign-in code', () =>
      account.sendCode('tolu@example.com', '482913', 'signin'),
    );
    await step('Account', 'Sign-up code', () =>
      account.sendCode('tolu@example.com', '482913', 'signup'),
    );
    await step('Account', 'Change-email code', () =>
      account.sendCode('tolu@example.com', '482913', 'change-email'),
    );
    await step('Account', 'Sign-in method added', () =>
      account.methodAdded('tolu@example.com', 'google'),
    );
    await step('Account', 'Sign-in email changed', () =>
      account.emailChanged('tolu@yahoo.com', 'tolu@example.com'),
    );
    await step('Account', 'Welcome', () =>
      onboarding.onNewAccount(
        { id: 'u1', name: 'Tolu Adeyemi', email: 'tolu@example.com' },
        'signup',
      ),
    );
    await step('Account', 'Welcome, helper', () =>
      onboarding.onJoined('u1', 'm1'),
    );
    await step('Account', 'Founder note', () =>
      onboarding.sendFounderNote('u1'),
    );

    // Guest
    const reply = {
      to: 'amara@example.com',
      guestName: 'Amara Okafor',
      nameA: 'Tolu',
      nameB: 'Marco',
      eventLabel: 'White wedding',
      eventDate: '2027-06-12',
      replyBy: '2027-05-01',
      editUrl: 'https://my-ona.link/r/example-token',
      reply: {
        attending: true,
        people: ['Amara Okafor', 'Chidi Okafor', 'Ada Okafor (child)'],
        diet: 'Chidi: vegetarian',
        song: 'Ye · Burna Boy',
        note: 'Cannot wait to celebrate with you both.',
      },
    };
    await step('Guest', 'Change your reply (Woven, Clay)', () =>
      guest.sendEditLink({ ...reply, theme: 'woven', palette: 'clay' }),
    );
    await step('Guest', 'Change your reply (Indigo, Forest)', () =>
      guest.sendEditLink({ ...reply, theme: 'indigo', palette: 'forest' }),
    );
    await step('Guest', 'Change your reply (declined)', () =>
      guest.sendEditLink({
        ...reply,
        theme: 'woven',
        palette: 'clay',
        reply: {
          attending: false,
          people: ['Amara Okafor'],
          diet: null,
          song: null,
          note: 'So sorry to miss it.',
        },
      }),
    );

    // Wedding
    await step('Wedding', 'Keepsake ready', () =>
      wedding.keepsakeReady({
        to: 'tolu@example.com',
        nameA: 'Tolu',
        nameB: 'Marco',
        theme: 'woven',
        palette: 'clay',
        design: 'signature',
        pages: 24,
        pdf: Buffer.alloc(2_400_000),
        fileName: 'tolu-marco-guest-book.pdf',
        year: 2027,
        hours: 24,
        purgeDate: '2027-12-12',
      }),
    );
    await step('Wedding', 'Guest list on deletion day', () =>
      wedding.guestListCopy({
        to: 'tolu@example.com',
        nameA: 'Tolu',
        nameB: 'Marco',
        count: 139,
        attachment: {
          filename: 'tolu-marco-guests.csv',
          content: 'Name,Phone\nAmara Okafor,+2348000000000\n',
          contentType: 'text/csv',
        },
      }),
    );
    for (const days of [30, 7]) {
      await step('Wedding', `Guest details deadline (${days} days)`, () => {
        const message = wedding.retentionReminder({
          nameA: 'Tolu',
          nameB: 'Marco',
          days,
          deleteOn: '2027-12-12',
        });
        return capture({ to: 'tolu@example.com', ...message });
      });
    }

    // Notifications
    const couple = 'Tolu & Marco';
    const notice = (n: string, input: NoticeEmail, path = '/parties') =>
      step('Notifications', n, async () => {
        await capture({
          to: 'tolu@example.com',
          ...notices.notice(input, path),
        });
      });
    const base = {
      couple,
      party: 'Amara Okafor',
      event: 'White wedding',
      date: new Date('2027-06-12T00:00:00Z'),
      note: null,
    };
    await notice(
      'New reply, coming',
      replyNotice({
        ...base,
        data: {
          weddingId: 'w',
          partyId: 'p',
          invitationId: 'i',
          response: 'attending',
          attending: 3,
          changed: false,
        },
        people: [
          { name: 'Amara Okafor', diet: [], dietNote: null },
          { name: 'Chidi Okafor', diet: ['vegetarian'], dietNote: null },
          { name: 'Ada Okafor', diet: [], dietNote: null },
        ],
        song: { title: 'Ye', artist: 'Burna Boy' },
      }),
    );
    await notice(
      'New reply, can’t come',
      replyNotice({
        ...base,
        party: 'Kemi Bello',
        data: {
          weddingId: 'w',
          partyId: 'p',
          invitationId: 'i',
          response: 'declined',
          attending: 0,
          changed: false,
        },
        people: [],
        song: null,
        note: 'So sorry to miss it. All my love from Toronto.',
      }),
    );
    await notice('Waiting for your OK', {
      subject: 'Uncle Sola is waiting for your OK',
      eyebrow: couple,
      headline: 'Uncle Sola is waiting for your OK',
      rows: [
        { label: 'Status', value: 'Needs approval', badge: 'approval' },
        { label: 'Added by', value: 'Mrs Bisi Adeyemi' },
      ],
      cta: { text: 'Review', path: '/approvals' },
      reason: 'approvals',
    });
    await notice('Daily digest', {
      subject: 'Today’s replies',
      eyebrow: 'Daily digest',
      headline: 'Today’s replies',
      rows: [
        { label: couple, value: '3 coming, 1 can’t come' },
        { label: 'Ada & Ben', value: '2 coming' },
      ],
      cta: { text: 'Open Ona' },
      reason: 'digest',
    });
    await notice('A helper added guests', {
      subject: 'Mrs Bisi Adeyemi added 4 guests',
      eyebrow: couple,
      headline: 'Mrs Bisi Adeyemi added 4 guests',
      cta: { text: 'See their guests' },
      reason: 'helpers',
    });
    await notice('A helper joined', {
      subject: 'Uncle Dele joined as uc•••@gmail.com',
      eyebrow: couple,
      headline: 'Uncle Dele joined as uc•••@gmail.com',
      paragraph:
        'Not them? See the full address in Hosts & helpers, then remove this account and send a new invite.',
      cta: { text: 'See hosts & helpers', path: '/members' },
      reason: 'host',
    });
    await notice('Your guest was approved', {
      subject: 'Tolu & Marco approved Uncle Sola',
      eyebrow: couple,
      headline:
        'Tolu & Marco approved Uncle Sola. Their link is ready to send.',
      cta: { text: 'Send their link', path: '/my-guests' },
      reason: 'helping',
    });
    await notice('Milestone', {
      subject: 'Half your guests have replied to the White wedding',
      eyebrow: couple,
      headline: 'Half your guests have replied to the White wedding',
      paragraph: '70 of 139 parties have replied.',
      meter: { attending: 62, declined: 8, awaiting: 69 },
      cta: { text: 'See who’s coming', path: '/parties?status=attending' },
      reason: 'milestones',
    });
    await notice('Reply-by reminder', {
      subject: '3 days to the reply-by date for the White wedding',
      eyebrow: couple,
      headline:
        '3 days to the reply-by date for the White wedding. 42 parties haven’t replied.',
      paragraph:
        'A personal nudge from you works better than anything we could send. Start with the 18 who opened the invitation but didn’t reply.',
      cta: { text: 'See who hasn’t replied' },
      reason: 'reminders',
    });
    await notice('Guest book ready', {
      subject: 'Your guest book is ready to make',
      eyebrow: couple,
      headline: 'Your guest book is ready to make',
      paragraph:
        'Keep who came, their notes and the songs they asked for in a designed book.',
      cta: { text: 'Make the keepsake', path: '/keepsake' },
      reason: 'keepsake',
    });
    const week: WeeklyWedding[] = [
      {
        names: couple,
        role: 'You’re the owner',
        badges: [
          { kind: 'attending', text: '24 coming' },
          { kind: 'declined', text: '6 can’t make it' },
          { kind: 'approval', text: '3 waiting for your OK' },
        ],
        replied: 70,
        invited: 139,
        meter: { attending: 62, declined: 8, awaiting: 69 },
        due: 'Replies for the White wedding are due in 12 days (Sat, 1 May 2027). 18 parties opened it but haven’t replied.',
        path: '/weddings/1',
      },
      {
        names: 'Adaeze & Femi',
        role: 'You’re helping · your guests only',
        badges: [{ kind: 'attending', text: '4 coming' }],
        replied: 9,
        invited: 15,
        meter: { attending: 9, awaiting: 6 },
        due: '',
        path: '/weddings/2',
      },
    ];
    await step('Notifications', 'Weekly summary', async () => {
      await capture({
        to: 'tolu@example.com',
        ...notices.weekly({
          weddings: week,
          replies: 34,
          from: new Date('2027-06-07T09:00:00Z'),
          to: new Date('2027-06-14T09:00:00Z'),
        }),
      });
    });

    // New in 24d
    await step('Account', 'Account deleted (owner and helper)', () =>
      account.accountDeleted('tolu@example.com', {
        purgeOn: new Date('2027-01-12T00:00:00Z'),
        transfers: true,
        offline: true,
        helping: true,
      }),
    );
    await step('Account', 'Account deleted (helper only)', () =>
      account.accountDeleted('tolu@example.com', {
        purgeOn: new Date('2027-01-12T00:00:00Z'),
        transfers: false,
        offline: false,
        helping: true,
      }),
    );
    await step('Wedding', 'Congratulations', async () => {
      await capture({
        to: 'tolu@example.com',
        ...wedding.congratulations({
          nameA: 'Tolu',
          nameB: 'Marco',
          theme: 'woven',
          palette: 'clay',
          lastEvent: '2027-06-12',
          came: 153,
          notes: 43,
          songs: 12,
          quote: {
            text: 'Watching you two dance was the best part of my year. Ẹ ku oriire, and here’s to forever.',
            from: 'Amara',
          },
          purgeDate: '2027-12-12',
        }),
      });
    });
    await step('Wedding', 'Keepsake receipt', () =>
      wedding.receipt({
        to: 'tolu@example.com',
        design: 'signature',
        nameA: 'Tolu',
        nameB: 'Marco',
        amount: 1200000,
        currency: 'NGN',
        provider: 'paystack',
        reference: 'ona_7QF2M9X4KD',
        paidAt: new Date('2027-06-14T09:42:00Z'),
        paidBy: 'Tolu Adeyemi',
      }),
    );
    await step('Other', 'Contact form: we got your message', () =>
      admin.contactReceived({
        topic: 'payment',
        name: 'Tolu Adeyemi',
        email: 'tolu@example.com',
        weddingLink: 'https://my-ona.link/i/tolu-marco/trad',
        body: 'I paid for Signature but the button still says Unlock.',
      }),
    );

    // Team
    await step('Team', 'New account', () =>
      alerts(2).notify(
        { name: 'Tolu Adeyemi', email: 'tolu@example.com' } as never,
        'google',
        'signup',
      ),
    );
    await step('Team', 'Many new accounts', () =>
      alerts(Constants.NEW_ACCOUNT_ALERTS_PER_HOUR + 1).notify(
        { name: 'Tolu Adeyemi', email: 'tolu@example.com' } as never,
        'email',
        'signup',
      ),
    );
    await step('Team', 'Contact message', () =>
      admin.contactMessage({
        topic: 'payment',
        name: 'Tolu Adeyemi',
        email: 'tolu@example.com',
        weddingLink: 'https://my-ona.link/i/tolu-marco/trad',
        body: 'I paid for Signature but it still shows as locked.',
      }),
    );
    await step('Team', 'Recovery code used', () =>
      admin.recoveryCodeUsed('admin@example.com', 7),
    );

    // Bring them back (made-up person and wedding; nothing is read or kept)
    const soon = (days: number) =>
      new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
    const nudgeDb = {
      party: { count: async () => 12 },
      wedding: {
        findUniqueOrThrow: async () => ({
          id: 'w1',
          nameA: 'Tolu',
          nameB: 'Marco',
          timezone: 'Africa/Lagos',
          invitations: [
            {
              kind: 'traditional',
              name: null,
              date: new Date(`${soon(200)}T00:00:00Z`),
              noDateYet: false,
              musicTrackId: null,
              draft: {
                where: { shown: true, venue: 'Eko Hotel, Lagos' },
                day: { items: [] },
                rsvp: {},
              },
            },
          ],
          members: [],
        }),
      },
    };
    const nudges = new NudgeEmailsService(email, nudgeDb as never, config);
    const person = {
      id: 'u1',
      name: 'Tolu Adeyemi',
      email: 'tolu@example.com',
    };
    const nudgeCouple = { id: 'w1', nameA: 'Tolu', nameB: 'Marco' };
    const nudge = (
      stage: 'a' | 'b' | 'c' | 'd',
      stepId: string,
      extra: Record<string, unknown> = {},
    ) =>
      nudges.send({
        user: person,
        stage,
        step: stepId,
        wedding: stage === 'a' ? null : nudgeCouple,
        usesApp: false,
        firstEventDate: soon(200),
        replyByDate: null,
        ...extra,
      } as never);
    const G = 'Bring them back';
    await step(G, 'A, day 3', () => nudge('a', 'a1'));
    await step(G, 'A, day 10', () => nudge('a', 'a2'));
    await step(G, 'B, day 3', () => nudge('b', 'b1'));
    await step(G, 'B, day 30', () => nudge('b', 'b30'));
    await step(G, 'B, day 60', () => nudge('b', 'b60'));
    await step(G, 'B, 12 weeks before', () =>
      nudge('b', 'b2', { firstEventDate: soon(84) }),
    );
    await step(G, 'C, day 3 (phone app)', () =>
      nudge('c', 'c1', { usesApp: true }),
    );
    await step(G, 'C, day 3 (no app)', () => nudge('c', 'c1'));
    await step(G, 'C, day 10', () => nudge('c', 'c2'));
    await step(G, 'D, day 5', () => nudge('d', 'd1'));
    await step(G, 'D, reply-by', () =>
      nudge('d', 'd2', { replyByDate: soon(24) }),
    );
    await step(G, 'Last email (A)', () => nudge('a', 'ask'));
    await step(G, 'Last email (B)', () => nudge('b', 'ask'));
    await step(G, 'Last email (C)', () => nudge('c', 'ask'));
    await step(G, 'Last email (D)', () => nudge('d', 'ask'));

    // Files and index
    mkdirSync(OUT, { recursive: true });
    const picked = only
      ? caught.filter((item) => item.group.toLowerCase() === only)
      : caught;
    if (!picked.length) {
      console.error(`No emails in a group called "${only}".`);
      process.exitCode = 1;
      return;
    }
    const items = picked.map((item, index) => {
      const file = `${String(index + 1).padStart(2, '0')}-${slug(item.name)}.html`;
      writeFileSync(
        join(OUT, file),
        item.message.html ??
          `<pre style="font:14px/1.5 monospace;padding:24px">${escapeHtml(item.message.text)}</pre>`,
      );
      writeFileSync(
        join(OUT, file.replace('.html', '.txt')),
        item.message.text,
      );
      return { ...item, file };
    });
    const rows = items
      .map((item, index) => {
        const from = item.message.from ?? config.env.email.from;
        const replyTo = item.message.replyTo
          ? ` · <b>Reply-To:</b> ${escapeHtml(item.message.replyTo)}`
          : '';
        const attached = item.message.attachments?.length
          ? ` · <b>Attached:</b> ${item.message.attachments.map((a) => escapeHtml(a.filename)).join(', ')}`
          : '';
        return `
<section id="e${index}">
  <h2>${escapeHtml(item.name)} <small>${escapeHtml(item.group)}</small></h2>
  <p><b>Subject:</b> ${escapeHtml(item.message.subject)}<br>
  <b>From:</b> ${escapeHtml(from)}${replyTo}${attached}<br>
  <a href="${item.file.replace('.html', '.txt')}">plain-text part</a> · <a href="${item.file}">open alone</a></p>
  <iframe src="${item.file}" loading="lazy"></iframe>
</section>`;
      })
      .join('\n');
    const nav = items
      .map(
        (item, index) =>
          `<a href="#e${index}">${escapeHtml(item.group)}: ${escapeHtml(item.name)}</a>`,
      )
      .join('');
    writeFileSync(
      join(OUT, 'index.html'),
      `<!doctype html><meta charset="utf-8"><title>Ona emails</title>
<style>
body{margin:0;font:15px/1.5 system-ui;background:#eee;color:#222}
header{position:sticky;top:0;background:#222;color:#fff;padding:10px 20px;display:flex;gap:12px;align-items:center;z-index:2}
button{font:inherit;padding:4px 12px;cursor:pointer}
nav{padding:12px 20px;columns:3}nav a{display:block;color:#245}
section{margin:24px auto;width:fit-content;max-width:100%}
h2{margin:0}h2 small{font-weight:400;color:#777;font-size:13px}
iframe{width:var(--w,640px);height:820px;border:1px solid #bbb;background:#fff}
</style>
<header><b>Ona emails (${items.length})</b>
<button onclick="document.body.style.setProperty('--w','640px')">Desktop</button>
<button onclick="document.body.style.setProperty('--w','375px')">Phone</button>
<span>For dark mode, use your browser's devtools (Rendering, prefers-color-scheme).</span></header>
<nav>${nav}</nav>
${rows}`,
    );
    console.log(`Wrote ${items.length} emails to ${join(OUT, 'index.html')}`);

    if (sendTo) {
      const real = new EmailService(config, logger, fakeDb as never);
      for (const [index, item] of items.entries()) {
        await real.send({
          ...item.message,
          to: sendTo,
          subject: `[Preview ${index + 1}/${items.length}] ${item.message.subject}`,
        });
        console.log(`Sent ${index + 1}/${items.length}: ${item.name}`);
        // Resend allows two requests a second.
        await new Promise((resolve) => setTimeout(resolve, 600));
      }
    }
  } finally {
    await app.close();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});

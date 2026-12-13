import { renderEmail } from '@shared/email/render-email';
import { emailLook } from '@shared/email/utils/look-colours';
import { maskEmail, romanYear } from '@shared/email/utils/email-format';

const page = { title: 'A subject', preheader: 'A preview line' };

describe('email formats', () => {
  it('masks an address and writes a year in Roman numerals', () => {
    expect(maskEmail('tolu@yahoo.com')).toBe('tol••••@yahoo.com');
    expect(romanYear(2027)).toBe('MMXXVII');
  });
});

describe('email templates', () => {
  const signIn = {
    ...page,
    appName: 'Ona',
    lede: 'Use this code to sign in to Ona.',
    code: '123456',
    minutes: 10,
  };

  it('fills the sign-in code email', () => {
    const html = renderEmail('sign-in-code', signIn);

    expect(html).toContain('123456');
    expect(html).toContain('10 minutes');
    expect(html).toContain('Use this code to sign in to Ona.');
    expect(html).toContain('A preview line');
    expect(html).not.toContain('{{');
    // No links in the body (the only <a is none) and no images, so it lands in
    // the main inbox.
    expect(html).not.toMatch(/<a\s|<img\s/);
  });

  it('escapes values', () => {
    const html = renderEmail('sign-in-code', {
      ...signIn,
      appName: '<script>x</script>',
      lede: '<b>hi</b>',
    });

    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<b>hi</b>');
  });

  it('refuses to send with a value missing', () => {
    expect(() =>
      renderEmail('sign-in-code', { ...page, appName: 'Ona' }),
    ).toThrow();
  });

  describe('welcome', () => {
    const data = {
      ...page,
      appName: 'Ona',
      firstName: 'Ada',
      ctaLabel: 'Open Ona',
      ctaUrl: 'https://x.test',
      keepsakeUrl: 'https://x.test/keepsake',
      iosUrl: null,
      androidUrl: null,
    };

    it('greets by name, and without one still reads properly', () => {
      expect(renderEmail('welcome', data)).toContain('Welcome to Ona, Ada');
      const nameless = renderEmail('welcome', { ...data, firstName: null });
      expect(nameless).toContain('Welcome to Ona</p>');
      expect(nameless).not.toContain('{{');
    });

    it('shows the store links only once they exist', () => {
      expect(renderEmail('welcome', data)).not.toContain('Get the app');
      const html = renderEmail('welcome', {
        ...data,
        iosUrl: 'https://apps.test/ios',
        androidUrl: null,
      });
      expect(html).toContain('https://apps.test/ios');
      expect(html).not.toContain('Android');
    });
  });

  it('fills the helper welcome', () => {
    const html = renderEmail('welcome-helper', {
      ...page,
      appName: 'Ona',
      firstName: 'Funmi',
      coupleNames: 'Adaeze & Femi',
      inviterName: 'Adaeze',
      eventLabel: 'White wedding · Sat, 24 Apr 2027',
      guestLimit: 'Up to 15',
      plusOnes: 'Up to 2 each',
      approvalLine: 'Adaeze checks each guest',
      approvalNext: 'We’ll tell you when they approve someone.',
      ctaUrl: 'https://x.test/my-guests',
    });

    expect(html).toContain('You’re in, Funmi');
    expect(html).toContain('Adaeze &amp; Femi');
    expect(html).toContain('Up to 15');
    expect(html).not.toContain('{{');
  });

  it('keeps the founder note plain', () => {
    const html = renderEmail('founder-note', { firstName: 'Ada' });

    expect(html).toContain('Hi Ada,');
    expect(html).not.toMatch(/<img\s|<a\s|<table[^>]*class="card"/);
    expect(renderEmail('founder-note', { firstName: null })).toContain('Hi,');
  });

  describe('the other emails', () => {
    const rows = [{ label: 'When', value: 'Sun, 13 Dec 2026, 15:28 UTC' }];

    it('fills an account notice with or without a button', () => {
      const data = {
        ...page,
        heading: 'Google was added to your account',
        lede: 'You can now sign in with Google.',
        rows,
        ok: 'If this was you, there’s nothing to do.',
        ctaText: 'See your sign-in methods',
        ctaUrl: 'https://x.test/account',
      };
      const withButton = renderEmail('account-security', data);
      expect(withButton).toContain('Wasn’t you?');
      expect(withButton).toContain('https://x.test/account');
      const without = renderEmail('account-security', {
        ...data,
        ctaText: null,
        ctaUrl: null,
      });
      expect(without).not.toContain('https://x.test/account');
      expect(without).not.toContain('{{');
    });

    it('draws a guest email in the invitation’s colours, with no dark mode', () => {
      const html = renderEmail('edit-reply-link', {
        ...page,
        look: emailLook('indigo', 'forest'),
        nameA: 'Tolu',
        nameB: 'Marco',
        coupleNames: 'Tolu & Marco',
        eventLine: 'White wedding · Sat, 12 Jun 2027',
        lede: 'Thank you for replying, Amara.',
        rows: [{ label: 'Your reply', value: 'Joyfully accepts · party of 3' }],
        replyBy: 'Sat, 1 May 2027',
        editUrl: 'https://my-ona.link/r/abc',
      });
      expect(html).toContain('#141A33');
      expect(html).toContain('Joyfully accepts');
      expect(html).toContain('Sat, 1 May 2027');
      expect(html).toContain('https://my-ona.link/r/abc');
      expect(html).not.toContain('prefers-color-scheme: dark');
    });

    it.each([
      [
        'keepsake-ready',
        {
          nameA: 'Tolu',
          nameB: 'Marco',
          coverColor: '#5B2414',
          coverYear: 'MMXXVII',
          designLabel: 'Signature',
          fileName: 'tolu-marco-guest-book.pdf',
          fileMeta: 'Signature · 12 pages · 3.4 MB',
          hours: 24,
          purgeDate: null,
          keepsakeUrl: 'https://x.test/keepsake',
        },
        'tolu-marco-guest-book.pdf',
      ],
      [
        'retention-reminder',
        {
          coupleNames: 'Tolu & Marco',
          days: 7,
          deleteDate: 'Sun, 12 Dec 2027',
          exportUrl: 'https://x.test/export',
          keepsakeUrl: 'https://x.test/keepsake',
        },
        'deleted in 7 days',
      ],
      [
        'guest-list-copy',
        {
          coupleNames: 'Tolu & Marco',
          fileName: 'tolu-marco-guests.csv',
          fileMeta: '212 parties',
        },
        'tolu-marco-guests.csv',
      ],
      [
        'admin-alert',
        {
          barColor: '#B4532A',
          heading: 'Sign-in codes are paused',
          lede: 'The hourly cap was reached.',
          rows,
          ctaText: 'Open Ona Admin',
          ctaUrl: 'https://admin.test',
          footerNote: 'Sent to ALERT_EMAILS.',
        },
        'Sign-in codes are paused',
      ],
    ])('fills %s', (name, data, expected) => {
      const html = renderEmail(name, { ...page, ...data });
      expect(html).toContain(expected);
      expect(html).not.toContain('{{');
    });
  });
});

describe('notification emails', () => {
  const footer = {
    lead: 'You get these because your notifications are set to',
    setting: 'Every reply',
    tail: ' by email.',
    settingsUrl: 'https://app.test/settings/notifications',
  };

  it('draws a reply with a status badge, details and the setting in the footer', () => {
    const html = renderEmail('notification', {
      ...page,
      eyebrow: 'Tolu &amp; Marco',
      headline: 'Amara is coming to the White wedding',
      rows: [
        { label: 'Reply', value: 'Attending · 3', badge: 'badge-attending' },
        { label: 'Who', value: 'Amara, Chidi and Ada', badge: null },
      ],
      paragraph: null,
      meter: null,
      ctaText: 'See their reply',
      ctaUrl: 'https://app.test/parties/1',
      ...footer,
    });
    expect(html).toContain('Attending · 3');
    expect(html).toContain('Amara, Chidi and Ada');
    expect(html).toContain('Every reply');
    expect(html).toContain('Change what Ona emails you');
    expect(html).not.toContain('{{');
  });

  it('draws a meter and a paragraph, and no detail table without rows', () => {
    const html = renderEmail('notification', {
      ...page,
      eyebrow: 'Tolu',
      headline: 'Half your guests have replied',
      rows: [],
      paragraph: '70 of 139 parties have replied.',
      meter: {
        attending: 40,
        awaiting: 50,
        declined: 10,
        approval: 0,
        notsent: 0,
      },
      ctaText: 'See',
      ctaUrl: 'https://app.test',
      ...footer,
    });
    expect(html).toContain('70 of 139 parties have replied.');
    expect(html).not.toContain('{{');
  });

  it('draws the weekly summary with where each wedding stands', () => {
    const html = renderEmail('weekly', {
      ...page,
      rangeLabel: '7 Jun – 14 Jun',
      headline: '34 replies this week',
      subline: 'Across 2 weddings. Here’s where each one stands.',
      weddings: [
        {
          names: 'Tolu &amp; Marco',
          role: 'You’re the owner',
          badges: [{ partial: 'badge-attending', text: '24 coming' }],
          replied: 70,
          invited: 139,
          percent: 50,
          meter: {
            attending: 45,
            awaiting: 50,
            declined: 5,
            approval: 0,
            notsent: 0,
          },
          due: 'Replies are due in 12 days.',
          link: 'https://app.test/w/1',
        },
        {
          names: 'Adaeze',
          role: 'Helping',
          badges: [],
          replied: 9,
          invited: 15,
          percent: 60,
          meter: {
            attending: 60,
            awaiting: 40,
            declined: 0,
            approval: 0,
            notsent: 0,
          },
          due: '',
          link: 'https://app.test/w/2',
        },
      ],
      ...footer,
      setting: 'Weekly summary',
    });
    expect(html).toContain('70 of 139 parties have replied (50%)');
    expect(html).toContain('24 coming');
    expect(html).toContain('Weekly summary');
    expect(html).not.toContain('{{');
  });

  it('draws the new account, receipt, congratulations and contact emails', () => {
    for (const [name, data, expected] of [
      [
        'account-deleted',
        {
          purgeOn: 'Tue, 12 Jan 2027',
          items: [{ n: 1, title: 'Your sign-in details', body: 'Deleted.' }],
          signInUrl: 'https://app.test/sign-in',
        },
        'You have 30 days to change your mind',
      ],
      [
        'receipt',
        {
          designName: 'Signature',
          coupleNames: 'Tolu &amp; Marco',
          rows: [{ label: 'Amount', value: '₦12,000.00' }],
          ctaText: 'Make the Signature PDF',
          keepsakeUrl: 'https://app.test/keepsake',
        },
        '₦12,000.00',
      ],
      [
        'wedding-complete',
        {
          strips: ['#B4532A', '#1F1B16'],
          eyebrow: 'Married',
          coupleNames: 'Tolu & Marco',
          came: 153,
          notes: 43,
          songs: 12,
          quote: { text: 'Lovely day.', from: 'Amara' },
          listBody: 'Save a copy.',
          thanksBody: 'They see it.',
          keepsakeUrl: 'https://app.test/keepsake',
          exportUrl: 'https://app.test/export',
        },
        'Lovely day.',
      ],
      [
        'contact-received',
        {
          firstName: 'Tolu',
          rows: [{ label: 'Topic', value: 'Privacy' }],
          footerLine: 'You wrote to us.',
        },
        'We got your message, Tolu',
      ],
    ] as const) {
      const html = renderEmail(name, { ...page, ...data });
      expect(html).toContain(expected);
      expect(html).not.toContain('{{');
    }
  });
});

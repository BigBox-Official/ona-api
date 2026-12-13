import { CustomConfigService } from '../src/shared/config/config.service';
import { EmailService } from '../src/shared/email/email.service';
import {
  clearDatabase,
  createTestApp,
  type TestContext,
} from './support/test-app';

type Body = Record<string, any>;

const FORM = {
  topic: 'payment',
  name: 'Amara Okafor',
  email: 'amara@example.com',
  weddingLink: 'https://onarsvp.com/i/tolu-marco/trad',
  message: 'I paid for Signature but it still says locked.',
  recaptchaToken: 'token-from-the-browser',
};

describe('Contact form (e2e)', () => {
  let ctx: TestContext;

  beforeEach(async () => {
    ctx = await createTestApp();
    await clearDatabase(ctx.db, ctx.redis);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    await ctx.app.close();
  });

  const send = (body: Body = {}) =>
    ctx
      .http()
      .post('/api/v1/public/contact')
      .send({ ...FORM, ...body });

  /** Turns the captcha check on, answering with what Google would. */
  function captcha(answer: Body | Error) {
    const config = ctx.app.get(CustomConfigService);
    const contact = config.env.contact;
    vi.spyOn(config.env, 'contact', 'get').mockReturnValue({
      ...contact,
      recaptchaSecret: 'secret',
      recaptchaHostname: 'localhost',
    });
    const fetched = vi.fn(async () => {
      if (answer instanceof Error) throw answer;
      return new Response(JSON.stringify(answer), { status: 200 });
    });
    vi.stubGlobal('fetch', fetched);
    return fetched;
  }

  it('stores the message and emails the team with the sender as Reply-To', async () => {
    const email = vi.spyOn(ctx.app.get(EmailService), 'send');
    await send().expect(204);

    const row = await ctx.db.contactMessage.findFirstOrThrow();
    expect(row).toMatchObject({
      topic: 'payment',
      name: 'Amara Okafor',
      email: 'amara@example.com',
      weddingLink: 'https://onarsvp.com/i/tolu-marco/trad',
      status: 'new',
      recaptchaScore: null,
      emailedAt: expect.any(Date),
    });
    expect(email).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'hello@onarsvp.com',
        replyTo: 'amara@example.com',
        text: expect.stringContaining('still says locked'),
      }),
    );
  });

  it('tells the sender it arrived, with replies going to the team', async () => {
    const email = vi.spyOn(ctx.app.get(EmailService), 'send');
    await send().expect(204);
    expect(email).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'amara@example.com',
        replyTo: 'hello@onarsvp.com',
        subject: 'We got your message',
        html: expect.stringContaining('still says locked'),
      }),
    );
  });

  it('sends privacy messages to the privacy address', async () => {
    const email = vi.spyOn(ctx.app.get(EmailService), 'send');
    await send({ topic: 'privacy' }).expect(204);
    expect(email).toHaveBeenCalledWith(
      expect.objectContaining({ to: 'privacy@onarsvp.com' }),
    );
  });

  it('keeps the message even when the email can’t be sent', async () => {
    vi.spyOn(ctx.app.get(EmailService), 'send').mockRejectedValueOnce(
      new Error('provider down'),
    );
    await send().expect(204);
    expect(await ctx.db.contactMessage.findFirstOrThrow()).toMatchObject({
      emailedAt: null,
    });
  });

  it('drops a filled honeypot without telling the sender', async () => {
    const email = vi.spyOn(ctx.app.get(EmailService), 'send');
    await send({ website: 'https://spam.example' }).expect(204);
    expect(await ctx.db.contactMessage.count()).toBe(0);
    expect(email).not.toHaveBeenCalled();
  });

  it('says what to fix, per field', async () => {
    const cases: Array<[Body, string, string]> = [
      [{ email: 'nope' }, 'email', 'Add an email we can reply to.'],
      [
        { message: 'short' },
        'message',
        'Tell us a little more: at least 10 characters.',
      ],
      [{ name: '' }, 'name', 'Tell us your name.'],
      [{ topic: 'sales' }, 'topic', 'Choose what your message is about.'],
    ];
    for (const [body, field, message] of cases) {
      const res = await send(body).expect(422);
      expect(res.body).toMatchObject({ field, message });
    }
    expect(await ctx.db.contactMessage.count()).toBe(0);
  });

  describe('reCAPTCHA', () => {
    const good = {
      success: true,
      score: 0.9,
      action: 'contact',
      hostname: 'localhost',
    };

    it('accepts a good token and keeps the score', async () => {
      const fetched = captcha(good);
      await send().expect(204);
      expect(fetched).toHaveBeenCalledTimes(1);
      expect(
        (await ctx.db.contactMessage.findFirstOrThrow()).recaptchaScore,
      ).toBe(0.9);
    });

    it.each([
      ['a low score', { ...good, score: 0.2 }],
      ['another action', { ...good, action: 'login' }],
      ['another site', { ...good, hostname: 'evil.example' }],
      ['a failed token', { success: false }],
    ])('refuses %s and stores nothing', async (_name, answer) => {
      captcha(answer);
      const res = await send().expect(422);
      expect(res.body.code).toBe('RECAPTCHA_FAILED');
      expect(res.body.message).toContain('hello@onarsvp.com');
      expect(await ctx.db.contactMessage.count()).toBe(0);
    });

    it('fails closed when Google can’t be reached', async () => {
      captcha(new Error('network down'));
      const res = await send().expect(503);
      expect(res.body.code).toBe('RECAPTCHA_UNAVAILABLE');
      expect(await ctx.db.contactMessage.count()).toBe(0);
    });
  });

  describe('limits', () => {
    it('allows 5 an hour per sender email', async () => {
      for (let i = 0; i < 5; i++) {
        await send({ email: 'same@example.com' }).expect(204);
      }
      const res = await send({ email: 'same@example.com' }).expect(429);
      expect(res.body).toMatchObject({
        code: 'TOO_MANY_REQUESTS',
        retryAfter: expect.any(Number),
      });
      expect(res.headers['retry-after']).toBeDefined();
      expect(await ctx.db.contactMessage.count()).toBe(5);
      // A different sender from the same address is limited by the address.
      await send({ email: 'other@example.com' }).expect(429);
    });

    it('has a platform-wide cap that sends nothing past it', async () => {
      const config = ctx.app.get(CustomConfigService);
      const contact = config.env.contact;
      vi.spyOn(config.env, 'contact', 'get').mockReturnValue({
        ...contact,
        maxPerHour: 2,
      });
      await send({ email: 'a@example.com' }).expect(204);
      await send({ email: 'b@example.com' }).expect(204);
      await send({ email: 'c@example.com' }).expect(429);
      expect(await ctx.db.contactMessage.count()).toBe(2);
    });
  });

  it('is open (no sign-in) and in the apps’ API document', async () => {
    const doc = await ctx.http().get('/api-docs/swagger/api-json').expect(200);
    const op = doc.body.paths['/api/v1/public/contact']?.post;
    expect(op).toBeDefined();
    expect(op.security).toEqual([]);
  });
});

import { renderEmail } from '@shared/email/render-email';

describe('email templates', () => {
  const data = { appName: 'Ona', code: '123456', minutes: 10 };

  it('fills the sign-in code email', () => {
    const html = renderEmail('sign-in-code', data);

    expect(html).toContain('123456');
    expect(html).toContain('10 minutes');
    expect(html).not.toContain('{{');
    // No links or images, so it lands in the main inbox.
    expect(html).not.toMatch(/<a\s|<img\s/);
  });

  it('escapes values', () => {
    const html = renderEmail('sign-in-code', {
      ...data,
      appName: '<script>x</script>',
    });

    expect(html).not.toContain('<script>');
  });

  it('refuses to send with a value missing', () => {
    expect(() => renderEmail('sign-in-code', { appName: 'Ona' })).toThrow();
  });
});

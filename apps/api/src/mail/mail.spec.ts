import { escapeHtml, inviteEmail, newContactEmail, otpEmail } from './templates.js';

describe('mail templates', () => {
  it('renders the OTP in both languages with RTL for Arabic', () => {
    const en = otpEmail('en', '123456', 10);
    const ar = otpEmail('ar', '123456', 10);
    expect(en.subject).toContain('123456');
    expect(en.text).toContain('10 minutes');
    expect(ar.html).toContain('dir="rtl"');
    expect(ar.html).toContain('123456');
  });

  it('escapes user-controlled values', () => {
    const m = newContactEmail('en', {
      contactName: '<script>alert(1)</script>',
      detail: 'CEO & "Founder"',
      contactUrl: 'https://app.test/dashboard/contacts/x',
      merged: false,
    });
    expect(m.html).not.toContain('<script>');
    expect(m.html).toContain('&lt;script&gt;');
    expect(m.html).toContain('CEO &amp; &quot;Founder&quot;');
    expect(escapeHtml(`a'b`)).toBe('a&#39;b');
  });

  it('includes the invite link and org name', () => {
    const m = inviteEmail('ar', {
      orgName: 'Acme',
      inviterName: 'Mustafa',
      inviteUrl: 'https://app.test/invite/tok',
      expiresAt: new Date('2026-12-15'),
    });
    expect(m.subject).toContain('Acme');
    expect(m.html).toContain('https://app.test/invite/tok');
  });
});

describe('MailService (Resend)', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.resetModules();
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.RESEND_API_KEY;
  });

  async function load(key?: string) {
    if (key) process.env.RESEND_API_KEY = key;
    else delete process.env.RESEND_API_KEY;
    const { MailService } = await import('./mail.module.js');
    return new MailService();
  }

  const mail = { to: 'a@b.test', tag: 'otp', subject: 'S', html: '<p>h</p>', text: 't' };

  it('does not call Resend without an API key (dev)', async () => {
    const svc = await load();
    expect(svc.enabled).toBe(false);
    await expect(svc.send(mail)).resolves.toEqual({ id: null });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('posts to the Resend API with auth, tags and idempotency key', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ id: 'em_1' }), { status: 200 }));
    const svc = await load('re_test_key');
    await expect(svc.send({ ...mail, idempotencyKey: 'otp-1' })).resolves.toEqual({ id: 'em_1' });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.resend.com/emails');
    expect(init.headers.Authorization).toBe('Bearer re_test_key');
    expect(init.headers['Idempotency-Key']).toBe('otp-1');
    const body = JSON.parse(init.body);
    expect(body.to).toEqual(['a@b.test']);
    expect(body.tags).toEqual([{ name: 'type', value: 'otp' }]);
  });

  it('throws a 503 when Resend rejects the email', async () => {
    fetchMock.mockResolvedValue(new Response('{"message":"domain not verified"}', { status: 403 }));
    const svc = await load('re_test_key');
    await expect(svc.send(mail)).rejects.toMatchObject({ status: 503 });
  });

  it('never throws from background sends', async () => {
    fetchMock.mockRejectedValue(new Error('network down'));
    const svc = await load('re_test_key');
    expect(() => svc.sendInBackground(mail)).not.toThrow();
    await new Promise((r) => setTimeout(r, 0));
  });
});

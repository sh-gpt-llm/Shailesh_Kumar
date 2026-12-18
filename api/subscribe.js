// Vercel Function: adds a Radar subscriber to Buttondown without leaving the site.
// Needs the BUTTONDOWN_API_KEY environment variable (Buttondown → Settings → API).
// Buttondown sends the subscriber one confirmation email (double opt-in).

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: 'method_not_allowed' });
  }

  const key = process.env.BUTTONDOWN_API_KEY;
  if (!key) return res.status(503).json({ ok: false, error: 'not_configured' });

  const body = typeof req.body === 'string' ? safeJson(req.body) : req.body || {};
  const email = String(body.email || '').trim().toLowerCase();
  // Honeypot: real visitors never see or fill this field.
  if (body.company) return res.status(200).json({ ok: true });
  if (!EMAIL_RE.test(email) || email.length > 254) {
    return res.status(400).json({ ok: false, error: 'invalid_email' });
  }

  const forwardedFor = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  const upstream = await fetch('https://api.buttondown.com/v1/subscribers', {
    method: 'POST',
    headers: {
      Authorization: `Token ${key}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      email_address: email,
      tags: ['radar'],
      referrer_url: req.headers.referer || 'https://vantessence.com/radar/',
      ...(forwardedFor ? { ip_address: forwardedFor } : {}),
    }),
  }).catch(() => null);

  if (!upstream) return res.status(502).json({ ok: false, error: 'upstream_unreachable' });
  if (upstream.ok) return res.status(200).json({ ok: true });

  const detail = await upstream.json().catch(() => ({}));
  const code = detail.code || '';
  if (code === 'email_already_exists' || code === 'subscriber_already_exists') {
    return res.status(200).json({ ok: true, existing: true });
  }
  if (['email_invalid', 'email_empty', 'email_blocked', 'subscriber_blocked', 'ip_address_spammy'].includes(code)) {
    return res.status(400).json({ ok: false, error: 'invalid_email' });
  }
  console.error('Buttondown subscribe failed', upstream.status, code);
  return res.status(502).json({ ok: false, error: 'upstream_error' });
}

function safeJson(s) {
  try { return JSON.parse(s); } catch { return {}; }
}

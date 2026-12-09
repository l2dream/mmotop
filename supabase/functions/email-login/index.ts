// GET  /functions/v1/email-login              → an ALTCHA challenge (JSON)
// POST /functions/v1/email-login  { email, redirect, lang?, altcha?, captcha? }
//
// The sign-in letter (a link and a code), sent only for a visitor who passed
// a check — the same two as the vote's:
//
// - ALTCHA, a small proof of work the browser solves by itself, served from
//   here, so it works wherever the site does (Cloudflare's Turnstile is
//   throttled in Russia and does not load in some sanctioned regions);
// - Turnstile on top, only when the request looks like a bot's: several
//   letters from one address or one network within the hour, or an address
//   of a data centre or VPN (dc_ranges). Answered { error: 'need_captcha' }
//   until it comes with one.
//
// From 19 November 2026 a bot typed strangers' addresses into the form,
// twenty or thirty a day. Supabase's own captcha (Auth → Attack Protection,
// Turnstile) stays on: it shuts the public way to /auth/v1/otp, which anyone
// holding the site's public key could call around this function. The letter
// is asked for here with the service role, which that captcha does not
// apply to.
//
// The letter itself is written here, in the language of the page the
// visitor signs in from (messages.json, 27 languages; 9 December 2026), and
// sent through Resend: Supabase's own template was one English text for
// every language. Supabase only makes the link and the code (generateLink,
// which also creates the account of a new address) and sends nothing.
//
// Secrets: TURNSTILE_SECRET, VOTE_SALT (the ALTCHA keys are derived from
// it). SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY come from the platform.
import { createClient } from 'npm:@supabase/supabase-js@2.45.4'
import { corsHeaders, json } from '../_shared/cors.ts'
import { createChallenge, randomInt, verifySolution } from 'npm:altcha-lib@2.8.0'
import { deriveKey } from 'npm:altcha-lib@2.8.0/algorithms/pbkdf2'
import MESSAGES from './messages.json' with { type: 'json' }

type Words = { subject: string, text: string, button: string, htmlHow: string }

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/**
 * The letter in the site's colours (9 December 2026, the owner): the code
 * large on its own line, a button instead of the long link, the wordmark on
 * top. Built from the same text as the plain version, which stays for mail
 * programs that show no styling: code line, how to use it, how long it
 * works, "not you?", the signature.
 */
function letterHtml(w: Words, code: string, link: string, rtl: boolean) {
  const [codeLine = '', how = '', valid = '', ignore = '', sign = ''] = w.text.split('\n\n')
  const label = codeLine.split('{code}')[0]!.trim().replace(/[:：\s]+$/, '')
  // "…or press the button below…": the HTML has a button, not the link the plain text shows.
  const howText = w.htmlHow || how.split('\n')[0]!.trim().replace(/[:：․]+$/, '')
  const [team = '', contact = ''] = sign.replace(/^—\n/, '').split('\n')
  const contactHtml = esc(contact)
    .replace('https://mmotop.com', '<a href="https://mmotop.com" style="color:#c9a6ff;text-decoration:none">mmotop.com</a>')
    .replace('support@mmotop.com', '<a href="mailto:support@mmotop.com" style="color:#c9a6ff;text-decoration:none">support@mmotop.com</a>')
  const font = "font-family:Inter,'Segoe UI',Roboto,Arial,sans-serif"
  return `<!doctype html><html dir="${rtl ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark light"><meta name="supported-color-schemes" content="dark light"></head>
<body style="margin:0;padding:0;background:#0d0f1c">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#0d0f1c" style="background:#0d0f1c"><tr><td align="center" style="padding:32px 14px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#161934" style="max-width:480px;background:#161934;border:1px solid #2c2f55;border-radius:16px;${font}">
<tr><td style="padding:26px 28px 6px;font-size:24px;font-weight:800;letter-spacing:-0.5px;color:#c9a6ff">MMOTOP</td></tr>
<tr><td style="padding:10px 28px 8px;font-size:15px;line-height:1.5;color:#c9cce0">${esc(label)}</td></tr>
<tr><td style="padding:0 28px 20px"><div style="background:#0f132a;border:1px solid #4b3a8a;border-radius:12px;padding:14px 0;text-align:center;font-family:'SF Mono',Menlo,Consolas,'Courier New',monospace;font-size:32px;font-weight:700;letter-spacing:6px;color:#ffffff">${esc(code)}</div></td></tr>
<tr><td style="padding:0 28px;font-size:15px;line-height:1.5;color:#c9cce0">${esc(howText)}</td></tr>
<tr><td align="center" style="padding:18px 28px 24px"><a href="${esc(link)}" style="display:inline-block;background:#7c3aed;background-image:linear-gradient(145deg,#8b5cf6,#6d28d9);color:#ffffff;font-size:16px;font-weight:700;text-decoration:none;padding:14px 38px;border-radius:10px;border:1px solid #b48cff">${esc(w.button)}</a></td></tr>
<tr><td style="padding:0 28px 22px;font-size:13px;line-height:1.55;color:#9aa0bd">${esc(valid)}<br><br>${esc(ignore)}</td></tr>
<tr><td style="padding:16px 28px 24px;border-top:1px solid #2c2f55;font-size:13px;line-height:1.6;color:#9aa0bd">${esc(team)}<br>${contactHtml}</td></tr>
</table></td></tr></table></body></html>`
}

const URL_ = Deno.env.get('SUPABASE_URL')!
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const admin = createClient(URL_, SERVICE, { auth: { persistSession: false } })

const SALT = Deno.env.get('VOTE_SALT') ?? ''
const ALTCHA = { hmacSignatureSecret: `altcha-signature:${SALT}`, hmacKeySignatureSecret: `altcha-key:${SALT}` }

/** Past these, within an hour, a letter also needs Turnstile. */
const PER_ADDRESS = 3
const PER_NETWORK = 8
/** Letters to one address within an hour, whoever asks. */
const PER_EMAIL = 3

/** Where the letter's link may lead: the site's own account page. */
const REDIRECT = /^(https:\/\/mmotop\.com|http:\/\/localhost:(3000|4175))\/([a-z]{2}(-[a-z]{2})?\/)?account\/(\?approve=[\w.-]+)?$/
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,63}$/

function newChallenge() {
  return createChallenge({
    algorithm: 'PBKDF2/SHA-256', cost: 1000, counter: randomInt(1000, 3000),
    deriveKey, expiresAt: new Date(Date.now() + 10 * 60_000), ...ALTCHA
  })
}

/** A solved, unexpired challenge of ours not used before; marks it used. */
async function altchaPasses(payload: unknown): Promise<boolean> {
  if (typeof payload !== 'string' || payload.length > 4000) return false
  let parsed: { challenge?: { signature?: string }, solution?: unknown }
  try { parsed = JSON.parse(atob(payload)) } catch { return false }
  if (!parsed.challenge?.signature || !parsed.solution) return false
  const result = await verifySolution({ challenge: parsed.challenge as never, solution: parsed.solution as never, deriveKey, ...ALTCHA }).catch(() => null)
  if (!result?.verified) return false
  const { error } = await admin.from('altcha_used').insert({ signature: parsed.challenge.signature })
  return !error
}

async function captchaPasses(token: string, ip: string): Promise<boolean> {
  const body = new FormData()
  body.append('secret', Deno.env.get('TURNSTILE_SECRET') ?? '')
  body.append('response', token)
  body.append('remoteip', ip)
  const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body })
  const out = await res.json().catch(() => ({}))
  return out.success === true
}

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

function clientIp(req: Request): string {
  return (req.headers.get('x-forwarded-for') ?? '').split(',')[0]!.trim() || req.headers.get('x-real-ip') || 'unknown'
}

/** The address's network: /24 for IPv4, /48 for IPv6. */
function subnetOf(ip: string): string {
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) return ip.split('.').slice(0, 3).join('.') + '.0/24'
  if (ip.includes(':')) {
    const [head = '', tail = ''] = ip.split('::')
    const left = head ? head.split(':') : []
    const right = tail ? tail.split(':') : []
    const groups = ip.includes('::') ? [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right] : left
    return groups.slice(0, 3).map((g) => parseInt(g || '0', 16).toString(16)).join(':') + '::/48'
  }
  return ip
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(req) })
  if (req.method === 'GET') return json(req, await newChallenge())
  if (req.method !== 'POST') return json(req, { error: 'method' }, 405)

  let input: { email?: string, redirect?: string, lang?: string, altcha?: string, captcha?: string }
  try { input = await req.json() } catch { return json(req, { error: 'bad_request' }, 400) }
  const email = String(input.email ?? '').trim().toLowerCase()
  const redirect = String(input.redirect ?? '')
  if (email.length > 254 || !EMAIL.test(email) || !REDIRECT.test(redirect)) return json(req, { error: 'bad_request' }, 400)

  const ip = clientIp(req)
  const ipHash = await sha256Hex(`${SALT}:login:${ip}`)
  const netHash = await sha256Hex(`${SALT}:login-net:${subnetOf(ip)}`)
  const emailHash = await sha256Hex(`${SALT}:login-email:${email}`)
  const words: Words = (MESSAGES as Record<string, Words>)[String(input.lang ?? '')] ?? MESSAGES.en

  if (input.captcha) {
    if (!(await captchaPasses(String(input.captcha), ip))) return json(req, { error: 'captcha' }, 403)
  } else {
    if (!(await altchaPasses(input.altcha))) return json(req, { error: 'altcha' }, 403)
    const hour = new Date(Date.now() - 3600_000).toISOString()
    const [{ count: fromIp }, { count: fromNet }, { data: datacenter }] = await Promise.all([
      admin.from('email_login_log').select('id', { count: 'exact', head: true }).eq('ip_hash', ipHash).gte('created_at', hour),
      admin.from('email_login_log').select('id', { count: 'exact', head: true }).eq('net_hash', netHash).gte('created_at', hour),
      admin.rpc('is_datacenter_ip', { p_ip: ip })
    ])
    if (datacenter === true || (fromIp ?? 0) >= PER_ADDRESS || (fromNet ?? 0) >= PER_NETWORK) {
      return json(req, { error: 'need_captcha' }, 403)
    }
  }

  const { count: toEmail } = await admin.from('email_login_log').select('id', { count: 'exact', head: true })
    .eq('email_hash', emailHash).gte('created_at', new Date(Date.now() - 3600_000).toISOString())
  if ((toEmail ?? 0) >= PER_EMAIL) return json(req, { error: 'too_many' }, 429)

  // The link and the code, made by Supabase Auth with the service role; a
  // new address gets its account here. Nothing is sent by Supabase.
  const { data: link, error: linkError } = await admin.auth.admin.generateLink({ type: 'magiclink', email, options: { redirectTo: redirect } })
  const actionLink = link?.properties?.action_link
  const code = link?.properties?.email_otp
  if (linkError || !actionLink || !code) {
    console.error('generateLink', linkError?.message)
    return json(req, { error: 'failed' }, 502)
  }
  const fill = (text: string) => text.replaceAll('{code}', code).replaceAll('{link}', actionLink)
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${Deno.env.get('RESEND_API_KEY') ?? ''}` },
    body: JSON.stringify({
      from: 'MMOTOP <noreply@mmotop.com>', reply_to: 'support@mmotop.com', to: [email],
      subject: fill(words.subject), text: fill(words.text),
      html: letterHtml(words, code, actionLink, ['ar', 'he'].includes(String(input.lang)))
    })
  })
  if (!res.ok) {
    console.error('resend', res.status, (await res.text().catch(() => '')).slice(0, 300))
    return json(req, { error: 'failed' }, 502)
  }

  await admin.from('email_login_log').insert({ ip_hash: ipHash, net_hash: netHash, email_hash: emailHash })
  await admin.from('email_login_log').delete().lt('created_at', new Date(Date.now() - 86400_000).toISOString())
  return json(req, { ok: true })
})

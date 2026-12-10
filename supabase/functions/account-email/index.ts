// POST /functions/v1/account-email  { action: 'send', email, lang? } | { action: 'confirm', code, lang? }
//
// Sets an account's email with a code: 'send' mails a six-digit code to the
// new address (in the page's language, through Resend), 'confirm' checks it
// and sets the account's email, confirmed.
// - An account made with Telegram (a placeholder address, never mailed) gets
//   its first real email: from then on it can sign in by email, Google and
//   Discord with that address are the same account, Telegram can be unlinked.
// - An account with an email changes it; the old address then gets a notice
//   with the new one, so a stranger's change does not go unseen.
// An address another account has is refused.
//
// One code at a time per account, a new one at most once a minute, five
// tries, thirty minutes. Secrets: RESEND_API_KEY.
import { createClient } from 'npm:@supabase/supabase-js@2.45.4'
import { corsHeaders, json } from '../_shared/cors.ts'
import MESSAGES from './messages.json' with { type: 'json' }

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false }
})
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/
const PLACEHOLDER = '@telegram.mmotop.com'
const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
const hash = async (uid: string, code: string) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${uid}:${code}`)))

interface Words { subject: string, text: string, changeSubject: string, changeText: string, noticeSubject: string, noticeText: string }

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** The plain text as a letter in the site's colours: the code in a big box, the signature below a line. */
function letterHtml(text: string, code: string, rtl: boolean) {
  const font = "font-family:Inter,'Segoe UI',Roboto,Arial,sans-serif"
  const links = (s: string) => esc(s)
    .replace('https://mmotop.com', '<a href="https://mmotop.com" style="color:#c9a6ff;text-decoration:none">mmotop.com</a>')
    .replace('support@mmotop.com', '<a href="mailto:support@mmotop.com" style="color:#c9a6ff;text-decoration:none">support@mmotop.com</a>')
  const rows = text.split('\n\n').map((part) => {
    if (part.startsWith('—\n')) {
      return `<tr><td style="padding:16px 28px 24px;border-top:1px solid #2c2f55;font-size:13px;line-height:1.6;color:#9aa0bd">${part.slice(2).split('\n').map(links).join('<br>')}</td></tr>`
    }
    if (code && part.includes(code)) {
      const label = part.split(code)[0]!.trim().replace(/[:：՝\s]+$/, '')
      return `<tr><td style="padding:10px 28px 8px;font-size:15px;line-height:1.5;color:#c9cce0">${esc(label)}</td></tr>
<tr><td style="padding:0 28px 20px"><div style="background:#0f132a;border:1px solid #4b3a8a;border-radius:12px;padding:14px 0;text-align:center;font-family:'SF Mono',Menlo,Consolas,'Courier New',monospace;font-size:32px;font-weight:700;letter-spacing:6px;color:#ffffff">${esc(code)}</div></td></tr>`
    }
    return `<tr><td style="padding:0 28px 18px;font-size:15px;line-height:1.5;color:#c9cce0">${links(part)}</td></tr>`
  }).join('\n')
  return `<!doctype html><html dir="${rtl ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark light"><meta name="supported-color-schemes" content="dark light"></head>
<body style="margin:0;padding:0;background:#0d0f1c">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#0d0f1c" style="background:#0d0f1c"><tr><td align="center" style="padding:32px 14px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#161934" style="max-width:480px;background:#161934;border:1px solid #2c2f55;border-radius:16px;${font}">
<tr><td style="padding:26px 28px 14px;font-size:24px;font-weight:800;letter-spacing:-0.5px;color:#c9a6ff">MMOTOP</td></tr>
${rows}
</table></td></tr></table></body></html>`
}

async function mail(to: string, subject: string, text: string, html: string) {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${Deno.env.get('RESEND_API_KEY') ?? ''}` },
    body: JSON.stringify({ from: 'MMOTOP <noreply@mmotop.com>', reply_to: 'support@mmotop.com', to: [to], subject, text, html })
  }).catch(() => null)
  if (!res?.ok) console.error('resend', res?.status, (await res?.text().catch(() => ''))?.slice(0, 300))
  return !!res?.ok
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(req) })
  if (req.method !== 'POST') return json(req, { error: 'method' }, 405)
  let input: { action?: string, email?: string, code?: string, lang?: string }
  try { input = await req.json() } catch { return json(req, { error: 'bad_request' }, 400) }

  const jwt = req.headers.get('authorization')?.replace(/^Bearer /, '')
  const { data: who } = jwt ? await admin.auth.getUser(jwt) : { data: { user: null } }
  const user = who.user
  if (!user) return json(req, { error: 'signed_out' }, 401)
  const first = !user.email || user.email.endsWith(PLACEHOLDER)
  const { data: profile } = await admin.from('profiles').select('locale').eq('id', user.id).maybeSingle()
  const all = MESSAGES as Record<string, Words>
  const lang = [input.lang, profile?.locale].find((l) => l && all[l]) ?? 'en'
  const words = all[lang]!
  const rtl = ['ar', 'he'].includes(lang)

  if (input.action === 'send') {
    const email = String(input.email ?? '').trim().toLowerCase()
    if (!EMAIL.test(email) || email.endsWith(PLACEHOLDER) || email === user.email) return json(req, { error: 'bad_email' }, 400)
    const { data: taken } = await admin.rpc('email_taken', { p_email: email, p_except: user.id })
    if (taken) return json(req, { error: 'taken' }, 409)
    const { data: last } = await admin.from('email_claims').select('sent_at').eq('user_id', user.id).maybeSingle()
    if (last && Date.now() - new Date(last.sent_at).getTime() < 60_000) return json(req, { error: 'too_soon' }, 429)

    const code = String(crypto.getRandomValues(new Uint32Array(1))[0]! % 1_000_000).padStart(6, '0')
    await admin.from('email_claims').upsert({
      user_id: user.id, email, code_hash: await hash(user.id, code), attempts: 0,
      sent_at: new Date().toISOString(), expires_at: new Date(Date.now() + 30 * 60_000).toISOString()
    })
    const text = (first ? words.text : words.changeText).replace('{code}', code)
    const sent = await mail(email, first ? words.subject : words.changeSubject, text, letterHtml(text, code, rtl))
    return sent ? json(req, { sent: true }) : json(req, { error: 'failed' }, 500)
  }

  if (input.action === 'confirm') {
    const { data: claim } = await admin.from('email_claims').select('*').eq('user_id', user.id).maybeSingle()
    if (!claim || new Date(claim.expires_at).getTime() < Date.now() || claim.attempts >= 5) return json(req, { error: 'wrong_code' }, 400)
    await admin.from('email_claims').update({ attempts: claim.attempts + 1 }).eq('user_id', user.id)
    if (claim.code_hash !== (await hash(user.id, String(input.code ?? '').replace(/\s+/g, '')))) return json(req, { error: 'wrong_code' }, 400)

    const { error } = await admin.auth.admin.updateUserById(user.id, { email: claim.email, email_confirm: true })
    if (error) return json(req, { error: /already|exists|registered/i.test(error.message) ? 'taken' : 'failed' }, error.status === 422 ? 409 : 500)
    await admin.from('email_claims').delete().eq('user_id', user.id)
    if (!first) {
      const text = words.noticeText.replace('{email}', claim.email)
      await mail(user.email!, words.noticeSubject, text, letterHtml(text, '', rtl))
    }
    return json(req, { added: true, changed: !first })
  }

  return json(req, { error: 'bad_request' }, 400)
})

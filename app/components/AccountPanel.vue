<script setup lang="ts">
import type { Session, SupabaseClient } from '@supabase/supabase-js'
import { GAMES, RATE_WORDS, chronicleBadge, gameById } from '~/data/games'
import { serverPath, versionSlug, type Server } from '~/data/servers'
import { SERVER_LANGUAGES } from '~/i18n/locales'
import { NETWORKS, MAX_LINKS, type ServerLink } from '~/data/networks'
import { SERVER_ID_PATTERN, idFollowsName, serverIdFrom, serverIdWithNumber } from '~/utils/serverId'

/**
 * The account page: signing in by email, then the owner's own servers —
 * add one, edit it, remove it. A new or edited server goes to moderation
 * first (the database sees to that, see supabase/migrations), so the list
 * shows each one's status.
 *
 * Everything here happens in the browser, after the page is up: the page
 * itself is prerendered like every other, and has no idea who is looking.
 */

interface OwnServer {
  id: string
  name: string
  game: string
  /** The name of a game the site does not list yet, when game is 'other'. */
  requested_game: string | null
  /** Comma list: "intl" first if international, two-letter codes, "other" last when the owner named languages the site lacks — their names, comma-separated, in language_text ("intl,en,other" + "Tagalog, Hindi"). */
  language: string | null
  language_text: string | null
  /** Its Discord, and its other networks (Telegram, VK, YouTube…); https only. */
  links: ServerLink[]
  chronicle: string
  rate: number | null
  /** In place of a rate, when there is none: "PvP", "GvE"… */
  rate_text: string | null
  url: string
  open_date: string
  description: string | null
  /** The server's own logo (server-images), or none for the version's letters. */
  logo: string | null
  /** A new logo of an approved server, waiting for the moderator (logo_review). */
  logo_pending: string | null
  /** The carousel picture (16:9, server-images), behind the server's card. */
  cover: string | null
  /** A new carousel picture of an approved server, waiting for the moderator. */
  cover_pending: string | null
  /** Why the moderator rejected or hid it, if they said. */
  moderation_note: string | null
  status: 'pending' | 'approved' | 'rejected' | 'hidden'
}

type Draft = Omit<OwnServer, 'status' | 'logo_pending' | 'cover_pending' | 'moderation_note' | 'rate' | 'rate_text' | 'requested_game' | 'language' | 'language_text'> & { rate: string, rate_text: string, requested_game: string, language: string, language_text: string }

const { t, locale } = useI18n()

const localePath = useLocalePath()

const supabase = shallowRef<SupabaseClient | null>(null)
const session = shallowRef<Session | null>(null)
/** Until the stored session has been read, nothing is drawn but a spinner. */
const ready = ref(false)

const busy = ref(false)
const error = ref('')
/** What became of the last save, shown over the list once the form closes. */
const notice = ref('')
/** A problem with the address, shown under it rather than at the foot of the form. */
const idError = ref('')

/** Admins also get the moderation queue (AdminQueue). */
const isAdmin = ref(false)

const servers = ref<OwnServer[]>([])
const loadingServers = ref(false)
/** The server being edited, a fresh one being added, or none. */
const draft = ref<Draft | null>(null)
const editing = ref<string | null>(null)
/** The server's page on the site, in this language: https://mmotop.com/ru/lineage2/interlude/la2dream/. */
function pageAddress(s: OwnServer) {
  return `https://mmotop.com${localePath(serverPath(s)).replace(/\/?$/, '/')}`
}

/**
 * The address (/lineage2/interlude/<id>/) is made from the name unless the owner
 * opened the field and wrote their own; a made one that is taken gets a
 * number on the end when saving, the owner's own is tried as it is.
 */
const customId = ref(false)
const idOpen = ref(false)
/** A server being edited whose address was made from its name: it follows a new name. */
const followsName = ref(false)
watch(() => draft.value?.name, (name) => {
  if (draft.value && (!editing.value || followsName.value) && !customId.value) draft.value.id = name?.trim() ? serverIdFrom(name) : ''
})

/** The page the address leads to, as the owner will share it. */
const draftAddress = computed(() => {
  const d = draft.value
  if (!d) return ''
  // decodeURI: the path comes back encoded, and "…" for what is not chosen yet would read %E2%80%A6.
  return `mmotop.com${decodeURI(localePath(`/${!d.game || d.game === 'other' ? '…' : d.game}/${d.chronicle ? versionSlug(d.chronicle) : '…'}/${d.id || '…'}`)).replace(/\/?$/, '/')}`
})

let unsubscribe: (() => void) | undefined

onMounted(async () => {
  const client = await useSupabase()
  supabase.value = client
  const { data } = await client.auth.getSession()
  session.value = data.session
  ready.value = true
  const { data: sub } = client.auth.onAuthStateChange((_event, next) => {
    session.value = next
  })
  unsubscribe = () => sub.subscription.unsubscribe()
})
onUnmounted(() => unsubscribe?.())

const signedIn = useSignedIn()
watch(() => session.value?.user.id, (id) => {
  signedIn.value = !!id
  servers.value = []
  draft.value = null
  isAdmin.value = false
  if (id) {
    loadServers()
    loadAdmin(id)
  }
})

async function loadAdmin(id: string) {
  const { data } = await supabase.value!.from('profiles').select('is_admin, telegram_id, locale').eq('id', id).maybeSingle()
  isAdmin.value = !!data?.is_admin
  // The language messages to the owner are written in (notify-owner).
  if (data && data.locale !== locale.value) await supabase.value!.from('profiles').update({ locale: locale.value }).eq('id', id)
  telegramLinked.value = data?.telegram_id != null
}

async function signOut() {
  await supabase.value?.auth.signOut()
  setTempSignIn(false)
}

/** Who is signed in, as they would recognise it: the email, or their Telegram name for an account made with Telegram. */
const who = computed(() => {
  const user = session.value?.user
  if (!user) return ''
  if (user.email?.endsWith('@telegram.mmotop.com')) return user.user_metadata?.user_name ? `@${user.user_metadata.user_name}` : user.user_metadata?.full_name ?? 'Telegram'
  return user.email ?? ''
})

/** An account made with Telegram has no email of its own to change (a placeholder, never mailed). */
const telegramOnly = computed(() => !!session.value?.user.email?.endsWith('@telegram.mmotop.com'))

/**
 * The ways into the account (account_ways): the email, Telegram, Google,
 * Discord. Any but the email can be unlinked (account_unlink), unless the
 * account has no real email — then its one way stays.
 */
const ways = ref<{ email: boolean, telegram: boolean, google: boolean, discord: boolean } | null>(null)
const waysNote = ref('')
const waysFailed = ref(false)
async function loadWays() {
  const { data } = await supabase.value!.rpc('account_ways')
  ways.value = data as typeof ways.value
}
const wayRows = computed(() => {
  const w = ways.value
  if (!w) return []
  return [
    { id: 'email', name: t('account.settings.email'), on: w.email },
    { id: 'telegram', name: 'Telegram', on: w.telegram },
    { id: 'google', name: 'Google', on: w.google },
    { id: 'discord', name: 'Discord', on: w.discord }
  ].filter((row) => row.on || row.id !== 'email')
})
async function unlink(way: string, name: string) {
  if (!supabase.value || busy.value || !window.confirm(t('account.settings.unlinkConfirm', { name }))) return
  busy.value = true
  waysNote.value = ''
  const { data, error: failed } = await supabase.value.rpc('account_unlink', { p_way: way })
  busy.value = false
  waysFailed.value = !!failed || data !== 'ok'
  waysNote.value = failed ? t('account.failed') : data === 'ok' ? t('account.settings.unlinked', { name }) : t('account.settings.onlyWay')
  if (data === 'ok' && way === 'telegram') telegramLinked.value = false
  // The session's own list of identities is refreshed too.
  if (data === 'ok') await supabase.value.auth.refreshSession().catch(() => {})
  loadWays()
}

/**
 * The account's email set with a code (the account-email function): a first
 * real one for an account made with Telegram, or a new one in place of the
 * old, whose address is then told of the change. The letters are in the
 * page's language.
 */
const claimEmail = ref('')
const claimCode = ref('')
const claimSentTo = ref('')
const claimNote = ref('')
const claimFailed = ref(false)
async function emailCall(body: Record<string, string>) {
  const { data } = await supabase.value!.auth.getSession()
  try {
    const res = await fetch(`${FUNCTIONS_URL}/account-email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session?.access_token ?? ''}` },
      body: JSON.stringify(body)
    })
    return await res.json().catch(() => ({ error: 'failed' }))
  } catch {
    return { error: 'failed' }
  }
}
const CLAIM_ERRORS: Record<string, string> = {
  taken: 'account.settings.taken',
  too_soon: 'account.settings.wait',
  bad_email: 'account.settings.badEmail',
  wrong_code: 'account.signin.codeWrong'
}
async function sendEmailCode() {
  if (busy.value) return
  busy.value = true
  claimNote.value = ''
  const email = claimEmail.value.trim()
  const answer = await emailCall({ action: 'send', email, lang: locale.value })
  busy.value = false
  claimFailed.value = !answer.sent
  if (answer.sent) {
    claimSentTo.value = email
    claimNote.value = t('account.settings.codeSent', { email })
  } else {
    claimNote.value = t(CLAIM_ERRORS[answer.error] ?? 'account.failed')
  }
}
async function confirmEmailCode() {
  if (busy.value) return
  busy.value = true
  const answer = await emailCall({ action: 'confirm', code: claimCode.value, lang: locale.value })
  busy.value = false
  claimFailed.value = !answer.added
  if (!answer.added) {
    claimNote.value = t(CLAIM_ERRORS[answer.error] ?? 'account.failed')
    return
  }
  // The session takes up the new email; the account is no longer Telegram-only.
  await supabase.value!.auth.refreshSession().catch(() => {})
  const { data } = await supabase.value!.auth.getSession()
  session.value = data.session
  claimNote.value = t(answer.changed ? 'account.settings.changed' : 'account.settings.added')
  claimEmail.value = ''
  claimSentTo.value = ''
  claimCode.value = ''
  loadWays()
}

/** The account gone for good, with its servers (the account-delete function). */
const deleteNote = ref('')
async function deleteAccount() {
  if (!supabase.value || busy.value || !window.confirm(t('account.settings.deleteConfirm', { n: servers.value.length }))) return
  busy.value = true
  deleteNote.value = ''
  let answer: { deleted?: boolean, error?: string } = {}
  try {
    const { data } = await supabase.value.auth.getSession()
    const res = await fetch(`${FUNCTIONS_URL}/account-delete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session?.access_token ?? ''}` },
      body: '{}'
    })
    answer = await res.json().catch(() => ({ error: 'failed' }))
  } catch {
    answer = { error: 'failed' }
  }
  busy.value = false
  if (answer.deleted) {
    window.alert(t('account.settings.deleted'))
    await signOut()
  } else {
    deleteNote.value = answer.error === 'last_admin' ? t('account.settings.deleteLastAdmin') : t('account.failed')
  }
}

/** A QR sign-in this phone was asked to approve (?approve=<id>.<secret>), until answered. */
const route = useRoute()
const router = useRouter()
const approveRequest = computed(() => (typeof route.query.approve === 'string' && /^[0-9a-f-]{36}\.[0-9a-f]{48}$/.test(route.query.approve) ? route.query.approve : ''))
function closeApprove() {
  const { approve: _a, ...query } = route.query
  router.replace({ query })
}

/** Telegram tied to this account (profiles.telegram_id), so it can sign in with it. */
const telegramLinked = ref(false)
const telegramNote = ref('')
function telegramDone(answer: { linked?: boolean, error?: string }) {
  if (answer.linked) {
    telegramLinked.value = true
    telegramNote.value = ''
  } else {
    telegramNote.value = answer.error === 'taken' ? t('account.signin.telegramTaken') : t('account.signin.telegramFailed')
  }
}

async function loadServers() {
  if (!supabase.value || !session.value) return
  loadingServers.value = true
  const { data, error: failed } = await supabase.value
    .from('servers')
    .select('id, name, game, requested_game, chronicle, rate, rate_text, url, open_date, description, language, language_text, links, logo, logo_pending, cover, cover_pending, moderation_note, status')
    .eq('owner_id', session.value.user.id)
    .order('created_at')
  loadingServers.value = false
  if (failed) error.value = t('account.failed')
  else {
    servers.value = data as OwnServer[]
    loadStanding()
  }
}

/**
 * This month's votes and the place in the ranking, for each listed server
 * (server_votes_month, the same count the site shows; one place among all
 * listed servers, as on the TOP list).
 */
const standing = ref<Record<string, { votes: number, rank: number }>>({})
async function loadStanding() {
  if (!servers.value.some((s) => s.status === 'approved')) return
  const { data } = await supabase.value!.from('server_votes_month').select('server_id, votes')
  const all = (data ?? []) as { server_id: string, votes: number }[]
  const next: Record<string, { votes: number, rank: number }> = {}
  for (const s of servers.value) {
    const mine = all.find((x) => x.server_id === s.id)
    if (mine) next[s.id] = { votes: mine.votes, rank: 1 + all.filter((x) => x.votes > mine.votes).length }
  }
  standing.value = next
}

function addServer() {
  error.value = ''
  notice.value = ''
  idError.value = ''
  reward.value = { enabled: true, url: '', secret: null, exists: false }
  editing.value = null
  ownChronicle.value = false
  noRate.value = false
  noChronicle.value = false
  customId.value = false
  idOpen.value = false
  ownRateWord.value = false
  draft.value = {
    id: '',
    name: '',
    // Nothing chosen: "Choose…", as the chronicle beside it, so a server of
    // another game is not sent as Lineage II by an oversight.
    game: '',
    requested_game: '',
    // "Not specified" by default, as the owner chose; a language is a pick away.
    language: '',
    language_text: '',
    links: [],
    chronicle: '',
    rate: '',
    rate_text: '',
    url: 'https://',
    open_date: new Date().toISOString().slice(0, 10),
    description: '',
    logo: null,
    cover: null
  }
}

function editServer(s: OwnServer) {
  error.value = ''
  notice.value = ''
  idError.value = ''
  loadReward(s.id)
  editing.value = s.id
  followsName.value = idFollowsName(s.id, s.name)
  const { logo_pending: _pending, cover_pending: _coverPending, status: _status, moderation_note: _note, ...own } = s
  draft.value = { ...own, logo: s.logo_pending ?? s.logo, cover: s.cover_pending ?? s.cover, rate: s.rate == null ? '' : String(s.rate), rate_text: s.rate_text ?? '', requested_game: s.requested_game ?? '', description: s.description ?? '', language: s.language ?? '', language_text: s.language_text ?? '', links: (s.links ?? []).map((l) => ({ ...l })) }
  noRate.value = s.rate == null
  noChronicle.value = s.game === 'other' && !s.chronicle
  ownRateWord.value = !!s.rate_text && !RATE_WORDS.includes(s.rate_text)
  ownChronicle.value = !chronicles.value.includes(s.chronicle)
  customId.value = false
  idOpen.value = false
}

/** A row's network chosen: one from the list, or "Other network…" with a name to write. */
function pickNetwork(link: ServerLink, value: string) {
  if (value === OWN) {
    link.kind = 'other'
    link.name = ''
  } else {
    link.kind = value
    delete link.name
  }
}

function cancel() {
  draft.value = null
  editing.value = null
  error.value = ''
}

/**
 * Server names are written in capitals across the site (LA2DREAM, NORDVEIL),
 * and follow the rules for a domain name in any language: letters of any
 * script, digits and single hyphens. Anything else simply does not go in as
 * it is typed or pasted, so "la2dream.su" comes out as LA2DREAMSU and
 * "Dream PvP" as DREAMPVP. The database checks the same (name_chars).
 */
function serverName(text: string) {
  return text
    .toUpperCase()
    .replace(/[^\p{L}\p{M}\p{N}-]/gu, '')
    .replace(/-{2,}/g, '-')
    .replace(/^-/, '')
}

function typeName(event: Event) {
  const input = event.target as HTMLInputElement
  const caret = input.selectionStart ?? input.value.length
  const before = input.value
  const after = serverName(before)
  draft.value!.name = after
  if (after !== before) {
    input.value = after
    // The caret stays after what was typed before it, less what was dropped.
    const kept = serverName(before.slice(0, caret)).length
    input.setSelectionRange(kept, kept)
  }
}

/** Chronicles the chosen game already has, to pick from. */
const chronicles = computed(() => (draft.value ? gameById(draft.value.game)?.chronicles.map((c) => c.name) ?? [] : []))

/**
 * The version is picked from the game's list, like the game itself; "Another
 * version…" opens a field for one the list lacks. A game the site does not
 * list has no versions to pick, so it gets the field straight away.
 */
const OWN = '__own'
const ownChronicle = ref(false)
const chronicleChoice = computed({
  get: () => (ownChronicle.value ? OWN : draft.value?.chronicle ?? ''),
  set: (value: string) => {
    ownChronicle.value = value === OWN
    draft.value!.chronicle = value === OWN ? '' : value
  }
})

/**
 * "No rates": the number gives way to an optional word in its place, shown
 * where "x50" would be. Picked from a list like the game and the version,
 * with "Your own…" opening a field for one the list lacks.
 */
const noRate = ref(false)
/** A new game's "No chronicle": the field emptied and not required. */
const noChronicle = ref(false)
watch(noChronicle, (on) => { if (on && draft.value) draft.value.chronicle = '' })
const ownRateWord = ref(false)
const rateWordChoice = computed({
  get: () => (ownRateWord.value ? OWN : draft.value?.rate_text ?? ''),
  set: (value: string) => {
    ownRateWord.value = value === OWN
    draft.value!.rate_text = value === OWN ? '' : value
  }
})

/**
 * The rate as a number, or none. The field is type="number", and v-model
 * hands back a number from it (or '' when empty), not the string the draft's
 * type promises — calling .trim() on it threw, and took the form with it.
 */
/** The arrows: to the next whole rate up or down, never below x1. */
function stepRate(by: 1 | -1) {
  const d = draft.value!
  const n = rateNumber(d) ?? 0
  d.rate = String(by > 0 ? Math.floor(n) + 1 : Math.max(1, Math.ceil(n) - 1))
}

function rateNumber(d: Draft) {
  const text = String(d.rate ?? '').trim()
  return text ? Number(text) : null
}

/**
 * What the server's page says of it whatever the owner writes — the made
 * text (useServerAbout), shown greyed in the empty description field as the
 * form is filled in. With no description of their own, this is all the page
 * has.
 */
const { aboutText } = useServerAbout()
const today = new Date().toISOString().slice(0, 10)
const aboutPreview = computed(() => {
  const d = draft.value
  // Only once there is something to say: no "… — a server on version …".
  if (!d || !serverName(d.name) || !d.chronicle.trim() || (d.game === 'other' && !d.requested_game.trim())) return ''
  const rate = !noRate.value && rateNumber(d) != null ? rateNumber(d)! : undefined
  return aboutText({
    id: d.id,
    name: serverName(d.name) || '…',
    // 'other' too: its name comes in through `game` below.
    game: d.game as Server['game'],
    chronicle: d.chronicle || '…',
    ...(rate ? { rate } : {}),
    ...(noRate.value && d.rate_text.trim() ? { rateText: d.rate_text.trim() } : {}),
    url: d.url,
    openDate: d.open_date || today,
    listedAt: today,
    votes: 0
  }, today, { game: d.game === 'other' ? d.requested_game || '…' : undefined, brief: true })
})

/** A different game has different versions: the choice starts again. */
// The form's lists in the shape of its pickers (PickField), the phone's
// grey system list replaced as in the filter.
const gameOptions = computed(() => [
  ...GAMES.map((g) => ({ value: g.id, label: g.name })),
  { value: 'other', label: t('account.fields.otherGame') }
])
const chronicleOptions = computed(() => [
  ...chronicles.value.map((c) => ({ value: c, label: c })),
  { value: OWN, label: t('account.fields.otherChronicle') }
])
const rateWordOptions = computed(() => [
  { value: '', label: t('account.fields.notSpecified') },
  ...RATE_WORDS.map((w) => ({ value: w, label: w })),
  { value: OWN, label: t('account.fields.rateOwn') }
])
// Several languages may be ticked (27 November 2026: "several languages"
// became the languages themselves); International may lead them and Other…
// go with them, its field naming one or more (10 December 2026).
// Nothing ticked is "Not specified".
/** Whether the list has "Other…": languages named in language_text. */
const hasOther = (language: string) => language.split(',').includes('other')
const languageOptions = computed(() => [
  { value: 'intl', label: t('server.international') },
  ...SERVER_LANGUAGES.map((l) => ({ value: l.code, label: l.name, lang: l.code })),
  { value: 'other', label: t('account.fields.otherLanguage') }
])
const networkOptions = computed(() => [
  ...NETWORKS.map((n) => ({ value: n.kind, label: n.name ?? t(n.kind === 'forum' ? 'server.forum' : 'server.community') })),
  { value: OWN, label: t('account.fields.ownNetwork') }
])

function pickGame() {
  draft.value!.chronicle = ''
  ownChronicle.value = draft.value!.game === 'other'
}

/**
 * A picture for the description, kept with us: shrunk in the browser to at
 * most 1600px on its longer side and sent as WebP (a few-MB screenshot comes
 * out at a few hundred KB), or as it is for a GIF, which would lose its
 * animation. It goes into the owner's own folder of the server-images
 * bucket, and its address onto a line of its own in the description, where
 * RichDescription shows it as the picture.
 */
const IMAGE_BUCKET = 'server-images'
const MAX_IMAGE = 2 * 1024 * 1024
const imageInput = ref<HTMLInputElement | null>(null)
const uploading = ref(false)
const imageError = ref('')

async function shrink(file: File): Promise<Blob> {
  if (file.type === 'image/gif') return file
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  for (const quality of [0.85, 0.7, 0.55]) {
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/webp', quality))
    if (blob && blob.size <= MAX_IMAGE) return blob
  }
  throw new Error('too big')
}

async function addImage(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || !supabase.value || !session.value || !draft.value) return
  imageError.value = ''
  uploading.value = true
  try {
    const blob = await shrink(file).catch(() => null)
    if (!blob || blob.size > MAX_IMAGE) {
      imageError.value = t('account.fields.imageTooBig')
      return
    }
    const ext = blob.type === 'image/gif' ? 'gif' : 'webp'
    const path = `${session.value.user.id}/${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}.${ext}`
    const { error: failed } = await supabase.value.storage.from(IMAGE_BUCKET)
      .upload(path, blob, { contentType: blob.type || 'image/webp', cacheControl: '31536000', upsert: false })
    if (failed) {
      imageError.value = t('account.fields.imageFailed')
      return
    }
    const url = supabase.value.storage.from(IMAGE_BUCKET).getPublicUrl(path).data.publicUrl
    const text = (draft.value.description ?? '').replace(/\s+$/, '')
    draft.value.description = text ? `${text}\n${url}\n` : `${url}\n`
  } finally {
    uploading.value = false
  }
}

async function save() {
  const d = draft.value
  if (!supabase.value || !session.value || !d || busy.value) return
  const id = d.id.trim().toLowerCase()
  idError.value = ''
  if (customId.value && !SERVER_ID_PATTERN.test(id)) {
    idError.value = t('account.fields.idHint')
    showIdField()
    return
  }
  busy.value = true
  error.value = ''
  const fields = {
    name: serverName(d.name).replace(/-+$/, ''),
    game: d.game,
    requested_game: d.game === 'other' ? d.requested_game.trim() : null,
    chronicle: d.game === 'other' && noChronicle.value ? '' : d.chronicle.trim(),
    rate: noRate.value ? null : rateNumber(d),
    rate_text: noRate.value ? d.rate_text.trim() || null : null,
    url: d.url.trim(),
    language: d.language || null,
    language_text: hasOther(d.language) ? d.language_text.trim() : null,
    // Rows left without an address are dropped rather than refused.
    links: d.links
      .map((l) => (l.name === undefined ? { kind: l.kind, url: l.url.trim() } : { kind: 'other', url: l.url.trim(), name: l.name.trim() }))
      .filter((l) => l.url),
    open_date: d.open_date,
    description: d.description?.trim() || null,
    logo: d.logo,
    cover: d.cover
  }
  /** Where the server is saved: its address after this save. */
  let savedId = editing.value && !customId.value ? editing.value : id
  let failed
  if (editing.value) {
    // A changed address too: the database moves the votes with it and keeps
    // the old one, which the site then sends on to the new (server_paths).
    // A made address follows a new name (la2dream → la2dream-2 if taken).
    const renamed = !customId.value && followsName.value && id && id !== editing.value && !idFollowsName(editing.value, fields.name)
    if (renamed) {
      for (let n = 1; n <= 20; n++) {
        const candidate = n === 1 ? id : serverIdWithNumber(id, n)
        ;({ error: failed } = await supabase.value.from('servers').update({ ...fields, id: candidate }).eq('id', editing.value))
        savedId = candidate
        if (failed?.code !== '23505') break
      }
    } else {
      ({ error: failed } = await supabase.value.from('servers').update(customId.value ? { ...fields, id } : fields).eq('id', editing.value))
    }
  } else {
    // A made address that is taken moves on to la2dream-2, -3… by itself;
    // the owner's own is tried as is.
    for (let n = 1; n <= (customId.value ? 1 : 20); n++) {
      const candidate = n === 1 ? id : serverIdWithNumber(id, n)
      ;({ error: failed } = await supabase.value.from('servers').insert({ ...fields, id: candidate, owner_id: session.value.user.id }))
      savedId = candidate
      if (failed?.code !== '23505') break
    }
  }
  if (failed) {
    busy.value = false
    // 23505: the address is someone else's already — said under the address,
    // opened to be changed; 23514: a check in the table refused a value the
    // form let through.
    if (failed.code === '23505') {
      idOpen.value = true
      idError.value = t('account.idTaken')
      showIdField()
    } else {
      error.value = failed.code === '23514' ? t('account.invalid') : t('account.failed')
    }
    return
  }
  const wasNew = !editing.value
  const before = servers.value.find((x) => x.id === editing.value)
  const rewardSaved = await saveReward(savedId)
  busy.value = false
  cancel()
  await loadServers()
  // New, or changed after approval (servers_guard sends it back): on review.
  const status = servers.value.find((x) => x.id === savedId)?.status
  const logoWaits = !!before && status === 'approved' && !!servers.value.find((x) => x.id === savedId)?.logo_pending
    && fields.logo !== (before.logo_pending ?? before.logo)
  const coverWaits = !!before && status === 'approved' && !!servers.value.find((x) => x.id === savedId)?.cover_pending
    && fields.cover !== (before.cover_pending ?? before.cover)
  notice.value = wasNew || status === 'pending' ? t('account.savedReview') : logoWaits ? t('account.fields.logoReview') : coverWaits ? t('account.fields.coverReview') : t('account.savedDone')
  if (!rewardSaved) error.value = t('account.failed')
}

/**
 * The logo and the reward for a vote are for a server already on the site:
 * the form for adding one keeps to what moderation needs (the owner asked
 * for it as short as it can be).
 */
const approvedDraft = computed(() => !!editing.value && servers.value.find((x) => x.id === editing.value)?.status === 'approved')

/**
 * The description field grows with its text. Browsers with field-sizing do
 * it by themselves (main.css); for the rest, the height follows the text here.
 */
function grow(event: Event) {
  const el = event.target as HTMLTextAreaElement
  if (CSS.supports?.('field-sizing', 'content')) return
  el.style.height = 'auto'
  el.style.height = `${el.scrollHeight + 2}px`
}

/** The address field, brought into view with its problem under it. */
const idField = ref<HTMLInputElement | null>(null)
async function showIdField() {
  await nextTick()
  idField.value?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  idField.value?.focus({ preventScroll: true })
}

/**
 * The reward for a vote (server_postbacks): switched on, the vote function
 * sends the voter's nickname to the owner's address, signed with the secret
 * key. Read when a server is opened for editing, written after it is saved;
 * a server with none stays without a row.
 */
// On by default (9 December 2026): the database switches it on for every
// server as it is added (servers_reward_on); the owner may turn it off.
const reward = ref<{ enabled: boolean, url: string, secret: string | null, exists: boolean }>({ enabled: true, url: '', secret: null, exists: false })
const copied = ref(false)

async function loadReward(serverId: string) {
  reward.value = { enabled: true, url: '', secret: null, exists: false }
  testResult.value = ''
  loadPostbackLog(serverId)
  const { data } = await supabase.value!.from('server_postbacks').select('url, secret, enabled').eq('server_id', serverId).maybeSingle()
  if (data && editing.value === serverId) reward.value = { enabled: data.enabled, url: data.url ?? '', secret: data.secret, exists: true }
}

/** The last notifications sent for the server (postback_log): votes' and tests. */
const postbackLog = ref<{ id: number, nickname: string, test: boolean, status: number, attempt: number, sent_at: string }[]>([])
async function loadPostbackLog(serverId: string) {
  const { data } = await supabase.value!.from('postback_log').select('id, nickname, test, status, attempt, sent_at')
    .eq('server_id', serverId).order('sent_at', { ascending: false }).limit(15)
  if (editing.value === serverId) postbackLog.value = data ?? []
}
const logTime = (at: string) => new Intl.DateTimeFormat(locale.value, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(at))

/**
 * "Send a test notification": the settings as they are in the form are saved
 * first, then the postback-test function sends the address a request with
 * the nickname TEST and says what the server answered.
 */
const testing = ref(false)
const testResult = ref('')
const testOk = ref(false)
async function sendTest() {
  const serverId = editing.value
  if (!serverId || testing.value) return
  testOk.value = false
  if (!reward.value.url.trim()) {
    testResult.value = t('account.reward.testNoUrl')
    return
  }
  testing.value = true
  testResult.value = ''
  if (!(await saveReward(serverId))) {
    testing.value = false
    testResult.value = t('account.failed')
    return
  }
  reward.value.exists = true
  let answer: { status?: number, error?: string } = {}
  try {
    const { data } = await supabase.value!.auth.getSession()
    const res = await fetch(`${FUNCTIONS_URL}/postback-test`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session?.access_token ?? ''}` },
      body: JSON.stringify({ server_id: serverId })
    })
    answer = await res.json().catch(() => ({ error: 'failed' }))
  } catch {
    answer = { error: 'failed' }
  }
  testing.value = false
  if (typeof answer.status === 'number') {
    testOk.value = answer.status >= 200 && answer.status < 300
    testResult.value = answer.status === 0
      ? t('account.reward.testNone')
      : t(testOk.value ? 'account.reward.testOk' : 'account.reward.testBad', { status: answer.status })
  } else {
    testResult.value = answer.error === 'too_soon' ? t('account.reward.testSoon') : answer.error === 'no_url' ? t('account.reward.testNoUrl') : t('account.failed')
  }
  loadPostbackLog(serverId)
}

/** A fresh key, made in the browser: 24 random bytes as hex, as the database makes them. */
function newSecret() {
  const bytes = crypto.getRandomValues(new Uint8Array(24))
  reward.value.secret = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')
  copied.value = false
  listCopied.value = false
}

/**
 * The vote list for this server (the votes-list function): the other way of
 * rewarding, read by the game server itself. Its key is the secret key.
 */
const voteListUrl = computed(() => (editing.value && reward.value.secret
  ? `${FUNCTIONS_URL}/votes-list?server=${editing.value}&key=${reward.value.secret}`
  : ''))
const listCopied = ref(false)
async function copyList() {
  await navigator.clipboard?.writeText(voteListUrl.value).catch(() => {})
  listCopied.value = true
}

async function copySecret() {
  if (!reward.value.secret) return
  await navigator.clipboard?.writeText(reward.value.secret).catch(() => {})
  copied.value = true
}

async function saveReward(serverId: string) {
  const r = reward.value
  if (!r.exists && !r.enabled && !r.url.trim()) return true
  const { error: failed } = await supabase.value!.from('server_postbacks').upsert({
    server_id: serverId,
    url: r.url.trim() || null,
    // On without an address too: the server may read the vote list instead.
    enabled: r.enabled,
    ...(r.secret ? { secret: r.secret } : {})
  }, { onConflict: 'server_id' })
  return !failed
}

/**
 * The server's logo: any picture, cut to a centred square and shrunk to
 * 256px, sent as WebP into the owner's folder of server-images like the
 * description's pictures. It stands where the version's letters would.
 */
const logoInput = ref<HTMLInputElement | null>(null)
const logoBusy = ref(false)
const logoError = ref('')

async function squareLogo(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file)
  const side = Math.min(bitmap.width, bitmap.height)
  const size = Math.min(256, side)
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  canvas.getContext('2d')!.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, size, size)
  bitmap.close()
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/webp', 0.9))
  if (!blob) throw new Error('no picture')
  return blob
}

async function addLogo(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || !supabase.value || !session.value || !draft.value) return
  logoError.value = ''
  logoBusy.value = true
  try {
    const blob = await squareLogo(file).catch(() => null)
    if (!blob) {
      logoError.value = t('account.fields.imageFailed')
      return
    }
    const path = `${session.value.user.id}/logo-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}.webp`
    const { error: failed } = await supabase.value.storage.from(IMAGE_BUCKET)
      .upload(path, blob, { contentType: 'image/webp', cacheControl: '31536000', upsert: false })
    if (failed) {
      logoError.value = t('account.fields.imageFailed')
      return
    }
    draft.value.logo = supabase.value.storage.from(IMAGE_BUCKET).getPublicUrl(path).data.publicUrl
  } finally {
    logoBusy.value = false
  }
}

/**
 * The carousel picture: any picture, cut to a centred 16:9 and shrunk to
 * 800px wide, sent as WebP into the owner's folder like the logo. On the
 * card it lies blurred and shaded under the text (main.css, server-tile-cover).
 */
const coverInput = ref<HTMLInputElement | null>(null)
const coverBusy = ref(false)
const coverError = ref('')

async function wideCover(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file)
  const w = Math.min(bitmap.width, bitmap.height * 16 / 9)
  const h = w * 9 / 16
  const width = Math.round(Math.min(800, w))
  const height = Math.round(width * 9 / 16)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  canvas.getContext('2d')!.drawImage(bitmap, (bitmap.width - w) / 2, (bitmap.height - h) / 2, w, h, 0, 0, width, height)
  bitmap.close()
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/webp', 0.85))
  if (!blob) throw new Error('no picture')
  return blob
}

async function addCover(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || !supabase.value || !session.value || !draft.value) return
  coverError.value = ''
  coverBusy.value = true
  try {
    const blob = await wideCover(file).catch(() => null)
    if (!blob) {
      coverError.value = t('account.fields.imageFailed')
      return
    }
    const path = `${session.value.user.id}/cover-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}.webp`
    const { error: failed } = await supabase.value.storage.from(IMAGE_BUCKET)
      .upload(path, blob, { contentType: 'image/webp', cacheControl: '31536000', upsert: false })
    if (failed) {
      coverError.value = t('account.fields.imageFailed')
      return
    }
    draft.value.cover = supabase.value.storage.from(IMAGE_BUCKET).getPublicUrl(path).data.publicUrl
  } finally {
    coverBusy.value = false
  }
}

async function remove(s: OwnServer) {
  if (!supabase.value || !window.confirm(t('account.confirmDelete', { name: s.name }))) return
  const { error: failed } = await supabase.value.from('servers').delete().eq('id', s.id)
  if (failed) error.value = t('account.failed')
  else loadServers()
}
</script>

<template>
  <!-- While a server is being added or edited, the form is all there is:
       no panel title, no "Signed in as". Both come back with Save or Cancel. -->
  <GamePanel class="section-panel account-panel accent-violet" :title="draft ? undefined : $t('account.title')">
    <div class="account-body">
      <p v-if="!ready" class="account-note" role="status">{{ $t('account.loading') }}</p>

      <!-- Signed out: email with a link or a code, Telegram, a QR code. -->
      <AccountSignIn v-else-if="!session && supabase" :supabase="supabase" />

      <!-- Signed in: who, and their servers. -->
      <template v-else>
        <div v-if="!draft" class="account-who">
          <span class="account-note">{{ $t('account.signedInAs') }} <bdi class="account-strong">{{ who }}</bdi></span>
          <button type="button" class="account-link" @click="signOut">{{ $t('account.signOut') }}</button>
        </div>
        <!-- Telegram, to sign in with it on any computer: near the top, where it is seen. -->
        <!-- Once linked, one quiet line instead of the box. -->
        <p v-if="TELEGRAM_BOT && !draft && telegramLinked" class="account-note">{{ $t('account.signin.telegramLinked') }}</p>
        <section v-else-if="TELEGRAM_BOT && !draft" class="account-telegram">
          <h3 class="account-heading">{{ $t('account.signin.telegramTitle') }}</h3>
          <p class="account-note">{{ $t('account.signin.telegramHint') }}</p>
          <TelegramLogin link @done="telegramDone" />
          <p v-if="telegramNote" class="account-error" role="alert">{{ telegramNote }}</p>
        </section>
        <!-- The phone approving a QR sign-in on another screen. -->
        <AccountApprove v-if="!draft && approveRequest && supabase" :supabase="supabase" :request="approveRequest" @close="closeApprove" />

        <!-- No visible heading (the owner asked for the form alone); its name is
             still there for screen readers. -->
        <form v-if="draft" class="account-form" :aria-label="editing ? $t('account.editServer') : $t('account.addServer')" @submit.prevent="save">
          <label class="account-field">
            <span>{{ $t('account.fields.name') }}</span>
            <input :value="draft.name" type="text" required minlength="2" maxlength="24" autocapitalize="characters" @input="typeName">
          </label>
          <!-- The page's address, made from the name, and Edit for one's own. -->
          <p v-if="!idOpen" class="account-note account-page-link">
            <bdi class="account-strong" dir="ltr">{{ draftAddress }}</bdi>
            <button type="button" class="account-link" @click="idOpen = true">{{ $t('account.edit') }}</button>
          </p>
          <label v-else class="account-field">
            <span>{{ $t('account.fields.id') }}</span>
            <input
              ref="idField"
              v-model="draft.id"
              type="text"
              required
              pattern="[a-z0-9][a-z0-9\-]{1,30}[a-z0-9]"
              maxlength="32"
              autocapitalize="off"
              spellcheck="false"
              dir="ltr"
              :aria-invalid="!!idError"
              @input="customId = true; idError = ''"
            >
            <small v-if="idError" class="account-error" role="alert">{{ idError }}</small>
            <small v-else>{{ $t('account.fields.idHint') }}</small>
          </label>
          <!-- The logo, beside where it will stand: the square of the lists.
               Only once the server is approved: adding one stays short. -->
          <div v-if="approvedDraft" class="account-field">
            <span>{{ $t('account.fields.logo') }} <small class="account-optional">{{ $t('account.fields.optional') }}</small></span>
            <div class="account-logo-row">
              <span class="game-logo account-logo" :class="{ 'has-logo': !!draft.logo }">
                <img v-if="draft.logo" :src="draft.logo" alt="">
                <template v-else>{{ chronicleBadge(draft.game, draft.chronicle || '…') }}</template>
              </span>
              <input ref="logoInput" type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden @change="addLogo">
              <button type="button" class="account-link" :disabled="logoBusy" @click="logoInput?.click()">
                {{ logoBusy ? $t('account.fields.uploading') : draft.logo ? $t('account.fields.changeLogo') : `+ ${$t('account.fields.addLogo')}` }}
              </button>
              <button v-if="draft.logo" type="button" class="account-link account-danger" @click="draft.logo = null">{{ $t('account.fields.removeLink') }}</button>
            </div>
            <small v-if="logoError" class="account-error" role="alert">{{ logoError }}</small>
            <!-- A listed server keeps its old logo until the new one is looked at. -->
            <small v-else-if="draft.logo && draft.logo === servers.find((x) => x.id === editing)?.logo_pending">{{ $t('account.fields.logoReview') }}</small>
          </div>
          <!-- The carousel picture, shown as it will lie behind the card. -->
          <div v-if="approvedDraft" class="account-field">
            <span>{{ $t('account.fields.cover') }} <small class="account-optional">{{ $t('account.fields.optional') }}</small></span>
            <div class="account-logo-row">
              <span v-if="draft.cover" class="account-cover"><img :src="draft.cover" alt=""></span>
              <input ref="coverInput" type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden @change="addCover">
              <button type="button" class="account-link" :disabled="coverBusy" @click="coverInput?.click()">
                {{ coverBusy ? $t('account.fields.uploading') : draft.cover ? $t('account.fields.changeLogo') : `+ ${$t('account.fields.addCover')}` }}
              </button>
              <button v-if="draft.cover" type="button" class="account-link account-danger" @click="draft.cover = null">{{ $t('account.fields.removeLink') }}</button>
            </div>
            <small v-if="coverError" class="account-error" role="alert">{{ coverError }}</small>
            <small v-else-if="draft.cover && draft.cover === servers.find((x) => x.id === editing)?.cover_pending">{{ $t('account.fields.coverReview') }}</small>
            <small v-else>{{ $t('account.fields.coverHint') }}</small>
          </div>
          <div class="account-pair">
            <label class="account-field">
              <span>{{ $t('account.fields.game') }}</span>
              <PickField v-model="draft.game" variant="form" required :title="$t('account.fields.game')" :placeholder="$t('account.fields.choose')" :options="gameOptions" @update:model-value="pickGame" />
            </label>
            <label v-if="draft.game !== 'other'" class="account-field" :class="{ 'is-waiting': !draft.game }">
              <span>{{ $t('account.fields.chronicle') }}</span>
              <PickField v-model="chronicleChoice" variant="form" required :title="$t('account.fields.chronicle')" :placeholder="$t('account.fields.choose')" :options="chronicleOptions" />
            </label>
          </div>
          <label v-if="draft.game === 'other'" class="account-field">
            <span>{{ $t('account.fields.gameName') }}</span>
            <input v-model="draft.requested_game" type="text" required minlength="2" maxlength="40">
          </label>
          <!-- A new game may have no chronicles at all: "No chronicle" sits in
               the field, as "No rate" does in the rates'. The moderator gives
               it one when approving the game (the page address needs one). -->
          <div v-if="ownChronicle && draft.game === 'other'" class="account-field">
            <span>{{ $t('account.fields.chronicle') }}</span>
            <div class="account-rate-box">
              <input v-model="draft.chronicle" type="text" :required="!noChronicle" :disabled="noChronicle" maxlength="40" :aria-label="$t('account.fields.chronicle')">
              <span class="account-rate-end">
                <label class="account-check">
                  <input v-model="noChronicle" type="checkbox">
                  <span>{{ $t('account.fields.noChronicle') }}</span>
                </label>
              </span>
            </div>
          </div>
          <label v-else-if="ownChronicle" class="account-field">
            <span>{{ $t('account.fields.chronicleName') }}</span>
            <input v-model="draft.chronicle" type="text" required maxlength="40">
          </label>
          <div class="account-pair">
            <div class="account-field">
              <!-- The "No rates" box sits inside the field itself, at its end;
                   ticked, the number gives way to the list of words. -->
              <span>{{ noRate ? $t('account.fields.rateText') : $t('account.fields.rate') }}</span>
              <div class="account-rate-box" :class="{ 'has-select': noRate, 'has-steps': !noRate }">
                <input
                  v-if="!noRate"
                  v-model="draft.rate"
                  type="number"
                  min="0.01"
                  max="100000"
                  step="any"
                  inputmode="decimal"
                  :aria-label="$t('account.fields.rate')"
                  :placeholder="$t('account.fields.rateHint')"
                >
                <PickField v-else v-model="rateWordChoice" variant="form" :title="$t('account.fields.rateText')" :options="rateWordOptions" />
                <!-- The end of the field: − and + (round, as buttons inside a
                     field are), then the "No rates" box, side by side. -->
                <span class="account-rate-end">
                  <!-- − and + as round buttons at the end, just before the
                       "No rates" box; on phones too, which show no arrows. -->
                  <span v-if="!noRate" class="account-rate-pm">
                    <button type="button" aria-label="-1" tabindex="-1" @click="stepRate(-1)">
                      <svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true"><path d="M2 6h8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" /></svg>
                    </button>
                    <button type="button" aria-label="+1" tabindex="-1" @click="stepRate(1)">
                      <svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true"><path d="M2 6h8M6 2v8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" /></svg>
                    </button>
                  </span>
                  <label class="account-check">
                    <input v-model="noRate" type="checkbox">
                    <span>{{ $t('filter.noRates') }}</span>
                  </label>
                </span>
              </div>
              <input
                v-if="noRate && ownRateWord"
                v-model="draft.rate_text"
                type="text"
                required
                maxlength="20"
                :aria-label="$t('account.fields.rateText')"
                :placeholder="$t('account.fields.rateTextHint')"
              >
            </div>
            <label class="account-field">
              <span>{{ $t('account.fields.openDate') }}</span>
              <input v-model="draft.open_date" type="date" required>
            </label>
          </div>
          <label class="account-field">
            <span>{{ $t('account.fields.language') }} <small class="account-optional">{{ $t('account.fields.optional') }}</small></span>
            <!-- Optional: "Not specified" stores no language. A new server
                 starts as international. -->
            <PickField v-model="draft.language" variant="form" multiple :title="$t('account.fields.language')" :placeholder="$t('account.fields.notSpecified')" :options="languageOptions" />
          </label>
          <label v-if="hasOther(draft.language)" class="account-field">
            <span>{{ $t('account.fields.languageName') }}</span>
            <input v-model="draft.language_text" type="text" required minlength="2" maxlength="100">
          </label>
          <label class="account-field">
            <span>{{ $t('account.fields.url') }}</span>
            <input v-model="draft.url" type="url" required pattern="https?://.+" dir="ltr">
          </label>
          <!-- Networks, as many rows as the owner adds: the network, its
               address, and a cross to take the row away. -->
          <div class="account-field">
            <span v-if="draft.links.length">{{ $t('account.fields.links') }} <small class="account-optional">{{ $t('account.fields.optional') }}</small></span>
            <div v-for="(link, i) in draft.links" :key="i" class="account-link-row">
              <!-- "Other network…" last: one the list lacks, named below. -->
              <PickField :model-value="link.name === undefined ? link.kind : OWN" variant="form" :title="$t('account.fields.network')" :options="networkOptions" @update:model-value="pickNetwork(link, $event)" />
              <input
                v-model="link.url"
                type="url"
                required
                pattern="https://.+"
                maxlength="200"
                dir="ltr"
                :aria-label="$t('account.fields.linkAddress')"
                :placeholder="NETWORKS.find((n) => n.kind === link.kind)?.placeholder"
              >
              <button type="button" class="account-link-remove" :aria-label="$t('account.fields.removeLink')" @click="draft.links.splice(i, 1)">
                <svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
                  <line x1="5" y1="5" x2="15" y2="15" />
                  <line x1="15" y1="5" x2="5" y2="15" />
                </svg>
              </button>
              <input
                v-if="link.name !== undefined"
                v-model="link.name"
                class="account-link-name"
                type="text"
                required
                maxlength="30"
                :placeholder="$t('account.fields.networkName')"
                :aria-label="$t('account.fields.networkName')"
              >
            </div>
            <button
              v-if="draft.links.length < MAX_LINKS"
              type="button"
              class="account-link account-add-link"
              @click="draft.links.push({ kind: NETWORKS[draft.links.length % NETWORKS.length]!.kind, url: '' })"
            >+ {{ $t('account.fields.addLink') }}</button>
          </div>
          <label class="account-field">
            <span>{{ $t('account.fields.description') }} <small class="account-optional">{{ $t('account.fields.optional') }}</small></span>
            <!-- The made text sits in the field itself, greyed, until the
                 owner writes their own: what the page says either way. -->
            <!-- Three lines to start with, growing with what is written (or with
                 the greyed made text), so an empty field takes little room. -->
            <textarea v-model="draft.description" class="account-description" rows="3" maxlength="2000" :placeholder="aboutPreview" @input="grow" />
          </label>
          <div class="account-image-row">
            <input ref="imageInput" type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden @change="addImage">
            <button type="button" class="account-link" :disabled="uploading" @click="imageInput?.click()">
              {{ uploading ? $t('account.fields.uploading') : `+ ${$t('account.fields.addImage')}` }}
            </button>
            <span v-if="imageError" class="account-error" role="alert">{{ imageError }}</span>
          </div>
          <!-- With a link in the description, how the page will show it: a
               YouTube player, a picture, a link. -->
          <div v-if="/https?:\/\//.test(draft.description ?? '')" class="account-field">
            <span>{{ $t('account.fields.preview') }}</span>
            <RichDescription class="account-description-preview" :text="draft.description ?? ''" />
          </div>
          <!-- The reward for a vote, folded: most owners set it up once, if at all. -->
          <details v-if="approvedDraft" class="account-reward" :open="reward.enabled || undefined">
            <summary>{{ $t('account.reward.title') }} <small class="account-optional">{{ $t('account.fields.optional') }}</small></summary>
            <p class="account-note">{{ $t('account.reward.hint') }}</p>
            <!-- For the owner, not their developer (9 December 2026): the
                 three steps in plain words; the exact format is under "How
                 it works" below. -->
            <div class="account-reward-steps">
              <p class="account-heading">{{ $t('account.reward.stepsTitle') }}</p>
              <ol>
                <li>
                  {{ $t('account.reward.step1') }}
                  <a class="account-link" :href="`${$config.app.baseURL}postback/mmotop-vote.php`" download="mmotop-vote.php">{{ $t('account.reward.example') }}</a>
                </li>
                <li>{{ $t('account.reward.step2') }}</li>
                <li>{{ $t('account.reward.step3') }}</li>
              </ol>
              <p class="account-note">
                {{ $t('account.reward.stepAlt') }}
                <a class="account-link" :href="`${$config.app.baseURL}postback/mmotop-votes-list.php`" download="mmotop-votes-list.php">{{ $t('account.reward.exampleList') }}</a>
              </p>
            </div>
            <label class="account-check">
              <input v-model="reward.enabled" type="checkbox">
              <span>{{ $t('account.reward.on') }}</span>
            </label>
            <label class="account-field">
              <span>{{ $t('account.reward.url') }} <small class="account-optional">{{ $t('account.reward.urlOptional') }}</small></span>
              <input v-model="reward.url" type="url" pattern="https://.+" maxlength="300" dir="ltr" placeholder="https://…">
            </label>
            <div class="account-field">
              <span>{{ $t('account.reward.secret') }}</span>
              <template v-if="reward.secret">
                <div class="account-secret-row">
                  <input :value="reward.secret" type="text" readonly dir="ltr" :aria-label="$t('account.reward.secret')" @focus="($event.target as HTMLInputElement).select()">
                  <button type="button" class="account-link" @click="copySecret">{{ copied ? $t('account.reward.copied') : $t('account.reward.copy') }}</button>
                </div>
                <small>{{ $t('account.reward.secretHint') }}</small>
                <button type="button" class="account-link account-new-secret" @click="newSecret">{{ $t('account.reward.newSecret') }}</button>
              </template>
              <small v-else>{{ $t('account.reward.afterSave') }}</small>
            </div>
            <!-- The other way: the game server reads who voted by itself. -->
            <div v-if="reward.secret && editing" class="account-field">
              <span>{{ $t('account.reward.listTitle') }}</span>
              <div class="account-secret-row">
                <input :value="voteListUrl" type="text" readonly dir="ltr" :aria-label="$t('account.reward.listTitle')" @focus="($event.target as HTMLInputElement).select()">
                <button type="button" class="account-link" @click="copyList">{{ listCopied ? $t('account.reward.copied') : $t('account.reward.copy') }}</button>
              </div>
              <small>{{ $t('account.reward.listHint') }}</small>
              <a class="account-link account-example" :href="`${$config.app.baseURL}postback/mmotop-votes-list.php`" download="mmotop-votes-list.php">{{ $t('account.reward.exampleList') }}</a>
            </div>
            <!-- A test sent now, and what became of the last ones. -->
            <div class="account-field">
              <button type="button" class="account-button account-button-quiet" :disabled="testing" @click="sendTest">{{ $t('account.reward.test') }}</button>
              <small>{{ $t('account.reward.testHint') }}</small>
              <p v-if="testResult" :class="testOk ? 'account-ok' : 'account-error'" role="status">{{ testResult }}</p>
            </div>
            <div class="account-field">
              <span>{{ $t('account.reward.log') }}</span>
              <p v-if="!postbackLog.length" class="account-note">{{ $t('account.reward.logEmpty') }}</p>
              <ul v-else class="account-postback-log">
                <li v-for="row in postbackLog" :key="row.id">
                  <span class="account-note">{{ logTime(row.sent_at) }}</span>
                  <bdi class="account-strong">{{ row.nickname }}</bdi>
                  <span v-if="row.test" class="account-note">({{ $t('account.reward.logTest') }})</span>
                  <span v-else-if="row.attempt > 1" class="account-note">({{ $t('account.reward.logRetry', { n: row.attempt - 1 }) }})</span>
                  <span class="account-postback-status" :class="row.status >= 200 && row.status < 300 ? 'is-ok' : 'is-bad'">{{ row.status ? row.status : $t('account.reward.logNone') }}</span>
                </li>
              </ul>
            </div>
            <details class="account-reward-how">
              <summary>{{ $t('account.reward.how') }}</summary>
              <pre dir="ltr">POST {{ reward.url.trim() || 'https://…' }}
Content-Type: application/json
X-MMOTOP-Signature: hex(HMAC-SHA256(secret,
  "server_id:nickname:vote_id:voted_at"))

{"server_id": "{{ draft.id || '…' }}", "nickname": "Player",
 "vote_id": 123, "voted_at": "2026-11-05T12:00:00Z"}

Test: "nickname": "TEST", "vote_id": 0, "test": true
Answer 200 when the reward is given.
No answer, 5xx or 429: sent again after 1, 5, 15
and 40 min with the same vote_id — reward each
vote_id once.

Vote list (instead of, or as well as, the above):
GET …/votes-list?server={{ editing || '…' }}&key=…[&since=N][&format=json]
1042;2026-11-06T10:15:02.123Z;Dreamer</pre>
              <!-- A ready receiver for Lineage II packs (public/postback/). -->
              <a class="account-link account-example" :href="`${$config.app.baseURL}postback/mmotop-vote.php`" download="mmotop-vote.php">{{ $t('account.reward.example') }}</a>
            </details>
          </details>
          <p v-if="editing" class="account-note">{{ $t('account.recheck') }}</p>
          <p v-if="error" class="account-error" role="alert">{{ error }}</p>
          <div class="account-actions-row">
            <button type="submit" class="account-button" :disabled="busy">{{ $t('account.save') }}</button>
            <button type="button" class="account-link" @click="cancel">{{ $t('account.cancel') }}</button>
          </div>
        </form>

        <template v-else>
          <p v-if="notice" class="account-notice" role="status">{{ notice }}</p>
          <p v-if="loadingServers && !servers.length" class="account-note" role="status">{{ $t('account.loading') }}</p>
          <p v-else-if="!servers.length" class="account-lead">{{ $t('account.noServers') }}</p>
          <ul v-else class="account-servers">
            <li v-for="s in servers" :key="s.id" class="account-server">
              <div class="account-server-main">
                <span class="account-strong">{{ s.name }}</span>
                <span class="account-note">{{ gameById(s.game)?.name ?? s.requested_game ?? s.game }} · {{ s.chronicle }}</span>
              </div>
              <span class="account-status" :class="`status-${s.status}`">{{ $t(`account.status.${s.status}`) }}</span>
              <p v-if="s.moderation_note && (s.status === 'rejected' || s.status === 'hidden')" class="account-error account-reason">{{ $t('account.reason', { note: s.moderation_note }) }}</p>
              <ServerStats v-if="s.status === 'approved' && supabase" class="account-server-stats" :supabase="supabase" :server-id="s.id" :votes="standing[s.id]?.votes ?? 0" :rank="standing[s.id]?.rank ?? null" />
              <!-- Its page's address, to share; shown here rather than in
                   the form. A link once the server is on the site. -->
              <a v-if="s.status === 'approved' && s.game !== 'other'" class="account-address" :href="pageAddress(s)" target="_blank" rel="noopener" dir="ltr">{{ pageAddress(s).replace(/^https:\/\//, '') }}</a>
              <span v-else-if="s.game !== 'other'" class="account-address" dir="ltr">{{ pageAddress(s).replace(/^https:\/\//, '') }}</span>
              <div class="account-server-tools">
                <button type="button" class="account-link" @click="editServer(s)">{{ $t('account.edit') }}</button>
                <button type="button" class="account-link account-danger" @click="remove(s)">{{ $t('account.delete') }}</button>
              </div>
            </li>
          </ul>
          <p v-if="error" class="account-error" role="alert">{{ error }}</p>
          <button type="button" class="account-button" @click="addServer">{{ $t('account.addServer') }}</button>
          <p class="account-note">{{ $t('account.moderation') }}</p>
          <!-- The account itself: its email, and deleting it. -->
          <details class="account-reward account-settings" @toggle="loadWays">
            <summary>{{ $t('account.settings.title') }}</summary>
            <!-- The ways into the account, each one that can go with Unlink. -->
            <div class="account-field">
              <span>{{ $t('account.settings.ways') }}</span>
              <ul class="account-postback-log account-ways">
                <li v-for="w in wayRows" :key="w.id">
                  <span class="account-strong">{{ w.name }}</span>
                  <span class="account-note" :dir="w.id === 'email' ? 'ltr' : undefined">{{ w.id === 'email' ? session?.user.email : w.on ? $t('account.settings.linked') : $t('account.settings.notLinked') }}</span>
                  <button v-if="w.on && w.id !== 'email' && ways?.email" type="button" class="account-link account-danger admin-moderator-remove" :disabled="busy" @click="unlink(w.id, w.name)">{{ $t('account.settings.unlink') }}</button>
                </li>
              </ul>
              <small>{{ $t('account.settings.howLink') }}</small>
              <small v-if="waysNote" :class="waysFailed ? 'account-error' : 'account-ok'" role="status">{{ waysNote }}</small>
            </div>
            <!-- An account made with Telegram gets its first real email here; any other changes its email. -->
            <div class="account-field">
              <span>{{ $t(telegramOnly ? 'account.settings.addEmail' : 'account.settings.changeEmail') }}</span>
              <small v-if="telegramOnly">{{ $t('account.settings.addEmailHint') }}</small>
              <form class="account-secret-row" @submit.prevent="sendEmailCode">
                <input v-model="claimEmail" type="email" autocomplete="email" :placeholder="$t('account.settings.newEmail')" :aria-label="$t('account.settings.newEmail')" required>
                <button type="submit" class="account-link" :disabled="busy">{{ $t('account.settings.sendCode') }}</button>
              </form>
              <form v-if="claimSentTo" class="account-secret-row" @submit.prevent="confirmEmailCode">
                <input v-model="claimCode" class="account-code" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="8" dir="ltr" :aria-label="$t('account.signin.code')" required>
                <button type="submit" class="account-link" :disabled="busy">{{ $t('account.settings.confirm') }}</button>
              </form>
              <small v-if="claimNote" :class="claimFailed ? 'account-error' : 'account-ok'" role="status">{{ claimNote }}</small>
            </div>
            <div class="account-field">
              <button type="button" class="account-link account-danger" :disabled="busy" @click="deleteAccount">{{ $t('account.settings.delete') }}</button>
              <small v-if="deleteNote" class="account-error" role="alert">{{ deleteNote }}</small>
            </div>
          </details>
          <LazyAdminModerators v-if="isAdmin && supabase" :supabase="supabase" :me="session?.user.id ?? ''" />
          <LazyAdminQueue v-if="isAdmin && supabase" :supabase="supabase" />
          <LazyAdminVotes v-if="isAdmin && supabase" :supabase="supabase" />
        </template>
      </template>

      <p v-if="error && !session" class="account-error" role="alert">{{ error }}</p>
    </div>
  </GamePanel>
</template>

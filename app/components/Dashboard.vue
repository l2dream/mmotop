<script setup lang="ts">
import { bcp47, localeByCode, SERVER_LANGUAGES } from '~/i18n/locales'
import { GAMES, gameById, chronicleShort } from '~/data/games'
import { SERVERS, serverPath, type Server } from '~/data/servers'
import { isSection, type SectionId } from '~/data/sections'
import { REC_DATES, REC_RULES, type RecRule } from '~/data/recommendations'
import { ogImagePath } from '~/data/og'
import { parseSort, sortParam, sortServers, type SortKey } from '~/data/sorting'
import { chronicleLanding, rateLanding, rateSlug as rateLandingSlug, landingAt, indexable } from '~/data/landing'

/**
 * The whole site: the home page with its five panels — for every game, or,
 * given `game`, for one, at its own address (/lineage2/); given `section`,
 * one of those lists on its own page, in full; given `serverId`, one
 * server's page. A game's page given `chronicle` or `rate` as well is that
 * game's chronicle or rate page (/lineage2/interlude/, /lineage2/x50/; see
 * data/landing.ts): the same page with that filter set.
 * All share the header, search, filters and category bar, so a filter set on
 * the home page still applies after View more, and the other way round.
 */
const props = defineProps<{ section?: SectionId, serverId?: string, game?: string, chronicle?: string, rate?: number, account?: boolean, legal?: 'privacy' | 'terms' }>()

const { t, locale } = useI18n()
const { currentYear, serverSubtitle, rateLabel } = useServerFormat()

// Every row on the page comes from app/data/servers.ts; the games, their
// chronicles and the category bar come from app/data/games.ts.

const categories = ['all', ...GAMES.map((g) => g.id)]

function categoryLabel(category: string) {
  return category === 'all' ? t('categories.all') : gameById(category)?.name ?? category
}

const VISIBLE_CATEGORIES = 6
const visibleCategories = computed(() => categories.slice(0, VISIBLE_CATEGORIES))
const hiddenCategories = computed(() => categories.slice(VISIBLE_CATEGORIES))

/**
 * A category picked from the More menu used to leave no trace in the bar: the
 * menu closed and nothing visible said which game was selected. The More
 * button takes the category's name instead, and stays highlighted.
 */
const activeHidden = computed(() => hiddenCategories.value.includes(activeCategory.value))

const SERVER_BY_ID = new Map(SERVERS.map((server) => [server.id, server]))
/**
 * A server not on the site yet, shown on the account page as its own page
 * would show it (/account/?preview=<id>, from the moderation queue): read
 * from the database, which lets only an admin or the server's owner see a
 * server that is not approved.
 */
const previewServer = ref<Server | null>(null)
const server = computed(() => previewServer.value ?? (props.serverId ? SERVER_BY_ID.get(props.serverId) : undefined))
/**
 * A page that is not a list: a server's, or the account page. The header's
 * search and filters lead from it to the home page rather than narrowing
 * anything here.
 */
const standalone = computed(() => !!server.value || !!props.account || !!props.legal)

/**
 * Today's date, for splitting COMING SOON from ALREADY STARTED. It starts as
 * the build date so the prerendered HTML and the first client render agree,
 * then becomes the visitor's own date on mount — otherwise a server would
 * stay "coming soon" until the next deploy, however long ago it opened.
 */
const today = ref(useRuntimeConfig().public.buildDate as string)
function localISODate(d = new Date()) {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

// A random pick, so the panel can surface servers that hold no place in the
// vote ranking and have no launch date to show. Drawn in the browser rather
// than at build time: a static build would freeze one "random" set into the
// HTML and every visitor would see it until the next deploy.
//
// The whole pool is shuffled and kept, and the panel takes the first three
// that pass the filters. It used to pick three and filter afterwards, so with
// Version = High-Five (three servers of ten) roughly three loads in ten showed
// "No games match" while three matching servers sat unpicked in the pool.
//
// Kept in useState so the pick survives a language switch rather than being
// redrawn — a visitor comparing two languages should see the same servers.
const RANDOM_PICK = 3
// Ids rather than the servers themselves: useState is serialised into the
// page payload, and there is no reason to ship every server twice.
const shuffledPool = useState<string[]>('dash-shuffled-pool', () => SERVERS.map((s) => s.id))
const hasShuffled = useState('dash-has-shuffled', () => false)
// Counts deliberate shuffles only, so the button's half-turn answers a click
// and not every page load and every language change.
const shuffleTurns = useState('dash-shuffle-turns', () => 0)

function shufflePool() {
  const pool = SERVERS.map((s) => s.id)
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[pool[i], pool[j]] = [pool[j]!, pool[i]!]
  }
  shuffledPool.value = pool
  hasShuffled.value = true
}

function shuffleGames() {
  shufflePool()
  shuffleTurns.value++
}

// Held outside the component: switching language rebuilds this page, and
// everything the visitor deliberately set would be thrown away with it.
// See useDashboardState for the full reasoning.
const {
  dark, query, activeCategory,
  filters, customRateActive, customRateMin, customRateMax
} = useDashboardState()

/**
 * On the home page the chosen game is the address itself: / is every game,
 * /lineage2/ is Lineage II. Set here, before anything renders, so the
 * prerendered page of each game already shows that game's lists.
 */
const homeLike = !props.section && !props.serverId && !props.account && !props.legal
if (homeLike) {
  activeCategory.value = props.game ?? 'all'
  // A chronicle's or a rate's page sets its filter the same way. Any other
  // page of the kind clears what those addresses carry: otherwise /lineage2/,
  // reached from /lineage2/interlude/, would keep Interlude set and the
  // address would follow it straight back there.
  filters.value.version = props.game && props.chronicle ? versionKey(props.game, props.chronicle) : ''
  if (props.rate != null) {
    filters.value.rates = []
    customRateActive.value = true
    customRateMin.value = customRateMax.value = String(props.rate)
  } else if (props.game && exactRate() != null && rateLanding(props.game, exactRate()!)) {
    customRateActive.value = false
    customRateMin.value = customRateMax.value = ''
  }
}

const showMore = ref(false)
const searchInput = ref<HTMLInputElement | null>(null)
const moreWrap = ref<HTMLElement | null>(null)
const categoryBar = ref<HTMLElement | null>(null)

/**
 * Which ends of the category bar have more games past them. On a phone the
 * bar shows two or three games and simply stopped mid-word, with nothing to
 * say it scrolls. Each end now fades while there is more beyond it, and only
 * then: a bar that fits, as on a wide screen, has no fade at all.
 *
 * Math.abs because in a right-to-left page scrollLeft counts down from zero.
 */
const barFade = ref({ start: false, end: false })
function updateBarFade() {
  const bar = categoryBar.value
  if (!bar) return
  const pos = Math.abs(bar.scrollLeft)
  const max = bar.scrollWidth - bar.clientWidth
  barFade.value = { start: pos > 1, end: pos < max - 1 }
}
/**
 * Brings the chosen game into view in the bar. On a phone the bar shows two
 * or three names; a game picked from More, or opened by its address (/pw/),
 * sat off the end of the strip — chosen, lit, but nowhere to be seen. The
 * strip scrolls just far enough to show it, with a little room beside it;
 * smoothly after a pick, at once on arrival. Only the strip moves, never the
 * page (scrollIntoView would).
 */
function revealActiveCategory(smooth: boolean) {
  const bar = categoryBar.value
  const active = bar?.querySelector<HTMLElement>('.category.active')
  if (!bar || !active) return
  const b = bar.getBoundingClientRect()
  const a = active.getBoundingClientRect()
  const room = 24
  let by = 0
  if (a.left < b.left + room) by = a.left - b.left - room
  else if (a.right > b.right - room) by = a.right - b.right + room
  if (by) bar.scrollBy({ left: by, behavior: smooth ? 'smooth' : 'instant' })
}
// Picking a game from More writes its name on the button, which changes the
// bar's width.
watch(activeCategory, () => nextTick(() => { updateBarFade(); revealActiveCategory(true) }))
const moreButton = ref<HTMLButtonElement | null>(null)
const moreDropdownEl = ref<HTMLElement | null>(null)
const dropdownPos = ref<PopupPlacement>({ top: 0, left: 0, maxHeight: 360 })

/**
 * The Version list, grouped by game — "Classic" alone would not say which
 * game's. With a category chosen it narrows to that game's chronicles, and the
 * value carries the game too, so two games can share a chronicle name.
 */
const versionGroups = computed(() =>
  GAMES.filter((g) => activeCategory.value === 'all' || g.id === activeCategory.value)
    .map((g) => ({ id: g.id, name: g.name, chronicles: g.chronicles.map((c) => c.name) }))
)
function versionKey(gameId: string, chronicle: string) {
  return `${gameId}:${chronicle}`
}
// The same lists in the shape of the filter's own pickers (PickField).
const versionPickGroups = computed(() => versionGroups.value.map((g) => ({
  label: g.name,
  options: g.chronicles.map((c) => ({ value: versionKey(g.id, c), label: c }))
})))

// Game and Version stay in step both ways. A version belongs to one game, so
// choosing it first sets the game to match; the game used to stay on "All
// games" beside it. Changing the game away from that version — to another
// game or to all of them — drops the version, which would otherwise silently
// empty every panel or contradict the game shown.
watch(() => filters.value.version, (v) => {
  if (v) activeCategory.value = v.slice(0, v.indexOf(':'))
})
watch(activeCategory, (category) => {
  const v = filters.value.version
  if (v && !v.startsWith(`${category}:`)) filters.value.version = ''
})

/**
 * Each tier holds the rates above its min up to and including its max, so a
 * shared boundary belongs to the lower one: x5 is in x0–x5, not x5–x10. The
 * old tiers ran 1–5, 6–10 and so on, which left a decimal rate such as x5.5
 * in none of them.
 */
const rateTiers = [
  { label: 'x0–x5', min: 0, max: 5 },
  { label: 'x5–x10', min: 5, max: 10 },
  { label: 'x10–x100', min: 10, max: 100 },
  { label: 'x100–x1000', min: 100, max: 1000 },
  { label: 'x1000+', min: 1000, max: Infinity }
]
/** Kept in filters.rates beside the tier labels; matches servers with no rate. */
const NO_RATE = 'none'


// The browser's own date and year replace the build's on mount: a server
// would otherwise stay "coming soon" until the next deploy, and a year label
// linger past New Year.
onMounted(() => {
  currentYear.value = new Date().getFullYear()
  today.value = localISODate()
  // Drawn after hydration, so each visit gets its own pick — and only once per
  // visit, so switching language keeps it.
  if (!hasShuffled.value) shufflePool()
})


const customMin = computed(() => {
  const n = parseFloat(customRateMin.value)
  return Number.isFinite(n) ? n : null
})
const customMax = computed(() => {
  const n = parseFloat(customRateMax.value)
  return Number.isFinite(n) ? n : null
})
const customRateSet = computed(() => customMin.value != null || customMax.value != null)

/**
 * The range in the order it means, whichever box each number went into.
 * Typed as 500 – 100 it used to be read literally, match nothing, and empty
 * every panel with no hint as to why.
 */
const customRange = computed(() => {
  const lo = customMin.value
  const hi = customMax.value
  if (lo != null && hi != null && lo > hi) return { lo: hi, hi: lo }
  return { lo, hi }
})
const rateFilterActive = computed(() => filters.value.rates.length > 0 || (customRateActive.value && customRateSet.value))

const filterOpen = ref(false)

/**
 * Apply lights up once something in the popup differs from how it was when
 * the popup opened (the filters apply as they change; Apply just closes it,
 * so lit means "there is something to apply").
 */
const filterSnapshot = ref('')
const filterState = () => JSON.stringify([activeCategory.value, filters.value, customRateActive.value, customRateMin.value, customRateMax.value])
const filtersChanged = computed(() => filterOpen.value && filterState() !== filterSnapshot.value)
watch(filterOpen, (open) => { if (open) filterSnapshot.value = filterState() })
const filterButtonEl = ref<HTMLElement | null>(null)
const filterPopupEl = ref<HTMLElement | null>(null)
const filterPos = ref<PopupPlacement>({ top: 0, left: 0, maxHeight: 600 })

// The game counts too: the popup has a Game field, and a narrowed game with
// no badge looked like no filter at all. A version already implies its game,
// so the two together count once.
const activeFilterCount = computed(
  () =>
    (filters.value.version || activeCategory.value !== 'all' ? 1 : 0) +
    (rateFilterActive.value ? 1 : 0) +
    (filters.value.language ? 1 : 0)
)

/**
 * The server languages to filter by, the page's own first: someone reading
 * in Portuguese most likely looks for a Portuguese server.
 */
const languageOptions = computed(() => {
  const own = locale.value.split('-')[0]
  return [...SERVER_LANGUAGES].sort((a, b) => Number(b.code === own) - Number(a.code === own))
})
const languagePickOptions = computed(() => [
  { value: '', label: t('filter.allLanguages') },
  { value: 'intl', label: t('server.international') },
  ...languageOptions.value.map((l) => ({ value: l.code, label: l.name, lang: l.code }))
])
const gamePickOptions = computed(() => [
  { value: 'all', label: t('filter.allGames') },
  ...GAMES.map((g) => ({ value: g.id, label: g.name }))
])

function matchesFilters(server: Server) {
  if (filters.value.version && versionKey(server.game, server.chronicle) !== filters.value.version) return false
  // A server's languages are a comma list ("en,ru"): it is found by each.
  // An international one ("intl", or "intl,en,sk" with its main languages
  // named), or one from before languages were named ("multi"), counts as
  // one in every language. Chosen itself, "International" finds only those.
  const lang = filters.value.language
  const spoken = (server.language ?? '').split(',')
  if (lang && !spoken.includes(lang) && (lang === 'intl' || (!spoken.includes('intl') && server.language !== 'multi'))) return false
  if (rateFilterActive.value) {
    const rate = server.rate
    if (rate == null) return filters.value.rates.includes(NO_RATE)
    const inPreset = filters.value.rates.some((label) => {
      const tier = rateTiers.find((t) => t.label === label)
      return tier && rate > tier.min && rate <= tier.max
    })
    const inCustom =
      customRateActive.value &&
      customRateSet.value &&
      (customRange.value.lo == null || rate >= customRange.value.lo) &&
      (customRange.value.hi == null || rate <= customRange.value.hi)
    if (!inPreset && !inCustom) return false
  }
  return true
}

function toggleRateFilter(label: string) {
  const idx = filters.value.rates.indexOf(label)
  if (idx === -1) filters.value.rates.push(label)
  else filters.value.rates.splice(idx, 1)
}

/**
 * The From/To fields appear under the chips, and on a phone held sideways
 * that is below the bottom of the popup — or just under the pinned
 * Reset/Apply bar: tapping Custom seemed to do nothing until you scrolled.
 * The popup now scrolls just far enough to show them above that bar.
 *
 * By hand rather than scrollIntoView: the fields are technically inside the
 * popup's box while hidden under the sticky bar, so "nearest" did nothing.
 * Only the popup moves, never the page, and nothing is focused, which on a
 * phone would put the keyboard over everything.
 */
const customRateEl = ref<HTMLElement | null>(null)
async function toggleCustomRate() {
  customRateActive.value = !customRateActive.value
  if (!customRateActive.value) return
  await nextTick()
  const popup = filterPopupEl.value
  const fields = customRateEl.value
  const bar = popup?.querySelector('.filter-popup-actions')
  if (!popup || !fields || !bar) return
  const overlap = fields.getBoundingClientRect().bottom - bar.getBoundingClientRect().top + 8
  if (overlap > 0) popup.scrollBy({ top: overlap, behavior: 'smooth' })
}

// Clears the game as well — it is a field in this popup like the others. The
// category bar shares the same state, so it goes back to "All" with it.
function resetFilters() {
  activeCategory.value = 'all'
  filters.value.version = ''
  filters.value.rates = []
  filters.value.language = ''
  customRateActive.value = false
  customRateMin.value = ''
  customRateMax.value = ''
}

/**
 * The filters live in the address as well, so a reload — or a link someone
 * was sent — comes back with them set:
 *
 *   ?game=wow&version=WotLK 3.3.5a&rate=0-5,none&min=2&max=50&q=frost
 *
 * The search text rides along as q, so a reload keeps what was typed too.
 *
 * The address rather than localStorage, so the site still opens unfiltered
 * when someone simply comes back to it, and a filtered view can be shared.
 * Rate tiers go in as "0-5" rather than their "x0–x5" labels, which would
 * travel as %E2%80%93. Anything unknown in the address is ignored.
 *
 * Read once on mount, then written back with router.replace on every change,
 * so the back button is not filled with one entry per click. The prerendered
 * page has no filters, so a filtered reload shows everything for the moment
 * before the script runs; a static host cannot do better without rendering
 * each combination ahead of time.
 */
const route = useRoute()
const router = useRouter()

const rateSlug = (label: string) => label === NO_RATE ? 'none' : label.replace(/x/g, '').replace('–', '-')
const RATE_BY_SLUG = new Map([...rateTiers.map((r) => r.label), NO_RATE].map((label) => [rateSlug(label), label]))

function firstParam(v: unknown): string {
  const x = Array.isArray(v) ? v[0] : v
  return typeof x === 'string' ? x : ''
}

function restoreFiltersFromUrl() {
  const q = route.query
  const game = firstParam(q.game)
  let chronicle = firstParam(q.version)
  const rates = firstParam(q.rate).split(',').map((r) => RATE_BY_SLUG.get(r)).filter((r): r is string => !!r)
  let min = firstParam(q.min), max = firstParam(q.max)
  const text = firstParam(q.q)
  const lang = firstParam(q.lang)
  // An address with no filter in it — the bare page, or a language switch,
  // whose links carry no query — leaves the state as it is.
  if (!game && !chronicle && !rates.length && !min && !max && !text && !lang) return
  // On a chronicle's or a rate's page that filter is in the path instead.
  chronicle ||= props.chronicle ?? ''
  if (props.rate != null && !min && !max) min = max = String(props.rate)

  const g = gameById(game || props.game || '')
  activeCategory.value = g ? g.id : 'all'
  filters.value.version = g?.chronicles.some((c) => c.name === chronicle) ? versionKey(g.id, chronicle) : ''
  filters.value.rates = rates
  filters.value.language = SERVER_LANGUAGES.some((l) => l.code === lang) ? lang : ''
  customRateActive.value = !!(min || max)
  customRateMin.value = min
  customRateMax.value = max
  query.value = text
}

function filtersToQuery(withGame = true) {
  const params: Record<string, string> = {}
  if (withGame && activeCategory.value !== 'all') params.game = activeCategory.value
  const v = filters.value.version
  if (v) params.version = v.slice(v.indexOf(':') + 1)
  if (filters.value.rates.length) params.rate = filters.value.rates.map(rateSlug).join(',')
  if (filters.value.language) params.lang = filters.value.language
  if (customRateActive.value) {
    if (customRateMin.value) params.min = customRateMin.value
    if (customRateMax.value) params.max = customRateMax.value
  }
  if (query.value.trim()) params.q = query.value
  return params
}

// Other parameters in the address (utm tags and the like) are kept as found.
//
// A server's page has no list for the filters to narrow, so there a change to
// them — a category picked, filters applied, a search sent — goes to the home
// page with the filters set, which is where they have something to show.
//
// While the filter popup is open the move waits for it to close (Apply, a
// tap outside, Escape): picking a game there changes the filters at once,
// and leaving straight away took the popup from under the visitor halfway
// through setting it.
//
// On the home page the game is the address (see homeLike), so choosing one
// moves to its page — a step in history, so Back returns to the last game —
// and the rest of the filters ride along in the query.
let leaveWhenFilterCloses = false
const withSlash = (path: string) => path.replace(/\/?$/, '/')

/** The rate when From and To are one and the same number and nothing else
 *  narrows the rate: what a rate's page (/lineage2/x50/) stands for. */
function exactRate(): number | null {
  if (!customRateActive.value || filters.value.rates.length) return null
  const lo = parseFloat(customRateMin.value), hi = parseFloat(customRateMax.value)
  return Number.isFinite(lo) && lo === hi ? lo : null
}

/**
 * The home page for a game as the filters stand: /, the game's own page, or
 * — when the filters are exactly what one stands for — its chronicle's or
 * rate's page, so choosing Interlude in the filters lands on
 * /lineage2/interlude/. Whatever the path carries is left out of the query.
 */
function homeLocationFor(game: string) {
  const query = filtersToQuery(false)
  if (game === 'all') return { path: withSlash(localePath('/')), query }
  const v = filters.value.version
  const chronicle = v.startsWith(`${game}:`) ? v.slice(v.indexOf(':') + 1) : ''
  if (!chronicle) delete query.version
  const rate = exactRate()
  const landing = chronicle
    ? chronicleLanding(game, chronicle)
    : rate != null ? rateLanding(game, rate) : undefined
  if (landing?.chronicle) delete query.version
  if (landing?.rate != null) {
    delete query.min
    delete query.max
  }
  return { path: withSlash(localePath(landing ? `/${game}/${landing.slug}` : `/${game}`)), query }
}
const homeLocation = () => homeLocationFor(activeCategory.value)

function writeFiltersToUrl(initial = false) {
  const { game: _g, version: _v, rate: _r, min: _n, max: _x, q: _q, lang: _l, ...rest } = route.query
  const home = homeLocation()
  const leaves = standalone.value || (homeLike && withSlash(route.path) !== home.path)
  if (leaves) {
    // With the filter or the More menu open, or its history step still
    // being taken back: leaving now would be undone by the step back.
    if (filterOpen.value || filterStep || filterStepClosing) {
      leaveWhenFilterCloses = true
      return
    }
    // An old /?game=… address, read on arrival, is put right in place
    // rather than leaving a step behind.
    if (initial) router.replace({ ...home, query: { ...rest, ...home.query }, hash: route.hash })
    else router.push(home)
    return
  }
  // The path is given with its trailing slash: left to the router, a
  // replace that only changes the query wrote /top?game=… without it, which
  // GitHub Pages answers with a redirect on the next reload.
  router.replace({
    path: withSlash(route.path),
    query: { ...rest, ...(homeLike ? home.query : filtersToQuery()) },
    hash: route.hash
  })
}

// onNuxtReady, not onMounted. A prerendered page hydrates under the path it
// was rendered at, query-less, and Nuxt only puts the real address back once
// the app has fully loaded. Read at mount, the query wasn't there yet; written
// at mount, Nuxt's restore then overwrote it, so a second reload lost them.
//
// The watcher is created here in setup, gated on urlReady, rather than inside
// the onNuxtReady callback: that callback runs outside the component, so a
// watcher made there was never stopped, and every language switch — which
// remounts this page — left one more behind, all writing the same address.
watch(filterOpen, (open) => {
  if (open || !leaveWhenFilterCloses) return
  // The filter's history step is still to be taken back (this watcher runs
  // before the one that does it); afterFilterStep leaves once it is gone.
  if (filterStep || filterStepClosing) return
  leaveWhenFilterCloses = false
  writeFiltersToUrl()
})

/**
 * The phone's Back button closes the filter or the More menu instead of
 * leaving the page, as it closes the lists opened from the filter
 * (PickField). Opening either on a phone adds a step to the history, a copy
 * of the router's own entry marked as theirs; Back takes it away and they
 * close. Closed any other way — Apply, a game chosen, a tap outside, the
 * button — the step is taken back by hand.
 *
 * The filters change the address while the filter is open, and those
 * changes land on the step; taking it back returns the address to what it
 * was before. So once it is gone the address is put back to the latest one
 * (or, where the filter leads to the home page, that is done now).
 */
let filterStep = false
let filterStepClosing = false
let filterStepPath = ''
const overlayOpen = computed(() => filterOpen.value || showMore.value)
watch(overlayOpen, (open) => {
  if (open && !filterStep && window.innerWidth <= 700) {
    window.history.pushState({ ...(window.history.state ?? {}), filterSheet: true }, '')
    filterStep = true
    filterStepPath = route.fullPath
  } else if (!open && filterStep) {
    filterStep = false
    filterStepClosing = true
    window.history.back()
  }
})
watch(() => route.fullPath, (path) => { if (filterStep) filterStepPath = path })
function onFilterPopState(event: PopStateEvent) {
  // A list opened from the filter closing: the filter's own step is still
  // the one standing.
  if ((event.state as { filterSheet?: boolean } | null)?.filterSheet) return
  if (filterStepClosing) {
    filterStepClosing = false
    afterFilterStep()
  } else if (filterStep) {
    filterStep = false
    filterOpen.value = false
    showMore.value = false
    afterFilterStep()
  }
}
function afterFilterStep() {
  // Once the router has settled the step back — its route matches the
  // address bar again (or after a third of a second at most). A navigation
  // started before that was dropped in favour of the step's.
  let tries = 0
  const settled = () => decodeURI(route.fullPath) === decodeURI(location.pathname + location.search)
  const wait = (fn: () => void) => (settled() || tries++ > 20 ? fn() : setTimeout(() => wait(fn), 16))
  setTimeout(() => wait(() => {
    if (unmounted) return
    if (leaveWhenFilterCloses) {
      leaveWhenFilterCloses = false
      writeFiltersToUrl()
    } else if (filterStepPath && decodeURI(location.pathname + location.search) !== decodeURI(filterStepPath)) {
      // The address bar, not route: the router may not have caught up with
      // the step back yet, and so takes the latest address for the current
      // one — hence force, or it would call the replace a repeat and skip it.
      const to = router.resolve(filterStepPath)
      router.replace({ path: to.path, query: to.query, hash: to.hash, force: true })
    }
  }), 0)
}
onMounted(() => window.addEventListener('popstate', onFilterPopState))

async function loadPreview() {
  const id = props.account && typeof route.query.preview === 'string' ? route.query.preview : ''
  if (!id) {
    previewServer.value = null
    return
  }
  const client = await useSupabase()
  const { data: r } = await client.from('servers')
    .select('id, name, game, requested_game, chronicle, rate, rate_text, url, open_date, listed_at, description, language, language_text, links, logo, logo_pending, reward')
    .eq('id', id).maybeSingle()
  if (!r) {
    previewServer.value = null
    return
  }
  // The shape the build makes of a listed server (scripts/fetch-servers.mjs);
  // a logo waiting for review shown as it will be.
  const logo = r.logo_pending ?? r.logo
  previewServer.value = {
    id: r.id,
    name: r.name,
    game: r.game,
    chronicle: r.chronicle ?? '',
    ...(r.rate == null ? {} : { rate: Number(r.rate) }),
    ...(r.rate_text ? { rateText: r.rate_text } : {}),
    url: r.url,
    openDate: r.open_date,
    listedAt: (r.listed_at ?? new Date().toISOString()).slice(0, 10),
    votes: 0,
    ...(r.description ? { description: r.description } : {}),
    ...(r.language ? { language: r.language } : {}),
    ...(r.language_text ? { languageText: r.language_text } : {}),
    ...(logo ? { logo } : {}),
    ...(r.reward ? { reward: true } : {}),
    ...(r.links?.length ? { links: r.links } : {})
  } as Server
}
onMounted(loadPreview)
watch(() => route.query.preview, loadPreview)
// Not taken back on unmount: by then a new page is standing, and Back from
// it would leave that page instead.
onBeforeUnmount(() => window.removeEventListener('popstate', onFilterPopState))

const urlReady = ref(false)
let leaving = false
let unmounted = false
onUnmounted(() => { unmounted = true })
watch([activeCategory, filters, customRateActive, customRateMin, customRateMax], () => {
  if (!urlReady.value || leaving) return
  clearTimeout(searchUrlTimer)
  writeFiltersToUrl()
}, { deep: true })

/**
 * The search text is written to the address half a second after typing
 * stops, not on every key, so the address bar and history are not churned
 * once per letter. Leaving the field writes at once. A reload inside that
 * half second comes back without the last letters typed; writing on the way
 * out cannot help — a reload keeps the address it started with, before any
 * pagehide or beforeunload handler runs.
 *
 * On a touch screen this used to wait for the field to be left, on the
 * theory that address changes shoved the page on Android. They did not (that
 * was the visual viewport, see interactive-widget in nuxt.config.ts), and the
 * wait meant a reload with the keyboard up lost the search entirely.
 */
let searchUrlTimer: ReturnType<typeof setTimeout> | undefined
watch(query, () => {
  // On a server's page the search is sent with Enter or the search button;
  // leaving for the home page mid-word would take the field away while typing.
  if (!urlReady.value || standalone.value || leaving) return
  clearTimeout(searchUrlTimer)
  searchUrlTimer = setTimeout(writeFiltersToUrl, 500)
})
function onSearchBlur() {
  releaseDashboardHeight()
  if (!urlReady.value || standalone.value) return
  clearTimeout(searchUrlTimer)
  writeFiltersToUrl()
}

/**
 * While the field has focus the page is not allowed to get shorter. Each key
 * can remove rows, and a page that shrinks under a scrolled view makes the
 * browser pull the scroll position back — on a phone, with the keyboard up,
 * that is the whole page jumping once per letter. The height is held at what
 * it was when typing began and let go when the field is left.
 */
const dashboardEl = ref<HTMLElement | null>(null)
function holdDashboardHeight() {
  const el = dashboardEl.value
  if (el) el.style.minHeight = `${el.offsetHeight}px`
}
function releaseDashboardHeight() {
  if (dashboardEl.value) dashboardEl.value.style.minHeight = ''
}

onUnmounted(() => clearTimeout(searchUrlTimer))

/** Whether a session is stored, for the header's account button; the
 *  account page keeps it current as the visitor signs in and out. */
const signedIn = useSignedIn()
onMounted(() => { signedIn.value = hasStoredSession() })
onNuxtReady(() => {
  if (unmounted) return
  // A server's address carries the filters it was reached with, so a reload
  // keeps them in the header and on the way back. They are only read here:
  // a change on this page goes to the home page (see writeFiltersToUrl), so
  // the watchers are let loose only after the restore has gone through them.
  if (standalone.value) {
    restoreFiltersFromUrl()
    rememberOrigin()
    nextTick(() => { urlReady.value = true })
    return
  }
  restoreFiltersFromUrl()
  writeFiltersToUrl(true)
  urlReady.value = true
})

/**
 * The wordmark goes to this language's home page — `to="/"` used to send a
 * German visitor to the English one — and back to its starting state: no
 * filters, no game, no search, scrolled to the top. Already on the home page
 * with filters set, the link alone changed nothing visible, since the filters
 * live in shared state and were written straight back into the address.
 * A plain link still, so a middle-click opens a fresh tab as expected.
 */
const localePath = useLocalePath()
function goHome() {
  // From a section or server page the link leaves this page. Without this,
  // the reset below was written into this page's own address first, and
  // that replace won over the link: the visitor stayed where they were.
  if (props.section || server.value || props.game) leaving = true
  resetFilters()
  query.value = ''
  window.scrollTo({ top: 0, behavior: 'smooth' })
}

/** A category is a game; "all" matches everything. */
function matchesCategory(server: Server) {
  return activeCategory.value === 'all' || server.game === activeCategory.value
}

/**
 * The search box used to apply to the TOP panel only, while the filter popup
 * applied to all five — so typing "High-Five" narrowed one panel and left four
 * untouched. It applies everywhere now, like the filters beside it.
 *
 * Filters on exactly what is in the field, on every keystroke. The field is
 * bound by hand rather than with v-model, which drops `input` events while an
 * input method is composing — and on most Android keyboards every Latin word
 * is composed, so nothing narrowed until a space or Enter.
 *
 * Unlike the language list, a composing query that matches nothing is NOT
 * ignored: on those same keyboards it is simply what the visitor typed, and
 * ignoring it put every server back on screen for "wow".
 */
function matchesSearch(server: Server) {
  const q = query.value.trim().toLowerCase()
  if (!q) return true
  const aliases = gameById(server.game)?.aliases?.join(' ') ?? ''
  // Aliases last: in the middle they split "World of Warcraft Classic".
  return `${server.name} ${serverSubtitle(server)} ${server.chronicle} ${chronicleShort(server.game, server.chronicle)} ${rateLabel(server)} ${aliases}`.toLowerCase().includes(q)
}

function matchesAll(server: Server) {
  return matchesCategory(server) && matchesSearch(server) && matchesFilters(server)
}

/**
 * Sorted by votes once; ranked after filtering. The places — and so the gold,
 * silver and bronze — are counted within whatever the filters leave: choose
 * Interlude and the best Interlude server is 1st, whatever its overall place.
 * The TOP answers "which is best among what I am looking at".
 */
const serversByVotes = [...SERVERS]
  .sort((a, b) => b.votes - a.votes || a.name.localeCompare(b.name))

// Opening dates decide the two date lists, measured against `today`: the
// nearest opening first in one, the most recent in the other.
const upcoming = computed(() =>
  SERVERS.filter((s) => s.openDate > today.value).sort((a, b) => a.openDate.localeCompare(b.openDate)))
const opened = computed(() =>
  SERVERS.filter((s) => s.openDate <= today.value).sort((a, b) => b.openDate.localeCompare(a.openDate)))
// Newest additions to MMOTOP, whether they have opened yet or not.
const recentlyListed = [...SERVERS].sort((a, b) => b.listedAt.localeCompare(a.listedAt))

interface Row { server: Server, rank?: number }
const rows = (list: Server[]): Row[] => list.map((server) => ({ server }))

/**
 * Every list in full, after the filters and the search. The home panels show
 * the head of each; the section pages show all of it. ALL GAMES follows the
 * shuffled pool in both places — a few at home, all of it on its page — so it
 * keeps surfacing servers with no rank or date to show them by, and its
 * Shuffle button draws both again.
 */
const fullLists = computed<Record<SectionId, Row[]>>(() => ({
  top: serversByVotes.filter(matchesAll).map((server, i) => ({ server, rank: i + 1 })),
  soon: rows(upcoming.value.filter(matchesAll)),
  started: rows(opened.value.filter(matchesAll)),
  new: rows(recentlyListed.filter(matchesAll)),
  all: rows(shuffledPool.value
    .map((id) => SERVER_BY_ID.get(id))
    .filter((s): s is Server => !!s && matchesAll(s)))
}))

const PANEL_ROWS = 10
const NEW_ROWS = 3
const homeLists = computed<Record<SectionId, Row[]>>(() => ({
  top: fullLists.value.top.slice(0, PANEL_ROWS),
  soon: fullLists.value.soon.slice(0, PANEL_ROWS),
  started: fullLists.value.started.slice(0, PANEL_ROWS),
  new: fullLists.value.new.slice(0, NEW_ROWS),
  all: fullLists.value.all.slice(0, RANDOM_PICK)
}))

/**
 * A panel switched to a carousel shows more than its list does — up to ten
 * cards, since a strip that scrolls sideways has room for them.
 */
const CAROUSEL_CARDS = 10
const carouselLists = computed<Record<SectionId, Row[]>>(() => ({
  top: fullLists.value.top.slice(0, CAROUSEL_CARDS),
  soon: fullLists.value.soon.slice(0, CAROUSEL_CARDS),
  started: fullLists.value.started.slice(0, CAROUSEL_CARDS),
  new: fullLists.value.new.slice(0, CAROUSEL_CARDS),
  all: fullLists.value.all.slice(0, CAROUSEL_CARDS)
}))
const carousels = useCarouselPanels()
onMounted(carousels.read)

/** How each list's rows end, and its panel's accent colour. */
const ROW_END = { top: 'votes', soon: 'date', started: 'date', new: 'date', all: 'chronicle' } as const
const ACCENT: Record<SectionId, string> = {
  top: 'accent-gold', soon: 'accent-blue', started: 'accent-amber', new: 'accent-violet', all: 'accent-teal'
}

/**
 * A section page shows its list a page at a time, so a list of hundreds does
 * not arrive as one enormous page; the button under it adds the next page.
 * Changing the filters or the search starts again from the top.
 */
const SECTION_PAGE = 25
const sectionShown = ref(SECTION_PAGE)

/**
 * The order a section page shows its list in (data/sorting), from ?sort= in
 * the address, so a reload or a shared link keeps it. Rows sorted by votes
 * end with the votes and the place in TOP, rows sorted by a date with the
 * date; otherwise they end as the list's own do.
 */
const sectionSort = computed(() => (props.section ? parseSort(props.section, firstParam(route.query.sort)) : null))
const topPlace = computed(() => new Map(fullLists.value.top.map((r) => [r.server.id, r.rank!])))
const sectionList = computed<Row[]>(() => {
  if (!props.section || !sectionSort.value) return []
  const end = sectionEnd.value
  return sortServers(fullLists.value[props.section].map((r) => r.server), props.section, sectionSort.value)
    .map((server) => ({ server, rank: end === 'votes' ? topPlace.value.get(server.id) : undefined }))
})
const sectionEnd = computed(() => {
  const key = sectionSort.value?.key
  if (key === 'votes') return 'votes' as const
  if (key === 'date') return 'date' as const
  return props.section ? ROW_END[props.section] : 'chronicle'
})
function pickSort(key: SortKey) {
  if (!props.section || !sectionSort.value) return
  const current = sectionSort.value
  // The random order has Shuffle to draw again and no direction to turn.
  if (key === 'random' && key === current.key) return
  const next = key === current.key ? { key, reversed: !current.reversed } : { key, reversed: false }
  const { sort: _s, ...rest } = route.query
  const param = sortParam(props.section, next)
  sectionShown.value = SECTION_PAGE
  router.replace({ path: withSlash(route.path), query: param ? { ...rest, sort: param } : rest, hash: route.hash })
}
watch([query, activeCategory, filters, customRateActive, customRateMin, customRateMax], () => {
  sectionShown.value = SECTION_PAGE
}, { deep: true })

// The filters travel with the link, so the full list opens the way the panel
// was showing it.
const sectionLink = (id: SectionId) => ({ path: localePath(`/${id}`), query: filtersToQuery() })

// TOP GAMES holds every server that passes the filters and the search, so it
// being empty means every list is.
const nothingFound = computed(() => fullLists.value.top.length === 0)
const searchText = computed(() => query.value.trim())

// Getters rather than values: the tags have to follow the language, not be
// frozen at whatever it was when the component first ran.
const homeGame = computed(() => (props.game ? gameById(props.game) : undefined))
/** On a chronicle's or a rate's page, what it is a page of: "Interlude", "x50". */
const landingName = props.chronicle ?? (props.rate != null ? `x${props.rate}` : '')
/**
 * "Lineage II servers", "Lineage II Interlude servers" — what someone would
 * search for, as the title and the h1 of a game's page and of its chronicle
 * and rate pages. The word "servers" is the one people type; the old title,
 * "Lineage II — MMOTOP — Game Server Rankings", did not lead with it.
 */
const landingTitle = computed(() => (homeGame.value
  ? t('seo.game.title', { game: landingName ? `${homeGame.value.name} ${landingName}` : homeGame.value.name })
  : ''))
/** "Interlude x500": what a server is, as people search for it. */
const serverKind = (s: Server) => [s.chronicle, rateLabel(s)].filter(Boolean).join(' ')
const pageTitle = computed(() => {
  // In the page's language ("сервер", "server", "Server"…): the same title
  // in all twenty-six told a search engine nothing of the page's language.
  if (server.value) return `${t('server.title', { name: server.value.name, game: serverSubtitle(server.value), kind: serverKind(server.value) })} — MMOTOP`
  if (props.section) return `${t(`seo.${props.section}.title`)} — MMOTOP`
  if (props.account) return `${t('account.title')} — MMOTOP`
  if (props.legal) return `${legalTitle.value} — MMOTOP`
  return landingTitle.value ? `${landingTitle.value} — MMOTOP` : t('meta.title')
})
// The page's subject for its one h1: on a section page the plain-words name
// ("Top game servers by votes"), not the capitalised panel label.
/** The legal pages' names, in Russian on the Russian site and in English elsewhere, as their text is (LegalPage). */
const legalTitle = computed(() => (props.legal === 'privacy'
  ? (locale.value === 'ru' ? 'Политика конфиденциальности' : 'Privacy Policy')
  : (locale.value === 'ru' ? 'Условия использования' : 'Terms of Use')))
const pageHeading = computed(() => (props.section
  ? t(`seo.${props.section}.title`)
  : props.account ? t('account.title') : props.legal ? legalTitle.value : landingTitle.value || t('meta.title')))
const pageDescription = computed(() => (server.value
  ? t('server.description', {
    name: server.value.name,
    game: serverSubtitle(server.value),
    chronicle: serverKind(server.value)
  })
  : props.section
    ? t(`seo.${props.section}.description`)
    // A game's page has its own sentence about that game's servers, so its
    // description is not the home page's — search engines pass over duplicates.
    : homeGame.value
      ? t('seo.game.description', { game: landingName ? `${homeGame.value.name} ${landingName}` : homeGame.value.name })
      : t('meta.description')))

/** A server's place among all servers by votes. */
const serverRank = computed(() => (server.value ? serversByVotes.indexOf(server.value) + 1 : 0))

/**
 * The list a server was last opened from — a home panel, a section page —
 * set by the row that was clicked (see ServerRow). Held for the visit, so
 * moving from server to server keeps it; a server page opened directly has
 * none.
 *
 * It also goes into the server page's address as ?from=, written once the
 * page is up, so a reload — which empties the app's memory — still knows.
 * Written then rather than put in the links, so the prerendered pages keep
 * clean links for crawlers.
 */
const serverOrigin = useState<SectionId | null>('dash-origin', () => null)
function rememberOrigin() {
  const fromUrl = firstParam(route.query.from)
  if (isSection(fromUrl)) {
    serverOrigin.value = fromUrl
  } else if (serverOrigin.value) {
    router.replace({ path: route.path, query: { ...route.query, from: serverOrigin.value }, hash: route.hash })
  }
}

/** Each list in its own order, before any filter or search. */
const listOrder = computed<Record<SectionId, Server[]>>(() => ({
  top: serversByVotes,
  soon: upcoming.value,
  started: opened.value,
  new: recentlyListed,
  all: shuffledPool.value.map((id) => SERVER_BY_ID.get(id)).filter((s): s is Server => !!s)
}))

/**
 * RECOMMENDED, the panel under a server's card: five other servers, ordered
 * by the ladder of rules for the list the visitor came through (REC_RULES in
 * data/recommendations), then by chance.
 *
 * Chance is a random number per server, drawn on mount and again by the
 * panel's Shuffle, so each visit shows a different five among equals. A
 * number per server rather than a shuffled array keeps the pick steady while
 * the lists settle after hydration (today's date, the ALL GAMES pool). Until
 * mount there are no numbers and likeness of dates and votes breaks the ties
 * instead, so the prerendered page and the first render agree.
 */
const SERVER_OTHERS = 5
const othersKeys = ref<Map<string, number> | null>(null)
const othersTurns = ref(0)
/** How many rows the panel shows. Its button adds five more in place, next
 *  in the same order, rather than leaving for a list page. */
const othersShown = ref(SERVER_OTHERS)

/**
 * The draw is kept for the tab (sessionStorage) under the server's id, and
 * a reload of the page reuses it: refreshing should not reshuffle what the
 * visitor was looking at. Coming to the server any other way draws anew, as
 * does Shuffle. Storage can be unavailable (private modes, blocked site
 * data); then every load simply draws.
 */
const nuxtApp = useNuxtApp()
const drawKey = () => `mmotop-rec-${server.value?.id}`
function drawOthers() {
  othersKeys.value = new Map(SERVERS.map((s) => [s.id, Math.random()]))
  try {
    sessionStorage.setItem(drawKey(), JSON.stringify(Object.fromEntries(othersKeys.value)))
  } catch {}
}
function shuffleOthers() {
  drawOthers()
  othersTurns.value++
  othersShown.value = SERVER_OTHERS
}
function moreOthers() {
  othersShown.value += SERVER_OTHERS
}
onMounted(() => {
  if (!server.value) return
  // Only the page the browser itself reloaded: a mount during hydration on
  // a load the Navigation Timing API reports as a reload.
  const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined
  if (nuxtApp.isHydrating && nav?.type === 'reload') {
    try {
      const saved = JSON.parse(sessionStorage.getItem(drawKey()) ?? 'null') as Record<string, number> | null
      if (saved) {
        othersKeys.value = new Map(SERVERS.map((s) => [s.id, saved[s.id] ?? Math.random()]))
        return
      }
    } catch {}
  }
  drawOthers()
})

const filtersActive = computed(() =>
  activeCategory.value !== 'all' || !!filters.value.version || filters.value.rates.length > 0
  || !!filters.value.language || customRateActive.value || !!query.value.trim())

const serverOthers = computed(() => {
  if (!server.value) return null
  const current = server.value
  const origin = serverOrigin.value
  const inOrigin = new Set(origin ? listOrder.value[origin].map((s) => s.id) : [])
  const keys = othersKeys.value
  const dated = origin ? REC_DATES[origin] : undefined

  // Each rule as a score, higher first; see data/recommendations.
  const score: Record<RecRule, (s: Server) => number> = {
    filters: (s) => !filtersActive.value || matchesAll(s) ? 1 : 0,
    origin: (s) => inOrigin.has(s.id) ? 1 : 0,
    game: (s) => s.game === current.game ? 1 : 0,
    // Servers outside the list, or with no dated list, after every dated one.
    date: (s) => dated && inOrigin.has(s.id) ? dated(s) : -Infinity,
    chronicle: (s) => s.game === current.game && s.chronicle === current.chronicle ? 1 : 0,
    rates: (s) => ratesClose(current, s) ? 1 : 0
  }
  const rules = REC_RULES[origin ?? 'none']
  // One tuple per server, compared left to right, the last place chance.
  const rank = (s: Server) => [
    ...rules.map((r) => score[r](s)),
    keys ? keys.get(s.id)! : serverSimilarity(current, s)
  ]
  const ordered = SERVERS
    .filter((s) => s.id !== current.id)
    .map((s) => ({ s, key: rank(s) }))
    .sort((a, b) => {
      for (let i = 0; i < a.key.length; i++) if (a.key[i] !== b.key[i]) return b.key[i]! - a.key[i]!
      return 0
    })
    .map(({ s }) => s)
  const picked = ordered.slice(0, othersShown.value)

  // When the first five all come from the visitor's list, the rows end the
  // way that list's do — TOP with places, the date lists with dates;
  // otherwise they end with the chronicle. Decided on the first five alone,
  // so loading more never changes the rows already shown.
  const fromOrigin = !!origin && ordered.slice(0, SERVER_OTHERS).every((s) => inOrigin.has(s.id))
  return {
    rows: picked.map((s) => ({
      server: s,
      rank: fromOrigin && origin === 'top' ? serversByVotes.indexOf(s) + 1 : undefined
    })),
    origin,
    turns: othersTurns.value,
    end: fromOrigin ? ROW_END[origin!] : 'chronicle' as const,
    more: ordered.length > picked.length
  }
})

/**
 * Pages kept out of search results while still on the site:
 *
 * - a list narrowed by the address — /started/?game=metin2&min=10 — which
 *   may well be empty ("no games match the filters"), and is only the plain
 *   list filtered anyway; search engines found hundreds of these through the
 *   links that carry the filters, and filed the empty ones as soft 404s;
 * - a chronicle's or a rate's page with too few servers (see indexable).
 *
 * The query is read in the browser, after the page is up, so this is added
 * then — which is when a search engine that runs the page reads it too.
 */
const FILTER_KEYS = ['game', 'version', 'rate', 'min', 'max', 'q', 'sort', 'lang']
const filteredList = computed(() => !standalone.value && FILTER_KEYS.some((k) => firstParam(route.query[k])))
const thinLanding = !!props.game && !!landingName && (() => {
  const l = landingAt(props.game, route.params.id)
  return !!l && !indexable(l)
})()
useHead({
  meta: () => (filteredList.value || thinLanding || props.account ? [{ name: 'robots', content: 'noindex, follow' }] : [])
})

/**
 * The page's own link picture where it has one (data/og.ts): a server's,
 * a game's, a chronicle's or a rate's. Others keep the site's, set in app.vue.
 */
const ogPath = computed(() => ogImagePath({
  server: server.value,
  game: props.game,
  landing: landingName ? String(route.params.id) : undefined
}))
const ogRoot = `${String(useRuntimeConfig().public.siteUrl).replace(/\/$/, '')}${useRuntimeConfig().app.baseURL}`
useSeoMeta({
  ogImage: () => (ogPath.value ? `${ogRoot}${ogPath.value}` : undefined),
  ogImageType: () => (ogPath.value ? 'image/png' : undefined),
  twitterImage: () => (ogPath.value ? `${ogRoot}${ogPath.value}` : undefined)
})

useSeoMeta({
  title: () => pageTitle.value,
  description: () => pageDescription.value,
  ogTitle: () => pageTitle.value,
  ogDescription: () => (server.value || props.section || homeGame.value ? pageDescription.value : t('meta.ogDescription')),
  ogType: 'website',
  ogSiteName: 'MMOTOP',
  /**
   * Read from the registry rather than derived from the URL code. Open Graph
   * requires language_TERRITORY, and deriving gave a bare "ko" or "ru" for
   * twenty-four of the twenty-six — which consumers simply drop, so every
   * shared link carried no locale signal at all.
   */
  ogLocale: () => localeByCode(locale.value)?.ogLocale
  // The image and the card type are set once for every page, in app.vue.
})

/**
 * Structured data: what each page is, in the form search engines read.
 *
 * The home page names the site. A game, section or server page carries its
 * breadcrumb — MMOTOP › Top game servers, MMOTOP › Lineage II › LA2DREAM —
 * which Google can show in place of the bare address; a section page also
 * lists the servers on it. Addresses are absolute and end in a slash, as the pages are
 * served.
 */
// localePath gives the route's path; the site's base (/mmotop/ on Pages) is
// the router's to add, so it is added here by hand.
const siteRoot = (useRuntimeConfig().public.siteUrl as string).replace(/\/$/, '')
  + useRuntimeConfig().app.baseURL.replace(/\/$/, '')
const absolute = (path: string) => `${siteRoot}${localePath(path).replace(/\/?$/, '/')}`

const structuredData = computed(() => {
  const home = absolute('/')
  const crumbs = (...trail: [string, string][]) => ({
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [['MMOTOP', home] as [string, string], ...trail].map(([name, item], i) => (
      { '@type': 'ListItem', position: i + 1, name, item }
    ))
  })
  // Nothing to tell a search engine about a page it is asked not to list.
  if (props.account || props.legal) return []
  if (server.value) {
    const s = server.value
    // MMOTOP › Lineage II › Interlude › LA2DREAM, as the address reads. A
    // version the site has no page for yet is left out of the trail.
    const version = chronicleLanding(s.game, s.chronicle)
    return [crumbs(
      [serverSubtitle(s), absolute(`/${s.game}`)],
      ...(version ? [[s.chronicle, absolute(`/${s.game}/${version.slug}`)] as [string, string]] : []),
      [s.name, absolute(serverPath(s))]
    )]
  }
  if (homeGame.value) {
    const g = homeGame.value
    const slug = props.chronicle ? chronicleLanding(g.id, props.chronicle)?.slug : props.rate != null ? rateLandingSlug(props.rate) : ''
    return [crumbs(
      [g.name, absolute(`/${g.id}`)],
      ...(slug ? [[landingName, absolute(`/${g.id}/${slug}`)] as [string, string]] : [])
    )]
  }
  if (props.section) {
    return [
      crumbs([t(`seo.${props.section}.title`), absolute(`/${props.section}`)]),
      {
        '@context': 'https://schema.org',
        '@type': 'ItemList',
        name: t(`seo.${props.section}.title`),
        itemListElement: sectionList.value.slice(0, SECTION_PAGE).map((row, i) => ({
          '@type': 'ListItem',
          position: i + 1,
          name: row.server.name,
          url: absolute(serverPath(row.server))
        }))
      }
    ]
  }
  return [{
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: 'MMOTOP',
    url: home,
    inLanguage: bcp47(locale.value)
  }]
})

useHead(() => ({
  script: structuredData.value.map((data, i) => ({
    key: `ld-json-${i}`,
    type: 'application/ld+json',
    innerHTML: JSON.stringify(data)
  }))
}))

/**
 * The categories are links, so a crawler finds every game's page from every
 * page, and a middle click opens one in a new tab. Where each leads follows
 * the page: on a section page the game narrows that list (/top/?game=wow);
 * anywhere else it is the game's own home page (/wow/). A plain click is
 * handled in place by selectCategory, which keeps the filters popup and the
 * More menu behaving as before.
 */
function categoryHref(category: string) {
  const location = props.section
    ? {
        path: localePath(`/${props.section}`),
        query: { ...filtersToQuery(false), ...(category === 'all' ? {} : { game: category }) }
      }
    : homeLocationFor(category)
  return router.resolve(location).href.replace(/^([^?#]*?)\/?(?=[?#]|$)/, '$1/')
}

function onCategoryClick(event: MouseEvent, category: string, fromMore = false) {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return
  event.preventDefault()
  selectCategory(category, fromMore)
}

function selectCategory(category: string, fromMore = false) {
  activeCategory.value = category
  if (!fromMore) return
  // The chosen item is removed with the menu, so focus goes back to the
  // button that opened it rather than falling to <body>.
  showMore.value = false
  moreButton.value?.focus()
}

/**
 * Catches a tap on the filter button made before the page has hydrated.
 *
 * The button is in the prerendered HTML from the first paint, but it does
 * nothing until the JavaScript has loaded — on a slow phone that was a couple
 * of seconds in which the tap was simply lost. This bit of inline script runs
 * with the HTML, notes the tap, and onMounted below opens the popup from it.
 */
const FILTER_EARLY_TAP = 'mmotopEarlyFilter'
useHead({
  script: [{
    key: 'filter-early-tap',
    innerHTML: `(function(){var h=function(e){var t=e.target;if(t&&t.closest&&t.closest('.filter-button'))window.${FILTER_EARLY_TAP}=!window.${FILTER_EARLY_TAP}};window.${FILTER_EARLY_TAP}Off=function(){document.removeEventListener('click',h,true)};document.addEventListener('click',h,true)})()`
  }]
})

function takeEarlyFilterTap() {
  const w = window as unknown as Record<string, unknown>
  ;(w[`${FILTER_EARLY_TAP}Off`] as (() => void) | undefined)?.()
  const tapped = w[FILTER_EARLY_TAP] === true
  delete w[FILTER_EARLY_TAP]
  delete w[`${FILTER_EARLY_TAP}Off`]
  if (tapped) filterOpen.value = true
}

function closeFilter() {
  filterOpen.value = false
  filterButtonEl.value?.focus()
}

/**
 * Opened from the keyboard (Enter or Space, which fire a click with detail
 * 0), focus moves into the popup, to its first field, so the next keys act
 * on the filters rather than on whatever followed the button in the page.
 * A mouse or a tap leaves focus alone: on a phone, focusing a select there
 * would pop its picker open by itself.
 */
let focusFilterOnOpen = false
function toggleFilterFrom(event: MouseEvent) {
  filterFromNav = false
  filterOpen.value = !filterOpen.value
  focusFilterOnOpen = filterOpen.value && event.detail === 0
}

/**
 * On a phone a tap outside an open filter or More menu only closes it, as
 * Back does: the tap used to go on to whatever lay beneath and open it (a
 * server, a tab), which nobody meant. The click that follows the tap is
 * swallowed; a mouse click still goes through, as on any computer menu.
 */
function swallowNextClick() {
  const swallow = (e: Event) => { e.preventDefault(); e.stopPropagation(); done() }
  const done = () => {
    document.removeEventListener('click', swallow, true)
    clearTimeout(timer)
  }
  document.addEventListener('click', swallow, true)
  // No click comes when the tap turns into a scroll; don't eat a later one.
  const timer = setTimeout(done, 700)
}

/** The bottom menu (phones): the same actions as the header's. */
const bottomNavEl = ref<HTMLElement | null>(null)
let filterFromNav = false
function filterFromNavToggle() {
  filterFromNav = true
  filterOpen.value = !filterOpen.value
}
function searchFromNav() {
  filterOpen.value = false
  showMore.value = false
  window.scrollTo({ top: 0 })
  searchInput.value?.focus()
}

function onDocumentPointer(event: PointerEvent) {
  const target = event.target as Node
  const touch = event.pointerType !== 'mouse'
  let closed = false

  if (showMore.value && !moreWrap.value?.contains(target) && !moreDropdownEl.value?.contains(target)) {
    showMore.value = false
    closed = true
  }

  if (filterOpen.value) {
    const inButton = filterButtonEl.value?.contains(target) || !!(target as Element).closest?.('.bottom-nav-filter')
    // A list opened from a field of the filter is teleported to the body,
    // but is still part of the filter.
    const inPopup = filterPopupEl.value?.contains(target) || !!(target as Element).closest?.('.pick-layer')
    if (!inButton && !inPopup) {
      filterOpen.value = false
      closed = true
    }
  }

  if (closed && touch) swallowNextClick()
}

/**
 * Escape closes whichever popup is open and returns focus to the button that
 * opened it. It used to close both and leave focus on the element that had
 * just been removed, which drops a keyboard user at the top of the document.
 */
function onDocumentKeydown(event: KeyboardEvent) {
  // "/" jumps to the search, as on GitHub or YouTube — unless the visitor is
  // already typing somewhere, where it is just a slash.
  if (event.key === '/' && !event.ctrlKey && !event.metaKey && !event.altKey) {
    const t = event.target as HTMLElement | null
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return
    event.preventDefault()
    searchInput.value?.focus()
    searchInput.value?.select()
    return
  }
  if (event.key !== 'Escape') return
  if (filterOpen.value) closeFilter()
  if (showMore.value) {
    showMore.value = false
    moreButton.value?.focus()
  }
}

// Both popups go through placePopup — see app/utils/popup.ts for why one
// shared function rather than one per popup.
function positionDropdown() {
  const rect = moreWrap.value?.getBoundingClientRect()
  if (!rect) return
  dropdownPos.value = placePopup(rect, moreDropdownEl.value?.offsetWidth ?? 200, 'end')
}

function positionFilterPopup() {
  // Opened from the bottom menu: above it, in the middle of the screen —
  // the header's button may be scrolled far out of sight.
  if (filterFromNav && bottomNavEl.value) {
    const nav = bottomNavEl.value.getBoundingClientRect()
    const width = filterPopupEl.value?.offsetWidth ?? 270
    const room = Math.max(200, nav.top - 20)
    const height = Math.min(filterPopupEl.value?.scrollHeight ?? 430, room)
    filterPos.value = { top: nav.top - 10 - height, left: Math.round((document.documentElement.clientWidth - width) / 2), maxHeight: room }
    return
  }
  const rect = filterButtonEl.value?.getBoundingClientRect()
  if (!rect) return
  filterPos.value = placePopup(rect, filterPopupEl.value?.offsetWidth ?? 270, 'end', 10)
}

function repositionOpenPanels() {
  if (showMore.value) positionDropdown()
  if (filterOpen.value) positionFilterPopup()
}

watch(showMore, async (open) => {
  if (!open) return
  await nextTick()
  positionDropdown()
})

watch(filterOpen, async (open) => {
  if (!open) return
  await nextTick()
  positionFilterPopup()
  if (focusFilterOnOpen) {
    focusFilterOnOpen = false
    filterPopupEl.value?.querySelector<HTMLElement>('select, button, input')?.focus()
  }
})

onMounted(() => {
  // pointerdown, not click: iOS Safari does not reliably fire click for taps
  // on non-interactive areas, so tapping outside might never close a popup.
  document.addEventListener('pointerdown', onDocumentPointer)
  document.addEventListener('keydown', onDocumentKeydown)
  window.addEventListener('resize', repositionOpenPanels)
  // Scroll too, and in the capture phase so the category bar's own horizontal
  // scroll counts. Both popups are position: fixed, and they used to stay put
  // while the page — and the button they belong to — scrolled away under them.
  window.addEventListener('scroll', repositionOpenPanels, true)
  window.addEventListener('resize', updateBarFade)
  revealActiveCategory(false)
  updateBarFade()
  // Measured again once Inter arrives: the fallback face sets the names at a
  // different width.
  document.fonts?.ready.then(() => { revealActiveCategory(false); updateBarFade() })
  takeEarlyFilterTap()
})

onUnmounted(() => {
  document.removeEventListener('pointerdown', onDocumentPointer)
  document.removeEventListener('keydown', onDocumentKeydown)
  window.removeEventListener('resize', repositionOpenPanels)
  window.removeEventListener('scroll', repositionOpenPanels, true)
  window.removeEventListener('resize', updateBarFade)
})

const THEME_KEY = 'mmotop-theme'

/**
 * Applies the theme where the stylesheet looks for it — a class on <html> —
 * and remembers it. The theme used to live only in page state, so every reload
 * went back to dark whatever the visitor had chosen.
 */
function applyTheme(isDark: boolean, remember: boolean) {
  dark.value = isDark
  document.documentElement.classList.toggle('theme-light', !isDark)
  if (!remember) return
  try { localStorage.setItem(THEME_KEY, isDark ? 'dark' : 'light') } catch { /* private mode */ }
}

function toggleTheme() {
  applyTheme(!dark.value, true)
}

onMounted(() => {
  // The head script already painted the right theme; this brings the page's
  // own state (and so the sun/moon icon) into line with it.
  applyTheme(!document.documentElement.classList.contains('theme-light'), false)
})

function submitSearch() {
  if (standalone.value && query.value.trim()) return writeFiltersToUrl()
  searchInput.value?.focus()
}

/**
 * Enter in the field — the Search key on a phone's keyboard. The panels have
 * already narrowed as each letter went in, so on a touch screen it puts the
 * keyboard away, which otherwise kept half the results hidden under it. With a
 * mouse and keyboard there is nothing to dismiss, so the cursor stays.
 */
function onSearchEnter(event: KeyboardEvent) {
  if (standalone.value && query.value.trim()) return writeFiltersToUrl()
  if (window.matchMedia('(pointer: coarse)').matches) (event.target as HTMLInputElement).blur()
}

/** Back to everything, with the cursor left in the field to type again. */
function clearSearch() {
  query.value = ''
  searchInput.value?.focus()
  // Written now: the field keeps focus, so the touch-screen wait above would
  // otherwise leave the old text in the address until the field is left.
  onSearchBlur()
}

</script>

<template>
  <!-- The theme class lives on <html> now (see app.vue), so it is in place
       before the first paint rather than after hydration. -->
  <div class="site-shell">
    <svg width="0" height="0" style="position: absolute" aria-hidden="true">
      <defs>
        <linearGradient id="voteGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#FFEA9E" />
          <stop offset="50%" stop-color="#FFD64A" />
          <stop offset="100%" stop-color="#F5A300" />
        </linearGradient>
        <!-- The same light-to-amber sweep, a few shades deeper, for white rows. -->
        <linearGradient id="voteGradLight" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#E8B21C" />
          <stop offset="50%" stop-color="#C48A00" />
          <stop offset="100%" stop-color="#966200" />
        </linearGradient>
      </defs>
    </svg>

    <header class="topbar">
      <NuxtLink :to="localePath('/')" class="brand" :aria-label="$t('nav.home')" @click="goHome">MMOTOP</NuxtLink>
      <!-- The visible wordmark is a link home, not a heading, so the page had
           five h2s and no h1 at all. This states the subject once, for crawlers
           and for anyone listing the headings. -->
      <!-- A server's page shows its own h1, the server's name. -->
      <h1 v-if="!server" class="sr-only">{{ pageHeading }}</h1>

      <button class="theme-button" type="button" :aria-label="$t('nav.theme')" @click="toggleTheme">
        <svg
          v-if="dark"
          class="theme-icon theme-icon-moon"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
        </svg>
        <svg
          v-else
          class="theme-icon theme-icon-sun"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <circle cx="12" cy="12" r="5" />
          <line x1="12" y1="1" x2="12" y2="3" />
          <line x1="12" y1="21" x2="12" y2="23" />
          <line x1="4.22" y1="4.22" x2="5.64" y2="5.64" />
          <line x1="18.36" y1="18.36" x2="19.78" y2="19.78" />
          <line x1="1" y1="12" x2="3" y2="12" />
          <line x1="21" y1="12" x2="23" y2="12" />
          <line x1="4.22" y1="19.78" x2="5.64" y2="18.36" />
          <line x1="18.36" y1="5.64" x2="19.78" y2="4.22" />
        </svg>
      </button>

      <!-- A div, not a <label>: the label wrapped the filter and search buttons
           too, so their names were folded into the field's and a screen reader
           announced it as "Search games Filter Search". -->
      <div class="search-box" :class="{ 'has-query': query }">
        <input
          ref="searchInput"
          :value="query"
          type="search"
          aria-keyshortcuts="/"
          :aria-label="$t('search.label')"
          :placeholder="$t('search.placeholder')"
          @input="query = ($event.target as HTMLInputElement).value"
          @keydown.enter="onSearchEnter"
          @focus="holdDashboardHeight"
          @blur="onSearchBlur"
        />
        <!-- The phone-width placeholder. The real one stays the full phrase and
             is hidden there by CSS; this one-word stand-in shows only while the
             field is empty. Pure CSS, so the prerendered page is already right
             and nothing swaps after hydration. -->
        <span class="search-hint" aria-hidden="true">{{ $t('search.short') }}</span>
        <button class="search-icon" type="button" :aria-label="$t('search.action')" @click="submitSearch">
          <svg class="search-svg" viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round">
            <circle cx="8.5" cy="8.5" r="5.5" />
            <line x1="12.7" y1="12.7" x2="17" y2="17" />
          </svg>
        </button>
        <button
          v-if="query"
          class="search-clear"
          type="button"
          :aria-label="$t('search.clear')"
          @click="clearSearch"
        >
          <svg viewBox="0 0 20 20" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">
            <line x1="5" y1="5" x2="15" y2="15" />
            <line x1="15" y1="5" x2="5" y2="15" />
          </svg>
        </button>
        <button
          class="filter-button"
          type="button"
          :aria-label="activeFilterCount ? `${$t('filter.open')} (${activeFilterCount})` : $t('filter.open')"
          aria-haspopup="dialog"
          aria-controls="filter-popup"
          :aria-expanded="filterOpen"
          ref="filterButtonEl"
          :class="{ active: filterOpen || activeFilterCount > 0 }"
          @click="toggleFilterFrom($event)"
        >
          <svg class="filter-icon" viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round">
            <line x1="3" y1="5" x2="17" y2="5" />
            <circle cx="7" cy="5" r="1.6" fill="currentColor" stroke="none" />
            <line x1="3" y1="10" x2="17" y2="10" />
            <circle cx="13" cy="10" r="1.6" fill="currentColor" stroke="none" />
            <line x1="3" y1="15" x2="17" y2="15" />
            <circle cx="9" cy="15" r="1.6" fill="currentColor" stroke="none" />
          </svg>
          <!-- The count is in the button's name above; the badge is for eyes. -->
          <span v-if="activeFilterCount > 0" class="filter-badge" aria-hidden="true">{{ activeFilterCount }}</span>
        </button>
      </div>

      <div
        v-if="filterOpen"
        id="filter-popup"
        class="filter-popup"
        ref="filterPopupEl"
        role="dialog"
        :aria-label="$t('filter.open')"
        :style="{ top: filterPos.top + 'px', left: filterPos.left + 'px', maxHeight: filterPos.maxHeight + 'px' }"
      >
        <div class="filter-popup-section">
          <label class="filter-popup-label" for="filter-game">{{ $t('filter.game') }}</label>
          <!-- The same choice as the category bar, not a second one that
               could contradict it: both edit activeCategory. -->
          <PickField id="filter-game" v-model="activeCategory" :title="$t('filter.game')" :options="gamePickOptions" />
        </div>

        <div class="filter-popup-section">
          <label class="filter-popup-label" for="filter-version">{{ $t('filter.version') }}</label>
          <PickField id="filter-version" v-model="filters.version" :title="$t('filter.version')" :options="[{ value: '', label: $t('filter.allVersions') }]" :groups="versionPickGroups" />
        </div>

        <div class="filter-popup-section">
          <label class="filter-popup-label" for="filter-language">{{ $t('filter.language') }}</label>
          <PickField id="filter-language" v-model="filters.language" :title="$t('filter.language')" :options="languagePickOptions" />
        </div>

        <div class="filter-popup-section">
          <span id="filter-rate-label" class="filter-popup-label">{{ $t('filter.rate') }}</span>
          <div class="filter-chip-row" role="group" aria-labelledby="filter-rate-label">
            <button
              v-for="tier in rateTiers"
              :key="tier.label"
              type="button"
              class="filter-chip"
              :class="{ active: filters.rates.includes(tier.label) }"
              :aria-pressed="filters.rates.includes(tier.label)"
              @click="toggleRateFilter(tier.label)"
            >
              {{ tier.label }}
            </button>
            <button
              type="button"
              class="filter-chip"
              :class="{ active: filters.rates.includes(NO_RATE) }"
              :aria-pressed="filters.rates.includes(NO_RATE)"
              @click="toggleRateFilter(NO_RATE)"
            >
              {{ $t('filter.noRates') }}
            </button>
            <button
              type="button"
              class="filter-chip"
              :class="{ active: customRateActive }"
              :aria-pressed="customRateActive"
              @click="toggleCustomRate"
            >
              {{ $t('filter.custom') }}
            </button>
          </div>
          <div v-if="customRateActive" ref="customRateEl" class="filter-custom-rate">
            <input
              v-model="customRateMin"
              type="number"
              inputmode="decimal"
              min="0"
              :placeholder="$t('filter.from')"
              :aria-label="`${$t('filter.rate')}: ${$t('filter.from')}`"
              class="filter-custom-input"
            />
            <span class="filter-custom-sep" aria-hidden="true">–</span>
            <input
              v-model="customRateMax"
              type="number"
              inputmode="decimal"
              min="0"
              :placeholder="$t('filter.to')"
              :aria-label="`${$t('filter.rate')}: ${$t('filter.to')}`"
              class="filter-custom-input"
            />
          </div>
        </div>

        <div class="filter-popup-actions">
          <button type="button" class="filter-reset" :class="{ 'has-something': activeFilterCount > 0 }" @click="resetFilters">{{ $t('filter.reset') }}</button>
          <button type="button" class="filter-apply" :class="{ 'is-ready': filtersChanged }" @click="closeFilter">{{ $t('filter.apply') }}</button>
        </div>
      </div>

      <div class="account-actions">
        <LanguageSwitcher />

        <!-- To the account page: signing in there, or the cabinet once signed
             in. Which of the two it says is known only in the browser (the
             session is in localStorage), so the prerendered page says "Log in"
             and a signed-in visitor sees it change on mount.

             Below 380px the label gives way to an icon, the way the language
             code does beside it — in Lithuanian and Latvian the word alone
             left the search field no room to type at 320px. -->
        <NuxtLink class="login-button" :to="localePath('/account')" :aria-label="signedIn ? $t('nav.account') : $t('nav.login')">
          <svg class="login-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <circle cx="12" cy="8" r="4" />
            <path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" />
          </svg>
          <span class="login-label" aria-hidden="true">{{ signedIn ? $t('nav.account') : $t('nav.login') }}</span>
        </NuxtLink>
      </div>
    </header>

    <LanguageSuggestion />

    <!-- Not on the account page: games are nothing to pick there, and the
         wordmark already leads home. -->
    <nav v-if="!account && !legal" class="category-bar" :aria-label="$t('nav.categories')">
      <div
        ref="categoryBar"
        class="category-scroll"
        :class="{ 'fade-start': barFade.start, 'fade-end': barFade.end }"
        @scroll.passive="updateBarFade"
      >
        <a
          v-for="category in visibleCategories"
          :key="category"
          class="category"
          :class="{ active: activeCategory === category }"
          :aria-current="activeCategory === category ? 'page' : undefined"
          :href="categoryHref(category)"
          @click="onCategoryClick($event, category)"
        >
          {{ categoryLabel(category) }}
        </a>

        <div class="category-more-wrap" ref="moreWrap">
          <button
            ref="moreButton"
            class="category more"
            :class="{ active: showMore || activeHidden }"
            type="button"
            aria-controls="more-categories"
            :aria-expanded="showMore"
            @click="showMore = !showMore"
          >
            {{ activeHidden ? categoryLabel(activeCategory) : $t('categories.more') }}
            <span class="more-chevron" :class="{ open: showMore }">
              <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M6 9l6 6 6-6" />
              </svg>
            </span>
          </button>
        </div>
      </div>

      <!-- A plain disclosure. role="menu" promised arrow-key navigation and
           focus-on-open, and neither existed — a screen reader user was told
           to use keys that did nothing. Beside the scrolling strip rather
           than inside it, where the strip's fade mask clipped it away; still
           straight after the More button in the DOM, so Tab reaches it. -->
      <!-- v-show, not v-if: the games behind More are links a crawler should
           find in the page as well, not only once the menu is opened. -->
      <div
        v-show="showMore"
        id="more-categories"
        ref="moreDropdownEl"
        class="more-dropdown"
        :style="{ top: dropdownPos.top + 'px', left: dropdownPos.left + 'px', maxHeight: Math.min(360, dropdownPos.maxHeight) + 'px' }"
      >
        <a
          v-for="category in hiddenCategories"
          :key="category"
          class="more-dropdown-item"
          :class="{ active: activeCategory === category }"
          :aria-current="activeCategory === category ? 'page' : undefined"
          :href="categoryHref(category)"
          @click="onCategoryClick($event, category, true)"
        >
          {{ categoryLabel(category) }}
        </a>
      </div>
    </nav>

    <main ref="dashboardEl" class="dashboard">
      <!-- When nothing matches at all, one card says so and offers the way
           back, instead of five empty panels each repeating it. -->
      <div v-if="!standalone && nothingFound" class="no-results" role="status">
        <svg class="no-results-icon" viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">
          <circle cx="11" cy="11" r="7" />
          <path d="M20 20l-3.5-3.5" />
        </svg>
        <i18n-t v-if="searchText" keypath="search.nothing" tag="p" class="no-results-text" scope="global">
          <template #query><bdi class="no-results-query">{{ searchText }}</bdi></template>
        </i18n-t>
        <p v-else class="no-results-text">{{ $t('panels.empty') }}</p>
        <button v-if="searchText" type="button" class="no-results-action" @click="clearSearch">{{ $t('search.clear') }}</button>
        <button v-else type="button" class="no-results-action" @click="resetFilters">{{ $t('filter.reset') }}</button>
      </div>

      <div v-else-if="account && previewServer" class="section-view">
        <BackLink :to="withSlash(localePath('/account'))" />
        <p class="preview-note" role="status">Предпросмотр: так страница будет выглядеть на сайте после одобрения.</p>
        <ServerDetail :server="previewServer" :rank="0" :today="today" :others="serverOthers!" @shuffle="shuffleOthers" @more="moreOthers" />
      </div>

      <div v-else-if="account" class="section-view account-view">
        <BackLink :to="homeLocation()" home />
        <LazyAccountPanel />
      </div>

      <div v-else-if="legal" class="section-view account-view">
        <BackLink :to="homeLocation()" home />
        <LazyLegalPage :kind="legal" />
      </div>

      <div v-else-if="server" class="section-view">
        <BackLink :to="homeLocation()" />
        <ServerDetail :server="server" :rank="serverRank" :today="today" :others="serverOthers!" @shuffle="shuffleOthers" @more="moreOthers" />
      </div>

      <template v-else-if="!section">
        <section v-for="(group, gi) in [['top', 'soon', 'started'], ['new', 'all']] as SectionId[][]" :key="gi" :class="gi === 0 ? 'top-grid' : 'bottom-grid'">
          <GamePanel v-for="id in group" :key="id" :title="$t(`panels.${id}`)" :class="[ACCENT[id], `panel-${id}`]" :to="sectionLink(id)">
            <template #icon><PanelIcon :id="id" /></template>
            <template #actions>
              <ShuffleButton v-if="id === 'all'" :turns="shuffleTurns" @shuffle="shuffleGames" />
              <CarouselToggle :pressed="carousels.ids.value.includes(id)" @toggle="carousels.toggle(id)" />
            </template>
            <!-- Both views are drawn; html[data-carousel] picks which shows. -->
            <div class="panel-list">
              <ServerRow
                v-for="row in homeLists[id]"
                :key="`${id}-${row.server.id}`"
                :server="row.server"
                :rank="row.rank"
                :end="ROW_END[id]"
                :origin="id"
              />
            </div>
            <PanelCarousel v-if="carouselLists[id].length" :rows="carouselLists[id]" :end="ROW_END[id]" :origin="id" :title="$t(`panels.${id}`)" />
            <div v-if="homeLists[id].length === 0" class="empty-state">{{ $t('panels.none') }}</div>
            <PanelFooter v-else :to="sectionLink(id)" :title="$t(`panels.${id}`)" />
          </GamePanel>
        </section>
      </template>

      <!-- A section page: one list, in full, a page at a time. Narrower than
           the page, so a row does not stretch its name and its chronicle a
           thousand pixels apart. -->
      <div v-else class="section-view">
        <BackLink :to="homeLocation()" />
        <GamePanel class="section-panel" :title="$t(`panels.${section}`)" :class="ACCENT[section]">
          <template #icon><PanelIcon :id="section" /></template>
          <template v-if="section === 'all' || sectionSort" #actions>
            <ShuffleButton v-if="section === 'all'" :turns="shuffleTurns" @shuffle="shuffleGames" />
            <SortBar v-if="sectionSort" :section="section" :choice="sectionSort" @pick="pickSort" />
          </template>
          <ServerRow
            v-for="row in sectionList.slice(0, sectionShown)"
            :key="row.server.id"
            :server="row.server"
            :rank="row.rank"
            :end="sectionEnd"
            :origin="section"
          />
          <div v-if="sectionList.length === 0" class="empty-state">{{ $t('panels.none') }}</div>
          <PanelFooter v-if="sectionList.length > sectionShown" :title="$t(`panels.${section}`)" @click="sectionShown += SECTION_PAGE" />
        </GamePanel>
      </div>
    </main>

    <ScrollTop />

    <SiteFooter :year="currentYear" />

    <!-- The phone's menu at the bottom of the screen, within reach of a
         thumb: a floating bar of four buttons with their names (the owner's
         design 3 with the buttons of 1, the current one as in B). The header keeps its own; these are the same actions. -->
    <nav ref="bottomNavEl" class="bottom-nav" :aria-label="$t('nav.menu')">
      <NuxtLink
        :to="localePath('/')"
        class="bottom-nav-item"
        :class="{ on: homeLike && !filterOpen }"
        :aria-label="$t('nav.home')"
        :aria-current="homeLike ? 'page' : undefined"
        @click="goHome"
      >
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6h-6v6H5a1 1 0 0 1-1-1z" /></svg>
        <span class="bottom-nav-label" aria-hidden="true">{{ $t('nav.homeShort') }}</span>
      </NuxtLink>
      <button type="button" class="bottom-nav-item" :aria-label="$t('search.label')" @click="searchFromNav">
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
        <span class="bottom-nav-label" aria-hidden="true">{{ $t('search.short') }}</span>
      </button>
      <button
        type="button"
        class="bottom-nav-item bottom-nav-filter"
        :class="{ on: filterOpen }"
        :aria-label="activeFilterCount ? `${$t('filter.open')} (${activeFilterCount})` : $t('filter.open')"
        aria-haspopup="dialog"
        aria-controls="filter-popup"
        :aria-expanded="filterOpen"
        @click="filterFromNavToggle"
      >
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h10M18 7h2M4 17h4M12 17h8" /><circle cx="16" cy="7" r="2" /><circle cx="10" cy="17" r="2" /></svg>
        <span class="bottom-nav-label" aria-hidden="true">{{ $t('filter.open') }}</span>
        <span v-if="activeFilterCount > 0" class="bottom-nav-badge" aria-hidden="true">{{ activeFilterCount }}</span>
      </button>
      <NuxtLink
        :to="localePath('/account')"
        class="bottom-nav-item"
        :class="{ on: account && !filterOpen }"
        :aria-label="signedIn ? $t('nav.account') : $t('nav.login')"
        :aria-current="account ? 'page' : undefined"
      >
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="4" /><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" /></svg>
        <!-- In sentence case by CSS; where lowering the capitals loses
             accents (Greek), the language gives the word itself. -->
        <span class="bottom-nav-label" aria-hidden="true">{{ signedIn ? ($te('nav.accountShort') ? $t('nav.accountShort') : $t('nav.account')) : ($te('nav.loginShort') ? $t('nav.loginShort') : $t('nav.login')) }}</span>
      </NuxtLink>
    </nav>
  </div>
</template>

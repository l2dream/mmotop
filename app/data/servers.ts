import { chronicleSlug, gameById, type GameId } from './games'
import MOVES from './live-moves.json'
import type { ServerLink } from './networks'
import LIVE from './live-servers.json'

/**
 * One listed server.
 *
 * Every panel on the home page is derived from these fields; nothing carries
 * a panel name or a hand-placed date. A server moves from COMING SOON to
 * ALREADY STARTED on its opening day by itself.
 */
export interface Server {
  /** Unique, lowercase, URL-safe: the address of its future page. */
  id: string
  name: string
  game: GameId
  /** Must be one of the game's chronicles in games.ts. Jargon, never translated. */
  chronicle: string
  /**
   * The single headline rate: 500 means x500. Decimals allowed (1.5).
   * Left out for a server that advertises no rate (some list a mode such as
   * RvR or GvE instead); the filter's "No rates" chip finds those.
   */
  rate?: number
  /**
   * What a server with no rate shows in its place: "PvP", "GvE", "RvR" or
   * the owner's own word. Never together with a rate.
   */
  rateText?: string
  url: string
  /** Opening date, "YYYY-MM-DD". */
  openDate: string
  /** When the server was added to MMOTOP, "YYYY-MM-DD". Drives NEW GAMES. */
  listedAt: string
  /** Votes this calendar month; they reset on the 1st. Drives TOP GAMES. */
  votes: number
  /** The owner's own words, shown on the server's page below the made one. */
  description?: string
  /** The languages its players speak: codes as in SERVER_LANGUAGES, comma-separated ("en,ru"), with "intl" (international) first if it is one ("intl", "intl,en,sk") and "other" last for languages the site does not list yet, named in languageText. "multi" (several, unnamed) is from before 27 November 2026. */
  language?: string
  /** The name of an "other" language, as the owner wrote it. */
  languageText?: string
  /** Its networks — Discord, Telegram, VK, YouTube, a forum… — each a button beside its site. */
  links?: ServerLink[]
  /** The owner's own logo, a square picture in our storage; else the version's letters. */
  logo?: string
  /** The owner's carousel picture (16:9, in our storage), behind the server's card. */
  cover?: string
  /** Whether a vote brings a reward in the game (the owner's postback is on). */
  reward?: boolean
  /**
   * Added by its owner and approved, so it is in the database and can be
   * voted for. The demo servers below are not, and have no vote button.
   */
  live?: boolean
}

/**
 * TEST DATA. LA2DREAM is the owner's server; every other name is invented, so
 * no real project is shown as listed here. The `.example` domain is reserved
 * and never resolves. Dates are fixed, so after spring 2027 COMING SOON will
 * run dry — by then this list is replaced by the real one.
 */
const DEMO_SERVERS: Server[] = [
  // Lineage II
  { id: 'la2dream', name: 'LA2DREAM', game: 'lineage2', chronicle: 'Interlude', rate: 500, url: 'https://la2dream.example', openDate: '2025-11-20', listedAt: '2025-11-01', votes: 2480 },
  { id: 'nordveil', name: 'NORDVEIL', game: 'lineage2', chronicle: 'High-Five', rate: 50, url: 'https://nordveil.example', openDate: '2026-10-05', listedAt: '2026-09-18', votes: 310 },
  { id: 'ironhale', name: 'IRONHALE', game: 'lineage2', chronicle: 'Interlude', rate: 1200, url: 'https://ironhale.example', openDate: '2026-09-01', listedAt: '2026-08-14', votes: 1940 },
  { id: 'emberline', name: 'EMBERLINE', game: 'lineage2', chronicle: 'Classic', rate: 1, url: 'https://emberline.example', openDate: '2024-12-23', listedAt: '2024-12-01', votes: 2150 },
  { id: 'starforge', name: 'STARFORGE', game: 'lineage2', chronicle: 'High-Five', rate: 100, url: 'https://starforge.example', openDate: '2026-10-18', listedAt: '2026-09-20', votes: 420 },
  { id: 'moonspire', name: 'MOONSPIRE', game: 'lineage2', chronicle: 'Essence', rate: 3, url: 'https://moonspire.example', openDate: '2026-06-30', listedAt: '2026-06-02', votes: 1320 },
  { id: 'grimhold', name: 'GRIMHOLD', game: 'lineage2', chronicle: 'Interlude', rate: 25, url: 'https://grimhold.example', openDate: '2026-11-02', listedAt: '2026-09-15', votes: 180 },
  { id: 'silvermarch', name: 'SILVERMARCH', game: 'lineage2', chronicle: 'Gracia Final', rate: 15, url: 'https://silvermarch.example', openDate: '2023-05-14', listedAt: '2023-04-20', votes: 760 },
  { id: 'duskreach', name: 'DUSKREACH', game: 'lineage2', chronicle: 'High-Five', rate: 500, url: 'https://duskreach.example', openDate: '2026-08-12', listedAt: '2026-07-25', votes: 1610 },
  { id: 'aetheris', name: 'AETHERIS', game: 'lineage2', chronicle: 'Interlude', rate: 7, url: 'https://aetheris.example', openDate: '2027-01-10', listedAt: '2026-09-12', votes: 95 },
  { id: 'valoria', name: 'VALORIA', game: 'lineage2', chronicle: 'Classic', rate: 1.5, url: 'https://valoria.example', openDate: '2026-04-17', listedAt: '2026-03-30', votes: 880 },

  // World of Warcraft
  { id: 'coldharbor', name: 'COLDHARBOR', game: 'wow', chronicle: 'WotLK 3.3.5a', rate: 5, url: 'https://coldharbor.example', openDate: '2021-03-08', listedAt: '2021-03-01', votes: 2950 },
  { id: 'hollowpeak', name: 'HOLLOWPEAK', game: 'wow', chronicle: 'Classic 1.12.1', rate: 1, url: 'https://hollowpeak.example', openDate: '2026-11-20', listedAt: '2026-09-08', votes: 540 },
  { id: 'runegate', name: 'RUNEGATE', game: 'wow', chronicle: 'Cataclysm 4.3.4', rate: 3, url: 'https://runegate.example', openDate: '2025-07-08', listedAt: '2025-06-20', votes: 1270 },
  { id: 'stormglen', name: 'STORMGLEN', game: 'wow', chronicle: 'MoP 5.4.8', rate: 10, url: 'https://stormglen.example', openDate: '2026-02-05', listedAt: '2026-01-18', votes: 990 },
  { id: 'wyrmfall', name: 'WYRMFALL', game: 'wow', chronicle: 'Legion 7.3.5', rate: 100, url: 'https://wyrmfall.example', openDate: '2026-12-01', listedAt: '2026-09-05', votes: 260 },

  // MuOnline
  { id: 'crimsonvale', name: 'CRIMSONVALE', game: 'mu', chronicle: 'Season 6', rate: 1000, url: 'https://crimsonvale.example', openDate: '2026-09-20', listedAt: '2026-09-22', votes: 690 },
  { id: 'ashenguard', name: 'ASHENGUARD', game: 'mu', chronicle: 'Season 17', rate: 50, url: 'https://ashenguard.example', openDate: '2026-12-15', listedAt: '2026-09-10', votes: 150 },
  { id: 'frostlane', name: 'FROSTLANE', game: 'mu', chronicle: '0.97d', rate: 25, url: 'https://frostlane.example', openDate: '2022-10-01', listedAt: '2022-09-15', votes: 1150 },
  { id: 'nightveil', name: 'NIGHTVEIL', game: 'mu', chronicle: 'Season 13', rate: 200, url: 'https://nightveil.example', openDate: '2026-07-22', listedAt: '2026-07-01', votes: 830 },

  // AION
  { id: 'skyhaven', name: 'SKYHAVEN', game: 'aion', chronicle: '4.8', rate: 10, url: 'https://skyhaven.example', openDate: '2025-03-15', listedAt: '2025-03-01', votes: 1480 },
  { id: 'elyria', name: 'ELYRIA', game: 'aion', chronicle: '5.8', rate: 5, url: 'https://elyria.example', openDate: '2026-12-28', listedAt: '2026-09-03', votes: 120 },
  { id: 'abyssgate', name: 'ABYSSGATE', game: 'aion', chronicle: '2.7', rate: 1, url: 'https://abyssgate.example', openDate: '2024-06-01', listedAt: '2024-05-10', votes: 640 },
  { id: 'wingsong', name: 'WINGSONG', game: 'aion', chronicle: '4.8', rate: 3, url: 'https://wingsong.example', openDate: '2026-09-10', listedAt: '2026-08-28', votes: 470 },

  // Perfect World
  { id: 'jadepeak', name: 'JADEPEAK', game: 'pw', chronicle: '1.3.6', rate: 100, url: 'https://jadepeak.example', openDate: '2023-11-11', listedAt: '2023-10-25', votes: 1050 },
  { id: 'skylotus', name: 'SKYLOTUS', game: 'pw', chronicle: '1.5.5', rate: 10, url: 'https://skylotus.example', openDate: '2027-01-24', listedAt: '2026-09-01', votes: 70 },
  { id: 'cloudrift', name: 'CLOUDRIFT', game: 'pw', chronicle: '1.4.6', rate: 50, url: 'https://cloudrift.example', openDate: '2026-05-05', listedAt: '2026-04-15', votes: 720 },

  // RF Online
  { id: 'novacore', name: 'NOVACORE', game: 'rf', chronicle: '2.2.3', rate: 75, url: 'https://novacore.example', openDate: '2025-09-09', listedAt: '2025-08-20', votes: 560 },
  { id: 'ironcradle', name: 'IRONCRADLE', game: 'rf', chronicle: 'Giga 4', rate: 20, url: 'https://ironcradle.example', openDate: '2027-02-07', listedAt: '2026-08-30', votes: 40 },
  { id: 'steelhaven', name: 'STEELHAVEN', game: 'rf', chronicle: '2.2.3', rate: 10, url: 'https://steelhaven.example', openDate: '2026-08-30', listedAt: '2026-08-10', votes: 390 },

  // Silkroad Online
  { id: 'jaderoad', name: 'JADEROAD', game: 'sro', chronicle: 'Cap 110', rate: 30, url: 'https://jaderoad.example', openDate: '2026-03-03', listedAt: '2026-02-12', votes: 610 },
  { id: 'silkwind', name: 'SILKWIND', game: 'sro', chronicle: 'Cap 90', rate: 10, url: 'https://silkwind.example', openDate: '2026-10-25', listedAt: '2026-09-27', votes: 60 },
  { id: 'dunegate', name: 'DUNEGATE', game: 'sro', chronicle: 'Cap 140', rate: 50, url: 'https://dunegate.example', openDate: '2024-02-20', listedAt: '2024-02-01', votes: 820 },

  // Metin2
  { id: 'redshrine', name: 'REDSHRINE', game: 'metin2', chronicle: 'Old School', rate: 1, url: 'https://redshrine.example', openDate: '2025-01-12', listedAt: '2024-12-20', votes: 1720 },
  { id: 'tigerfang', name: 'TIGERFANG', game: 'metin2', chronicle: 'Middle School', rate: 15, url: 'https://tigerfang.example', openDate: '2026-11-14', listedAt: '2026-09-14', votes: 230 },
  { id: 'mistpeak', name: 'MISTPEAK', game: 'metin2', chronicle: 'New School', rate: 100, url: 'https://mistpeak.example', openDate: '2026-09-25', listedAt: '2026-09-24', votes: 340 },

  // Rappelz
  { id: 'runebound', name: 'RUNEBOUND', game: 'rappelz', chronicle: 'Epic 7.4', rate: 20, url: 'https://runebound.example', openDate: '2025-05-30', listedAt: '2025-05-10', votes: 450 },
  { id: 'lumenfall', name: 'LUMENFALL', game: 'rappelz', chronicle: 'Epic 9.5', rate: 50, url: 'https://lumenfall.example', openDate: '2027-03-06', listedAt: '2026-08-25', votes: 30 },

  // Tibia
  { id: 'oldspire', name: 'OLDSPIRE', game: 'tibia', chronicle: '7.4', rate: 3, url: 'https://oldspire.example', openDate: '2022-01-15', listedAt: '2022-01-02', votes: 1380 },
  { id: 'thornwick', name: 'THORNWICK', game: 'tibia', chronicle: '8.60', rate: 5, url: 'https://thornwick.example', openDate: '2026-10-09', listedAt: '2026-09-16', votes: 200 },
  { id: 'brightmoor', name: 'BRIGHTMOOR', game: 'tibia', chronicle: '10.98', rate: 10, url: 'https://brightmoor.example', openDate: '2026-01-20', listedAt: '2026-01-05', votes: 930 }
]

/**
 * Servers that owners added through their account and a moderator approved.
 * The committed file is empty; the deploy fills it from the database first
 * (scripts/fetch-servers.mjs).
 *
 * One under a game the site does not list is left out (the database refuses
 * to approve those, see the other_game migration).
 */
const LIVE_SERVERS = (LIVE as Server[])
  .filter((s) => !!gameById(s.game))
  .map((s) => ({ ...s, live: true }))

/** The real servers first; a demo one with the same address gives way. */
const LIVE_IDS = new Set(LIVE_SERVERS.map((s) => s.id))
export const SERVERS: Server[] = [...LIVE_SERVERS, ...DEMO_SERVERS.filter((s) => !LIVE_IDS.has(s.id))]

/**
 * The version's part of a server's address: its chronicle's slug, the same
 * as the chronicle's own page (/lineage2/interlude/).
 */
export function versionSlug(chronicle: string) {
  return chronicleSlug(chronicle)
}

/**
 * A server's page, without the language prefix: /lineage2/interlude/la2dream.
 * The version sits in the path so the address reads like the site's own
 * breadcrumb — game, version, server.
 */
export function serverPath(s: { game: string, chronicle: string, id: string }) {
  return `/${s.game}/${versionSlug(s.chronicle)}/${s.id}`
}

/**
 * Addresses a server used to have, each leading to where it is now:
 *
 * - /<game>/<id>/, the address every server had before the version moved
 *   into it (and still the shape links shared until then have);
 * - any earlier /<game>/<version>/<id>/ of a server from the database whose
 *   owner later changed its version, game or address — the database keeps
 *   those (server_moves, see the server_paths migration).
 *
 * Keys are paths without the leading slash; an address some current server
 * has is never taken over by a redirect.
 */
const CURRENT = new Set(SERVERS.map((s) => serverPath(s).slice(1)))
const BY_ID = new Map(SERVERS.map((s) => [s.id, s]))
export const OLD_PATHS = new Map<string, Server>()
for (const s of SERVERS) OLD_PATHS.set(`${s.game}/${s.id}`, s)
for (const m of MOVES as { game: string, chronicle: string, id: string, server_id: string }[]) {
  const to = BY_ID.get(m.server_id)
  if (!to) continue
  for (const path of [`${m.game}/${versionSlug(m.chronicle)}/${m.id}`, `${m.game}/${m.id}`]) {
    if (!CURRENT.has(path) && !OLD_PATHS.has(path)) OLD_PATHS.set(path, to)
  }
}

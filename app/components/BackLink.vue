<script setup lang="ts">
import type { RouteLocationRaw } from 'vue-router'
import { isSection } from '~/data/sections'
import { SERVERS, serverPath } from '~/data/servers'
import { gameById } from '~/data/games'
import { landingAt } from '~/data/landing'

/**
 * The way back above a section or server page, named after where it leads.
 *
 * Arrived from elsewhere on the site it goes back in history, so the
 * visitor lands where they were — the same list, the same filters, the same
 * scroll position — and says where that is: "‹ TOP GAMES", "‹ Lineage II",
 * "‹ Lineage II Interlude", "‹ LA2DREAM", "‹ Back to the home page". A bare "Back" left them guessing. Opened
 * directly, from a search engine or a shared link, there is nothing on the
 * site to go back to, so it leads to the home page and says so.
 *
 * The prerendered page cannot know which, so it starts as the home link and
 * changes on mount. A plain <a> rather than NuxtLink: RouterLink's own click
 * handler would navigate before this one could choose to go back instead.
 */
/** `home`: always the home page, whatever came before — on the account
 *  page, where people looked for the way back to the lists and the trip in
 *  may have run through a sign-in elsewhere. */
const props = defineProps<{ to: RouteLocationRaw, home?: boolean }>()

const router = useRouter()
const { t } = useI18n()
// With the trailing slash GitHub Pages serves the page at, like every
// NuxtLink (see experimental.defaults in nuxt.config.ts).
const href = computed(() => router.resolve(props.to).href.replace(/^([^?#]*?)\/?(?=[?#]|$)/, '$1/'))

/** Where history would take the visitor, if it is a page of this site. */
const backTo = ref<string | null>(null)
onMounted(() => {
  if (props.home) return
  const back = (window.history.state as { back?: unknown } | null)?.back
  backTo.value = typeof back === 'string' ? back : null
})

const ACCOUNT = /\/account\/?$/
const label = computed(() => {
  // Back to the account page: from a server's preview (?preview=).
  if (ACCOUNT.test(router.resolve(backTo.value ?? href.value).path)) return t('account.title')
  if (!backTo.value) return t('notFound.home')
  const { params } = router.resolve(backTo.value)
  if (isSection(params.section)) return t(`panels.${params.section}`)
  // The same slot holds a game's home page: /lineage2/ reads "Lineage II".
  const game = typeof params.section === 'string' ? gameById(params.section) : undefined
  if (!game) return t('notFound.home')
  if (!params.id) return game.name
  // Under the game: a chronicle's or rate's page, "Lineage II Interlude",
  // or a server's, "LA2DREAM".
  if (params.server) {
    const server = SERVERS.find((s) => serverPath(s) === `/${params.section}/${params.id}/${params.server}`)
    return server ? server.name : t('notFound.home')
  }
  const landing = landingAt(params.section, params.id)
  if (landing) return `${game.name} ${landing.chronicle ?? `x${landing.rate}`}`
  return t('notFound.home')
})

function go(event: MouseEvent) {
  // A new tab or window was asked for: let the browser open the href.
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return
  event.preventDefault()
  if (backTo.value) router.back()
  else router.push(props.to)
}
</script>

<template>
  <a class="section-back" :href="href" @click="go">
    <span class="section-back-arrow" aria-hidden="true">
      <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
        <path d="M15 5l-7 7 7 7" />
      </svg>
    </span>
    <span class="section-back-label">{{ label }}</span>
  </a>
</template>

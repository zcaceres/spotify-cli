import { defineConfig } from 'vitepress'

export default defineConfig({
  base: '/',
  srcExclude: ['journeys/**'],
  title: 'Spotify CLI',
  description: 'Dual-mode JSON and --text CLI for the Spotify Web API — playback, search, podcasts, audiobooks, playlists, and library management.',
  head: [
    ['link', { rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' }],
    ['meta', { property: 'og:type', content: 'website' }],
    ['meta', { property: 'og:title', content: 'Spotify CLI' }],
    ['meta', { property: 'og:description', content: 'Dual-mode JSON & --text CLI for Spotify playback, search, podcasts, audiobooks, playlists, and library management.' }],
    ['meta', { property: 'og:image', content: 'https://spotify-cli.zach.dev/og-image.png' }],
    ['meta', { name: 'twitter:card', content: 'summary_large_image' }],
    ['meta', { name: 'twitter:title', content: 'Spotify CLI' }],
    ['meta', { name: 'twitter:description', content: 'Dual-mode JSON & --text CLI for Spotify playback, search, podcasts, audiobooks, playlists, and library management.' }],
    ['meta', { name: 'twitter:image', content: 'https://spotify-cli.zach.dev/og-image.png' }],
    ['link', { rel: 'preconnect', href: 'https://fonts.googleapis.com' }],
    ['link', { rel: 'preconnect', href: 'https://fonts.gstatic.com', crossorigin: '' }],
    ['link', { href: 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;500;600&display=swap', rel: 'stylesheet' }],
  ],
  appearance: 'dark',
  themeConfig: {
    logo: '/logo.svg',
    nav: [
      { text: 'Getting Started', link: '/guide/getting-started' },
      { text: 'Commands', link: '/commands' },
      { text: 'API Reference', link: '/api/' },
      { text: 'Releases', link: '/releases' },
    ],
    sidebar: {
      '/guide/': [
        {
          text: 'Guide',
          items: [
            { text: 'Getting Started', link: '/guide/getting-started' },
          ],
        },
      ],
      '/commands': [
        {
          text: 'Command Reference',
          items: [
            { text: 'Overview', link: '/commands' },
            { text: 'Authentication', link: '/commands#authentication' },
            { text: 'Player', link: '/commands#player' },
            { text: 'Search', link: '/commands#search' },
            { text: 'Tracks', link: '/commands#tracks' },
            { text: 'Albums', link: '/commands#albums' },
            { text: 'Artists', link: '/commands#artists' },
            { text: 'Shows', link: '/commands#shows' },
            { text: 'Episodes', link: '/commands#episodes' },
            { text: 'Audiobooks', link: '/commands#audiobooks' },
            { text: 'Playlists', link: '/commands#playlists' },
            { text: 'User', link: '/commands#user' },
            { text: 'Metadata Cache', link: '/commands#metadata-cache' },
            { text: 'Exit Codes', link: '/commands#exit-codes' },
          ],
        },
      ],
      '/api/': [
        {
          text: 'API Reference',
          items: [
            { text: 'Overview', link: '/api/' },
          ],
        },
        {
          text: 'Modules',
          collapsed: false,
          items: [
            { text: 'api/client', link: '/api/api/client' },
            { text: 'api/player', link: '/api/api/player' },
            { text: 'api/tracks', link: '/api/api/tracks' },
            { text: 'api/albums', link: '/api/api/albums' },
            { text: 'api/playlists', link: '/api/api/playlists' },
            { text: 'api/search', link: '/api/api/search' },
            { text: 'api/user', link: '/api/api/user' },
          ],
        },
        {
          text: 'Auth',
          collapsed: false,
          items: [
            { text: 'auth/nouns', link: '/api/auth/nouns' },
            { text: 'auth/verbs', link: '/api/auth/verbs' },
            { text: 'auth/queries', link: '/api/auth/queries' },
            { text: 'auth/ports', link: '/api/auth/ports' },
            { text: 'auth/format', link: '/api/auth/format' },
            { text: 'auth/pkce', link: '/api/auth/pkce' },
          ],
        },
        {
          text: 'HTTP Resilience',
          collapsed: false,
          items: [
            { text: 'http/nouns', link: '/api/http/nouns' },
            { text: 'http/verbs', link: '/api/http/verbs' },
            { text: 'http/ports', link: '/api/http/ports' },
            { text: 'http/format', link: '/api/http/format' },
          ],
        },
        {
          text: 'Playback',
          collapsed: false,
          items: [
            { text: 'playback/nouns', link: '/api/playback/nouns' },
            { text: 'playback/verbs', link: '/api/playback/verbs' },
            { text: 'playback/ports', link: '/api/playback/ports' },
            { text: 'playback/format', link: '/api/playback/format' },
            { text: 'shared/entity', link: '/api/shared/entity' },
            { text: 'shared/types', link: '/api/shared/types' },
          ],
        },
        {
          text: 'Playlists',
          collapsed: false,
          items: [
            { text: 'playlists/nouns', link: '/api/playlists/nouns' },
            { text: 'playlists/verbs', link: '/api/playlists/verbs' },
            { text: 'playlists/ports', link: '/api/playlists/ports' },
            { text: 'playlists/format', link: '/api/playlists/format' },
          ],
        },
        {
          text: 'Catalog & Library',
          collapsed: false,
          items: [
            { text: 'catalog/nouns', link: '/api/catalog/nouns' },
            { text: 'catalog/verbs', link: '/api/catalog/verbs' },
            { text: 'catalog/ports', link: '/api/catalog/ports' },
            { text: 'catalog/format', link: '/api/catalog/format' },
          ],
        },
        {
          text: 'Metadata Cache',
          collapsed: false,
          items: [
            { text: 'cache/nouns', link: '/api/cache/nouns' },
            { text: 'cache/queries', link: '/api/cache/queries' },
            { text: 'cache/verbs', link: '/api/cache/verbs' },
            { text: 'cache/ports', link: '/api/cache/ports' },
            { text: 'cache/format', link: '/api/cache/format' },
          ],
        },
        {
          text: 'Schemas',
          collapsed: false,
          items: [
            { text: 'schemas/track', link: '/api/schemas/track' },
            { text: 'schemas/album', link: '/api/schemas/album' },
            { text: 'schemas/player', link: '/api/schemas/player' },
            { text: 'schemas/playlist', link: '/api/schemas/playlist' },
            { text: 'schemas/search', link: '/api/schemas/search' },
            { text: 'schemas/user', link: '/api/schemas/user' },
            { text: 'schemas/artist', link: '/api/schemas/artist' },
            { text: 'schemas/common', link: '/api/schemas/common' },
          ],
        },
        {
          text: 'Utilities',
          collapsed: false,
          items: [
            { text: 'errors', link: '/api/errors' },
            { text: 'config', link: '/api/config' },
            { text: 'output', link: '/api/output' },
            { text: 'parse', link: '/api/parse' },
          ],
        },
      ],
    },
    socialLinks: [
      { icon: 'github', link: 'https://github.com/zcaceres/spotify-cli' },
    ],
    footer: {
      message: 'MIT Licensed. Not affiliated with or endorsed by Spotify AB.',
      copyright: 'Built by <a href="https://zach.dev" target="_blank">zach.dev</a>',
    },
  },
})

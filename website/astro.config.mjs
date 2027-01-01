// @ts-check
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'astro/config'
import starlight from '@astrojs/starlight'

// The content lives in ../docs as plain Markdown, so it reads well on GitHub
// too; this folder is only the site shell (config, theme, components).
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
const repoUrl = 'https://github.com/AHS12/thoth-flow'
const siteUrl = process.env.DOCS_SITE_URL || 'https://thoth-flow.ahs12.xyz'
const ogImage = `${siteUrl}/og.png`
const description =
  'GPU-rendered node editor and diagram canvas with a React Flow (XY Flow)-shaped API. Thousands of nodes on WebGL2, with a Canvas 2D fallback, for React, Vue, Svelte and plain JavaScript.'

// Structured data for search engines: the site itself, on every page.
const websiteJsonLd = {
  '@context': 'https://schema.org',
  '@type': 'WebSite',
  name: 'Thoth Flow',
  url: `${siteUrl}/`,
  description,
}

export default defineConfig({
  site: siteUrl,
  vite: {
    resolve: {
      // Pages live outside this folder (../docs), where Node can't find
      // website/node_modules, so imports used in MDX are aliased here.
      alias: [
        { find: '@components', replacement: fileURLToPath(new URL('./src/components', import.meta.url)) },
        {
          find: /^@astrojs\/starlight\/components$/,
          replacement: fileURLToPath(new URL('./node_modules/@astrojs/starlight/dist/components.ts', import.meta.url)),
        },
      ],
    },
    server: { fs: { allow: ['..'] } },
  },
  integrations: [
    starlight({
      title: 'Thoth Flow',
      description,
      logo: { src: './src/assets/logo.svg', alt: 'Thoth Flow' },
      favicon: '/favicon.svg',
      customCss: ['./src/styles/theme.css'],
      lastUpdated: true,
      credits: false,
      social: [
        { icon: 'github', label: 'Source code on GitHub', href: repoUrl },
        { icon: 'npm', label: 'thoth-flow on npm', href: 'https://www.npmjs.com/package/thoth-flow' },
      ],
      components: {
        Hero: './src/components/Hero.astro',
        SocialIcons: './src/components/SocialIcons.astro',
        Search: './src/components/Search.astro',
      },
      editLink: { baseUrl: `${repoUrl}/edit/main/website/` },
      head: [
        { tag: 'meta', attrs: { name: 'thoth-flow-version', content: pkg.version } },
        { tag: 'link', attrs: { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' } },
        { tag: 'meta', attrs: { name: 'theme-color', content: '#26205e' } },
        // Social previews (X, LinkedIn, Slack, Discord, ...): one image for every page.
        { tag: 'meta', attrs: { property: 'og:image', content: ogImage } },
        { tag: 'meta', attrs: { property: 'og:image:width', content: '1200' } },
        { tag: 'meta', attrs: { property: 'og:image:height', content: '630' } },
        { tag: 'meta', attrs: { property: 'og:image:alt', content: 'Thoth Flow: diagrams with thousands of nodes, drawn on the GPU' } },
        { tag: 'meta', attrs: { name: 'twitter:image', content: ogImage } },
        { tag: 'script', attrs: { type: 'application/ld+json' }, content: JSON.stringify(websiteJsonLd) },
      ],
      sidebar: [
        {
          label: 'Start here',
          items: ['getting-started/introduction', 'getting-started/installation', 'getting-started/quick-start', 'getting-started/from-react-flow'],
        },
        {
          label: 'Concepts',
          items: ['concepts/nodes-and-edges', 'concepts/node-renderers', 'concepts/edges', 'concepts/connections', 'concepts/interaction', 'concepts/drawing', 'concepts/limits', 'concepts/history', 'concepts/overlays', 'concepts/minimap', 'concepts/controls', 'concepts/gpu-fallback'],
        },
        {
          label: 'Frameworks',
          items: ['frameworks/react', 'frameworks/vue', 'frameworks/svelte', 'frameworks/web-component', 'frameworks/custom-wrapper'],
        },
        { label: 'Reference', items: ['reference/api', 'reference/xy-flow-differences'] },
        { label: 'Playground', items: ['playground', 'benchmarks'] },
      ],
    }),
  ],
})

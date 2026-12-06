/**
 * /llms.txt: a plain-text map of the docs for AI search tools (https://llmstxt.org).
 * Built from the docs collection, so new pages appear here without extra work.
 */
import type { APIRoute } from 'astro'
import { getCollection } from 'astro:content'

export const GET: APIRoute = async ({ site }) => {
  const base = (site?.toString() ?? 'https://thoth-flow.ahs12.xyz/').replace(/\/$/, '')
  const pages = (await getCollection('docs'))
    .filter((page) => page.id !== 'index')
    .sort((a, b) => a.id.localeCompare(b.id))
  const sections = new Map<string, string[]>()
  for (const page of pages) {
    const group = page.id.includes('/') ? page.id.split('/')[0]! : 'more'
    const line = `- [${page.data.title}](${base}/${page.id}/): ${page.data.description ?? ''}`
    sections.set(group, [...(sections.get(group) ?? []), line])
  }
  const names: Record<string, string> = {
    'getting-started': 'Start here',
    concepts: 'Concepts',
    frameworks: 'Frameworks',
    reference: 'Reference',
    more: 'More',
  }
  const body = [
    '# Thoth Flow',
    '',
    '> GPU-rendered node editor and diagram canvas with a React Flow (XY Flow)-shaped API. Draws thousands of nodes with WebGL2, falls back to Canvas 2D without a GPU, and works with React, Vue, Svelte, a web component and plain JavaScript. npm package: thoth-flow. MIT licence.',
    '',
    ...[...sections].flatMap(([group, lines]) => [`## ${names[group] ?? group}`, '', ...lines, '']),
    '## Links',
    '',
    '- [npm](https://www.npmjs.com/package/thoth-flow)',
    '- [Source on GitHub](https://github.com/AHS12/thoth-flow)',
    '',
  ].join('\n')
  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
}

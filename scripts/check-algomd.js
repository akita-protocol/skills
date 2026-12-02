#!/usr/bin/env node

// Checks the akita-chat-embeds skill against AlgoMD's tag registry, so a tag added to AlgoMD
// can't go untaught. Every tag the registry knows must be either a row of the skill's "## Tags" table
// (as `<Tag `) or named in its "## Tags agents should not write" section, and every tag the table
// teaches must still exist.
//
// Needs @akita-protocol/algomd-core (and its algosdk peer) installed, without saving:
//   npm install --no-save @akita-protocol/algomd-core@alpha algosdk@3
//   npm run check:algomd

import { readFile } from 'node:fs/promises'

const SKILL = new URL('../skills/akita-chat-embeds/SKILL.md', import.meta.url)

let core
try {
  core = await import('@akita-protocol/algomd-core')
} catch {
  console.error('@akita-protocol/algomd-core is not installed. Run:')
  console.error('  npm install --no-save @akita-protocol/algomd-core@alpha algosdk@3')
  process.exit(2)
}

const registryTags = core.defaultRegistry.tags()
const skill = await readFile(SKILL, 'utf8')

function section(heading) {
  const start = skill.indexOf(`\n${heading}\n`)
  if (start < 0) throw new Error(`SKILL.md has no "${heading}" section`)
  const rest = skill.slice(start + heading.length + 2)
  const next = rest.search(/\n## /)
  return next < 0 ? rest : rest.slice(0, next)
}

const tableRows = section('## Tags').split('\n').filter((line) => line.startsWith('|')).join('\n')
const taught = new Set([...tableRows.matchAll(/`<([A-Z][A-Za-z]*)\s/g)].map((m) => m[1]))
const excluded = section('## Tags agents should not write')
const problems = []

for (const tag of registryTags) {
  if (taught.has(tag)) continue
  if (new RegExp(`\`${tag}\``).test(excluded)) continue
  problems.push(`AlgoMD has a <${tag}> tag the skill neither teaches nor rules out.`)
}
for (const tag of taught) {
  if (!registryTags.includes(tag)) problems.push(`The skill teaches <${tag}>, which AlgoMD no longer knows.`)
}

const version = JSON.parse(
  await readFile(new URL('../node_modules/@akita-protocol/algomd-core/package.json', import.meta.url), 'utf8'),
).version

if (problems.length) {
  console.error(`akita-chat-embeds is out of step with @akita-protocol/algomd-core ${version}:`)
  for (const problem of problems) console.error(`  - ${problem}`)
  console.error('Update skills/akita-chat-embeds/SKILL.md, cloud-agent src/comms/akita-embeds.ts and akita-desktop apps/desktop/src/agent/prompt.ts together.')
  process.exit(1)
}

console.log(`akita-chat-embeds covers all ${registryTags.length} tags in @akita-protocol/algomd-core ${version}.`)

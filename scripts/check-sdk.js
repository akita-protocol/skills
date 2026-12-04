#!/usr/bin/env node

// Checks every skill's TypeScript against the published SDK, so a skill can't teach an import, a
// WalletSDK method or an argument name the SDK does not have. For each SKILL.md:
//   - an import from the SDK names a real entry point and real exports
//     (the package is @akita-protocol/sdk; `akita-sdk` is only its name inside the akita-sc workspace)
//   - `wallet.<method>(`, and `wallet.build.<method>(` and the like, name members of WalletSDK
//   - `wallet.<method>({ key: ... })` passes keys the method's first parameter has
//
// Needs the SDK and TypeScript 5 installed, without saving:
//   npm install --no-save @akita-protocol/sdk typescript@5   (TypeScript 7 has no compiler API for Node)
//   npm run check:sdk

import { readdir, readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const SKILLS = fileURLToPath(new URL('../skills', import.meta.url))
const PACKAGE = '@akita-protocol/sdk'
const require = createRequire(import.meta.url)

let ts, root, pkg
try {
  ts = require('typescript')
  if (typeof ts.createProgram !== 'function') throw new Error('no compiler API')
  // The package does not export its package.json, so read it from where npm put it.
  root = fileURLToPath(new URL(`../node_modules/${PACKAGE}`, import.meta.url))
  pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))
} catch {
  console.error(`${PACKAGE} or typescript is not installed. Run:`)
  console.error(`  npm install --no-save ${PACKAGE} typescript@5`)
  process.exit(2)
}

// The declaration file of each entry point the package exports.
const entries = {}
for (const [subpath, target] of Object.entries(pkg.exports)) {
  if (subpath.includes('*') || typeof target !== 'object') continue
  const types = target.types ?? target.import?.types ?? target.require?.types
  if (typeof types === 'string') entries[subpath] = join(root, types)
}
const program = ts.createProgram(Object.values(entries), {
  skipLibCheck: true,
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  target: ts.ScriptTarget.ES2022,
})
const checker = program.getTypeChecker()

function exportsOf(subpath) {
  const file = entries[subpath] && program.getSourceFile(entries[subpath])
  const symbol = file && checker.getSymbolAtLocation(file)
  return symbol ? checker.getExportsOfModule(symbol) : undefined
}

const walletExport = exportsOf('./wallet')?.find((symbol) => symbol.name === 'WalletSDK')
if (!walletExport) {
  console.error(`${PACKAGE} ${pkg.version} has no WalletSDK export from /wallet: this check needs updating.`)
  process.exit(2)
}
const walletClass = walletExport.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(walletExport) : walletExport
const walletType = checker.getDeclaredTypeOfSymbol(walletClass)

// The type at the end of a member chain from a WalletSDK instance (`wallet.build.usePlugin` is
// ['build', 'usePlugin']), or the name of the first member that does not exist.
function memberType(chain) {
  let type = walletType
  for (const name of chain) {
    const member = checker.getApparentType(type).getProperty(name)
    if (!member) return { missing: name }
    type = checker.getTypeOfSymbolAtLocation(member, member.valueDeclaration ?? walletClass.valueDeclaration)
  }
  return { type }
}

// Every property name any shape of the function's first parameter accepts, or undefined when it
// takes no plain object (then its keys are not checked).
function parameterKeys(type) {
  const keys = new Set()
  let open = false
  for (const signature of type.getCallSignatures()) {
    const first = signature.getParameters()[0]
    if (!first) continue
    const visit = (t) => {
      if (t.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown)) open = true
      else if (t.isUnionOrIntersection()) t.types.forEach(visit)
      else {
        if (checker.getIndexInfosOfType(t).length > 0) open = true
        for (const property of checker.getPropertiesOfType(checker.getApparentType(t))) keys.add(property.name)
      }
    }
    visit(checker.getTypeOfSymbolAtLocation(first, first.valueDeclaration))
  }
  return open || keys.size === 0 ? undefined : keys
}

// ['build', 'usePlugin'] for the callee `wallet.build.usePlugin`; undefined when it is not rooted at `wallet`.
function walletChain(expression) {
  const chain = []
  let node = expression
  while (ts.isPropertyAccessExpression(node)) {
    chain.unshift(node.name.text)
    node = node.expression
  }
  return ts.isIdentifier(node) && node.text === 'wallet' && chain.length > 0 ? chain : undefined
}

function check(name, text) {
  const problems = new Set()
  const blocks = [...text.matchAll(/```(?:ts|typescript|tsx)\n([\s\S]*?)```/g)].map((match) => match[1])

  for (const match of text.matchAll(/from\s+['"](akita-sdk(?:\/[\w-]+)*)['"]/g)) {
    problems.add(`imports from '${match[1]}', which is not on npm: the package is '${match[1].replace(/^akita-sdk/, PACKAGE)}'`)
  }

  for (const block of blocks) {
    const source = ts.createSourceFile(`${name}.ts`, block, ts.ScriptTarget.Latest, true)
    const visit = (node) => {
      if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
        const specifier = node.moduleSpecifier.text.replace(/^akita-sdk(?=\/|$)/, PACKAGE)
        if (specifier === PACKAGE || specifier.startsWith(`${PACKAGE}/`)) {
          const subpath = specifier === PACKAGE ? '.' : `.${specifier.slice(PACKAGE.length)}`
          const exported = exportsOf(subpath)
          if (!exported) problems.add(`'${specifier}' is not an entry point of the SDK`)
          else {
            const names = new Set(exported.map((symbol) => symbol.name))
            const bindings = node.importClause?.namedBindings
            if (bindings && ts.isNamedImports(bindings)) {
              for (const element of bindings.elements) {
                const imported = (element.propertyName ?? element.name).text
                if (!names.has(imported)) problems.add(`'${imported}' is not exported from '${specifier}'`)
              }
            }
          }
        }
      }
      const chain = ts.isCallExpression(node) ? walletChain(node.expression) : undefined
      // `wallet.client...` is the generated client, which this check does not cover.
      if (chain && chain[0] !== 'client') {
        const call = `WalletSDK.${chain.join('.')}`
        const { type, missing } = memberType(chain)
        if (missing) problems.add(`WalletSDK has no '${chain.slice(0, chain.indexOf(missing) + 1).join('.')}'`)
        else {
          const argument = node.arguments[0]
          const keys = argument && ts.isObjectLiteralExpression(argument) ? parameterKeys(type) : undefined
          if (keys) {
            for (const property of argument.properties) {
              const key = property.name && (ts.isIdentifier(property.name) || ts.isStringLiteral(property.name)) ? property.name.text : undefined
              if (key && !keys.has(key)) problems.add(`${call} takes no '${key}'`)
            }
          }
        }
      }
      ts.forEachChild(node, visit)
    }
    visit(source)
  }
  return [...problems]
}

let failed = 0
for (const entry of (await readdir(SKILLS, { withFileTypes: true })).filter((e) => e.isDirectory())) {
  const problems = check(entry.name, await readFile(join(SKILLS, entry.name, 'SKILL.md'), 'utf8'))
  if (problems.length === 0) continue
  failed += problems.length
  console.error(`${entry.name} is out of step with ${PACKAGE} ${pkg.version}:`)
  for (const problem of problems) console.error(`  - ${problem}`)
}
if (failed) process.exit(1)
console.log(`Every skill's SDK imports and WalletSDK calls match ${PACKAGE} ${pkg.version}.`)

// Builds the theme from a checkout of ui-sdk: its docs examples carry the
// theme (tokens, base styles and one stylesheet per component), scoped to the
// example frames and mixed with styles for the demos themselves.
//
//   node scripts/sync.ts [path to the ui-sdk repo]
//
// It keeps what styles ui-sdk's own parts, and writes the rest to the
// playground, so the demos still render as they do in the docs.

import { execFileSync } from "node:child_process"
import fs from "node:fs"
import path from "node:path"
import postcss, {
  type AtRule,
  type ChildNode,
  type Container,
  type Root,
  type Rule,
} from "postcss"
import selectorParser from "postcss-selector-parser"

const root = path.resolve(import.meta.dirname, "..")
const fork = path.resolve(
  process.argv[2] ?? process.env.UI_SDK_REPO ?? path.join(root, "../fork-ui-sdk")
)
const examples = path.join(fork, "examples")
const out = path.join(root, "src")
const playground = path.join(root, "playground")

// ─── The slots ui-sdk renders ───
// Each web component is named ui-<slot>, and web.css styles every slot by name.

function listFiles(dir: string, extension: string): string[] {
  return fs
    .readdirSync(dir, { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(extension))
    .map((file) => path.join(dir, file))
}

const slots = new Set<string>()
for (const file of listFiles(path.join(fork, "packages/web/src"), ".ts")) {
  for (const [, name] of fs
    .readFileSync(file, "utf8")
    .matchAll(/["'`]ui-([a-z]+(?:-[a-z]+)*)["'`]/g)) {
    slots.add(name!)
  }
}
const webCss = fs.readFileSync(
  path.join(fork, "packages/core/src/web.css"),
  "utf8"
)
for (const [, name] of webCss.matchAll(/data-slot="([a-z-]+)"/g)) {
  slots.add(name!)
}

// ─── Selectors ───

type Selector = selectorParser.Selector
type Node = selectorParser.Node

const listPseudos = new Set([":is", ":where", ":not", ":has", ":matches"])

// A selector the theme keeps names no demo: no example frame, no :scope
// (the frame itself) and no slot ui-sdk doesn't render. A demo slot inside
// :is() or :not() drops only that argument. With `layout`, the docs' own
// layout slots, like row or stack, are kept too: only the frame is a demo.
function keepSelector(selector: Selector, layout = false): boolean {
  // A selector's nodes are flat: compounds and combinators. Only the pseudos
  // that take selector lists hold more selectors. (walk() can't be used: a
  // callback returning false ends the whole walk, not just one branch.)
  for (const node of [...selector.nodes] as Node[]) {
    if (node.type === "pseudo" && listPseudos.has(node.value)) {
      for (const argument of [...node.nodes]) {
        if (!keepSelector(argument, layout)) {
          argument.remove()
        }
      }
      if (node.nodes.length === 0) {
        if (node.value !== ":not") {
          return false
        }
        // :not() of nothing matches anything: alone in its compound, as in
        // `& > :not(…)`, it becomes `*`; beside other parts it just goes.
        const alone = [node.prev(), node.next()].every(
          (sibling) => !sibling || sibling.type === "combinator"
        )
        if (alone) {
          node.replaceWith(selectorParser.universal())
        } else {
          node.remove()
        }
      }
    } else if (node.type === "pseudo" && node.value === ":scope") {
      return false
    } else if (node.type === "attribute") {
      if (node.attribute === "data-example") {
        return false
      }
      if (
        node.attribute === "data-slot" &&
        node.operator === "=" &&
        !layout &&
        !slots.has(node.value ?? "")
      ) {
        return false
      }
    }
  }
  return true
}

// The selector narrowed to the demo arguments of its :is(), :where() and :has()
// lists, or undefined when it had none. (A demo argument dropped from :not()
// only widens the theme's selector, so it leaves nothing for the demos.)
function demoArguments(selector: Selector, layout: boolean): string | undefined {
  let found = false
  for (const node of selector.nodes as Node[]) {
    if (
      node.type === "pseudo" &&
      [":is", ":where", ":has", ":matches"].includes(node.value)
    ) {
      const demos = node.nodes.filter(
        (argument) => !keepSelector(argument.clone() as Selector, layout)
      )
      if (demos.length && demos.length < node.nodes.length) {
        for (const argument of [...node.nodes]) {
          if (!demos.includes(argument)) {
            argument.remove()
          }
        }
        found = true
      }
    }
  }
  return found ? selector.toString().trim() : undefined
}

// Splits a rule's selector list into the selectors the theme keeps and those
// that only style demos.
function splitSelectors(
  rule: Rule,
  layout: boolean
): { kept: string; dropped: string } {
  const kept: string[] = []
  const dropped: string[] = []
  selectorParser((selectors) => {
    for (const selector of selectors.nodes) {
      const original = selector.toString().trim()
      const clone = selector.clone() as Selector
      if (keepSelector(clone, layout)) {
        kept.push(clone.toString().trim())
        // Some arguments of an :is() list were demos: the demo sheet gets the
        // selector with only those, never the whole list again, or its later
        // layer would restyle the parts the theme kept.
        const demoPart = demoArguments(selector.clone() as Selector, layout)
        if (demoPart) {
          dropped.push(demoPart)
        }
      } else {
        dropped.push(original)
      }
    }
  }).processSync(rule.selector)
  return { kept: kept.join(",\n"), dropped: dropped.join(",\n") }
}

// ─── Stylesheets ───

// Walks a container, keeping in `theme` what the theme needs and moving into
// `demo` what only the demos need. With `layout`, it keeps the docs' layout
// slots and moves only what names an example frame.
function prune(theme: Container, demo: Container, layout = false): void {
  for (const node of [...(theme.nodes ?? [])] as ChildNode[]) {
    if (node.type === "rule") {
      const { kept, dropped } = splitSelectors(node, layout)
      if (dropped) {
        demo.append(node.clone({ selector: dropped }))
      }
      if (kept) {
        node.selector = kept
        // Nested demo rules go to the demo sheet under a copy of this rule.
        const demoParent = node.clone({ nodes: [] })
        prune(node, demoParent, layout)
        if (demoParent.nodes.length && !dropped) {
          demo.append(demoParent)
        }
      } else {
        node.remove()
      }
    } else if (node.type === "atrule" && node.nodes) {
      const demoCopy = node.clone({ nodes: [] })
      prune(node, demoCopy, layout)
      if (demoCopy.nodes?.length) {
        demo.append(demoCopy)
      }
      if (
        node.name !== "keyframes" &&
        !node.nodes.some((child) => child.type !== "comment")
      ) {
        node.remove()
      }
    }
  }
}

// Drops comments left with nothing after them, like a section heading whose
// rules were all for demos.
function dropOrphanComments(container: Container): void {
  const nodes = container.nodes ?? []
  for (let index = nodes.length - 1; index >= 0; index--) {
    const node = nodes[index]!
    if (node.type === "comment") {
      const next = node.next()
      if (!next || next.type === "comment") {
        node.remove()
      }
    } else if ("nodes" in node && node.nodes) {
      dropOrphanComments(node as Container)
    }
  }
}

// The docs give many parts a fixed width, like 20rem for a field or 24rem for
// tabs, so each demo sits neatly in its frame. In an app those widths fight
// the layout, so the theme leaves a part's own width to its container: a fixed
// rem width on a part's top-level rule moves to the demo sheet. Widths nested
// inside a part (an icon, a control in a toolbar) and min/max widths stay.
// With `deep`, nested rules lose theirs too: a layout wrapper's width, like a
// date range field's 16rem, is just as much the demo's.
function moveFixedWidths(sheet: Container, demo: Container, deep = false): void {
  for (const node of [...(sheet.nodes ?? [])] as ChildNode[]) {
    if (node.type === "atrule" && node.name === "media" && node.nodes) {
      const demoMedia = node.clone({ nodes: [] })
      moveFixedWidths(node, demoMedia, deep)
      if (demoMedia.nodes?.length) {
        demo.append(demoMedia)
      }
    } else if (
      node.type === "rule" &&
      (deep || /\[data-slot/.test(node.selector))
    ) {
      const widths = (node.nodes ?? []).filter(
        (child) =>
          child.type === "decl" &&
          ["width", "inline-size"].includes(child.prop) &&
          /^\d*\.?\d+rem$/.test(child.value.trim())
      )
      if (widths.length) {
        demo.append(node.clone({ nodes: widths.map((decl) => decl.clone()) }))
        widths.forEach((decl) => decl.remove())
      }
      if (deep) {
        const nested = node.clone({ nodes: [] })
        moveFixedWidths(node, nested, true)
        if (nested.nodes?.length) {
          demo.append(nested)
        }
      }
    }
  }
}

// Every example stylesheet wraps itself in @scope ([data-example]).
function unwrapScope(sheet: Root): void {
  sheet.walkAtRules("scope", (rule: AtRule) => {
    if (rule.params.includes("data-example")) {
      rule.replaceWith(rule.nodes ?? [])
    }
  })
}

// ─── Tokens ───
// The examples' tokens have plain names, like --ink or --size, that would
// clash with a project's own; the theme prefixes them all with --base-.

const tokensSource = fs.readFileSync(
  path.join(examples, "styles/tokens.css"),
  "utf8"
)
const tokenNames = [
  ...new Set(
    [...tokensSource.matchAll(/^\s*(--[a-z0-9-]+)\s*:/gm)].map(
      ([, name]) => name!
    )
  ),
].sort((a, b) => b.length - a.length)
const tokenPattern = new RegExp(
  `(${tokenNames.map((name) => name.replace(/-/g, "\\-")).join("|")})(?![\\w-])`,
  "g"
)
const prefixTokens = (css: string) =>
  css.replace(tokenPattern, (name) => `--base-${name.slice(2)}`)

// ─── Output ───

const header = (source: string) =>
  `/* Generated by scripts/sync.ts from ui-sdk's examples/${source}, modified as that script describes.\n   ui-sdk: Copyright 2026 Vercel, Inc. Licensed under the Apache License, Version 2.0. Edit the script, not this file. */\n`

const pretty = (sheet: Root) =>
  prefixTokens(sheet.toString())
    .replace(/\n{3,}/g, "\n\n")
    .trim()

function writeLayer(file: string, layer: string, source: string, sheet: Root) {
  const body = pretty(sheet)
    .split("\n")
    .map((line) => (line ? `  ${line}` : line))
    .join("\n")
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, `${header(source)}@layer ${layer} {\n${body}\n}\n`)
}

const demoSheets: string[] = []
// The rules for the docs' layout slots, by the layer of the sheet they came from.
const layoutSheets: Record<string, string[]> = {
  "ui-theme.base": [],
  "ui-theme.components": [],
}

// Splits what prune() left for the demos: rules for the docs' layout slots,
// like the frame a date range field gets from a row around its inputs, go to
// layout.css; rules for one example's frame, and fixed widths, stay demos.
function splitLayout(demo: Root, source: string, layer: string): Root {
  const examples = postcss.root()
  prune(demo, examples, true)
  moveFixedWidths(demo, examples, true)
  dropOrphanComments(demo)
  if (demo.nodes.some((node) => node.type !== "comment")) {
    layoutSheets[layer]!.push(`/* ${source} */\n${pretty(demo)}`)
  }
  return examples
}

function convert(source: string, target: string, layer: string) {
  const sheet = postcss.parse(fs.readFileSync(path.join(examples, source), "utf8"))
  unwrapScope(sheet)
  const layoutDemo = postcss.root()
  prune(sheet, layoutDemo)
  const demo = splitLayout(layoutDemo, source, layer)
  moveFixedWidths(sheet, demo)
  dropOrphanComments(sheet)
  writeLayer(path.join(out, target), layer, source, sheet)
  if (demo.nodes.length) {
    demoSheets.push(`/* ${source} */\n${pretty(demo)}`)
  }
}

// Tokens: the frame's custom properties move to :root.
{
  const sheet = postcss.parse(tokensSource)
  unwrapScope(sheet)
  sheet.walkRules((rule) => {
    rule.selector = rule.selector.replace(/:scope/g, ":root")
  })
  sheet.walkComments((comment) => {
    if (comment.text.includes("The site sets")) {
      comment.remove()
    }
  })
  // The docs site defines --font-geist-mono; elsewhere it would void the stack.
  sheet.walkDecls((decl) => {
    decl.value = decl.value.replace(/var\(--font-geist-mono\),\s*/g, "")
  })
  writeLayer(path.join(out, "tokens.css"), "ui-theme.tokens", "styles/tokens.css", sheet)
}

// Base: rules for ui-sdk's parts go to the theme; rules for bare elements,
// which would restyle a whole project, go to elements.css.
{
  const sheet = postcss.parse(
    fs.readFileSync(path.join(examples, "styles/base.css"), "utf8")
  )
  unwrapScope(sheet)
  const layoutDemo = postcss.root()
  prune(sheet, layoutDemo)
  const demo = splitLayout(layoutDemo, "styles/base.css", "ui-theme.base")
  const elements = postcss.root()
  for (const node of [...sheet.nodes]) {
    if (
      node.type === "atrule" &&
      node.name === "media" &&
      !/\[data-slot/.test(node.toString())
    ) {
      elements.append(node.clone())
      node.remove()
    } else if (node.type === "rule" && node.selector === ":focus-visible") {
      // The focus ring: every focusable element in elements.css, ui-sdk's
      // parts in the theme. :where() keeps the specificity of :focus-visible.
      elements.append(node.clone())
      node.selector = ":where([data-slot]):focus-visible"
    } else if (node.type === "rule" && !/\[data-slot/.test(node.selector)) {
      elements.append(node.clone())
      node.remove()
    } else if (node.type === "rule") {
      const { slotted, bare } = splitBare(node)
      if (bare) {
        elements.append(node.clone({ selector: bare }))
      }
      if (slotted) {
        node.selector = slotted
      } else {
        node.remove()
      }
    }
  }
  moveFixedWidths(sheet, demo)
  dropOrphanComments(sheet)
  dropOrphanComments(elements)
  writeLayer(path.join(out, "base.css"), "ui-theme.base", "styles/base.css", sheet)
  writeLayer(path.join(out, "elements.css"), "ui-theme.elements", "styles/base.css", elements)
  if (demo.nodes.length) {
    demoSheets.push(`/* styles/base.css */\n${pretty(demo)}`)
  }
}

// Splits the members of a selector list, and of a leading :is() list, by
// whether they name a slot. A bare `button` in the buttons list goes to
// elements.css; `[data-slot="button"]` stays.
function splitBare(rule: Rule): { slotted: string; bare: string } {
  const slotted: string[] = []
  const bare: string[] = []
  const namesSlot = (selector: string) =>
    /\[data-slot/.test(selector.replace(/:not\((?:[^()]|\([^()]*\))*\)/g, ""))
  selectorParser((selectors) => {
    for (const selector of selectors.nodes) {
      const first = selector.nodes[0]
      if (
        selector.nodes.length === 1 &&
        first?.type === "pseudo" &&
        first.value === ":is"
      ) {
        const members = first.nodes.map((member) => member.toString().trim())
        const withSlot = members.filter(namesSlot)
        const without = members.filter((member) => !namesSlot(member))
        if (withSlot.length) {
          slotted.push(`:is(\n${withSlot.join(",\n")}\n)`)
        }
        if (without.length) {
          bare.push(`:is(${without.join(", ")})`)
        }
      } else if (namesSlot(selector.toString())) {
        slotted.push(selector.toString().trim())
      } else {
        bare.push(selector.toString().trim())
      }
    }
  }).processSync(rule.selector)
  return { slotted: slotted.join(",\n"), bare: bare.join(",\n") }
}

// One stylesheet per component.
const components = fs
  .readdirSync(path.join(examples, "components"))
  .filter((name) =>
    fs.existsSync(path.join(examples, "components", name, `${name}.css`))
  )
  .sort()
fs.rmSync(path.join(out, "components"), { recursive: true, force: true })
for (const name of components) {
  convert(
    `components/${name}/${name}.css`,
    `components/${name}.css`,
    "ui-theme.components"
  )
}

// The docs' layout slots, each block in the layer its rules came from.
fs.writeFileSync(
  path.join(out, "layout.css"),
  header("styles and components") +
    Object.entries(layoutSheets)
      .filter(([, sheets]) => sheets.length)
      .map(
        ([layer, sheets]) =>
          `@layer ${layer} {\n${sheets
            .join("\n\n")
            .split("\n")
            .map((line) => (line ? `  ${line}` : line))
            .join("\n")}\n}`
      )
      .join("\n\n") +
    "\n"
)

// Every component, in one import.
fs.writeFileSync(
  path.join(out, "components.css"),
  header("components") +
    components.map((name) => `@import "./components/${name}.css";`).join("\n") +
    "\n"
)

// ─── Playground ───
// The React examples, the helpers they import, and the demo styles the theme
// left out, scoped back to the example frames.

fs.rmSync(path.join(playground, "examples"), { recursive: true, force: true })
for (const name of components) {
  const from = path.join(examples, "components", name, "react")
  if (fs.existsSync(from)) {
    fs.cpSync(from, path.join(playground, "examples/components", name, "react"), {
      recursive: true,
    })
  }
}
fs.cpSync(
  path.join(examples, "shared/react"),
  path.join(playground, "examples/shared/react"),
  { recursive: true }
)
fs.writeFileSync(
  path.join(playground, "demo.css"),
  `${header("styles and components")}@layer demo {\n  @scope ([data-example]) {\n${demoSheets
    .join("\n\n")
    .split("\n")
    .map((line) => (line ? `    ${line}` : line))
    .join("\n")}\n  }\n}\n`
)

const version = JSON.parse(
  fs.readFileSync(path.join(fork, "packages/core/package.json"), "utf8")
).version
// The slot list, for the tests: the theme may only name these.
fs.writeFileSync(
  path.join(root, "test/slots.json"),
  `${JSON.stringify([...slots].sort(), null, 2)}\n`
)
fs.writeFileSync(
  path.join(out, "source.json"),
  `${JSON.stringify({ "@ui-sdk/core": version, slots: slots.size, components }, null, 2)}\n`
)

// The rewritten selectors lose their original layout.
execFileSync(
  path.join(root, "node_modules/.bin/prettier"),
  ["--write", "--log-level=warn", "src/**/*.css", "playground/demo.css"],
  { cwd: root, stdio: "inherit" }
)

console.log(
  `Synced ${components.length} components from @ui-sdk/core ${version} (${slots.size} slots).`
)

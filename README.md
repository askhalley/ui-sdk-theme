# @askhalley/ui-sdk-theme

The theme from ui-sdk's docs as one stylesheet:
tokens, base styles and every component, in cascade layers, so any style of
your own wins over it.

## Install

```sh
pnpm add github:askhalley/ui-sdk-theme#v0.3.0
```

`@ui-sdk/core` is a peer dependency: the theme styles its parts by their
`data-slot`, so it follows ui-sdk's versions.

## Use

With Tailwind CSS, one import brings Tailwind and the theme:

```css
@import "@askhalley/ui-sdk-theme/tailwind.css";
```

Without Tailwind:

```css
@import "@askhalley/ui-sdk-theme";
```

Optionally, the docs' styles for bare elements (`p`, `ul`, `a`, `table`,
`button`…), which restyle a whole page:

```css
@import "@askhalley/ui-sdk-theme/elements.css";
```

Optionally too, the layout slots the docs compose their examples with, like
`row`, `stack`, `hint` and `card`, and how the parts look inside them: the
frame of a date range field is a `row` around its two inputs, for example.
With it, markup copied from the docs looks as it does there:

```css
@import "@askhalley/ui-sdk-theme/layout.css";
```

```html
<div data-slot="date-picker">
  <div data-slot="row">
    <input data-slot="date-picker-input" /> – <input data-slot="date-picker-input" />
  </div>
</div>
```

Its slot names are generic, so check that none of your own `data-slot` values
collide with them. Its rules sit in the layer their docs' sheet does, base or
components, and like the theme they leave widths to you.

### Layers

```
ui-sdk < (Tailwind: theme < base <) ui-theme < (Tailwind: components < utilities) < your unlayered CSS
ui-theme = tokens < elements < base < components
```

### Tokens

Every token is a custom property prefixed with `--base-`: colors
(`--base-ink`, `--base-paper`, `--base-tint`, `--base-line`…), radii
(`--base-radius-control`…), spacing (`--base-space-3`…) and sizes. Override
any of them in your own CSS:

```css
:root {
  --base-radius-control: 0px;
}
```

With Tailwind, the palette is also available as colors: `bg-base-tint`,
`text-base-muted`, `border-base-line`…

## Develop

The stylesheets in `src/` are generated from a checkout of ui-sdk, whose docs
examples carry the theme mixed with styles for the demos themselves:

```sh
pnpm sync ../ui-sdk   # regenerate src/ and the playground's examples
pnpm dev              # the playground: every React example from the docs
pnpm test             # layer order, and no demo styles in the theme
```

`scripts/sync.ts` keeps the rules for the slots ui-sdk renders and moves the
rest to `playground/demo.css`, so the playground still renders the demos as
the docs do. That includes the fixed widths the docs give parts so each demo
fits its frame, like 24rem for tabs: in the theme a part takes the width its
container gives it.

## License

Apache-2.0, like ui-sdk. The stylesheets in `src/` and the examples in
`playground/examples/` are derived from ui-sdk (Copyright 2026 Vercel, Inc.):
`scripts/sync.ts` modifies them by removing the example scoping and demo
styles, splitting element styles out and prefixing the tokens.

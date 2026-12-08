import fs from "node:fs";
import path from "node:path";
import { compile } from "@tailwindcss/node";
import postcss, { type Container } from "postcss";
import { bundle } from "lightningcss";
import { describe, expect, test } from "vitest";

const root = path.resolve(import.meta.dirname, "..");
const slots = new Set<string>(
  JSON.parse(fs.readFileSync(path.join(root, "test/slots.json"), "utf8")),
);

// Layer names in the order the cascade sees them: by first appearance, in
// statements and blocks alike, nested names joined with dots.
function layerOrder(css: string): string[] {
  const order: string[] = [];
  const add = (name: string) => {
    if (!order.includes(name)) {
      order.push(name);
    }
  };
  const stack: Array<string | null> = [];
  const pattern = /@layer\s*([^{;]*)([{;])|\{|\}/g;
  for (const match of css.matchAll(pattern)) {
    const prefix = stack.filter(Boolean).join(".");
    const full = (name: string) => (prefix ? `${prefix}.${name}` : name);
    if (match[0] === "{") {
      stack.push(null);
    } else if (match[0] === "}") {
      stack.pop();
    } else if (match[2] === ";") {
      match[1]!
        .split(",")
        .map((name) => name.trim())
        .forEach((name) => add(full(name)));
    } else {
      const name = match[1]!.trim();
      add(full(name));
      stack.push(name);
    }
  }
  return order;
}

const before = (order: string[], a: string, b: string) =>
  order.indexOf(a) !== -1 && order.indexOf(a) < order.indexOf(b);

describe("index.css", () => {
  const { code } = bundle({ filename: path.join(root, "index.css") });
  const order = layerOrder(code.toString());

  test("puts the runtime layer first and the theme after it", () => {
    expect(order[0]).toBe("ui-sdk");
    expect(before(order, "ui-sdk", "ui-theme")).toBe(true);
  });

  test("orders the theme's own layers", () => {
    const sublayers = [
      "ui-theme.tokens",
      "ui-theme.elements",
      "ui-theme.base",
      "ui-theme.components",
    ];
    for (let index = 1; index < sublayers.length; index++) {
      expect(before(order, sublayers[index - 1]!, sublayers[index]!)).toBe(
        true,
      );
    }
  });

  test("leaves no rule outside a layer", () => {
    // Splits the sheet into its top-level statements and blocks.
    const css = code.toString();
    const top: string[] = [];
    let depth = 0;
    let start = 0;
    for (let index = 0; index < css.length; index++) {
      const char = css[index];
      if (char === "{") {
        depth++;
      } else if (char === "}" && --depth === 0) {
        top.push(css.slice(start, index + 1).trim());
        start = index + 1;
      } else if (char === ";" && depth === 0) {
        top.push(css.slice(start, index + 1).trim());
        start = index + 1;
      }
    }
    expect(top.filter((chunk) => !chunk.startsWith("@layer"))).toEqual([]);
  });
});

describe("tailwind.css", async () => {
  const compiler = await compile(
    fs.readFileSync(path.join(root, "tailwind.css"), "utf8"),
    { base: root, onDependency: () => {} },
  );
  const css = compiler.build(["bg-base-tint", "underline"]);
  const order = layerOrder(css);

  test("sits between Tailwind's base styles and its components", () => {
    const expected = [
      "ui-sdk",
      "theme",
      "base",
      "ui-theme",
      "components",
      "utilities",
    ];
    expect(order.filter((name) => expected.includes(name))).toEqual(expected);
  });

  test("adds the palette as Tailwind colors", () => {
    expect(css).toContain(".bg-base-tint");
    expect(css).toContain("var(--base-tint)");
  });
});

describe("generated stylesheets", () => {
  const files = [
    ...fs.readdirSync(path.join(root, "src"), {
      recursive: true,
      encoding: "utf8",
    }),
  ]
    .filter((file) => file.endsWith(".css"))
    .map((file) => path.join(root, "src", file));

  // layout.css is where the docs' layout slots go; every other file names
  // only parts ui-sdk renders.
  const theme = files.filter((file) => path.basename(file) !== "layout.css");

  test.each(files.map((file) => [path.relative(root, file), file]))(
    "%s names no demo frame",
    (_, file) => {
      expect(fs.readFileSync(file, "utf8")).not.toMatch(/data-example|:scope/);
    },
  );

  test.each(theme.map((file) => [path.relative(root, file), file]))(
    "%s names only slots ui-sdk renders",
    (_, file) => {
      const unknown = [
        ...fs.readFileSync(file, "utf8").matchAll(/data-slot="([a-z-]+)"/g),
      ]
        .map(([, slot]) => slot!)
        .filter((slot) => !slots.has(slot));
      expect(unknown).toEqual([]);
    },
  );
});

describe("layout.css", () => {
  const { code } = bundle({ filename: path.join(root, "layout.css") });
  const css = code.toString();

  test("keeps the theme's layer order when imported on its own", () => {
    const order = layerOrder(css);
    expect(before(order, "ui-theme.base", "ui-theme.components")).toBe(true);
    expect(order).not.toContain("ui-theme.layout");
  });

  test("brings the frame of a date range field", () => {
    expect(css).toMatch(
      /\[data-slot="row"\]:has\(\s*>\s*\[data-slot="date-picker-input"\]\)/,
    );
  });

  test("leaves the demos' fixed widths out, nested ones included", () => {
    expect(css).not.toMatch(/(?:^|[;{\s])(?:width|inline-size):\s*[\d.]+rem/);
  });
});

describe("part widths", () => {
  // A part's top-level rule sits in the file's @layer, maybe in a @media.
  function topLevelWidths(container: Container, found: string[]): string[] {
    for (const node of container.nodes ?? []) {
      if (node.type === "atrule" && node.nodes) {
        topLevelWidths(node, found);
      } else if (node.type === "rule") {
        node.each((child) => {
          if (
            child.type === "decl" &&
            ["width", "inline-size"].includes(child.prop) &&
            /^\d*\.?\d+rem$/.test(child.value.trim())
          ) {
            found.push(
              `${node.selector.replace(/\s+/g, " ")} { ${child.toString()} }`,
            );
          }
        });
      }
    }
    return found;
  }

  const files = fs
    .readdirSync(path.join(root, "src"), { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".css") && file !== "elements.css");

  test.each(files)(
    "%s leaves each part's own width to its container",
    (file) => {
      const sheet = postcss.parse(
        fs.readFileSync(path.join(root, "src", file), "utf8"),
      );
      expect(topLevelWidths(sheet, [])).toEqual([]);
    },
  );
});

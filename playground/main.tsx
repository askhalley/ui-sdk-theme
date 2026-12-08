import "../tailwind.css";
import "../elements.css";
import "../layout.css";
import "./demo.css";
import "./playground.css";
import * as React from "react";
import { createRoot } from "react-dom/client";

// Every React example from ui-sdk's docs, by component.
const modules = import.meta.glob<{ Example: React.ComponentType }>(
  "./examples/components/*/react/*.tsx",
);
const components = new Map<
  string,
  Array<{ name: string; load: () => Promise<{ Example: React.ComponentType }> }>
>();
for (const [file, load] of Object.entries(modules)) {
  const [, component, name] = file.match(
    /components\/([^/]+)\/react\/([^/]+)\.tsx$/,
  )!;
  const list = components.get(component!) ?? [];
  list.push({ name: name!, load });
  components.set(component!, list);
}
const names = [...components.keys()].sort();
for (const list of components.values()) {
  list.sort((a, b) =>
    a.name === "demo"
      ? -1
      : b.name === "demo"
        ? 1
        : a.name.localeCompare(b.name),
  );
}

const lazyExamples = new Map<
  string,
  React.LazyExoticComponent<React.ComponentType>
>();
function lazyExample(
  key: string,
  load: () => Promise<{ Example: React.ComponentType }>,
) {
  let component = lazyExamples.get(key);
  if (!component) {
    component = React.lazy(() =>
      load().then((module) => ({ default: module.Example })),
    );
    lazyExamples.set(key, component);
  }
  return component;
}

type Scheme = "light" | "dark" | "light dark";

function useHash() {
  const [hash, setHash] = React.useState(() => location.hash.slice(2));
  React.useEffect(() => {
    const update = () => setHash(location.hash.slice(2));
    addEventListener("hashchange", update);
    return () => removeEventListener("hashchange", update);
  }, []);
  return hash;
}

class Boundary extends React.Component<
  { children: React.ReactNode },
  { error?: Error }
> {
  state: { error?: Error } = {};
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    return this.state.error ? (
      <p>This example didn't run: {this.state.error.message}</p>
    ) : (
      this.props.children
    );
  }
}

function App() {
  const current = useHash() || names[0]!;
  const [scheme, setScheme] = React.useState<Scheme>("light dark");
  React.useEffect(() => {
    document.documentElement.style.colorScheme = scheme;
  }, [scheme]);

  return (
    <div className="shell">
      <nav className="nav" aria-label="Components">
        <div className="schemes" role="group" aria-label="Color scheme">
          {(["light", "dark", "light dark"] as const).map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={scheme === value}
              onClick={() => setScheme(value)}
            >
              {value === "light dark" ? "system" : value}
            </button>
          ))}
        </div>
        {names.map((name) => (
          <a
            key={name}
            href={`#/${name}`}
            aria-current={name === current ? "page" : undefined}
          >
            {name}
          </a>
        ))}
      </nav>
      <main className="page">
        <h1>{current}</h1>
        {(components.get(current) ?? []).map(({ name, load }) => {
          const Example = lazyExample(`${current}/${name}`, load);
          return (
            <section key={name} className="example">
              <h2>{name}</h2>
              <div data-example={`${current}/${name}`}>
                <div className="content">
                  <Boundary>
                    <React.Suspense fallback={null}>
                      <Example />
                    </React.Suspense>
                  </Boundary>
                </div>
              </div>
            </section>
          );
        })}
      </main>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<App />);

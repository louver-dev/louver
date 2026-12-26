// @vitest-environment happy-dom
import { startServer } from "@louver/client/test-server";
import { Flag, FlagsProvider, TestFlagsProvider, useFlag } from "@louver/react";
import { Profiler, StrictMode, Suspense, use } from "react";
import type { ComponentProps, ReactNode } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { describe, expect, it, onTestFinished, vi } from "vite-plus/test";

const color = Flag.string("color", { default: "grey" });

const isLayout = (value: unknown): value is { readonly columns: number } =>
  typeof value === "object" && value !== null && "columns" in value;

const Color = () => <b>{useFlag(color)}</b>;

const layout = Flag.make("layout", {
  default: { columns: 1 },
  schema: {
    "~standard": {
      validate: (value) =>
        isLayout(value)
          ? { value: { columns: value.columns } }
          : { issues: [{ message: "not a layout" }] },
    },
  },
});

const Columns = () => <i>{useFlag(layout).columns}</i>;

const LateColor = ({ until }: { readonly until: Promise<undefined> }) => {
  use(until);

  return <Color />;
};

const ada = { user: { key: "ada" } };
const adaAgain = { user: { key: "ada" } };
const bob = { user: { key: "bob" } };

const red = [[color, "red"]] as const;
const blue = [[color, "blue"]] as const;

const serving = (value: string) => ({ flags: { color: value } });

const start = async () => {
  const server = await startServer();

  const page = document.createElement("main");

  onTestFinished(server.stop);

  const showsColor = async (value: string) => {
    await expect.poll(() => page.querySelector("b")?.textContent).toBe(value);
  };

  const App = ({
    context,
  }: Pick<ComponentProps<typeof FlagsProvider>, "context">) => (
    <FlagsProvider context={context} sdkKey="key" url={server.url}>
      <Color />
    </FlagsProvider>
  );

  return { App, page, server, showsColor };
};

describe(FlagsProvider, () => {
  it("follows the flags in strict mode, where React mounts everything twice", async () => {
    const { App, page, server, showsColor } = await start();

    const root = createRoot(page);

    onTestFinished(() => {
      root.unmount();
    });

    root.render(
      <StrictMode>
        <App />
      </StrictMode>
    );

    const mountedAndRemoved = await server.stream(0);

    const mountedAgain = await server.stream(1);

    mountedAndRemoved.send(serving("red"));

    mountedAgain.send(serving("red"));

    await expect(showsColor("red")).resolves.toBeUndefined();
  });

  it("follows the flags of its user, and loads them again only for another user", async () => {
    const { App, page, server, showsColor } = await start();

    const root = createRoot(page);

    root.render(<App context={ada} />);

    await showsColor("grey");

    const ofAda = await server.stream(0);

    ofAda.send(serving("red"));

    await showsColor("red");

    root.render(<App context={adaAgain} />);

    ofAda.send(serving("blue"));

    await showsColor("blue");

    root.render(<App context={bob} />);

    const ofBob = await server.stream(1);

    ofBob.send(serving("green"));

    await showsColor("green");

    root.unmount();

    await ofBob.ended();

    expect(server.contexts).toStrictEqual([
      '{"context":{"user":{"key":"ada"}},"sdkKey":"key"}',
      '{"context":{"user":{"key":"bob"}},"sdkKey":"key"}',
    ]);
  });

  it("renders a component again only for its own flag", async () => {
    const { page, server, showsColor } = await start();

    const onRender = vi.fn<() => void>();

    const root = createRoot(page);

    onTestFinished(() => {
      root.unmount();
    });

    root.render(
      <FlagsProvider sdkKey="key" url={server.url}>
        <Profiler id="layout" onRender={onRender}>
          <Columns />
        </Profiler>
        <Color />
      </FlagsProvider>
    );

    const { send } = await server.stream(0);

    send({ flags: { color: "red", layout: { columns: 3 } } });

    await showsColor("red");

    const rendersBefore = onRender.mock.calls.length;

    send({ flags: { color: "blue", layout: { columns: 3 } } });

    await showsColor("blue");

    expect(page.querySelector("i")?.textContent).toBe("3");
    expect(onRender).toHaveBeenCalledTimes(rendersBefore);
  });

  it("hydrates a late part of the page with the values that came with it", async () => {
    const { page, server, showsColor } = await start();

    const { promise: loaded, resolve } = Promise.withResolvers<undefined>();
    const onRecoverableError = vi.fn<() => void>();

    const pageWith = (late: ReactNode) => (
      <FlagsProvider initial={serving("red")} sdkKey="key" url={server.url}>
        <Color />
        <Suspense>{late}</Suspense>
      </FlagsProvider>
    );

    page.append(
      document
        .createRange()
        .createContextualFragment(renderToString(pageWith(<Color />)))
    );

    const root = hydrateRoot(page, pageWith(<LateColor until={loaded} />), {
      onRecoverableError,
    });

    const { send } = await server.stream(0);

    send(serving("blue"));

    await showsColor("blue");

    const whileLoading = page.textContent;

    resolve(undefined);

    await expect.poll(() => page.textContent).toBe("blueblue");

    root.unmount();

    expect(whileLoading).toBe("bluered");
    expect(onRecoverableError).not.toHaveBeenCalled();
  });
});

describe(TestFlagsProvider, () => {
  it("shows new values, as a story with controls needs", async () => {
    const { page, showsColor } = await start();

    const root = createRoot(page);

    onTestFinished(() => {
      root.unmount();
    });

    root.render(
      <TestFlagsProvider values={red}>
        <Color />
      </TestFlagsProvider>
    );

    await showsColor("red");

    root.render(
      <TestFlagsProvider values={blue}>
        <Color />
      </TestFlagsProvider>
    );

    await expect(showsColor("blue")).resolves.toBeUndefined();
  });
});

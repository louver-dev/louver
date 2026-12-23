// @vitest-environment happy-dom
import { startServer } from "@louver/client/test-server";
import { Flag, FlagsProvider, useFlag } from "@louver/react";
import { StrictMode, Suspense, use } from "react";
import type { ComponentProps, ReactNode } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { describe, expect, it, onTestFinished, vi } from "vite-plus/test";

const color = Flag.string("color", { default: "grey" });

const Color = () => <b>{useFlag(color)}</b>;

const LateColor = ({ until }: { readonly until: Promise<undefined> }) => {
  use(until);

  return <Color />;
};

const serving = (version: number, value: string) => ({
  flags: { color: value },
  version,
});

const start = async () => {
  const server = await startServer();
  const page = document.createElement("main");

  onTestFinished(server.stop);

  const showsColor = async (value: string) => {
    await vi.waitFor(() => {
      expect(page.innerHTML).toContain(`<b>${value}</b>`);
    });
  };

  const App = (props: Partial<ComponentProps<typeof FlagsProvider>>) => (
    <FlagsProvider sdkKey="key" url={server.url} {...props}>
      <Color />
    </FlagsProvider>
  );

  return { App, page, server, showsColor };
};

describe(FlagsProvider, () => {
  it("shows the default, then what Louver serves, then each change", async () => {
    const { App, page, server, showsColor } = await start();
    const root = createRoot(page);

    root.render(<App />);
    await showsColor("grey");

    const { ended, send } = await server.stream(0);

    send(serving(1, "red"));
    await showsColor("red");
    send(serving(2, "blue"));
    await showsColor("blue");
    root.unmount();

    await expect(ended()).resolves.toBeUndefined();
  });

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

    mountedAndRemoved.send(serving(1, "red"));
    mountedAgain.send(serving(1, "red"));

    await expect(showsColor("red")).resolves.toBeUndefined();
  });

  it("loads the flags of a new user, but not again for an equal context", async () => {
    const { App, page, server, showsColor } = await start();
    const root = createRoot(page);

    root.render(<App context={{ user: { key: "ada" } }} />);

    const ofAda = await server.stream(0);

    ofAda.send(serving(1, "red"));
    await showsColor("red");
    root.render(<App context={{ user: { key: "ada" } }} />);
    ofAda.send(serving(2, "blue"));
    await showsColor("blue");
    root.render(<App context={{ user: { key: "bob" } }} />);

    const ofBob = await server.stream(1);

    ofBob.send(serving(2, "green"));
    await showsColor("green");
    root.unmount();

    expect(server.contexts).toStrictEqual([
      '{"context":{"user":{"key":"ada"}}}',
      '{"context":{"user":{"key":"bob"}}}',
    ]);
  });

  it("hydrates a late part of the page with the values that came with it", async () => {
    const { page, server, showsColor } = await start();
    const { promise: loaded, resolve } = Promise.withResolvers<undefined>();
    const onRecoverableError = vi.fn<() => void>();

    const pageWith = (late: ReactNode) => (
      <FlagsProvider initial={serving(1, "red")} sdkKey="key" url={server.url}>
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

    send(serving(2, "blue"));
    await showsColor("blue");

    const whileLoading = page.textContent;

    resolve(undefined);
    await vi.waitFor(() => {
      expect(page.textContent).toBe("blueblue");
    });
    root.unmount();

    expect(whileLoading).toBe("bluered");
    expect(onRecoverableError).not.toHaveBeenCalled();
  });
});

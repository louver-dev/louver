import { layout } from "@louver/js/test-layout";
import { startServer } from "@louver/js/test-server";
import { Flag, FlagsProvider, TestFlagsProvider } from "@louver/react";
import { Profiler, StrictMode, Suspense, use } from "react";
import type { ComponentProps, ReactNode } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { describe, expect, it, onTestFinished, vi } from "vite-plus/test";

import { ShowFlag } from "#test/setup/show-flag.tsx";

const color = Flag.string("color", { default: "grey" });

const shownColor = (
  <ShowFlag flag={color}>{(value) => <b>{value}</b>}</ShowFlag>
);

const shownColumns = (
  <ShowFlag flag={layout}>{({ columns }) => <i>{columns}</i>}</ShowFlag>
);

const LateColor = ({ until }: { readonly until: Promise<undefined> }) => {
  use(until);

  return shownColor;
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

  const appFor = (
    context?: ComponentProps<typeof FlagsProvider>["context"]
  ) => (
    <FlagsProvider context={context} sdkKey="key" url={server.url}>
      {shownColor}
    </FlagsProvider>
  );

  return { appFor, page, server, showsColor };
};

describe(FlagsProvider, () => {
  it("follows the flags in strict mode, where React mounts everything twice", async () => {
    const { appFor, page, server, showsColor } = await start();

    const request = vi.spyOn(globalThis, "fetch");

    await server.startWith(serving("red"));

    const root = createRoot(page);

    onTestFinished(() => {
      root.unmount();

      request.mockRestore();
    });

    root.render(<StrictMode>{appFor()}</StrictMode>);

    await showsColor("red");

    expect(request).toHaveBeenCalledTimes(2);
  });

  it("follows the flags of its user, and loads them again only for another user", async () => {
    const { appFor, page, server, showsColor } = await start();

    const root = createRoot(page);

    onTestFinished(() => {
      root.unmount();
    });

    root.render(appFor(ada));

    await showsColor("grey");

    const ofAda = await server.stream(0);

    await ofAda.send(serving("red"));

    await showsColor("red");

    root.render(appFor(adaAgain));

    await ofAda.send(serving("blue"));

    await showsColor("blue");

    root.render(appFor(bob));

    const ofBob = await server.stream(1);

    await ofBob.send(serving("green"));

    await showsColor("green");

    root.unmount();

    await ofBob.ended();

    await expect(server.contexts()).resolves.toStrictEqual([
      '{"context":{"user":{"key":"ada"}},"sdkKey":"key"}',
      '{"context":{"user":{"key":"bob"}},"sdkKey":"key"}',
    ]);
  });

  it("loads the flags of another user, also if the app changes its own object", async () => {
    const { appFor, page, server, showsColor } = await start();

    const root = createRoot(page);

    onTestFinished(() => {
      root.unmount();
    });

    const user = { groups: ["beta"], key: "ada" };
    const own = { user };

    root.render(appFor(own));

    const ofAda = await server.stream(0);

    await ofAda.send(serving("red"));

    await showsColor("red");

    user.key = "bob";

    user.groups[0] = "other";

    root.render(appFor(own));

    const ofBob = await server.stream(1);

    await ofBob.send(serving("blue"));

    await showsColor("blue");

    await expect(server.contexts()).resolves.toStrictEqual([
      '{"context":{"user":{"groups":["beta"],"key":"ada"}},"sdkKey":"key"}',
      '{"context":{"user":{"groups":["other"],"key":"bob"}},"sdkKey":"key"}',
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
          {shownColumns}
        </Profiler>
        {shownColor}
      </FlagsProvider>
    );

    const { send } = await server.stream(0);

    await send({ flags: { color: "red", layout: { columns: 3 } } });

    await showsColor("red");

    const rendersBefore = onRender.mock.calls.length;

    await send({ flags: { color: "blue", layout: { columns: 3 } } });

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
        {shownColor}
        <Suspense>{late}</Suspense>
      </FlagsProvider>
    );

    page.append(
      document
        .createRange()
        .createContextualFragment(renderToString(pageWith(shownColor)))
    );

    const root = hydrateRoot(page, pageWith(<LateColor until={loaded} />), {
      onRecoverableError,
    });

    onTestFinished(() => {
      root.unmount();
    });

    const { send } = await server.stream(0);

    await send(serving("blue"));

    await showsColor("blue");

    const whileLoading = page.textContent;

    resolve(undefined);

    await expect.poll(() => page.textContent).toBe("blueblue");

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
      <TestFlagsProvider values={red}>{shownColor}</TestFlagsProvider>
    );

    await showsColor("red");

    root.render(
      <TestFlagsProvider values={blue}>{shownColor}</TestFlagsProvider>
    );

    await expect(showsColor("blue")).resolves.toBeUndefined();
  });
});

import { QueryClient } from "@tanstack/react-query";
import { createMemoryHistory, createRouter, RouterProvider } from "@tanstack/react-router";
import { act } from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("../styles.css?url", () => ({ default: "/src/styles.css" }));

import { routeTree } from "@/routeTree.gen";

// Polyfill observers missing in jsdom
class MockObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}
if (typeof globalThis.IntersectionObserver === "undefined") {
  (globalThis as unknown as Record<string, unknown>)["IntersectionObserver"] = MockObserver;
}
if (typeof globalThis.ResizeObserver === "undefined") {
  (globalThis as unknown as Record<string, unknown>)["ResizeObserver"] = MockObserver;
}

async function testRouteHydration(path: string, clientReducedMotion = false) {
  const errors: string[] = [];
  const origError = console.error;
  console.error = (...args: unknown[]) => {
    const msg = args.map((a) => String(a)).join(" ");
    errors.push(msg);
  };

  const origMatchMedia = window.matchMedia;
  const rootRoute = routeTree as unknown as {
    options: { shellComponent?: unknown };
  };
  const origShell = rootRoute.options.shellComponent;
  rootRoute.options.shellComponent = ({ children }: { children: React.ReactNode }) => (
    <>{children}</>
  );

  let serverHtml = "";
  try {
    // 1. Server render
    window.matchMedia = ((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;

    const serverHistory = createMemoryHistory({ initialEntries: [path] });
    const serverQueryClient = new QueryClient();
    const serverRouter = createRouter({
      routeTree,
      history: serverHistory,
      context: { queryClient: serverQueryClient },
    });
    await serverRouter.load();

    serverHtml = renderToString(<RouterProvider router={serverRouter} />);

    const container = document.createElement("div");
    container.innerHTML = serverHtml;
    document.body.appendChild(container);

    // 2. Client hydrate
    window.matchMedia = ((query: string) => ({
      matches: clientReducedMotion && query.includes("prefers-reduced-motion"),
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;

    const clientHistory = createMemoryHistory({ initialEntries: [path] });
    const clientQueryClient = new QueryClient();
    const clientRouter = createRouter({
      routeTree,
      history: clientHistory,
      context: { queryClient: clientQueryClient },
    });
    await clientRouter.load();

    let root: ReturnType<typeof hydrateRoot> | undefined;
    await act(async () => {
      root = hydrateRoot(container, <RouterProvider router={clientRouter} />, {
        onRecoverableError(err) {
          errors.push(`RECOVERABLE: ${String(err)}`);
        },
      });
    });

    await act(async () => {
      root?.unmount();
    });
    container.remove();
  } finally {
    rootRoute.options.shellComponent = origShell;
    console.error = origError;
    window.matchMedia = origMatchMedia;
  }

  return {
    serverHtml,
    errors: errors.filter((e) => !e.includes("not configured to support act")),
  };
}

describe("SSR hydration parity", () => {
  it("hydrates / without mismatch (normal motion)", async () => {
    const { serverHtml, errors } = await testRouteHydration("/", false);
    expect(serverHtml).toContain("ORGEKWO");
    expect(errors).toEqual([]);
  });

  it("hydrates / without mismatch (reduced motion)", async () => {
    const { errors } = await testRouteHydration("/", true);
    expect(errors).toEqual([]);
  });

  it("matches live dev server SSR HTML on /", async () => {
    const res = await fetch("http://localhost:3000/");
    const liveHtml = await res.text();
    const headMatch = liveHtml.match(/<head[^>]*>([\s\S]*?)<\/head>/);
    const bodyMatch = liveHtml.match(/<body[^>]*>([\s\S]*?)<\/body>/);
    expect(headMatch).toBeTruthy();
    expect(bodyMatch).toBeTruthy();

    // Remove dev-only source attributes and self-removing SSR stream scripts (which remove
    // themselves in the browser before hydrateRoot runs), while preserving real DOM and Suspense markers.
    const cleanHead = headMatch![1]!.replace(/\sdata-tsd-source="[^"]*"/g, "");
    const cleanBody = bodyMatch![1]!
      .replace(/\sdata-tsd-source="[^"]*"/g, "")
      .replace(/<script\b[^>]*\bdata-tsr-stream-part\b[^>]*>[\s\S]*?<\/script>/g, "")
      .replace(/<script>[\s\S]*?document\.currentScript\.remove\(\)[\s\S]*?<\/script>/g, "");

    const devStyleMatch = cleanHead.match(
      /<link\b[^>]*href="([^"]*\/@tanstack-start\/styles\.css[^"]*)"/,
    );
    const devClientMatch = cleanHead.match(/<link\b[^>]*rel="modulepreload"[^>]*href="([^"]+)"/);

    const prevLang = document.documentElement.lang;
    const prevHead = document.head.innerHTML;
    const prevBody = document.body.innerHTML;

    document.documentElement.lang = "en";
    document.head.innerHTML = cleanHead;
    document.body.innerHTML = cleanBody;

    const errors: string[] = [];
    const origError = console.error;
    console.error = (...args: unknown[]) => {
      errors.push(args.map((a) => String(a)).join(" "));
    };

    try {
      const clientHistory = createMemoryHistory({ initialEntries: ["/"] });
      const clientQueryClient = new QueryClient();
      const clientRouter = createRouter({
        routeTree,
        history: clientHistory,
        context: { queryClient: clientQueryClient },
      });

      const rootAssets: {
        preloads?: string[];
        scripts?: Array<{ tag: "script"; attrs: Record<string, string | boolean> }>;
        css?: Array<{ href: string; "data-tanstack-router-dev-styles"?: true }>;
      } = {};
      if (devClientMatch?.[1]) {
        rootAssets.preloads = [devClientMatch[1]];
        rootAssets.scripts = [
          {
            tag: "script",
            attrs: { type: "module", async: true, src: devClientMatch[1] },
          },
        ];
      }
      if (devStyleMatch?.[1]) {
        rootAssets.css = [
          {
            href: devStyleMatch[1],
            "data-tanstack-router-dev-styles": true,
          },
        ];
      }
      clientRouter.ssr = {
        manifest: {
          routes: {
            __root__: rootAssets,
          },
        },
      };

      await clientRouter.load();

      let root: ReturnType<typeof hydrateRoot> | undefined;
      await act(async () => {
        root = hydrateRoot(document, <RouterProvider router={clientRouter} />, {
          onRecoverableError(err) {
            errors.push(`RECOVERABLE: ${String(err)}`);
          },
        });
      });
      await act(async () => {
        root?.unmount();
      });
    } finally {
      console.error = origError;
      document.documentElement.lang = prevLang;
      document.head.innerHTML = prevHead;
      document.body.innerHTML = prevBody;
    }

    const filtered = errors.filter((e) => !e.includes("not configured to support act"));
    expect(filtered).toEqual([]);
  }, 15_000);
});

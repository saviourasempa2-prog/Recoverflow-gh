import type { LinksFunction } from "@remix-run/node";
import { boundary } from "@shopify/shopify-app-remix/server";
import {
  isRouteErrorResponse,
  Links,
  LiveReload,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
  useRouteError,
} from "@remix-run/react";

import appStylesHref from "./styles/app.css?url";

export const links: LinksFunction = () => [{ rel: "stylesheet", href: appStylesHref }];

declare global {
  interface Window {
    shopify?: {
      idToken: () => Promise<string>;
      config?: unknown;
    };
  }
}

export async function authenticatedFetch(input: RequestInfo | URL, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  if (window.shopify?.idToken) {
    headers.set("Authorization", `Bearer ${await window.shopify.idToken()}`);
  }
  return fetch(input, { ...init, headers, credentials: "same-origin" });
}

export default function AppRoot() {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <Meta />
        <Links />
      </head>
      <body>
        <Outlet />
        <ScrollRestoration />
        <Scripts />
        <LiveReload />
      </body>
    </html>
  );
}

export function ErrorBoundary() {
  const error = useRouteError();
  const status = isRouteErrorResponse(error) ? error.status : null;

  if (
    isRouteErrorResponse(error) &&
    error.status === 200 &&
    typeof error.data === "string" &&
    error.data.includes("data-api-key=") &&
    error.data.includes("shopifycloud/app-bridge.js")
  ) {
    return (
      <html lang="en">
        <head>
          <meta charSet="utf-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1" />
          <Links />
        </head>
        <body>
          {boundary.error(error)}
          <Scripts />
        </body>
      </html>
    );
  }

  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>RecoverFlow could not load</title>
        <Meta />
        <Links />
      </head>
      <body>
        <main role="alert" className="recoverflow-admin-shell">
          <section className="recoverflow-admin-card">
            <h1>RecoverFlow could not load</h1>
            <p>
              Close this view, reopen RecoverFlow from Shopify Admin, and try again.
              {status ? ` Error status: ${status}.` : ""}
            </p>
          </section>
        </main>
        <Scripts />
      </body>
    </html>
  );
}

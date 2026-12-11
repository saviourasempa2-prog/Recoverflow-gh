import { json, redirect, type LoaderFunctionArgs } from "@remix-run/node";
import { AppProvider } from "@shopify/shopify-app-remix/react";
import { Text } from "@shopify/polaris";
import { Link, Outlet, useLoaderData, useLocation } from "@remix-run/react";
import { authenticate } from "../shopify.server";
import { getMerchantPlan } from "../db.server";

function embeddedQuery(url: URL) {
  const params = new URLSearchParams();
  for (const key of ["shop", "host", "embedded"]) {
    const value = url.searchParams.get(key);
    if (value) params.set(key, value);
  }
  return params.toString();
}

export async function loader({ request }: LoaderFunctionArgs) {
  const url = new URL(request.url);
  const { session } = await authenticate.admin(request);
  const billingPath = url.pathname === "/app/billing" || url.pathname.startsWith("/app/billing/");
  const settingsPath = url.pathname === "/app/settings" || url.pathname.startsWith("/app/settings/");
  const currentPlan = await getMerchantPlan(session.shop);

  // Keep the merchant in the embedded app and preserve Shopify's launch context.
  if (!currentPlan && !billingPath && !settingsPath) {
    const query = embeddedQuery(url);
    throw redirect(`/app/settings${query ? `?${query}` : ""}`);
  }

  return json({
    shop: session.shop,
    currentPlanName: currentPlan?.name ?? null,
    apiKey: process.env.SHOPIFY_API_KEY || "",
  }, {
    headers: {
      "Content-Security-Policy": "frame-ancestors https://*.myshopify.com https://admin.shopify.com;",
    },
  });
}

export default function AppLayout() {
  const { shop, currentPlanName, apiKey } = useLoaderData<typeof loader>();
  const location = useLocation();
  const navItems = [
    { label: "Dashboard", to: "/app" },
    { label: "Abandoned Cart", to: "/app/carts" },
    { label: "Automation", to: "/app/automations" },
    { label: "Settings", to: "/app/settings" },
  ];
  const active = (to: string) => to === "/app"
    ? location.pathname === "/app" || location.pathname === "/app/"
    : location.pathname === to || location.pathname.startsWith(`${to}/`);

  return (
    <AppProvider isEmbeddedApp apiKey={apiKey}>
      <div className="recoverflow-shell">
        <aside className="recoverflow-sidebar" aria-label="RecoverFlow navigation">
          <div className="recoverflow-brand"><div className="recoverflow-logo" aria-hidden="true">↻</div><Text as="h2" variant="headingMd" tone="text-inverse">RecoverFlow</Text></div>
          <div className="recoverflow-shop-chip">{shop}{currentPlanName ? ` · ${currentPlanName}` : " · Choose a plan"}</div>
          <nav className="recoverflow-nav">
            {navItems.map((item) => (
              <Link key={item.to} to={item.to} className={`recoverflow-nav-link${active(item.to) ? " is-active" : ""}`} aria-current={active(item.to) ? "page" : undefined}>
                {item.label}
              </Link>
            ))}
          </nav>
        </aside>
        <nav className="recoverflow-mobile-nav" aria-label="RecoverFlow navigation">
          {navItems.map((item) => (
            <Link key={item.to} to={item.to} className={`recoverflow-mobile-nav-link${active(item.to) ? " is-active" : ""}`} aria-current={active(item.to) ? "page" : undefined}>
              {item.label}
            </Link>
          ))}
        </nav>
        <main className="recoverflow-content"><Outlet /></main>
      </div>
    </AppProvider>
  );
}

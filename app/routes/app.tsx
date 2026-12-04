import { json, type LoaderFunctionArgs } from "@remix-run/node";
import { AppProvider } from "@shopify/shopify-app-remix/react";
import { Text } from "@shopify/polaris";
import { Link, Outlet, useLoaderData, useLocation } from "@remix-run/react";
import { authenticate } from "../shopify.server";

export async function loader({ request }: LoaderFunctionArgs) {
  const { session } = await authenticate.admin(request);
  return json({
    shop: session.shop,
    apiKey: process.env.SHOPIFY_API_KEY || "",
  });
}

export default function AppLayout() {
  const { shop, apiKey } = useLoaderData<typeof loader>();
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
          <div className="recoverflow-brand"><div className="recoverflow-logo" aria-hidden="true">↻</div><Text as="h2" variant="headingMd" tone="textInverted">RecoverFlow</Text></div>
          <div className="recoverflow-shop-chip">{shop}</div>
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

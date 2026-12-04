import { json, redirect, type LoaderFunctionArgs, type ActionFunctionArgs } from "@remix-run/node";
import { Form, useActionData, useLoaderData, useNavigation } from "@remix-run/react";
import { createCookie } from "@remix-run/node";
import { getMerchantPlan } from "../db.server";

const merchantSessionCookie = createCookie("recoverflow_merchant_session", {
  httpOnly: true,
  path: "/",
  sameSite: "lax",
  secure: process.env.NODE_ENV === "production",
  maxAge: 60 * 60 * 12,
  secrets: process.env.MERCHANT_SESSION_SECRET
    ? [process.env.MERCHANT_SESSION_SECRET]
    : process.env.MERCHANT_PASSWORD
      ? [process.env.MERCHANT_PASSWORD]
      : [],
});

async function getMerchantSession(request: Request) {
  const cookie = await merchantSessionCookie.parse(request.headers.get("Cookie"));
  return typeof cookie === "string" && cookie.length > 0 ? cookie : null;
}

function shopifyAdminLinks(shop: string) {
  const shopHandle = shop.replace(/\.myshopify\.com$/i, "");
  const appHandle = process.env.SHOPIFY_APP_HANDLE?.trim() || "recoverflow";
  const storePath = encodeURIComponent(shopHandle);
  return {
    billingUrl: `https://admin.shopify.com/store/${storePath}/settings/billing`,
    appUrl: `https://admin.shopify.com/store/${storePath}/apps/${encodeURIComponent(appHandle)}`,
  };
}

export async function loader({ request }: LoaderFunctionArgs) {
  const shop = await getMerchantSession(request);
  if (!shop) return json({ isAuthenticated: false, shop: null, billingUrl: null, appUrl: null });

  // Keep the merchant view independent of RecoverFlow's local plan tables.
  const { billingUrl, appUrl } = shopifyAdminLinks(shop);
  return json({ isAuthenticated: true, shop, billingUrl, appUrl });
}

export async function action({ request }: ActionFunctionArgs) {
  const formData = await request.formData();
  const intent = String(formData.get("_intent") ?? "");

  if (intent === "logout") {
    return redirect("/merchant/login", {
      headers: { "Set-Cookie": await merchantSessionCookie.serialize("", { expires: new Date(0) }) },
    });
  }

  if (intent !== "login") return json({ error: "Unknown action." }, { status: 400 });

  const shop = String(formData.get("shop") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  const expectedShop = String(process.env.MERCHANT_SHOP ?? "").trim().toLowerCase();
  const expectedPassword = String(process.env.MERCHANT_PASSWORD ?? "");

  if (!expectedShop || !expectedPassword) {
    return json({ error: "Merchant login is not configured." }, { status: 500 });
  }

  if (shop !== expectedShop || password !== expectedPassword) {
    return json({ error: "Invalid merchant credentials." }, { status: 401 });
  }

  return redirect("/merchant", {
    headers: { "Set-Cookie": await merchantSessionCookie.serialize(expectedShop) },
  });
}

export default function MerchantRoute() {
  const { isAuthenticated, shop, billingUrl, appUrl } = useLoaderData<typeof loader>();
  const actionData = useActionData<typeof action>();
  const navigation = useNavigation();

  if (!isAuthenticated) {
    return (
      <main className="recoverflow-admin-shell">
        <div className="recoverflow-admin-card recoverflow-admin-auth">
          <div className="recoverflow-badge">Merchant portal</div>
          <h1>RecoverFlow Sign in</h1>
          <p>Sign in outside Shopify Admin.</p>
          {actionData?.error ? <p role="alert" className="recoverflow-inline-error">{actionData.error}</p> : null}
          <Form method="post">
            <input type="hidden" name="_intent" value="login" />
            <label htmlFor="shop">Shop domain</label>
            <input id="shop" name="shop" type="text" autoComplete="username" placeholder="store.myshopify.com" />
            <label htmlFor="password">Password</label>
            <input id="password" name="password" type="password" autoComplete="current-password" />
            <button type="submit" className="recoverflow-primary-button full-width" disabled={navigation.state === "submitting"}>Sign in</button>
          </Form>
        </div>
      </main>
    );
  }

  return (
    <main className="recoverflow-admin-shell">
      <div className="recoverflow-admin-card" style={{ width: "min(1100px, 100%)" }}>
        <div className="recoverflow-header-row">
          <div>
            <div className="recoverflow-badge">Merchant portal</div>
            <h1>RecoverFlow Merchant Dashboard</h1>
            <p>{shop}</p>
          </div>
          <Form method="post"><input type="hidden" name="_intent" value="logout" /><button type="submit" className="recoverflow-secondary-button">Sign out</button></Form>
        </div>
        <section className="recoverflow-plan-card" aria-labelledby="billing-heading">
          <h2 id="billing-heading">Billing &amp; Payment Method</h2>
          <p>Manage your Shopify payment method and RecoverFlow plan securely in Shopify Admin. RecoverFlow does not collect card details.</p>
          <div className="recoverflow-cta-row">
            <a className="recoverflow-primary-button" href={billingUrl ?? "#"} target="_blank" rel="noreferrer">Manage payment method in Shopify</a>
            <a className="recoverflow-secondary-button" href={appUrl ?? "#"} target="_blank" rel="noreferrer">Open RecoverFlow in Shopify Admin</a>
          </div>
        </section>
      </div>
    </main>
  );
}

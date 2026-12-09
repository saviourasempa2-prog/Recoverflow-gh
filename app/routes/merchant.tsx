import { json, redirect, type LoaderFunctionArgs, type ActionFunctionArgs } from "@remix-run/node";
import { Form, useActionData, useLoaderData, useNavigation } from "@remix-run/react";
import { createCookie } from "@remix-run/node";
import { getRecoveryDashboard, updateRecoverySettings } from "../recovery.server";

const merchantSessionCookie = createCookie("recoverflow_merchant_session", {
  httpOnly: true, path: "/", sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 60 * 60 * 12,
  secrets: process.env.MERCHANT_SESSION_SECRET ? [process.env.MERCHANT_SESSION_SECRET] : process.env.MERCHANT_PASSWORD ? [process.env.MERCHANT_PASSWORD] : [],
});
async function getMerchantSession(request: Request) {
  const cookie = await merchantSessionCookie.parse(request.headers.get("Cookie"));
  return typeof cookie === "string" && cookie.length > 0 ? cookie : null;
}
export async function loader({ request }: LoaderFunctionArgs) {
  const shop = await getMerchantSession(request);
  if (!shop) return json({ isAuthenticated: false, shop: null, dashboard: null });
  try { return json({ isAuthenticated: true, shop, dashboard: await getRecoveryDashboard(shop), error: null }); }
  catch (error) { console.error("Merchant dashboard load failed", error); return json({ isAuthenticated: true, shop, dashboard: null, error: "Connect the app database to load recovery data." }); }
}
export async function action({ request }: ActionFunctionArgs) {
  const formData = await request.formData();
  const intent = String(formData.get("_intent") ?? "");
  if (intent === "logout") return redirect("/merchant/login", { headers: { "Set-Cookie": await merchantSessionCookie.serialize("", { expires: new Date(0) }) } });
  if (intent === "settings") {
    const shop = await getMerchantSession(request);
    if (!shop) return json({ error: "Sign in required." }, { status: 401 });
    await updateRecoverySettings(shop, { paused: String(formData.get("paused")) === "true", delayMinutes: Number(formData.get("delayMinutes") || 60) });
    return redirect("/merchant");
  }
  if (intent !== "login") return json({ error: "Unknown action." }, { status: 400 });
  const shop = String(formData.get("shop") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  const expectedShop = String(process.env.MERCHANT_SHOP ?? "").trim().toLowerCase();
  const expectedPassword = String(process.env.MERCHANT_PASSWORD ?? "");
  if (!expectedShop || !expectedPassword) return json({ error: "Merchant login is not configured." }, { status: 500 });
  if (shop !== expectedShop || password !== expectedPassword) return json({ error: "Invalid merchant credentials." }, { status: 401 });
  return redirect("/merchant", { headers: { "Set-Cookie": await merchantSessionCookie.serialize(expectedShop) } });
}
export default function MerchantRoute() {
  const { isAuthenticated, shop, dashboard, error } = useLoaderData<typeof loader>();
  const actionData = useActionData<typeof action>();
  const navigation = useNavigation();
  if (!isAuthenticated) return <main className="recoverflow-admin-shell"><div className="recoverflow-admin-card recoverflow-admin-auth"><div className="recoverflow-badge">Merchant portal</div><h1>RecoverFlow Sign in</h1><p>Sign in outside Shopify Admin.</p>{actionData?.error ? <p role="alert" className="recoverflow-inline-error">{actionData.error}</p> : null}<Form method="post"><input type="hidden" name="_intent" value="login" /><label htmlFor="shop">Shop domain</label><input id="shop" name="shop" type="text" autoComplete="username" placeholder="store.myshopify.com" /><label htmlFor="password">Password</label><input id="password" name="password" type="password" autoComplete="current-password" /><button type="submit" className="recoverflow-primary-button full-width" disabled={navigation.state === "submitting"}>Sign in</button></Form></div></main>;
  const metrics = dashboard?.metrics;
  return <main className="recoverflow-admin-shell"><div className="recoverflow-admin-card" style={{ width: "min(1200px, 100%)" }}>
    <div className="recoverflow-header-row"><div><div className="recoverflow-badge">Merchant portal</div><h1>RecoverFlow Merchant Dashboard</h1><p>{shop}</p></div><Form method="post"><input type="hidden" name="_intent" value="logout" /><button type="submit" className="recoverflow-secondary-button">Sign out</button></Form></div>
    {error ? <p role="alert">{error}</p> : null}
    {metrics ? <>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))", gap: 12, marginTop: 20 }}>{[
        ["Abandoned checkouts", metrics.abandoned_count], ["SMS sent", metrics.sms_sent], ["SMS pending", metrics.sms_pending], ["Recovered revenue", `${dashboard.carts.find((c) => c.status === "recovered")?.currency || "GHS"} ${Number(metrics.recovered_revenue).toFixed(2)}`],
      ].map(([label, value]) => <section key={String(label)} className="recoverflow-plan-card"><p>{label}</p><h2>{value}</h2></section>)}</div>
      <section className="recoverflow-plan-card" style={{ marginTop: 16 }}><h2>SMS recovery automation</h2><p>{dashboard.settings.paused ? "Automation is paused." : "Automation is active."} Messages are sent only when SMS opt-in is recorded.</p>
        <Form method="post"><input type="hidden" name="_intent" value="settings" /><input type="hidden" name="paused" value={String(!dashboard.settings.paused)} /><label>Delay before SMS (minutes) <input name="delayMinutes" type="number" min="5" max="10080" defaultValue={dashboard.settings.delayMinutes} /></label><div style={{ display: "flex", gap: 8, marginTop: 12 }}><button type="submit" className="recoverflow-primary-button">{dashboard.settings.paused ? "Resume automation" : "Pause automation"}</button><button type="submit" name="paused" value={String(dashboard.settings.paused)} className="recoverflow-secondary-button">Save delay</button></div></Form>
      </section>
      <section className="recoverflow-plan-card" style={{ marginTop: 16 }}><h2>Recent abandoned checkouts</h2>{dashboard.carts.length ? <div style={{ overflowX: "auto" }}><table style={{ width: "100%", textAlign: "left" }}><thead><tr><th>Checkout</th><th>Customer</th><th>Total</th><th>SMS consent</th><th>SMS status</th><th>Checkout status</th></tr></thead><tbody>{dashboard.carts.map((cart) => <tr key={cart.checkout_id}><td>{cart.checkout_id}</td><td>{cart.phone || cart.email || "—"}</td><td>{cart.currency} {Number(cart.total).toFixed(2)}</td><td>{cart.sms_opt_in ? "Opted in" : "No consent"}</td><td>{cart.sms_status}</td><td>{cart.status}</td></tr>)}</tbody></table></div> : <p>No checkout records yet.</p>}</section>
    </> : <p>Dashboard data is not available until the application database is configured.</p>}
  </div></main>;
}

import { json, redirect, type ActionFunctionArgs, type LoaderFunctionArgs } from "@remix-run/node";
import { Form, useActionData, useLoaderData, useNavigation } from "@remix-run/react";
import { Banner, Badge, Card, Grid, Page, Text } from "@shopify/polaris";
import { getMerchantEarnings } from "../db.server";
import { getRecoveryDashboard, updateRecoverySettings } from "../recovery.server";
import { authenticate } from "../shopify.server";

export async function loader({ request }: LoaderFunctionArgs) {
  const { session } = await authenticate.admin(request);
  try {
    const [earnings, recovery] = await Promise.all([getMerchantEarnings(session.shop), getRecoveryDashboard(session.shop)]);
    return json({ shop: session.shop, metrics: {
      recovered: Number(earnings.total_recovered_amount ?? 0), fees: Number(earnings.total_recoverflow_fee ?? 0),
      earnings: Number(earnings.total_merchant_earning ?? 0), ...recovery.metrics,
    }, settings: recovery.settings, carts: recovery.carts, error: null });
  } catch (error) {
    console.error("Failed to load merchant dashboard", error);
    return json({ shop: session.shop, metrics: null, settings: { paused: true, delayMinutes: 60 }, carts: [], error: "Dashboard data could not be loaded. Check the database connection and try again." });
  }
}

export async function action({ request }: ActionFunctionArgs) {
  const { session } = await authenticate.admin(request);
  const form = await request.formData();
  const paused = String(form.get("paused")) === "true";
  const delayMinutes = Number(form.get("delayMinutes") || 60);
  await updateRecoverySettings(session.shop, { paused, delayMinutes });
  return redirect(new URL(request.url).pathname + new URL(request.url).search);
}

function formatCurrency(value: number) {
  return new Intl.NumberFormat("en-GH", { style: "currency", currency: "GHS", minimumFractionDigits: 2 }).format(value);
}

export default function DashboardPage() {
  const { shop, metrics, settings, carts, error } = useLoaderData<typeof loader>();
  const actionData = useActionData<typeof action>();
  const navigation = useNavigation();
  const isLoading = navigation.state === "loading";
  const cards = metrics ? [
    { label: "Recovered revenue", value: formatCurrency(metrics.recovered), tone: "purple" },
    { label: "Your earnings", value: formatCurrency(metrics.earnings), tone: "green" },
    { label: "Abandoned checkouts", value: String(metrics.abandoned_count), tone: "orange" },
    { label: "SMS sent", value: String(metrics.sms_sent), tone: "blue" },
  ] : [];
  return <Page title="RecoverFlow dashboard" subtitle={shop}>
    {isLoading ? <div role="status">Refreshing dashboard…</div> : null}
    {error ? <Banner tone="critical" title="Dashboard unavailable"><p>{error}</p></Banner> : null}
    {metrics ? <>
      <Grid>{cards.map((metric) => <Grid.Cell key={metric.label} columnSpan={{ xs: 6, sm: 3, md: 3, lg: 3 }}><Card><div style={{ padding: 16 }}><Text as="p" variant="bodyMd" tone="subdued">{metric.label}</Text><Text as="h2" variant="heading2xl">{metric.value}</Text></div></Card></Grid.Cell>)}</Grid>
      <div style={{ marginTop: 20 }}><Card><div style={{ padding: 20 }}>
        <Text as="h2" variant="headingMd">SMS recovery automation</Text>
        <p>Only checkouts with explicit SMS marketing consent are eligible. Failed deliveries retry automatically.</p>
        <Badge tone={settings.paused ? "attention" : "success"}>{settings.paused ? "Paused" : "Active"}</Badge>
        <Form method="post" style={{ display: "flex", gap: 12, alignItems: "end", flexWrap: "wrap", marginTop: 12 }}>
          <input type="hidden" name="paused" value={String(!settings.paused)} />
          <label>Wait before sending (minutes)<br /><input name="delayMinutes" type="number" min="5" max="10080" defaultValue={settings.delayMinutes} /></label>
          <button type="submit" disabled={navigation.state === "submitting"}>{settings.paused ? "Resume automation" : "Pause automation"}</button>
          <button type="submit" name="paused" value={String(settings.paused)}>Save delay</button>
        </Form>
        <p>SMS pending: {metrics.sms_pending} · Failed: {metrics.sms_failed}</p>
      </div></Card></div>
      <div style={{ marginTop: 20 }}><Card><div style={{ padding: 20 }}><Text as="h2" variant="headingMd">Recent checkouts</Text>
        {carts.length ? <div style={{ overflowX: "auto" }}><table style={{ width: "100%", textAlign: "left" }}><thead><tr><th>Checkout</th><th>Customer contact</th><th>Total</th><th>Status</th><th>SMS</th><th>Created</th></tr></thead><tbody>{carts.filter((cart) => cart !== null).map((cart) => <tr key={cart!.checkout_id}><td>{cart!.checkout_id}</td><td>{cart!.phone || cart!.email || "—"}{cart!.sms_opt_in ? " · SMS opt-in" : " · No SMS consent"}</td><td>{cart!.currency} {Number(cart!.total).toFixed(2)}</td><td>{cart!.status}</td><td>{cart!.sms_status}</td><td>{new Date(cart!.created_at).toLocaleString()}</td></tr>)}</tbody></table></div> : <p>No abandoned checkouts have been received yet.</p>}
      </div></Card></div>
    </> : null}
  </Page>;
}

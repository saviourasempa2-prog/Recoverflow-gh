import { json, type LoaderFunctionArgs } from "@remix-run/node";
import { useLoaderData, useNavigation } from "@remix-run/react";
import { Badge, Banner, Card, Page, Text } from "@shopify/polaris";
import { getRecoveryDashboard } from "../recovery.server";
import { authenticate, ensureShopWebhookSubscriptions } from "../shopify.server";

export async function loader({ request }: LoaderFunctionArgs) {
  const { session } = await authenticate.admin(request);
  let webhookError: string | null = null;
  try {
    await ensureShopWebhookSubscriptions(session);
  } catch (error) {
    console.error("Failed to ensure Shopify webhook subscriptions", error);
    if (error instanceof Error && error.message.includes("Protected customer data access")) {
      webhookError = "Checkout and order tracking is paused until Shopify approves protected customer data access for this app.";
    } else {
      webhookError = error instanceof Error
        ? error.message.slice(0, 600)
        : "Shopify could not register checkout/order webhooks. Check the app scopes and reauthorize the app.";
    }
  }

  try {
    const dashboard = await getRecoveryDashboard(session.shop);
    return json({ shop: session.shop, dashboard, webhookError, error: null });
  } catch (error) {
    console.error("Failed to load abandoned checkouts", error);
    return json({
      shop: session.shop,
      dashboard: null,
      webhookError,
      error: "Checkout records could not be loaded. Confirm DATABASE_URL is configured and reachable.",
    });
  }
}

export default function CartsPage() {
  const { shop, dashboard, webhookError, error } = useLoaderData<typeof loader>();
  const navigation = useNavigation();
  const isLoading = navigation.state === "loading";

  return (
    <Page title="Abandoned carts" subtitle={shop}>
      {isLoading ? <div role="status" aria-live="polite" style={{ marginBottom: 16 }}>Loading checkout data…</div> : null}
      {error ? <div style={{ marginBottom: 16 }}><Banner tone="critical" title="Checkout data unavailable"><p>{error}</p></Banner></div> : null}
      {webhookError ? <div style={{ marginBottom: 16 }}><Banner tone="warning" title="Checkout tracking needs attention"><p>{webhookError}</p></Banner></div> : null}
      {dashboard ? <>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 12, marginBottom: 16 }}>
          {[
            ["Abandoned", dashboard.metrics.abandoned_count],
            ["SMS sent", dashboard.metrics.sms_sent],
            ["SMS pending", dashboard.metrics.sms_pending],
            ["SMS failed", dashboard.metrics.sms_failed],
          ].map(([label, value]) => (
            <Card key={String(label)}>
              <div style={{ padding: 16 }}>
                <Text as="p" variant="bodyMd" tone="subdued">{label}</Text>
                <Text as="h2" variant="heading2xl">{String(value)}</Text>
              </div>
            </Card>
          ))}
        </div>
        {dashboard.carts.length === 0 ? (
          <Card>
            <div style={{ padding: 20 }}>
              <Text as="h2" variant="headingMd">No checkout activity received yet</Text>
              <p>New checkouts appear here as customers start or update checkout. If they do not complete their purchase before the recovery delay, an SMS is scheduled only when they have provided SMS consent.</p>
              {!webhookError ? (
                <Banner tone="info" title="Checkout tracking is ready">
                  <p>Orders cancel pending recovery messages. Checkouts created before tracking was enabled will not appear retroactively.</p>
                </Banner>
              ) : null}
            </div>
          </Card>
        ) : (
          <Card>
            <div style={{ padding: 16, overflowX: "auto" }}>
              <table style={{ width: "100%", minWidth: 720, textAlign: "left", borderCollapse: "collapse" }}>
                <thead>
                  <tr>
                    <th style={{ padding: 10 }}>Checkout</th>
                    <th style={{ padding: 10 }}>Customer</th>
                    <th style={{ padding: 10 }}>Total</th>
                    <th style={{ padding: 10 }}>SMS consent</th>
                    <th style={{ padding: 10 }}>SMS status</th>
                    <th style={{ padding: 10 }}>Checkout status</th>
                    <th style={{ padding: 10 }}>Created</th>
                  </tr>
                </thead>
                <tbody>
                  {dashboard.carts.map((cart) => (
                    <tr key={cart.checkout_id} style={{ borderTop: "1px solid #e1e3e5" }}>
                      <td style={{ padding: 10 }}>
                        {cart.checkout_url ? <a href={cart.checkout_url} target="_blank" rel="noreferrer">{cart.checkout_id}</a> : cart.checkout_id}
                      </td>
                      <td style={{ padding: 10 }}>{cart.phone || cart.email || "No contact"}</td>
                      <td style={{ padding: 10 }}>{cart.currency} {Number(cart.total).toFixed(2)}</td>
                      <td style={{ padding: 10 }}>{cart.sms_opt_in ? "Opted in" : "No consent"}</td>
                      <td style={{ padding: 10 }}><Badge tone={cart.sms_status === "sent" ? "success" : cart.sms_status === "failed" ? "critical" : "attention"}>{cart.sms_status}</Badge></td>
                      <td style={{ padding: 10 }}>{cart.status}</td>
                      <td style={{ padding: 10 }}>{new Date(cart.created_at).toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )}
      </> : null}
    </Page>
  );
}

import { json, type LoaderFunctionArgs } from "@remix-run/node";
import { useLoaderData, useNavigation } from "@remix-run/react";
import { Banner, Badge, Card, Page, Text } from "@shopify/polaris";
import { integrations } from "../shopify.server";
import { authenticate } from "../shopify.server";

export async function loader({ request }: LoaderFunctionArgs) {
  const { session } = await authenticate.admin(request);
  return json({ shop: session.shop, arkeselEnabled: integrations.arkeselEnabled });
}

export default function AutomationsPage() {
  const { shop, arkeselEnabled } = useLoaderData<typeof loader>();
  const navigation = useNavigation();
  const isLoading = navigation.state === "loading";

  const channels = [
    { name: "Email", status: "Not configured", ready: false, detail: "An email provider and saved automation settings are not connected yet." },
    { name: "WhatsApp", status: arkeselEnabled ? "Provider configured" : "Not configured", ready: arkeselEnabled, detail: "Arkesel credentials are detected, but channel automation and message delivery are not implemented here." },
    { name: "SMS", status: arkeselEnabled ? "Provider configured" : "Not configured", ready: arkeselEnabled, detail: "Arkesel credentials are detected, but channel automation and message delivery are not implemented here." },
  ];

  return (
    <Page title="Automations" subtitle={shop}>
      {isLoading ? <div role="status" aria-live="polite" style={{ marginBottom: 16 }}>Loading channel status…</div> : null}
      {!arkeselEnabled ? (
        <div style={{ marginBottom: 16 }}>
          <Banner tone="warning" title="Arkesel is not configured"><p>Add ARKESEL_API_KEY to the hosting environment to make the provider available. Credentials alone do not enable message sending.</p></Banner>
        </div>
      ) : null}
      <Card>
        <div style={{ padding: 20 }}>
          <Text as="h2" variant="headingMd">Channel readiness</Text>
          <p>These indicators report provider configuration only. Automation preferences are not saved and no messages are sent from this screen yet.</p>
          <div style={{ display: "grid", gap: 12, marginTop: 16 }}>
            {channels.map((channel) => (
              <section key={channel.name} style={{ border: "1px solid #e1e3e5", borderRadius: 8, padding: 16 }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center" }}>
                  <Text as="h3" variant="headingSm">{channel.name}</Text>
                  <Badge tone={channel.ready ? "success" : "attention"}>{channel.status}</Badge>
                </div>
                <p>{channel.detail}</p>
              </section>
            ))}
          </div>
        </div>
      </Card>
    </Page>
  );
}

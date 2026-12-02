import { json, type LoaderFunctionArgs } from "@remix-run/node";
import { useLoaderData, useNavigation } from "@remix-run/react";
import { Banner, Badge, Card, Grid, Page, Text } from "@shopify/polaris";
import { getMerchantEarnings } from "../db.server";
import { authenticate } from "../shopify.server";

export async function loader({ request }: LoaderFunctionArgs) {
  const { session } = await authenticate.admin(request);

  try {
    const earnings = await getMerchantEarnings(session.shop);
    return json({
      shop: session.shop,
      metrics: {
        recovered: Number(earnings.total_recovered_amount ?? 0),
        fees: Number(earnings.total_recoverflow_fee ?? 0),
        earnings: Number(earnings.total_merchant_earning ?? 0),
      },
      error: null,
    });
  } catch (error) {
    console.error("Failed to load merchant dashboard", error);
    return json({
      shop: session.shop,
      metrics: null,
      error: "Dashboard data could not be loaded. Check the database connection and try again.",
    });
  }
}

function formatCurrency(value: number) {
  return new Intl.NumberFormat("en-GH", {
    style: "currency",
    currency: "GHS",
    minimumFractionDigits: 2,
  }).format(value);
}

export default function DashboardPage() {
  const { shop, metrics, error } = useLoaderData<typeof loader>();
  const navigation = useNavigation();
  const isLoading = navigation.state === "loading";

  const cards = metrics
    ? [
        { label: "Recovered revenue", value: formatCurrency(metrics.recovered), tone: "purple" },
        { label: "Your earnings", value: formatCurrency(metrics.earnings), tone: "green" },
        { label: "RecoverFlow fees", value: formatCurrency(metrics.fees), tone: "blue" },
        { label: "Abandoned carts", value: "Not tracked", tone: "orange" },
      ]
    : [];

  return (
    <Page title="RecoverFlow" subtitle={shop}>
      {isLoading ? <div role="status" aria-live="polite" style={{ marginBottom: 16 }}>Loading merchant data…</div> : null}
      {error ? <Banner tone="critical" title="We couldn’t load your dashboard"><p>{error}</p></Banner> : null}

      {metrics ? (
        <>
          <Grid>
            {cards.map((metric) => (
              <Grid.Cell key={metric.label} columnSpan={{ xs: 6, sm: 3, md: 3, lg: 3 }}>
                <Card className={`recoverflow-metric-card recoverflow-metric-${metric.tone}`}>
                  <div style={{ padding: 16 }}>
                    <Text as="p" variant="bodyMd" tone="subdued">{metric.label}</Text>
                    <Text as="h2" variant="heading2xl">{metric.value}</Text>
                  </div>
                </Card>
              </Grid.Cell>
            ))}
          </Grid>

          <div style={{ marginTop: 24 }}>
            <Card>
              <div style={{ padding: 16 }}>
                <Text as="h2" variant="headingMd">Getting started</Text>
                <p>Choose a plan in Settings, then configure the channels you want to use. Recovery totals appear here as recovered orders are recorded.</p>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                  <Badge tone="info">Store: {shop}</Badge>
                  <Badge tone="attention">Abandoned checkout tracking is not available yet</Badge>
                </div>
              </div>
            </Card>
          </div>
        </>
      ) : null}

      {!error && metrics && metrics.recovered === 0 ? (
        <div style={{ marginTop: 16 }}>
          <Banner title="No recovered sales yet"><p>Your recovery totals will appear here once recovered orders are recorded.</p></Banner>
        </div>
      ) : null}
    </Page>
  );
}

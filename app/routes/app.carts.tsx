import { json, type LoaderFunctionArgs } from "@remix-run/node";
import { useLoaderData, useNavigation } from "@remix-run/react";
import { Banner, Card, Page, Text } from "@shopify/polaris";
import { authenticate } from "../shopify.server";

export async function loader({ request }: LoaderFunctionArgs) {
  const { session } = await authenticate.admin(request);
  return json({ shop: session.shop });
}

export default function CartsPage() {
  const { shop } = useLoaderData<typeof loader>();
  const navigation = useNavigation();
  const isLoading = navigation.state === "loading";

  return (
    <Page title="Abandoned carts" subtitle={shop}>
      {isLoading ? <div role="status" aria-live="polite" style={{ marginBottom: 16 }}>Loading checkout data…</div> : null}
      <Card>
        <div style={{ padding: 20 }}>
          <Text as="h2" variant="headingMd">No cart records to show</Text>
          <p>RecoverFlow does not currently persist abandoned checkout records, so there are no cart details or recovery actions available here.</p>
          <Banner tone="info" title="Checkout tracking is not configured">
            <p>This page will show merchant-specific carts after checkout event collection and storage are implemented.</p>
          </Banner>
        </div>
      </Card>
    </Page>
  );
}

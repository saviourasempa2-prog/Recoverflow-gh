import { json, type LoaderFunctionArgs } from "@remix-run/node";
import { Page } from "@shopify/polaris";
import { authenticate } from "../shopify.server";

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
  const { session } = await authenticate.admin(request);
  return json({ shop: session.shop, ...shopifyAdminLinks(session.shop) });
}

export default function MerchantSettingsPage() {
  const { shop, billingUrl, appUrl } = useLoaderData<typeof loader>();
  return (
    <Page title="Billing & Payment Method" subtitle={shop}>
      <p>Shopify manages RecoverFlow app billing and payment methods. This app does not collect or store payment-card details.</p>
      <p>Use Shopify Admin to review or approve your RecoverFlow subscription, or update your store&apos;s payment method.</p>
      <div className="recoverflow-cta-row">
        <a className="recoverflow-primary-button" href={billingUrl} target="_blank" rel="noreferrer">Manage payment method in Shopify</a>
        <a className="recoverflow-secondary-button" href={appUrl} target="_blank" rel="noreferrer">Open RecoverFlow in Shopify Admin</a>
      </div>
      <p style={{ marginTop: 24 }}>Subscription creation and subscription-update webhook processing are not currently configured in this repository. Shopify billing must be enabled in the Shopify app configuration before plan approval and subscription status can be handled end to end.</p>
    </Page>
  );
}

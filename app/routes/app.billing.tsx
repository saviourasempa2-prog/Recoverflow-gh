import { Form, useLoaderData } from "@remix-run/react";
import { json, redirect, type ActionFunctionArgs, type LoaderFunctionArgs } from "@remix-run/node";
import { authenticate } from "../shopify.server";
import { createShopifyGraphql, getUsageBillingStatus, saveApprovedUsageSubscription, submitPendingUsageCharges } from "../billing.server";

const BILLING_QUERY = `query RecoverFlowBillingStatus {
  shop { currencyCode }
  currentAppInstallation { activeSubscriptions { id name status lineItems { id plan { pricingDetails { __typename ... on AppUsagePricing { cappedAmount { amount currencyCode } terms } } } } }
}`;

export async function loader({ request }: LoaderFunctionArgs) {
  const { session, admin } = await authenticate.admin(request);
  const response = await admin.graphql(BILLING_QUERY);
  const data = await response.json();
  const currency = data?.data?.shop?.currencyCode || "USD";
  const active = data?.data?.currentAppInstallation?.activeSubscriptions?.find((item: any) => item.status === "ACTIVE" && item.name === "RecoverFlow Recovery Usage");
  if (active) {
    const line = active.lineItems?.find((item: any) => item.plan?.pricingDetails?.__typename === "AppUsagePricing");
    if (line) {
      await saveApprovedUsageSubscription(session.shop, active.id, line.id, line.plan.pricingDetails.cappedAmount?.currencyCode || currency);
      await submitPendingUsageCharges(session.shop, createShopifyGraphql(session.shop, session.accessToken!));
    }
  }
  return json({ shop: session.shop, currency, approved: Boolean(active), billing: await getUsageBillingStatus(session.shop) });
}
export async function action({ request }: ActionFunctionArgs) {
  const { session, admin } = await authenticate.admin(request);
  const response = await admin.graphql(BILLING_QUERY);
  const data = await response.json();
  const currency = data?.data?.shop?.currencyCode || "USD";
  const existing = data?.data?.currentAppInstallation?.activeSubscriptions?.find((item: any) => item.status === "ACTIVE" && item.name === "RecoverFlow Recovery Usage");
  if (existing) return redirect("/app/billing");
  const url = new URL(request.url);
  const returnUrl = `${url.origin}/app/billing?shop=${encodeURIComponent(session.shop)}&host=${encodeURIComponent(url.searchParams.get("host") || "")}`;
  const mutation = `mutation CreateRecoveryUsageSubscription($name: String!, $returnUrl: URL!, $lineItems: [AppSubscriptionLineItemInput!]!, $test: Boolean) {
    appSubscriptionCreate(name: $name, returnUrl: $returnUrl, lineItems: $lineItems, test: $test) { confirmationUrl userErrors { field message } }
  }`;
  const resultResponse = await admin.graphql(mutation, { variables: { name: "RecoverFlow Recovery Usage", returnUrl,
    lineItems: [{ plan: { appUsagePricingDetails: { cappedAmount: { amount: 100, currencyCode: currency }, terms: "RecoverFlow charges 0.25% of paid orders attributed to a RecoverFlow recovery SMS, up to 100 per 30-day billing period." } } }],
    test: process.env.NODE_ENV !== "production" } });
  const body: any = await resultResponse.json();
  const result = body?.data?.appSubscriptionCreate;
  if (body?.errors?.length || result?.userErrors?.length || !result?.confirmationUrl) {
    const bodyErrors = Array.isArray(body?.errors) ? body.errors : [];
    const userErrors = Array.isArray(result?.userErrors) ? result.userErrors : [];
    const detail = [...bodyErrors, ...userErrors].map((item: { message?: string }) => item.message).filter(Boolean).join("; ");
    return json({ error: detail || "Shopify could not create the usage billing approval." }, { status: 400 });
  }
  return redirect(result.confirmationUrl);
}
export default function BillingPage() {
  const { shop, currency, approved, billing } = useLoaderData<typeof loader>();
  return <main style={{ maxWidth: 760, margin: "40px auto", padding: 24 }}>
    <h1>RecoverFlow usage billing</h1>
    <p>Approve a Shopify usage plan to enable recovery billing. RecoverFlow charges 0.25% of a paid order only when a recovery SMS was sent for its checkout. Charges are in your Shopify store currency and capped at 100 {currency} per 30-day billing period.</p>
    <p>Store: {shop} · Billing status: {approved ? "Approved" : billing.status}</p>
    <p>Usage this month: {Number(billing.billed_this_month || 0).toFixed(2)} / 100 {currency}</p>
    <Form method="post"><button type="submit">{approved ? "Refresh billing status" : "Approve usage billing in Shopify"}</button></Form>
  </main>;
}

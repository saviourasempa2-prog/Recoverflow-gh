import { json, type ActionFunctionArgs } from "@remix-run/node";
import { authenticate } from "../shopify.server";
import { saveAbandonedCheckout } from "../recovery.server";

export async function action({ request }: ActionFunctionArgs) {
  const { topic, shop, payload } = await authenticate.webhook(request);
  if (topic !== "CHECKOUTS_CREATE" && topic !== "CHECKOUTS_UPDATE") {
    return json({ ok: true, ignored: true });
  }

  const checkout = payload as any;
  const smsConsent = checkout.buyer_accepts_sms_marketing === true || checkout.customer?.sms_marketing_consent?.state === "SUBSCRIBED";
  await saveAbandonedCheckout(shop, {
    id: checkout.id,
    phone: checkout.phone || checkout.customer?.phone,
    email: checkout.email || checkout.customer?.email,
    total: checkout.total_price,
    currency: checkout.currency,
    url: checkout.abandoned_checkout_url,
    smsOptIn: smsConsent,
  });
  return json({ ok: true });
}

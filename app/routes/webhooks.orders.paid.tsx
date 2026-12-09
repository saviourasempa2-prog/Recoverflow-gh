import { json, type ActionFunctionArgs } from "@remix-run/node";
import { authenticate } from "../shopify.server";
import { createShopifyGraphql, submitPendingUsageCharges, queuePaidSmsRecovery } from "../billing.server";

export async function action({ request }: ActionFunctionArgs) {
  const { topic, shop, payload, session } = await authenticate.webhook(request);
  if (topic !== "ORDERS_PAID") return json({ ok: true, ignored: true });
  const order = payload as any;
  const shopMoney = order.current_total_price_set?.shop_money || order.total_price_set?.shop_money;
  const amount = Number(shopMoney?.amount ?? order.current_total_price ?? order.total_price ?? 0);
  const currency = String(shopMoney?.currency_code || order.currency || "USD");
  const result = await queuePaidSmsRecovery({
    shop, orderId: String(order.id), checkoutId: order.checkout_id ? String(order.checkout_id) : null,
    financialStatus: order.financial_status, amount, currency,
  });
  if (result.eligible && session?.accessToken) {
    await submitPendingUsageCharges(shop, createShopifyGraphql(shop, session.accessToken));
  }
  return json({ ok: true, billing: result });
}

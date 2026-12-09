import { json, type ActionFunctionArgs } from "@remix-run/node";
import { authenticate } from "../shopify.server";
import { markCheckoutRecovered } from "../recovery.server";

export async function action({ request }: ActionFunctionArgs) {
  const { topic, shop, payload } = await authenticate.webhook(request);
  if (topic !== "ORDERS_CREATE") return json({ ok: true, ignored: true });
  const order = payload as any;
  await markCheckoutRecovered(shop, {
    id: order.id,
    checkout_id: order.checkout_id,
    total: order.current_total_price || order.total_price,
  });
  return json({ ok: true });
}

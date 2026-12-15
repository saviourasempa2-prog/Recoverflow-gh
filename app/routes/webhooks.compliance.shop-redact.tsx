import { json, type ActionFunctionArgs } from "@remix-run/node";
import { dbPool } from "../db.server";
import { authenticate } from "../shopify.server";

export async function action({ request }: ActionFunctionArgs) {
  const { shop } = await authenticate.webhook(request);
  if (dbPool) {
    await dbPool.query("DELETE FROM abandoned_checkouts WHERE shop=$1", [shop]);
    await dbPool.query("DELETE FROM automation_settings WHERE shop=$1", [shop]);
    await dbPool.query("DELETE FROM recovered_orders WHERE shop=$1", [shop]);
    await dbPool.query("DELETE FROM merchants WHERE shop=$1", [shop]);
  }
  return json({ ok: true, redacted: true });
}

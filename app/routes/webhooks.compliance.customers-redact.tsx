import { json, type ActionFunctionArgs } from "@remix-run/node";
import { dbPool } from "../db.server";
import { authenticate } from "../shopify.server";

export async function action({ request }: ActionFunctionArgs) {
  const { payload } = await authenticate.webhook(request);
  const customer = payload as {
    customer?: { id?: number | string; email?: string | null; phone?: string | null };
  };
  if (dbPool) {
    const email = customer.customer?.email?.trim();
    const phone = customer.customer?.phone?.trim();
    if (email) await dbPool.query("UPDATE abandoned_checkouts SET email=NULL, updated_at=NOW() WHERE email=$1", [email]);
    if (phone) await dbPool.query("UPDATE abandoned_checkouts SET phone=NULL, sms_status='not_eligible', next_sms_at=NULL, updated_at=NOW() WHERE phone=$1", [phone]);
  }
  return json({ ok: true, redacted: true });
}

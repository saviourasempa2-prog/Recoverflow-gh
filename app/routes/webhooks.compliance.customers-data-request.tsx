import { json, type ActionFunctionArgs } from "@remix-run/node";
import { authenticate } from "../shopify.server";

export async function action({ request }: ActionFunctionArgs) {
  await authenticate.webhook(request);
  return json({ ok: true, received: true });
}

import { timingSafeEqual } from "node:crypto";
import { json, type ActionFunctionArgs } from "@remix-run/node";
import { processDueRecoverySms } from "../recovery.server";

export async function action({ request }: ActionFunctionArgs) {
  const expected = process.env.RECOVERY_CRON_SECRET || "";
  const supplied = request.headers.get("Authorization")?.replace(/^Bearer\s+/i, "") || "";
  const valid = expected.length > 0 && supplied.length === expected.length && timingSafeEqual(Buffer.from(supplied), Buffer.from(expected));
  if (!valid) return json({ error: "Unauthorized" }, { status: 401 });
  return json(await processDueRecoverySms());
}

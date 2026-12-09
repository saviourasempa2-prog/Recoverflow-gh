import { dbPool } from "./db.server";

const FEE_RATE = 0.0025;
const MONTHLY_CAP = 100;
const API_VERSION = process.env.SHOPIFY_API_VERSION || "2025-01";

export type ShopifyGraphql = (query: string, variables?: Record<string, unknown>) => Promise<any>;

async function ensureBillingSchema() {
  if (!dbPool) throw new Error("DATABASE_URL is required for Shopify usage billing.");
  await dbPool.query(`CREATE TABLE IF NOT EXISTS recovery_billing (
    shop TEXT PRIMARY KEY, subscription_id TEXT, subscription_line_item_id TEXT,
    currency TEXT, cap_amount NUMERIC(12,2) NOT NULL DEFAULT 100,
    status TEXT NOT NULL DEFAULT 'not_approved', updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`);
  await dbPool.query(`CREATE TABLE IF NOT EXISTS recovery_usage_charges (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(), shop TEXT NOT NULL, order_id TEXT NOT NULL,
    checkout_id TEXT NOT NULL, recovered_amount NUMERIC(14,2) NOT NULL, fee_amount NUMERIC(14,2) NOT NULL,
    currency TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', usage_record_id TEXT,
    error TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(shop,order_id)
  )`);
  await dbPool.query(`CREATE INDEX IF NOT EXISTS recovery_usage_pending_idx ON recovery_usage_charges(shop,status,created_at)`);
  return dbPool;
}

export async function saveApprovedUsageSubscription(shop: string, subscriptionId: string, lineItemId: string, currency: string) {
  const pool = await ensureBillingSchema();
  await pool.query(`INSERT INTO recovery_billing(shop,subscription_id,subscription_line_item_id,currency,cap_amount,status)
    VALUES($1,$2,$3,$4,$5,'active') ON CONFLICT(shop) DO UPDATE SET subscription_id=EXCLUDED.subscription_id,
    subscription_line_item_id=EXCLUDED.subscription_line_item_id,currency=EXCLUDED.currency,cap_amount=EXCLUDED.cap_amount,status='active',updated_at=NOW()`,
    [shop, subscriptionId, lineItemId, currency, MONTHLY_CAP]);
}

export async function getUsageBillingStatus(shop: string) {
  const pool = await ensureBillingSchema();
  const { rows } = await pool.query(`SELECT b.status,b.currency,b.cap_amount,b.subscription_id,
    COALESCE((SELECT SUM(c.fee_amount) FROM recovery_usage_charges c WHERE c.shop=b.shop AND c.status='charged'
      AND c.created_at >= date_trunc('month',NOW())),0)::float AS billed_this_month
    FROM recovery_billing b WHERE b.shop=$1`, [shop]);
  return rows[0] ?? { status: "not_approved", currency: null, cap_amount: MONTHLY_CAP, subscription_id: null, billed_this_month: 0 };
}

/** Called only from the verified orders/paid webhook. Keeps eligibility, deduplication and amount in the store's presentment-independent shop currency. */
export async function queuePaidSmsRecovery(input: {
  shop: string; orderId: string; checkoutId?: string | null; financialStatus?: string | null;
  amount: number; currency: string;
}) {
  if (input.financialStatus?.toLowerCase() !== "paid" || !input.checkoutId || !Number.isFinite(input.amount) || input.amount <= 0) return { eligible: false, reason: "not_paid_or_missing_checkout" };
  const pool = await ensureBillingSchema();
  const checkout = await pool.query(`SELECT checkout_id FROM abandoned_checkouts
    WHERE shop=$1 AND checkout_id=$2 AND sms_status='sent' LIMIT 1`, [input.shop, String(input.checkoutId)]);
  if (!checkout.rowCount) return { eligible: false, reason: "no_recovery_sms_attribution" };
  const fee = Math.round(input.amount * FEE_RATE * 100) / 100;
  if (fee <= 0) return { eligible: false, reason: "fee_below_currency_precision" };
  const inserted = await pool.query(`INSERT INTO recovery_usage_charges(shop,order_id,checkout_id,recovered_amount,fee_amount,currency,status)
    VALUES($1,$2,$3,$4,$5,$6,'pending') ON CONFLICT(shop,order_id) DO NOTHING RETURNING id`,
    [input.shop, String(input.orderId), String(input.checkoutId), input.amount, fee, input.currency.toUpperCase()]);
  if (!inserted.rowCount) return { eligible: true, duplicate: true };
  return { eligible: true, duplicate: false, chargeId: inserted.rows[0].id, fee, currency: input.currency.toUpperCase() };
}

/** Submit queued fees to Shopify. A usage API timeout is marked unknown and deliberately not retried automatically to avoid duplicate charges. */
export async function submitPendingUsageCharges(shop: string, graphql: ShopifyGraphql) {
  const pool = await ensureBillingSchema();
  const billing = await pool.query(`SELECT subscription_id,subscription_line_item_id,currency,cap_amount,status FROM recovery_billing WHERE shop=$1`, [shop]);
  const sub = billing.rows[0];
  if (!sub || sub.status !== "active" || !sub.subscription_line_item_id) return { submitted: 0, reason: "billing_not_approved" };

  const pending = await pool.query(`SELECT id,order_id,recovered_amount,fee_amount,currency FROM recovery_usage_charges
    WHERE shop=$1 AND status='pending' ORDER BY created_at LIMIT 50`, [shop]);
  let submitted = 0;
  for (const charge of pending.rows) {
    const client = await pool.connect();
    let claimed = false;
    try {
      await client.query("BEGIN");
      await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`recoverflow-billing:${shop}`]);
      const cap = await client.query(`SELECT COALESCE(SUM(fee_amount),0)::numeric AS used FROM recovery_usage_charges
        WHERE shop=$1 AND status IN ('charged','submitting') AND created_at >= date_trunc('month',NOW())`, [shop]);
      const used = Number(cap.rows[0].used);
      if (used + Number(charge.fee_amount) > Math.min(MONTHLY_CAP, Number(sub.cap_amount))) {
        await client.query(`UPDATE recovery_usage_charges SET status='cap_reached',error='The approved monthly usage cap has been reached.',updated_at=NOW() WHERE id=$1 AND status='pending'`, [charge.id]);
        await client.query("COMMIT");
        continue;
      }
      const update = await client.query(`UPDATE recovery_usage_charges SET status='submitting',error=NULL,updated_at=NOW() WHERE id=$1 AND status='pending' RETURNING id`, [charge.id]);
      claimed = Boolean(update.rowCount);
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally { client.release(); }
    if (!claimed) continue;

    const mutation = `mutation CreateRecoveryUsage($subscriptionLineItemId: ID!, $description: String!, $price: MoneyInput!) {
      appUsageRecordCreate(subscriptionLineItemId: $subscriptionLineItemId, description: $description, price: $price) {
        appUsageRecord { id }
        userErrors { field message }
      }
    }`;
    try {
      const response = await graphql(mutation, {
        subscriptionLineItemId: sub.subscription_line_item_id,
        description: `RecoverFlow recovery fee for paid order ${charge.order_id} (0.25%)`,
        price: { amount: Number(charge.fee_amount).toFixed(2), currencyCode: sub.currency || charge.currency },
      });
      const result = response?.data?.appUsageRecordCreate;
      if (response?.errors?.length || result?.userErrors?.length || !result?.appUsageRecord?.id) {
        const reason = [...(response?.errors || []), ...(result?.userErrors || [])].map((e: any) => e.message).join("; ") || "Shopify did not return a usage record.";
        await pool.query(`UPDATE recovery_usage_charges SET status='failed',error=$2,updated_at=NOW() WHERE id=$1 AND status='submitting'`, [charge.id, reason.slice(0, 1000)]);
        continue;
      }
      await pool.query(`UPDATE recovery_usage_charges SET status='charged',usage_record_id=$2,error=NULL,updated_at=NOW() WHERE id=$1 AND status='submitting'`, [charge.id, result.appUsageRecord.id]);
      submitted++;
    } catch (error) {
      console.error("Shopify usage charge outcome is uncertain; not retrying automatically", error);
      await pool.query(`UPDATE recovery_usage_charges SET status='unknown',error=$2,updated_at=NOW() WHERE id=$1 AND status='submitting'`, [charge.id, String(error).slice(0, 1000)]);
    }
  }
  return { submitted };
}

export function createShopifyGraphql(shop: string, accessToken: string): ShopifyGraphql {
  return async (query, variables) => {
    const response = await fetch(`https://${shop}/admin/api/${API_VERSION}/graphql.json`, {
      method: "POST", headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": accessToken },
      body: JSON.stringify({ query, variables }),
    });
    const body = await response.json();
    if (!response.ok) throw new Error(`Shopify Admin API returned ${response.status}: ${JSON.stringify(body).slice(0, 500)}`);
    return body;
  };
}

export const usageBillingConstants = { feeRate: FEE_RATE, monthlyCap: MONTHLY_CAP };

import { dbPool } from "./db.server";
import { sendArkeselSMS } from "./webhooks.server";

export type RecoverySettings = { paused: boolean; delayMinutes: number };
export type RecoveryCheckout = {
  checkout_id: string;
  phone: string | null;
  email: string | null;
  total: number;
  currency: string;
  checkout_url: string | null;
  sms_opt_in: boolean;
  status: string;
  sms_status: string;
  created_at: string;
  recovered_order_id: string | null;
};

let schemaReady: Promise<void> | null = null;
function poolOrThrow() {
  if (!dbPool) throw new Error("DATABASE_URL is required for recovery automation.");
  return dbPool;
}

async function ensureRecoverySchema() {
  const pool = poolOrThrow();
  if (!schemaReady) {
    schemaReady = (async () => {
      await pool.query(`CREATE TABLE IF NOT EXISTS abandoned_checkouts (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(), shop TEXT NOT NULL, checkout_id TEXT NOT NULL,
        phone TEXT, email TEXT, sms_opt_in BOOLEAN NOT NULL DEFAULT false, total NUMERIC(12,2) NOT NULL DEFAULT 0,
        currency TEXT NOT NULL DEFAULT 'GHS', checkout_url TEXT, status TEXT NOT NULL DEFAULT 'abandoned',
        sms_status TEXT NOT NULL DEFAULT 'not_eligible', sms_attempts INTEGER NOT NULL DEFAULT 0,
        next_sms_at TIMESTAMPTZ, recovered_order_id TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), UNIQUE(shop, checkout_id)
      )`);
      await pool.query(`CREATE INDEX IF NOT EXISTS abandoned_checkouts_due_idx ON abandoned_checkouts(next_sms_at) WHERE sms_status IN ('scheduled','retry')`);
      await pool.query(`CREATE INDEX IF NOT EXISTS abandoned_checkouts_shop_idx ON abandoned_checkouts(shop, created_at DESC)`);
      await pool.query(`CREATE TABLE IF NOT EXISTS automation_settings (
        shop TEXT PRIMARY KEY, paused BOOLEAN NOT NULL DEFAULT false,
        delay_minutes INTEGER NOT NULL DEFAULT 60 CHECK (delay_minutes BETWEEN 5 AND 10080),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`);
      await pool.query(`ALTER TABLE recovered_orders ADD COLUMN IF NOT EXISTS shopify_order_id TEXT`);
      await pool.query(`CREATE UNIQUE INDEX IF NOT EXISTS recovered_orders_shop_order_idx ON recovered_orders(shop, shopify_order_id) WHERE shopify_order_id IS NOT NULL`);
    })().catch((error) => { schemaReady = null; throw error; });
  }
  await schemaReady;
  return pool;
}

export async function saveAbandonedCheckout(shop: string, checkout: {
  id: string | number; phone?: string | null; email?: string | null; total?: string | number | null;
  currency?: string | null; url?: string | null; smsOptIn: boolean;
}) {
  const pool = await ensureRecoverySchema();
  const phone = checkout.phone?.trim() || null;
  const eligible = Boolean(phone && checkout.smsOptIn);
  await pool.query(`INSERT INTO automation_settings(shop) VALUES($1) ON CONFLICT(shop) DO NOTHING`, [shop]);
  const { rows } = await pool.query(
    `INSERT INTO abandoned_checkouts(shop,checkout_id,phone,email,sms_opt_in,total,currency,checkout_url,status,sms_status,next_sms_at)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,'abandoned',$9,CASE WHEN $9='scheduled' THEN NOW() + ((SELECT delay_minutes FROM automation_settings WHERE shop=$1) * INTERVAL '1 minute') ELSE NULL END)
     ON CONFLICT(shop,checkout_id) DO UPDATE SET phone=EXCLUDED.phone,email=EXCLUDED.email,sms_opt_in=EXCLUDED.sms_opt_in,
       total=EXCLUDED.total,currency=EXCLUDED.currency,checkout_url=EXCLUDED.checkout_url,
       sms_status=CASE WHEN abandoned_checkouts.sms_status='sent' THEN 'sent' ELSE EXCLUDED.sms_status END,
       next_sms_at=CASE WHEN abandoned_checkouts.sms_status='sent' THEN NULL ELSE EXCLUDED.next_sms_at END,updated_at=NOW()
     RETURNING checkout_id`,
    [shop, String(checkout.id), phone, checkout.email?.trim() || null, eligible, Number(checkout.total || 0), checkout.currency || "GHS", checkout.url || null, eligible ? "scheduled" : "not_eligible"],
  );
  return rows[0];
}

export async function getRecoverySettings(shop: string): Promise<RecoverySettings> {
  const pool = await ensureRecoverySchema();
  const { rows } = await pool.query(`INSERT INTO automation_settings(shop) VALUES($1) ON CONFLICT(shop) DO UPDATE SET shop=EXCLUDED.shop RETURNING paused,delay_minutes`, [shop]);
  return { paused: rows[0].paused, delayMinutes: Number(rows[0].delay_minutes) };
}

export async function updateRecoverySettings(shop: string, settings: RecoverySettings) {
  const pool = await ensureRecoverySchema();
  const delayMinutes = Math.max(5, Math.min(10080, Math.round(settings.delayMinutes)));
  await pool.query(`INSERT INTO automation_settings(shop,paused,delay_minutes) VALUES($1,$2,$3)
    ON CONFLICT(shop) DO UPDATE SET paused=EXCLUDED.paused,delay_minutes=EXCLUDED.delay_minutes,updated_at=NOW()`, [shop, settings.paused, delayMinutes]);
  return { paused: settings.paused, delayMinutes };
}

export async function getRecoveryDashboard(shop: string) {
  const pool = await ensureRecoverySchema();
  const [settings, summary, carts] = await Promise.all([
    getRecoverySettings(shop),
    pool.query(`SELECT COUNT(*) FILTER (WHERE status='abandoned')::int AS abandoned_count,
      COUNT(*) FILTER (WHERE sms_status='sent')::int AS sms_sent,
      COUNT(*) FILTER (WHERE sms_status IN ('scheduled','retry','sending'))::int AS sms_pending,
      COUNT(*) FILTER (WHERE sms_status='failed')::int AS sms_failed,
      COALESCE(SUM(total) FILTER (WHERE status='recovered'),0)::float AS recovered_revenue
      FROM abandoned_checkouts WHERE shop=$1`, [shop]),
    pool.query(`SELECT checkout_id,phone,email,total::float,currency,checkout_url,sms_opt_in,status,sms_status,created_at,recovered_order_id
      FROM abandoned_checkouts WHERE shop=$1 ORDER BY created_at DESC LIMIT 50`, [shop]),
  ]);
  return { settings, metrics: summary.rows[0], carts: carts.rows as RecoveryCheckout[] };
}

export async function markCheckoutRecovered(shop: string, order: { id: string | number; checkout_id?: string | number | null; total?: string | number | null }) {
  const pool = await ensureRecoverySchema();
  if (!order.checkout_id) return { matched: false };
  const total = Number(order.total || 0);
  const result = await pool.query(`UPDATE abandoned_checkouts SET status='recovered',recovered_order_id=$3,
    sms_status=CASE WHEN sms_status IN ('scheduled','retry') THEN 'cancelled' ELSE sms_status END,next_sms_at=NULL,updated_at=NOW()
    WHERE shop=$1 AND checkout_id=$2 AND status<>'recovered' RETURNING checkout_id`, [shop, String(order.checkout_id), String(order.id)]);
  if (!result.rowCount) return { matched: false };
  // Idempotent order accounting: webhook retries cannot create duplicate earnings rows.
  const { getMerchantPlan } = await import("./db.server");
  const plan = await getMerchantPlan(shop);
  const recoveredAmount = total;
  const commissionPercent = plan?.commission_percent ?? 0;
  const fee = recoveredAmount * commissionPercent / 100;
  await pool.query(`INSERT INTO recovered_orders(shop,recovered_amount,commission_percent_used,recoverflow_fee,merchant_earning,plan_id,shopify_order_id)
    VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(shop,shopify_order_id) WHERE shopify_order_id IS NOT NULL DO NOTHING`,
    [shop, recoveredAmount, commissionPercent, fee, recoveredAmount - fee, plan?.id ?? null, String(order.id)]);
  return { matched: true };
}

export async function processDueRecoverySms(limit = 50) {
  const pool = await ensureRecoverySchema();
  const claim = await pool.query(`WITH due AS (
    SELECT c.id FROM abandoned_checkouts c JOIN automation_settings s ON s.shop=c.shop
    WHERE c.status='abandoned' AND c.sms_opt_in=true AND c.phone IS NOT NULL AND c.sms_status IN ('scheduled','retry')
      AND c.next_sms_at<=NOW() AND s.paused=false AND c.sms_attempts<4
    ORDER BY c.next_sms_at FOR UPDATE OF c SKIP LOCKED LIMIT $1
  ) UPDATE abandoned_checkouts c SET sms_status='sending',sms_attempts=c.sms_attempts+1,updated_at=NOW()
    FROM due WHERE c.id=due.id RETURNING c.id,c.shop,c.phone,c.checkout_url,c.sms_attempts`, [limit]);
  let sent = 0;
  for (const checkout of claim.rows) {
    const message = `You left items in your checkout. Complete your order here: ${checkout.checkout_url || ""}. Reply STOP to opt out.`;
    try {
      const result = await sendArkeselSMS({ phone: checkout.phone, message });
      if (result.sent) {
        await pool.query(`UPDATE abandoned_checkouts SET sms_status='sent',next_sms_at=NULL,updated_at=NOW() WHERE id=$1`, [checkout.id]);
        sent++;
      } else {
        const final = checkout.sms_attempts >= 4;
        await pool.query(`UPDATE abandoned_checkouts SET sms_status=$2,next_sms_at=CASE WHEN $2='retry' THEN NOW() + ($3 * INTERVAL '1 minute') ELSE NULL END,updated_at=NOW() WHERE id=$1`, [checkout.id, final ? "failed" : "retry", 5 * (2 ** (checkout.sms_attempts - 1))]);
      }
    } catch (error) {
      console.error("Recovery SMS delivery failed", error);
      const final = checkout.sms_attempts >= 4;
      await pool.query(`UPDATE abandoned_checkouts SET sms_status=$2,next_sms_at=CASE WHEN $2='retry' THEN NOW() + ($3 * INTERVAL '1 minute') ELSE NULL END,updated_at=NOW() WHERE id=$1`, [checkout.id, final ? "failed" : "retry", 5 * (2 ** (checkout.sms_attempts - 1))]);
    }
  }
  return { claimed: claim.rowCount ?? 0, sent };
}

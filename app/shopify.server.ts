import { DeliveryMethod, shopifyApp, type Session } from "@shopify/shopify-app-remix/server";
import { MemorySessionStorage } from "@shopify/shopify-app-session-storage-memory";
import { PostgreSQLSessionStorage } from "@shopify/shopify-app-session-storage-postgresql";

const databaseUrl = process.env.DATABASE_URL?.trim();
if (!databaseUrl && process.env.NODE_ENV === "production") {
  throw new Error("DATABASE_URL is required in production to persist Shopify offline sessions.");
}
const sessionStorage = databaseUrl
  ? new PostgreSQLSessionStorage(databaseUrl)
  : new MemorySessionStorage();

function isConfigured(value: string | undefined): boolean {
  const normalized = value?.trim();
  return Boolean(normalized) && normalized?.toUpperCase() !== "PASTE_LATER";
}

export const integrations = {
  paystackEnabled:
    isConfigured(process.env.PAYSTACK_SECRET_KEY) &&
    isConfigured(process.env.PAYSTACK_PUBLIC_KEY),
  arkeselEnabled: isConfigured(process.env.ARKESEL_API_KEY),
};

const webhookRegistrationByShop = new Map<string, Promise<void>>();
const protectedCustomerDataApproved =
  ["1", "true", "yes"].includes(process.env.PROTECTED_CUSTOMER_DATA_APPROVED?.trim().toLowerCase() || "");

function webhookUserErrorMessages(result: unknown): string[] {
  if (typeof result !== "object" || result === null || !("data" in result)) return [];
  const data = result.data;
  if (typeof data !== "object" || data === null) return [];

  return Object.values(data).flatMap((mutation) => {
    if (typeof mutation !== "object" || mutation === null || !("userErrors" in mutation) || !Array.isArray(mutation.userErrors)) {
      return [];
    }
    return mutation.userErrors.flatMap((userError: unknown) => {
      if (typeof userError !== "object" || userError === null || !("message" in userError)) return [];
      return typeof userError.message === "string" ? [userError.message] : [];
    });
  });
}

export async function ensureShopWebhookSubscriptions(session: Session): Promise<void> {
  if (!protectedCustomerDataApproved) {
    throw new Error(
      "Protected customer data access is not approved in Shopify. Set PROTECTED_CUSTOMER_DATA_APPROVED=true in Render only after Shopify grants approval.",
    );
  }

  const existing = webhookRegistrationByShop.get(session.shop);
  if (existing) return existing;

  const registration = shopify.registerWebhooks({ session }).then((results) => {
    if (!results) throw new Error("Shopify did not return webhook registration results.");
    const failures = Object.entries(results)
      .flatMap(([topic, topicResults]) => topicResults
        .filter((result) => !result.success)
        .map((result) => {
          const messages = webhookUserErrorMessages(result.result);
          return `${topic}: ${messages.join("; ") || "Shopify rejected the subscription without a reason."}`;
        }));
    if (failures.length) {
      throw new Error(`Shopify failed to register webhooks. ${failures.join(" | ")}`);
    }
  }).catch((error) => {
    webhookRegistrationByShop.delete(session.shop);
    throw error;
  });

  webhookRegistrationByShop.set(session.shop, registration);
  return registration;
}

const configuredAppUrl = (process.env.SHOPIFY_APP_URL || process.env.APP_URL)?.trim();
const appUrl = new URL(configuredAppUrl || "https://recoverflow-gh.onrender.com").origin;
const configuredScopes = process.env.SCOPES?.split(",").map((scope) => scope.trim()).filter(Boolean);
const scopes = [...new Set([
  ...(configuredScopes?.length ? configuredScopes : ["read_checkouts", "write_checkouts", "read_orders"]),
  "write_webhooks",
])];

const shopify = shopifyApp({
  apiKey: process.env.SHOPIFY_API_KEY || "",
  apiSecretKey: process.env.SHOPIFY_API_SECRET || "",
  appUrl,
  scopes,
  isEmbeddedApp: true,
  authPathPrefix: "/auth",
  future: {
    unstable_newEmbeddedAuthStrategy: true,
  },
  webhooks: {
    ...(protectedCustomerDataApproved ? {
      CHECKOUTS_CREATE: {
        deliveryMethod: DeliveryMethod.Http,
        callbackUrl: "/webhooks/checkouts/abandoned",
      },
      CHECKOUTS_UPDATE: {
        deliveryMethod: DeliveryMethod.Http,
        callbackUrl: "/webhooks/checkouts/abandoned",
      },
      ORDERS_CREATE: {
        deliveryMethod: DeliveryMethod.Http,
        callbackUrl: "/webhooks/orders/create",
      },
      ORDERS_PAID: {
        deliveryMethod: DeliveryMethod.Http,
        callbackUrl: "/webhooks/orders/paid",
      },
    } : {}),
    CUSTOMERS_DATA_REQUEST: {
      deliveryMethod: DeliveryMethod.Http,
      callbackUrl: "/webhooks/compliance/customers-data-request",
    },
    CUSTOMERS_REDACT: {
      deliveryMethod: DeliveryMethod.Http,
      callbackUrl: "/webhooks/compliance/customers-redact",
    },
    SHOP_REDACT: {
      deliveryMethod: DeliveryMethod.Http,
      callbackUrl: "/webhooks/compliance/shop-redact",
    },
  },
  hooks: {
    afterAuth: async ({ session }) => {
      try {
        await ensureShopWebhookSubscriptions(session);
      } catch (error) {
        console.error("Shopify webhook registration failed", error);
      }
    },
  },
  sessionStorage,
});

export const authenticate = shopify.authenticate;
export const login = shopify.login;

export function normalizeShop(input: string | null | undefined): string | null {
  let shop = (input || "").trim().toLowerCase();
  if (!shop) return null;
  shop = shop.replace(/^https?:\/\//, "").replace(/\/(?:admin(?:\/.*)?)?$/, "");
  shop = shop.replace(/^https?:\/\//, "").split("/")[0];
  shop = shop.replace(/^\s+|\s+$/g, "");
  if (!shop.includes(".")) shop = `${shop}.myshopify.com`;
  return /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(shop) ? shop : null;
}

export default shopify;

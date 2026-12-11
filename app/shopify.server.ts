import { shopifyApp } from "@shopify/shopify-app-remix/server";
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

const configuredAppUrl = (process.env.SHOPIFY_APP_URL || process.env.APP_URL)?.trim();
const appUrl = new URL(configuredAppUrl || "https://recoverflow-gh.onrender.com").origin;
const configuredScopes = process.env.SCOPES?.split(",").map((scope) => scope.trim()).filter(Boolean);

const shopify = shopifyApp({
  apiKey: process.env.SHOPIFY_API_KEY || "",
  apiSecretKey: process.env.SHOPIFY_API_SECRET || "",
  appUrl,
  scopes: configuredScopes?.length ? configuredScopes : ["read_checkouts", "write_checkouts", "read_orders"],
  isEmbeddedApp: true,
  authPathPrefix: "/auth",
  future: {
    unstable_newEmbeddedAuthStrategy: true,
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

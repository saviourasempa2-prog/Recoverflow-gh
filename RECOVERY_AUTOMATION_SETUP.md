# Recovery automation setup

## Required configuration

- `DATABASE_URL`: persistent PostgreSQL database. Required in production for Shopify offline sessions and recovery data.
- `SHOPIFY_API_KEY`, `SHOPIFY_API_SECRET`, and `SHOPIFY_APP_URL`: Shopify app credentials and the public HTTPS app origin. `SHOPIFY_APP_URL` must match the app URL configured in Shopify.
- `SCOPES`: optional comma-separated Shopify scopes; defaults to `read_checkouts,write_checkouts,read_orders,write_webhooks`.
- `ARKESEL_API_KEY` and optionally `ARKESEL_SENDER_ID`: SMS provider credentials.
- `RECOVERY_CRON_SECRET`: long random secret used to authorize the scheduled worker endpoint.
- `PROTECTED_CUSTOMER_DATA_APPROVED=true`: enable checkout and order tracking only after Shopify approves protected customer data access for the app. Leave unset until approval.

The embedded app authenticates with Shopify App Bridge session tokens and Shopify token exchange; it does not use a merchant password. Keep the PostgreSQL session storage enabled so offline access tokens persist between requests and deploys.

## Shopify webhooks

RecoverFlow registers `checkouts/create`, `checkouts/update`, `orders/create`, and `orders/paid` webhooks after authentication and when the Abandoned carts page is opened. Checkout create/update events start or refresh the recovery delay; an order event cancels a pending message. SMS is scheduled only when the shopper has provided SMS consent. The app needs the `read_checkouts`, `read_orders`, and `write_webhooks` scopes. Reauthorize the app after changing scopes.

The webhook handlers are:

- `https://YOUR_APP_HOST/webhooks/checkouts/abandoned` (checkout create/update)
- `https://YOUR_APP_HOST/webhooks/orders/create`

The handlers use Shopify's webhook authentication to validate each request signature.

The abandoned checkout payload must include an explicit SMS consent signal (`buyer_accepts_sms_marketing: true` or `customer.sms_marketing_consent.state: SUBSCRIBED`) for SMS to be scheduled. A phone number alone is not consent.

When protected customer data approval is not present, RecoverFlow intentionally does not register protected checkout/order topics. It only registers Shopify compliance webhooks:

- `/webhooks/compliance/customers-data-request`
- `/webhooks/compliance/customers-redact`
- `/webhooks/compliance/shop-redact`

Set `PROTECTED_CUSTOMER_DATA_APPROVED=true` only after Shopify has approved the app and reauthorize the store. Redeploy after changing this setting.

## Scheduled SMS worker

Configure a recurring scheduler to make a POST request to `/jobs/recovery-sms` with `Authorization: Bearer $RECOVERY_CRON_SECRET`. Run it every few minutes. The worker claims due records safely across concurrent invocations, skips paused shops, and retries failed sends up to four total attempts. Do not rely on in-process timers for durable work.

Merchants can pause/resume automation and change the delay (5 minutes to 7 days) in both the embedded dashboard and standalone merchant portal. Existing plan and billing logic is not modified.

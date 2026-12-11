# Recovery automation setup

## Required configuration

- `DATABASE_URL`: persistent PostgreSQL database. Required in production for Shopify offline sessions and recovery data.
- `SHOPIFY_API_KEY`, `SHOPIFY_API_SECRET`, and `SHOPIFY_APP_URL`: Shopify app credentials and the public HTTPS app origin. `SHOPIFY_APP_URL` must match the app URL configured in Shopify.
- `SCOPES`: optional comma-separated Shopify scopes; defaults to `read_checkouts,write_checkouts,read_orders`.
- `ARKESEL_API_KEY` and optionally `ARKESEL_SENDER_ID`: SMS provider credentials.
- `RECOVERY_CRON_SECRET`: long random secret used to authorize the scheduled worker endpoint.

The embedded app authenticates with Shopify App Bridge session tokens and Shopify token exchange; it does not use a merchant password. Keep the PostgreSQL session storage enabled so offline access tokens persist between requests and deploys.

## Shopify webhooks

Configure Shopify to deliver the `checkouts/abandoned` and `orders/create` topics to:

- `https://YOUR_APP_HOST/webhooks/checkouts/abandoned`
- `https://YOUR_APP_HOST/webhooks/orders/create`

The handlers use Shopify's webhook authentication to validate the request signature. Ensure the app has the `read_checkouts` scope, reinstall/reauthorize after scope changes, and register these topics for each installed shop (or through the app's webhook configuration).

The abandoned checkout payload must include an explicit SMS consent signal (`buyer_accepts_sms_marketing: true` or `customer.sms_marketing_consent.state: SUBSCRIBED`) for SMS to be scheduled. A phone number alone is not consent.

## Scheduled SMS worker

Configure a recurring scheduler to make a POST request to `/jobs/recovery-sms` with `Authorization: Bearer $RECOVERY_CRON_SECRET`. Run it every few minutes. The worker claims due records safely across concurrent invocations, skips paused shops, and retries failed sends up to four total attempts. Do not rely on in-process timers for durable work.

Merchants can pause/resume automation and change the delay (5 minutes to 7 days) in both the embedded dashboard and standalone merchant portal. Existing plan and billing logic is not modified.

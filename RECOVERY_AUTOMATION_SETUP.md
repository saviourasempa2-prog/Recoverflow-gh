# Recovery automation setup

## Required configuration

- `DATABASE_URL`: persistent PostgreSQL database.
- `ARKESEL_API_KEY` and optionally `ARKESEL_SENDER_ID`: SMS provider credentials.
- `RECOVERY_CRON_SECRET`: long random secret used to authorize the scheduled worker endpoint.

## Shopify webhooks

Configure Shopify to deliver the `checkouts/abandoned` and `orders/create` topics to:

- `https://YOUR_APP_HOST/webhooks/checkouts/abandoned`
- `https://YOUR_APP_HOST/webhooks/orders/create`

The handlers use Shopify's webhook authentication to validate the request signature. Ensure the app has the `read_checkouts` scope, reinstall/reauthorize after scope changes, and register these topics for each installed shop (or through the app's webhook configuration).

The abandoned checkout payload must include an explicit SMS consent signal (`buyer_accepts_sms_marketing: true` or `customer.sms_marketing_consent.state: SUBSCRIBED`) for SMS to be scheduled. A phone number alone is not consent.

## Scheduled SMS worker

Configure a recurring scheduler to make a POST request to `/jobs/recovery-sms` with `Authorization: Bearer $RECOVERY_CRON_SECRET`. Run it every few minutes. The worker claims due records safely across concurrent invocations, skips paused shops, and retries failed sends up to four total attempts. Do not rely on in-process timers for durable work.

Merchants can pause/resume automation and change the delay (5 minutes to 7 days) in both the embedded dashboard and standalone merchant portal. Existing plan and billing logic is not modified.

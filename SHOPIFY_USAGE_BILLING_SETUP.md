# RecoverFlow recovery usage billing

The embedded billing page creates a Shopify app usage subscription after merchant approval. The subscription cap is 100 units in the Shopify store's currency for each Shopify billing period (nominally 30 days). Production billing is set to live mode; non-production deployments create test subscriptions.

A usage record is eligible only when Shopify delivers a verified `orders/paid` webhook, the order has a checkout ID, and the matching abandoned checkout has `sms_status='sent'`. The fee is 0.25% of the order's `shop_money` total (the store currency), rounded to two decimal places. Shopify's cap is authoritative; the app also tracks submitted usage against the cap. Duplicate order webhooks are deduplicated by shop and order ID.

## Setup checklist

1. Configure/register the `orders/paid` webhook topic at `/webhooks/orders/paid` for every installation. This repo has no Shopify app TOML manifest; use the app's webhook registration setup in Partner Dashboard or add the topic to your webhook configuration before deployment.
2. Ensure `read_orders` and `read_checkouts` scopes are approved and reauthorize the app after scope changes.
3. Set `SHOPIFY_API_VERSION` to a supported stable Admin API version (defaults to `2025-01` here), deploy with `DATABASE_URL`, and test approval/charges on a development store.
4. Open `/app/billing` in the embedded app and approve the RecoverFlow Recovery Usage plan. Charges are not submitted until approval.
5. Verify the cap and billing period in Shopify's approval screen. Shopify rejects usage records beyond the approved cap.

Usage-record responses that are ambiguous because of network failures are stored as `unknown` and are intentionally not retried automatically, to avoid charging a merchant twice. Review these records against Shopify App Usage Records before any manual reconciliation. The app does not collect a fee for SMS sends or non-recovered checkouts.

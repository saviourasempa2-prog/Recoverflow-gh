import { json, redirect, type ActionFunctionArgs, type LoaderFunctionArgs } from "@remix-run/node";
import { Form, useActionData, useLoaderData, useNavigation } from "@remix-run/react";
import { Banner, Page } from "@shopify/polaris";
import { authenticate } from "../shopify.server";
import { getMerchantPlan, getPlanById, getPlans, setMerchantPlan, type PlanRecord } from "../db.server";

export async function loader({ request }: LoaderFunctionArgs) {
  const { session } = await authenticate.admin(request);
  try {
    const [plans, currentPlan] = await Promise.all([getPlans(), getMerchantPlan(session.shop)]);
    return json({ plans, currentPlan, shop: session.shop, canSave: Boolean(process.env.DATABASE_URL), error: null });
  } catch (error) {
    console.error("Failed to load merchant plans", error);
    return json({ plans: [] as PlanRecord[], currentPlan: null, shop: session.shop, canSave: false, error: "Plans could not be loaded. Check the database connection and try again." });
  }
}

export async function action({ request }: ActionFunctionArgs) {
  const { session } = await authenticate.admin(request);
  const formData = await request.formData();
  const planId = String(formData.get("plan_id") ?? "");
  const plan = await getPlanById(planId);
  if (!plan) return json({ error: "Choose one of the available plans." }, { status: 400 });

  try {
    await setMerchantPlan(session.shop, plan.id);
  } catch (error) {
    console.error("Failed to save merchant plan", error);
    return json({ error: "Your plan could not be saved. Check the database connection and try again." }, { status: 500 });
  }

  const returnUrl = new URL(request.url);
  returnUrl.pathname = "/app/settings";
  returnUrl.search = "";
  for (const key of ["shop", "host", "embedded"]) {
    const value = new URL(request.url).searchParams.get(key);
    if (value) returnUrl.searchParams.set(key, value);
  }
  return redirect(`${returnUrl.pathname}${returnUrl.search}`);
}

function formatPrice(cents: number) {
  return new Intl.NumberFormat("en-GH", { style: "currency", currency: "GHS", minimumFractionDigits: 2 }).format(cents / 100);
}

export default function MerchantSettingsPage() {
  const { plans, currentPlan, shop, canSave, error } = useLoaderData<typeof loader>();
  const actionData = useActionData<typeof action>();
  const navigation = useNavigation();
  const isSaving = navigation.state === "submitting";

  return (
    <Page title="Payment plan" subtitle={shop}>
      <p>Review the available RecoverFlow plans. Prices are displayed in Ghana cedis (GHS).</p>
      {navigation.state === "loading" ? <div role="status" aria-live="polite" style={{ marginBottom: 16 }}>Refreshing plan details…</div> : null}
      {error ? <div style={{ marginBottom: 16 }}><Banner tone="critical" title="Plans unavailable"><p>{error}</p></Banner></div> : null}
      {actionData?.error ? <div style={{ marginBottom: 16 }}><Banner tone="critical" title="Plan not saved"><p>{actionData.error}</p></Banner></div> : null}

      {!error && plans.length === 0 ? <Banner title="No plans available"><p>There are currently no plans to display. Please try again later.</p></Banner> : null}

      <div className="recoverflow-merchant-plan-grid">
        {plans.map((plan) => {
          const isCurrent = currentPlan?.id === plan.id;
          return (
            <article key={plan.id} className={`recoverflow-merchant-plan-card${isCurrent ? " is-current" : ""}`}>
              <div className="recoverflow-card-head">
                <h2>{plan.name}</h2>
                {isCurrent ? <span className="recoverflow-status-pill">Current plan</span> : null}
              </div>
              <div className="recoverflow-merchant-price">{formatPrice(plan.monthly_price_cents)}<span>/month</span></div>
              <p className="recoverflow-commission">Commission: <strong>{plan.commission_percent}%</strong></p>
              <p className="recoverflow-trial">{plan.free_trial_days}-day free trial</p>
              <ul className="recoverflow-feature-list">
                {plan.features.map((feature, index) => <li key={`${index}-${feature}`}>{feature}</li>)}
              </ul>
              <Form method="post" className="recoverflow-select-plan-form">
                <input type="hidden" name="plan_id" value={plan.id} />
                <button type="submit" className="recoverflow-primary-button full-width" disabled={!canSave || isCurrent || isSaving}>
                  {isCurrent ? "Current plan" : isSaving ? "Saving…" : canSave ? "Select plan" : "Database required to save"}
                </button>
              </Form>
            </article>
          );
        })}
      </div>
      <p className="recoverflow-billing-note">Selecting a plan records the selection in RecoverFlow; Shopify subscription approval and charging are not implemented in this app.</p>
    </Page>
  );
}

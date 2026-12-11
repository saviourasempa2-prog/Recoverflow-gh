import { json, redirect, type ActionFunctionArgs, type LoaderFunctionArgs } from "@remix-run/node";
import { Form, useActionData, useNavigation } from "@remix-run/react";
import { normalizeShop } from "../shopify.server";

export function loader({ request }: LoaderFunctionArgs) {
  const url = new URL(request.url);
  const host = url.searchParams.get("host");
  const embedded = url.searchParams.get("embedded") === "1";
  if (host || embedded) {
    return redirect(`/app${url.search}`);
  }
  return json({ shopifyAppUrl: "/" });
}

export async function action({ request }: ActionFunctionArgs) {
  const form = await request.formData();
  const shop = normalizeShop(String(form.get("shop") ?? ""));
  if (!shop) return json({ error: "Enter a valid Shopify store domain, such as store.myshopify.com." }, { status: 400 });
  return redirect(`/auth/login?shop=${encodeURIComponent(shop)}`);
}

export default function LoginRoute() {
  const data = useActionData<typeof action>();
  const navigation = useNavigation();
  return (
    <main className="recoverflow-admin-shell">
      <div className="recoverflow-admin-card recoverflow-admin-auth">
        <div className="recoverflow-badge">RecoverFlow</div>
        <h1>Sign in with Shopify</h1>
        <p>Enter your Shopify store domain to continue.</p>
        {data?.error ? <p role="alert" className="recoverflow-inline-error">{data.error}</p> : null}
        <Form method="post">
          <label htmlFor="shop">Shop domain</label>
          <input id="shop" name="shop" type="text" autoComplete="username" placeholder="store.myshopify.com" />
          <button type="submit" className="recoverflow-primary-button full-width" disabled={navigation.state === "submitting"}>
            Continue with Shopify
          </button>
        </Form>
      </div>
    </main>
  );
}

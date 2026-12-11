import { redirect, type LoaderFunctionArgs } from "@remix-run/node";

import { login } from "../shopify.server";
import { normalizeShop } from "../shopify.server";

export async function loader({ request }: LoaderFunctionArgs) {
  const url = new URL(request.url);
  const shop = normalizeShop(url.searchParams.get("shop"));

  if (!shop) {
    return redirect("/login");
  }

  return login(request);
}

export default function AuthLoginRoute() {
  return null;
}

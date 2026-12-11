import { redirect, type LoaderFunctionArgs } from "@remix-run/node";
import { normalizeShop } from "../shopify.server";

export function loader({ request }: LoaderFunctionArgs) {
  const url = new URL(request.url);
  const isEmbedded =
    url.searchParams.get("embedded") === "1" ||
    Boolean(url.searchParams.get("host"));
  const shop = normalizeShop(url.searchParams.get("shop"));

  if (isEmbedded) {
    const params = new URLSearchParams();
    for (const key of ["shop", "host", "embedded", "id_token"]) {
      const value = url.searchParams.get(key);
      if (value) params.set(key, value);
    }
    if (shop) params.set("shop", shop);
    return redirect(`/app${params.size ? `?${params}` : ""}`);
  }

  if (shop) return redirect(`/auth/login?shop=${encodeURIComponent(shop)}`);
  return redirect("/merchant");
}

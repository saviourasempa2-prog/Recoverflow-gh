import { redirect, type LoaderFunctionArgs } from "@remix-run/node";
import { authenticate, login, normalizeShop } from "../shopify.server";

export async function loader({ request }: LoaderFunctionArgs) {
  const url = new URL(request.url);

  if (url.pathname === "/auth/login") {
    const shop = normalizeShop(url.searchParams.get("shop"));
    if (!shop) return redirect("/login");
    return login(request);
  }

  if (url.pathname === "/auth/callback") {
    const { session } = await authenticate.admin(request);
    const shop = session.shop;
    return redirect(`/app?shop=${encodeURIComponent(shop)}&embedded=1`);
  }

  if (url.pathname === "/auth/session-token" || url.pathname === "/auth/exit-iframe") {
    try {
      await authenticate.admin(request);
    } catch (error) {
      if (error instanceof Response && error.status === 200) return error;
      throw error;
    }
    return redirect(`/app${url.search}`);
  }

  await authenticate.admin(request);
  return redirect("/app");
}

export default function AuthFallbackRoute() {
  return null;
}

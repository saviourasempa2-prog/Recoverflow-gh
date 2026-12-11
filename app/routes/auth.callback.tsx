import { redirect, type LoaderFunctionArgs } from "@remix-run/node";
import { authenticate } from "../shopify.server";

export async function loader({ request }: LoaderFunctionArgs) {
  const { session } = await authenticate.admin(request);
  return redirect(`/app?shop=${encodeURIComponent(session.shop)}&embedded=1`);
}

export default function AuthCallbackRoute() {
  return null;
}

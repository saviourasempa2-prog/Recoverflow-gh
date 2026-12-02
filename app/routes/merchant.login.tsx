import { redirect, type LoaderFunctionArgs } from "@remix-run/node";
import { createCookie } from "@remix-run/node";

const merchantSessionCookie = createCookie("recoverflow_merchant_session", {
  httpOnly: true,
  path: "/",
  sameSite: "lax",
  secure: process.env.NODE_ENV === "production",
  maxAge: 60 * 60 * 12,
  secrets: process.env.MERCHANT_SESSION_SECRET
    ? [process.env.MERCHANT_SESSION_SECRET]
    : process.env.MERCHANT_PASSWORD
      ? [process.env.MERCHANT_PASSWORD]
      : [],
});

export async function loader({ request }: LoaderFunctionArgs) {
  const cookie = await merchantSessionCookie.parse(request.headers.get("Cookie"));
  if (typeof cookie === "string" && cookie.length > 0) return redirect("/merchant");
  return null;
}

export default function MerchantLoginRoute() {
  return null;
}

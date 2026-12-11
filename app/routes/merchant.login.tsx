import { redirect, type LoaderFunctionArgs } from "@remix-run/node";

export async function loader({ request }: LoaderFunctionArgs) {
  const url = new URL(request.url);
  if (url.searchParams.get("host") || url.searchParams.get("embedded") === "1") {
    return redirect(`/app${url.search}`);
  }
  return redirect("/login");
}

export default function MerchantLoginRoute() {
  return null;
}

import type { LoaderFunctionArgs } from "@remix-run/node";
import { authenticate } from "../shopify.server";

export async function loader({ request }: LoaderFunctionArgs) {
  try {
    await authenticate.admin(request);
  } catch (error) {
    if (error instanceof Response) return error;
    throw error;
  }

  return new Response("Shopify did not return a session-token bootstrap response.", {
    status: 500,
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}

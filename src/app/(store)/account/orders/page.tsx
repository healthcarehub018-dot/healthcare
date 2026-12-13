import { redirect } from "next/navigation";

/** Moved to the My Suzzmed dashboard — see /my-account/orders. */
export default function LegacyAccountOrdersPage() {
  redirect("/my-account/orders");
}

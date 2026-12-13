import { redirect } from "next/navigation";

/** Moved to the My Suzzmed dashboard — see /my-account/orders/[id]. */
export default function LegacyAccountOrderDetailPage({
  params,
}: {
  params: { id: string };
}) {
  redirect(`/my-account/orders/${params.id}`);
}

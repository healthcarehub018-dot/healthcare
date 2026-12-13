import { redirect } from "next/navigation";

/** Moved to the My Suzzmed dashboard — see /my-account/addresses. */
export default function LegacyAccountAddressesPage() {
  redirect("/my-account/addresses");
}

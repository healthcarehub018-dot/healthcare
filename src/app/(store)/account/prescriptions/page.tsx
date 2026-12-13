import { redirect } from "next/navigation";

/** Moved to the My Suzzmed dashboard — see /my-account/prescriptions. */
export default function LegacyAccountPrescriptionsPage() {
  redirect("/my-account/prescriptions");
}

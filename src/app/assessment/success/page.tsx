import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

/**
 * Legacy confirmation page for the retired inquiry-based assessment wizard.
 * The journey is now fully self-service (goal -> questionnaire -> preview ->
 * pay -> unlock), so old success links land on the goal catalogue.
 */
export default function AssessmentSuccessRedirectPage() {
  redirect("/plans");
}

import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

/**
 * The inquiry-based assessment wizard has been replaced by the direct
 * self-service plan journey: choose a goal -> answer questions -> preview ->
 * pay -> unlock. This route only exists so old links, bookmarks and stored
 * CTA destinations land on the goal catalogue instead of a lead form.
 */
export default function AssessmentRedirectPage({
  searchParams,
}: {
  searchParams?: { interest?: string; program?: string; goal?: string };
}) {
  const goal = searchParams?.goal || searchParams?.interest || searchParams?.program;
  redirect(goal ? `/plans?goal=${encodeURIComponent(goal)}` : "/plans");
}

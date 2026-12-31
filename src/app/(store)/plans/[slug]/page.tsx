import { notFound, redirect } from "next/navigation";
import { getCurrentCustomer } from "@/lib/shop/customers";
import { AIEngineError } from "@/lib/ai/engine";
import { createOrResumePlan } from "@/lib/ai/plans";

export const dynamic = "force-dynamic";

/**
 * Step A -> Step B hand-off. Choosing a goal creates (or resumes) the plan
 * record server-side, so the questionnaire, preview and payment all address
 * the same id and a refresh never starts a second plan.
 */
export default async function PlanStartPage({
  params,
}: {
  params: { slug: string };
}) {
  const customer = await getCurrentCustomer();
  if (!customer) {
    redirect(`/account?next=${encodeURIComponent(`/plans/${params.slug}`)}`);
  }

  let planId: string;
  try {
    const plan = await createOrResumePlan(customer.id, params.slug);
    planId = plan.planId;
  } catch (error) {
    if (error instanceof AIEngineError && error.status === 404) notFound();
    throw error;
  }

  redirect(`/my-account/guidance/${planId}`);
}

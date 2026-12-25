import { EnrollmentsView } from "@/components/views/enrollments-view";

export default async function EnrollmentsPage({
  searchParams,
}: {
  searchParams: Promise<{
    enrollment?: string;
    order?: string;
    new?: string;
    name?: string;
    phone?: string;
    email?: string;
    course?: string;
  }>;
}) {
  const { enrollment, order, new: isNew, name, phone, email, course } = await searchParams;
  return (
    <EnrollmentsView
      focusEnrollmentId={enrollment}
      focusOrderId={order}
      autoNew={isNew === "1" || isNew === "true"}
      prefill={{ name, phone, email, courseId: course }}
    />
  );
}

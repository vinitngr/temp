/** Shared deep links and phone matching for cross-navigation between records. */

export function contactProfileHref(contactId: string): string {
  return `/admin/tags?contact=${encodeURIComponent(contactId)}`;
}

export function newEnrollmentHref(input?: {
  name?: string | null;
  phone?: string | null;
  email?: string | null;
  courseId?: string | null;
}): string {
  const params = new URLSearchParams({ new: "1" });
  if (input?.name) params.set("name", input.name);
  if (input?.phone) params.set("phone", input.phone);
  if (input?.email) params.set("email", input.email);
  if (input?.courseId) params.set("course", input.courseId);
  return `/enrollments?${params.toString()}`;
}

export function phoneDigits(value: string | null | undefined): string {
  return (value ?? "").replace(/\D/g, "");
}

export function samePhone(a: string | null | undefined, b: string | null | undefined): boolean {
  const left = phoneDigits(a);
  const right = phoneDigits(b);
  if (left.length < 7 || right.length < 7) return false;
  if (left === right) return true;
  if (left.length < 10 || right.length < 10) return false;
  return left.slice(-10) === right.slice(-10);
}

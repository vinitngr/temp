import { RequestsView } from "@/components/views/requests-view";

export default async function RequestsPage({
  searchParams,
}: {
  searchParams: Promise<{ request?: string }>;
}) {
  const { request } = await searchParams;
  return <RequestsView focusRequestId={request} />;
}

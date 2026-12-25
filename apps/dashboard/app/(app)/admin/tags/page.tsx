import { TagsView } from "@/components/views/tags-view";

export default async function AdminTagsPage({
  searchParams,
}: {
  searchParams: Promise<{ contact?: string }>;
}) {
  const { contact } = await searchParams;
  return <TagsView focusContactId={contact} />;
}

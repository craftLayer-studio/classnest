import { SendList } from "@/components/app/SendList";
import { pageCtx } from "@/server/context";
import { sendList } from "@/server/store";

export const metadata = { title: "Send list" };

export default async function MessagesPage() {
  const ctx = await pageCtx("owner", "staff");
  return <SendList data={await sendList(ctx)} />;
}

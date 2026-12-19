import { Access } from "@/features/auth";
export default function Page() {
  return <Access mode="login" google={!!process.env.GOOGLE_CLIENT_ID} />;
}

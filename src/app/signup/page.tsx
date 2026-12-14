import { Access } from "@/features/auth";
export default function Page() {
  return <Access mode="signup" google={!!process.env.GOOGLE_CLIENT_ID} />;
}

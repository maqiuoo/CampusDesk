import "@fontsource-variable/dm-sans";
import "@fontsource-variable/noto-sans-jp";
import "@fontsource-variable/noto-sans-sc";
import "./globals.css";
import { Providers } from "@/shared/ui";
export const metadata = {
  title: "CampusDesk | 研究室・サークルの運営管理",
  description:
    "申請・予約・定例をひとつに。研究室と大学サークルのための団体運営ツール。",
};
export default function Root({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ja">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}

import type { Metadata } from "next";
import "./font-faces.css";
import "./club.css";
import "./assignment-layout.css";
import "./theme.css";
import "./bulletin-board.css";
import "./screen-cat.css";
import "./music.css";
import "./duty-evidence-and-links.css";
import "./activity-layout.css";
import "./score-ranks.css";
import "./feedback.css";
import "./casino-theme.css";
import "./games.css";
import "./game-lobby.css";
import "./mystery-box.css";
import "./nhip-pho.css";
import "./co-ca-ngua.css";
import "./baccarat.css";
import "./tien-len.css";
import "./game-chat.css";
import "./daily-quests.css";
import "./plinko.css";
import "./off-game.css";
import "./game-dark-theme.css";
import "./game-typography.css";
import "./interface-theme.css";
import { ScreenCat } from "../components/screen-cat";
import { SiteUpdateNotice } from "./site-update";

// This runs before hydration so a missing startup script cannot prevent recovery.
const recoverStalledStartup = `(() => {
  if (location.pathname !== '/') return;
  const key = 'nhip-startup-retry-at';
  setTimeout(() => {
    if (document.querySelector('#main-content, .entry-login, .welcome')) return;
    try {
      const lastRetry = sessionStorage.getItem(key);
      const now = Date.now();
      if (lastRetry && now - Number(lastRetry) < 60000) return;
      sessionStorage.setItem(key, String(now));
    } catch {
      return;
    }
    location.reload();
  }, 8000);
})();`;

export const metadata: Metadata = {
  title: "Nhịp Đội · Họp & lịch trực",
  description:
    "Cùng một nhịp, quản lý họp tuần, lịch trực và hoạt động thành viên",
  manifest: "/app-manifest.webmanifest?v=2",
  appleWebApp: { capable: true, title: "Nhịp Đội" },
  icons: {
    icon: [{ url: "/icons/nhip-doi-192.png?v=2", sizes: "192x192", type: "image/png" }],
    apple: [{ url: "/icons/nhip-doi-180.png?v=2", sizes: "180x180", type: "image/png" }],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="vi">
      <head>
        <script dangerouslySetInnerHTML={{ __html: recoverStalledStartup }} />
      </head>
      <body className="antialiased">
        <div className="club-interface">{children}</div>
        <ScreenCat />
        <SiteUpdateNotice />
      </body>
    </html>
  );
}

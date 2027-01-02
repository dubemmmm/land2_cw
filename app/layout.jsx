import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/components.css";
import "./styles/shell.css";
import "./styles/drawings.css";
import "./styles/dashboard.css";
import "./styles/chat.css";
import "./styles/map.css";
import "./styles/detail.css";
import "./styles/reports.css";
import "./styles/data.css";
import "./styles/forms.css";
import "./styles/account.css";
import "./styles/listings.css";
import "./styles/landing.css";
import "./styles/responsive.css";
import "./styles/atlas.css";
import "./styles/land.css";
import "./styles/aerial.css";
import "./styles/home.css";
import "./styles/find.css";
import "./styles/motion.css";
import { cookies } from "next/headers";
import { CurrencyProvider } from "@/components/Currency";
import ChatWidget from "@/components/ChatWidget";
import WhatsAppButton from "@/components/WhatsAppButton";
import { chatEnabled } from "@/lib/assistant/run";
import LeadTags from "@/components/LeadTags";
import MotionRoot from "@/components/Motion";
import { motionBoot } from "@/lib/motionBoot";
import { getUsdNgnRate } from "@/lib/fx";
import { CURRENCY_COOKIE } from "@/lib/money";

export const metadata = {
  title: "Squaremeter by CW — Lagos land intelligence",
  description: "Land market intelligence, estate records and curated plots across Lagos, from CW Real Estate."
};

export const viewport = {
  width: "device-width",
  initialScale: 1
};

export default async function RootLayout({ children }) {
  // The visitor's currency and today's rate, so the first page already shows
  // prices their way. Without a rate everything stays in naira.
  const chosen = (await cookies()).get(CURRENCY_COOKIE)?.value;
  const fx = await getUsdNgnRate().catch(() => null);
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: motionBoot }} />
        <link rel="preconnect" href="https://api.fontshare.com" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          href="https://api.fontshare.com/v2/css?f[]=general-sans@300,400,500,600&display=swap"
          rel="stylesheet"
        />
        <link
          href="https://fonts.googleapis.com/css2?family=Geist+Mono:wght@400;500;600&family=Instrument+Serif&display=swap"
          rel="stylesheet"
        />
        <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
      </head>
      <body>
        <MotionRoot />
        <LeadTags />
        <CurrencyProvider initial={chosen} rate={fx?.rate || 0} asOf={fx?.asOf || null}>
          {children}
          <ChatWidget enabled={chatEnabled()} />
        </CurrencyProvider>
        {/* WHATSAPP_NUMBER: the CW line in international form, e.g. 2348012345678. */}
        <WhatsAppButton number={process.env.WHATSAPP_NUMBER} />
      </body>
    </html>
  );
}

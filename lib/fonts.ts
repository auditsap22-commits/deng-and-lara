import localFont from "next/font/local"

// Cinzel is self-hosted (variable font, weights 400–900, latin subset) instead of
// loaded via next/font/google: Google Fonts fetches at build time intermittently
// broke Vercel builds ("An error occurred in `next/font`").
export const cinzel = localFont({
  src: "../Font/cinzel/Cinzel-Variable-latin.woff2",
  weight: "400 900",
  style: "normal",
  display: "swap",
  variable: "--font-cinzel",
  fallback: ["serif"],
})

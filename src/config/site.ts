export const siteConfig = {
  name: "FeeTrack",
  tagline: "Track every student's fees, dues and receipts in one place.",
  valueProposition:
    "Know exactly who paid, who still owes money, and how much your tuition centre collected—without managing spreadsheets.",
  description:
    "Simple, multi-tenant fee management for Indian tuition centres and small coaching institutes. Built for INR, Asia/Kolkata, English, and Tamil.",
  defaults: {
    country: "IN",
    regionFocus: "Tamil Nadu",
    currency: "INR",
    currencySymbol: "₹",
    timezone: "Asia/Kolkata",
    locale: "en" as const,
    supportedLocales: [
      { code: "en" as const, label: "English" },
      { code: "ta" as const, label: "தமிழ் (Tamil)" },
    ],
  },
} as const;

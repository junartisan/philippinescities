import type { Metadata } from "next";
import Link from "next/link";
import { buildMetadata } from "@/lib/seo";

export const metadata: Metadata = buildMetadata({
  title: "Terms of Service",
  description:
    "Terms of Service for Philippines Cities, covering use of the directory, accounts, listings, reviews, payments, and user responsibilities.",
  path: "/terms-of-service",
  keywords: ["terms of service", "terms and conditions", "Philippines Cities"],
});

const EFFECTIVE_DATE = "November 24, 2026";

const sections = [
  {
    title: "1. Acceptance of Terms",
    body: [
      "By accessing or using Philippines Cities (philippinescities.com), you agree to these Terms of Service and our Privacy Policy. If you do not agree, do not use the website.",
      "We may update these terms from time to time. Continued use after changes take effect means you accept the updated terms.",
    ],
  },
  {
    title: "2. About the Service",
    body: [
      "Philippines Cities is an online directory for Philippine businesses, services, cities, and community content. Users may browse listings, create accounts, submit or claim business listings, post reviews, apply as contributors, and use related features made available on the platform.",
      "We provide the platform for informational purposes. We do not guarantee the accuracy, completeness, availability, or quality of any listing, review, article, or user-submitted content.",
    ],
  },
  {
    title: "3. Accounts and Security",
    body: [
      "You are responsible for maintaining the confidentiality of your account credentials and for activity under your account. Provide accurate information and keep it up to date.",
      "You must notify us promptly if you believe your account has been compromised. We may suspend or terminate accounts that violate these terms or pose a security, legal, or abuse risk.",
    ],
  },
  {
    title: "4. Business Listings and Claims",
    body: [
      "If you submit, claim, or manage a business listing, you represent that you have the authority to provide the information and that the information is accurate and not misleading.",
      "We may review, approve, reject, edit, feature, unfeature, or remove listings at our discretion, including for accuracy, quality, legal compliance, or policy reasons. Claim approval may require verification and does not guarantee permanent ownership rights if evidence shows otherwise.",
    ],
  },
  {
    title: "5. Reviews, Messages, and User Content",
    body: [
      "You are responsible for content you submit, including reviews, comments, messages, photos, articles, and business information. Do not post unlawful, defamatory, fraudulent, infringing, abusive, obscene, misleading, or spam content.",
      "By submitting content, you grant Philippines Cities a non-exclusive, worldwide, royalty-free license to host, store, display, reproduce, and distribute that content as needed to operate and promote the service. You retain ownership of your content.",
      "We may remove content or restrict access where we reasonably believe it violates these terms, applicable law, or the rights of others.",
    ],
  },
  {
    title: "6. Payments, Subscriptions, and Featured Listings",
    body: [
      "Some features may require payment, such as subscriptions or featured placements. Prices, billing periods, and payment methods will be shown before purchase or submission.",
      "Manual payments are subject to admin review and verification. Access periods, featured periods, and invoice status are determined based on confirmed payment records. Except where required by law, fees are non-refundable unless explicitly stated otherwise.",
      "You are responsible for providing accurate payment references and information. Fraudulent payment claims may result in suspension or termination.",
    ],
  },
  {
    title: "7. Prohibited Use",
    body: [
      "You may not misuse the service. Prohibited conduct includes: violating laws; impersonating others; submitting false claims; scraping or harvesting data without permission; interfering with site security; uploading malware; attempting unauthorized access; or using the platform to send spam or abusive communications.",
    ],
  },
  {
    title: "8. Intellectual Property",
    body: [
      "The Philippines Cities website, branding, design, and software are owned by Philippines Cities or its licensors and are protected by applicable intellectual property laws. You may not copy, modify, distribute, or create derivative works from our platform materials except as permitted by law or with prior written permission.",
    ],
  },
  {
    title: "9. Third-Party Services",
    body: [
      "The service may link to or integrate third-party services (including maps, social login, payment providers, and business websites). We are not responsible for third-party services, content, or practices.",
    ],
  },
  {
    title: "10. Disclaimers and Limitation of Liability",
    body: [
      "The service is provided on an \"as is\" and \"as available\" basis to the extent permitted by law. We disclaim warranties of merchantability, fitness for a particular purpose, and non-infringement.",
      "To the maximum extent permitted by Philippine law, Philippines Cities and its administrators shall not be liable for indirect, incidental, special, consequential, or punitive damages, or for loss of profits, data, goodwill, or business opportunities arising from your use of the service.",
    ],
  },
  {
    title: "11. Indemnity",
    body: [
      "You agree to indemnify and hold harmless Philippines Cities and its administrators from claims, damages, liabilities, and expenses arising from your content, your use of the service, or your violation of these terms or applicable law.",
    ],
  },
  {
    title: "12. Governing Law",
    body: [
      "These terms are governed by the laws of the Republic of the Philippines. Any disputes shall be brought before the proper courts of the Philippines, unless applicable law requires otherwise.",
    ],
  },
  {
    title: "13. Contact",
    body: [
      "For questions about these Terms of Service, contact the Philippines Cities administrator through the official contact channels published on the website.",
    ],
  },
];

export default function TermsOfServicePage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:py-14">
      <div className="max-w-2xl">
        <p className="text-sm font-semibold uppercase tracking-wide text-emerald-700">
          Legal
        </p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
          Terms of Service
        </h1>
        <p className="mt-4 text-base leading-7 text-slate-600">
          These terms govern your use of Philippines Cities, including accounts,
          listings, reviews, subscriptions, and user-submitted content.
        </p>
        <p className="mt-3 text-sm text-slate-500">Effective date: {EFFECTIVE_DATE}</p>
      </div>

      <div className="mt-10 space-y-8">
        {sections.map((section) => (
          <section
            key={section.title}
            className="rounded-2xl border border-stone-200 bg-white p-6 shadow-sm"
          >
            <h2 className="text-lg font-semibold text-slate-900">{section.title}</h2>
            <div className="mt-3 space-y-3 text-sm leading-7 text-slate-600">
              {section.body.map((paragraph) => (
                <p key={paragraph}>{paragraph}</p>
              ))}
            </div>
          </section>
        ))}
      </div>

      <div className="mt-10 rounded-2xl border border-emerald-100 bg-emerald-50/60 p-6 text-sm leading-7 text-slate-700">
        <p>
          Please also review our{" "}
          <Link href="/privacy-policy" className="font-semibold text-emerald-700 hover:text-emerald-800">
            Privacy Policy
          </Link>
          .
        </p>
      </div>
    </div>
  );
}

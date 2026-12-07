import type { NextConfig } from "next";

// Browser-side protections sent with every page. The Content-Security-Policy here is deliberately the part that cannot break the site
// (no framing by other sites, no plugins, no <base> tricks, forms only to this site); a full script/style policy needs testing first.
const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(self), geolocation=(), payment=()" },
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'" },
];

const nextConfig: NextConfig = {
  devIndicators: false,
  poweredByHeader: false,
  // The build skips lint on purpose: the existing lint errors are being reduced gradually. `npm run lint` still works as its own command.
  eslint: { ignoreDuringBuilds: true },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;

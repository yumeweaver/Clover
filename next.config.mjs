import withSerwistInit from "@serwist/next";

const withSerwist = withSerwistInit({
  // Service worker source + output. Disabled in dev to avoid caching headaches.
  swSrc: "app/sw.ts",
  swDest: "public/sw.js",
  disable: process.env.NODE_ENV === "development",
});

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  output: "standalone",
};

export default withSerwist(nextConfig);

if (process.env.CF_DEV === "true") {
  import('@opennextjs/cloudflare').then(m => m.initOpenNextCloudflareForDev());
}

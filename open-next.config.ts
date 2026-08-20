import { defineCloudflareConfig } from "@opennextjs/cloudflare";

// Canonical OpenNext for Cloudflare configuration.
// See https://opennext.js.org/cloudflare/get-started
export default defineCloudflareConfig({
  // No incremental cache / tag cache / revalidation queue on purpose.
  // Bharath Reports stores health records: any form of Next.js data caching
  // (ISR, full route cache, R2 incremental cache) is OFF until an explicit
  // product decision says otherwise. The default memory fallbacks are not
  // used for user data either. See README "Caching rules".
});

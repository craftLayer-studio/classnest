import { defineCloudflareConfig } from "@opennextjs/cloudflare";

// No R2/D1 incremental cache: every page reads live data and renders per request.
export default defineCloudflareConfig({});

import path from "node:path";
import type { NextConfig } from "next";

/**
 * `opennextjs-cloudflare build` runs `pnpm build` with NEXT_PRIVATE_STANDALONE=true. In that build the
 * Worker reaches Postgres through Hyperdrive, so the PGlite module (and its WASM) is aliased away and
 * never lands in the Worker bundle. Plain `pnpm build` keeps PGlite for local demo servers.
 */
const isCloudflareBuild = process.env.NEXT_PRIVATE_STANDALONE === "true";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // PGlite ships WASM and node-postgres has optional native bits; load both from node_modules at runtime.
  serverExternalPackages: isCloudflareBuild ? ["pg"] : ["@electric-sql/pglite", "pg"],
  webpack(config, { isServer, webpack }) {
    if (isCloudflareBuild && isServer) {
      // Swap src/server/db/pglite.ts for a stub that throws, and drop the PGlite package itself.
      config.plugins.push(
        new webpack.NormalModuleReplacementPlugin(/src[\\/]server[\\/]db[\\/]pglite\.ts$/,
          path.join(process.cwd(), "src/server/db/pglite.workers.ts"),
        ),
      );
      config.resolve ??= {};
      config.resolve.alias = { ...config.resolve.alias, "@electric-sql/pglite": false };
    }
    return config;
  },
};

export default nextConfig;

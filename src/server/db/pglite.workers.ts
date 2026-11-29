/* Stand-in for ./pglite.ts in the Cloudflare build (see next.config.ts). Workers use Hyperdrive, never PGlite. */
import type { Db } from "./types";

const unavailable = (): Promise<Db> => {
  throw new Error("PGlite is not available on Cloudflare Workers; the HYPERDRIVE binding is used instead.");
};

export const createMemoryDb = unavailable;
export const createFileDb = unavailable;

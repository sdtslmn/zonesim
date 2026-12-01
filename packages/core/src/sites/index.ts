// The built-in sites, and loading a site file with them available to extend.

import { BUILTIN_SITE_FILES, SITE_TEMPLATES } from "./builtin.generated.js";
import { loadSite, type Site, type SiteLoadResult } from "../site.js";
import { Network } from "../network.js";
import { SITE_ALIASES, resolveSiteId } from "../site-aliases.js";

export { BUILTIN_SITE_FILES, SITE_TEMPLATES };

export const DEFAULT_SITE = "water-treatment-1";

/** Checks that need the engine: firewall rules must parse against the hosts and zones. */
export function verifySite(site: Site): string[] {
  try {
    new Network(site);
    return [];
  } catch (e) {
    return [(e as Error).message];
  }
}

/** Load a site file (YAML text). It may extend any built-in site. */
export function loadSiteFile(text: string): SiteLoadResult {
  return loadSite(text, { builtins: WITH_ALIASES, verify: verifySite });
}

/** Built-in site files under their ids and their old ids, so extends: riverside-water still works. */
const WITH_ALIASES: Record<string, string> = { ...BUILTIN_SITE_FILES };
for (const [old, now] of Object.entries(SITE_ALIASES)) if (BUILTIN_SITE_FILES[now]) WITH_ALIASES[old] = BUILTIN_SITE_FILES[now];

const cache = new Map<string, Site>();

/** A built-in site by id. Throws if the built-in file is broken (tests catch that). */
export function builtinSite(id: string = DEFAULT_SITE): Site {
  id = resolveSiteId(id);
  const hit = cache.get(id);
  if (hit) return hit;
  const text = BUILTIN_SITE_FILES[id];
  if (!text) throw new Error(`no built-in site "${id}"`);
  const r = loadSiteFile(text);
  if (!r.site) throw new Error(`built-in site ${id} is invalid:\n${r.errors.join("\n")}`);
  cache.set(id, r.site);
  return r.site;
}

export function builtinSiteIds(): string[] {
  return Object.keys(BUILTIN_SITE_FILES);
}

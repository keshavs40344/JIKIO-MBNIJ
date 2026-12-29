// Only use this guard on the dedicated IKIO deployment. Never print DB errors or credentials.
import { createMarketplaceRepository } from '../src/database/repository-factory.ts';
import { validateRuntimeSecurityConfig } from '../src/config/security-config.ts';
import { resolveMarketplaceMode } from '../src/config/marketplace-mode.ts';

let repo;
try {
  const ref = 'btxebikpmgnkueglrize';
  const db = new URL(process.env.DATABASE_URL);
  const direct = db.hostname === 'db.' + ref + '.supabase.co';
  const pooled = db.hostname.endsWith('.pooler.supabase.com') && db.username.endsWith('.' + ref);
  if (!['postgres:', 'postgresql:'].includes(db.protocol) || !(direct || pooled) || db.port === '6543'
      || resolveMarketplaceMode().mode !== 'live' || !validateRuntimeSecurityConfig().databaseConfigured) {
    throw new Error();
  }
  const config = createMarketplaceRepository();
  repo = config.repo;
  if (config.backend !== 'postgres' || config.demo || !await repo.ping()) throw new Error();
  // Exercise the same approval, seller, variant and available-stock filters as the shop.
  const products = await repo.listApprovedProducts({});
  console.log('IKIO hosted inventory connected. Available marketplace listings:', products.length);
} catch {
  console.error('IKIO inventory check failed. Verify live mode, server secrets, JIKIO session pooler, TLS and private schema.');
  process.exitCode = 1;
} finally {
  if (repo?.disconnect) await repo.disconnect().catch(() => { process.exitCode = 1; });
}

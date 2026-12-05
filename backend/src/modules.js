import { createFiles } from './services/files.js';
import { createFedapay, createMockProvider } from './providers/index.js';
import { createPayments } from './services/payments.js';
import { membershipRoutes } from './routes/membership.js';
import { createBureaus } from './services/bureaus.js';
import { governanceRoutes } from './routes/governance.js';
import { createCalls } from './services/calls.js';
import { callsRoutes } from './routes/calls.js';
import { createCms } from './services/cms.js';
import { createStats } from './services/stats.js';
import { siteRoutes } from './routes/site.js';
import { adminRoutes } from './routes/admin.js';
import { webhooksRoutes } from './routes/webhooks.js';
import { invitationRoutes } from './routes/invitations.js';
import { createProjects } from './services/projects.js';
import { projectRoutes } from './routes/projects.js';
import { partnerRoutes } from './routes/partners.js';

export async function registerAll(ctx) {
  ctx.files = createFiles(ctx);
  ctx.providers = { fedapay: createFedapay(ctx.cfg), mock: createMockProvider() };
  ctx.payments = createPayments(ctx);
  ctx.bureaus = createBureaus(ctx);
  ctx.calls = createCalls(ctx);
  ctx.payments.onPaid((p) => ctx.calls.onPaid(p));
  ctx.cms = createCms(ctx);
  await ctx.cms.ensureSystemPages();
  ctx.stats = createStats(ctx);
  ctx.projects = createProjects(ctx);
  return [membershipRoutes, governanceRoutes, callsRoutes, siteRoutes, adminRoutes, webhooksRoutes, invitationRoutes, projectRoutes, partnerRoutes];
}

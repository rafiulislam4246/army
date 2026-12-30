// The /capabilities section's matrix logic lives in dashboard/lib/permissions.ts, so
// this page and the agent detail Permissions tab read one source. Re-exported here so
// the section imports stay local. Tests import lib/permissions.ts directly (node
// cannot resolve this extensionless re-export; the Next bundler can).
export * from '@/lib/permissions'

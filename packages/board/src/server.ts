// What the board's Worker serves: the hosted Board, its routes, MCP server
// and shared-token Session. server/ is Alchemy's board example, vendored
// (THIRD_PARTY_NOTICES).
export * from '../server/src/BoardLive.ts';
export * from '../server/src/BoardMcp.ts';
export * from '../server/src/BoardRoutes.ts';
export * from '../server/src/Session.ts';
// Named in SessionLive's type: a host that imports only `/server` can still
// emit declarations for a layer built from it.
export { Session } from '../domain/src/Session.middleware.ts';

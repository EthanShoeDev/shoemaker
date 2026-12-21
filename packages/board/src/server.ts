// What the board's Worker serves: the hosted Board, its routes, MCP server
// and shared-token Session. server/ is Alchemy's board example, vendored
// (THIRD_PARTY_NOTICES).
export * from '../server/src/board-live.ts';

export * from '../server/src/board-mcp.ts';

export * from '../server/src/board-routes.ts';

export * from '../server/src/session.ts';

// Named in SessionLive's type: a host that imports only `/server` can still
// emit declarations for a layer built from it.
export { Session } from '../domain/src/session.middleware.ts';

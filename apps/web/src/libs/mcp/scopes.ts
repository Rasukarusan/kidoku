export const MCP_SCOPE = 'books:read'
export const MCP_ITEMS_SCOPE = 'items:read'
export const MCP_WRITE_SCOPE = 'items:write'
export const MCP_SCOPES = [MCP_SCOPE, MCP_ITEMS_SCOPE, MCP_WRITE_SCOPE]
/** 書き込みには対象を探すための読み取りが必要なので、常に組で付与する */
export const MCP_READ_WRITE_SCOPE = `${MCP_ITEMS_SCOPE} ${MCP_WRITE_SCOPE}`
export const hasMcpScope = (granted: string, scope: string) =>
  granted.split(' ').includes(scope)

import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createMyVerseApiClient } from './apiClient.js';
import { createMyVerseMcpServer } from './server.js';

async function main() {
  const baseUrl = process.env.MYVERSE_API_BASE_URL || 'http://127.0.0.1:3000';
  const token = process.env.MYVERSE_API_TOKEN;
  if (!token) {
    console.error('MYVERSE_API_TOKEN is required for stdio MCP mode.');
    process.exit(1);
  }

  const api = createMyVerseApiClient(baseUrl, token);
  const server = createMyVerseMcpServer(api);
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error('myverse-mcp stdio failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});

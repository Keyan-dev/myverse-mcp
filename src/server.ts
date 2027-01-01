import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import type { MyVerseApiClient } from './apiClient.js';
import { MYVERSE_MCP_TOOLS } from './tools.js';

export function createMyVerseMcpServer(api: MyVerseApiClient): Server {
  const server = new Server(
    {
      name: 'myverse-mcp',
      version: '0.1.0',
    },
    {
      capabilities: {
        tools: {},
      },
    }
  );

  const toolMap = new Map(MYVERSE_MCP_TOOLS.map((t) => [t.name, t]));

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: MYVERSE_MCP_TOOLS.map((tool) => ({
      name: tool.name,
      description: `${tool.description} [scope: ${tool.requiredScope}]`,
      inputSchema: tool.inputSchema,
    })),
  }));

  server.setRequestHandler(CallToolRequestSchema, async (req) => {
    const tool = toolMap.get(req.params.name);
    if (!tool) {
      return {
        isError: true,
        content: [{ type: 'text', text: `Unknown tool: ${req.params.name}` }],
      };
    }

    try {
      const result = await tool.run(api, (req.params.arguments ?? {}) as Record<string, unknown>);
      return {
        content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Tool execution failed';
      return {
        isError: true,
        content: [{ type: 'text', text: message }],
      };
    }
  });

  return server;
}

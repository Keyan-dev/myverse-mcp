import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import express from 'express';
import { createMyVerseApiClient } from './apiClient.js';
import { createMyVerseMcpServer } from './server.js';

export type McpHttpConfig = {
  backendBaseUrl: string;
  mcpPath?: string;
};

export function createMcpHttpApp(config: McpHttpConfig): express.Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  const mcpPath = config.mcpPath ?? '/mcp';

  app.get('/health', (_req, res) => {
    res.status(200).json({ status: 'ok', service: 'myverse-mcp' });
  });

  app.post(mcpPath, async (req, res) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({
        error: { code: 'UNAUTHORIZED', message: 'Bearer API token is required' },
      });
      return;
    }
    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      res.status(401).json({
        error: { code: 'UNAUTHORIZED', message: 'Bearer API token is required' },
      });
      return;
    }

    const api = createMyVerseApiClient(config.backendBaseUrl, token);
    const server = createMyVerseMcpServer(api);
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
    });

    res.on('close', () => {
      void transport.close();
      void server.close();
    });

    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  });

  return app;
}

const isMain =
  Boolean(process.argv[1]) && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (isMain) {
  const port = Number(process.env.MCP_PORT ?? process.env.PORT ?? 3001);
  const backendBaseUrl = process.env.MYVERSE_API_BASE_URL || 'http://127.0.0.1:3000';
  const mcpPath = process.env.MCP_HTTP_PATH || '/mcp';

  const app = createMcpHttpApp({ backendBaseUrl, mcpPath });
  app.listen(port, () => {
    console.log(`myverse-mcp listening on port ${port}${mcpPath}`);
  });
}

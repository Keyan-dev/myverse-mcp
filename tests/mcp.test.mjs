import assert from 'node:assert/strict';
import test from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import express from 'express';
import { createMcpHttpApp } from '../dist/http.js';
import { MYVERSE_MCP_TOOLS } from '../dist/tools.js';

async function withServer(app, fn) {
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  try {
    await fn(baseUrl);
  } finally {
    await new Promise((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
  }
}

test('MCP tool catalog covers all required groups with zero hard-delete tools', () => {
  const names = MYVERSE_MCP_TOOLS.map((t) => t.name);
  for (const required of [
    'finance.daily_summary',
    'finance.add_transaction',
    'tasks.add',
    'reminders.list_upcoming',
    'documents.search',
    'assets.add',
    'insurance.upcoming_renewals',
    'journal.add_entry',
    'journal.get_day',
    'journal.generate_daily_summary',
    'dashboard.get_summary',
    'search.all',
    'safety.propose_archive',
    'safety.confirm_action',
    'activity.list',
    'activity.undo',
  ]) {
    assert.ok(names.includes(required), `Missing tool: ${required}`);
  }
  assert.ok(!names.some((n) => /hard_delete|destroy/i.test(n)));
});

test('remote /mcp rejects unauthenticated calls and enforces backend scopes over Streamable HTTP', async () => {
  // Stub backend enforcing Bearer scopes.
  const backend = express();
  backend.use(express.json());
  backend.get('/api/finance/daily-summary', (req, res) => {
    res.json({ date: req.query.date ?? '2027-01-01', totalExpenseMinor: '45000' });
  });
  backend.post('/api/tasks', (req, res) => {
    if (req.headers.authorization === 'Bearer mv_read_only') {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Missing required scope: write' } });
      return;
    }
    res.status(201).json({ task: { id: 'task-1', title: req.body.title } });
  });
  backend.post('/api/journal/day/:date/summarize', (req, res) => {
    res.json({ cached: false, summary: { summaryDate: req.params.date, narrative: 'Good day!' } });
  });
  backend.post('/api/safety/pending/:id/confirm', (req, res) => {
    if (req.headers.authorization === 'Bearer mv_read_only') {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Missing required scope: confirm' } });
      return;
    }
    res.json({ action: { id: req.params.id, status: 'EXECUTED' } });
  });

  await withServer(backend, async (backendUrl) => {
    const mcpApp = createMcpHttpApp({ backendBaseUrl: backendUrl, mcpPath: '/mcp' });
    await withServer(mcpApp, async (mcpUrl) => {
      // 1) Unauthenticated request returns 401.
      const unauth = await fetch(`${mcpUrl}/mcp`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({}),
      });
      assert.equal(unauth.status, 401);

      // 2) Full-scope client lists tools and runs query, create, summary, and confirm flows.
      const fullClient = new Client({ name: 'test-client', version: '0.1.0' });
      const fullTransport = new StreamableHTTPClientTransport(new URL(`${mcpUrl}/mcp`), {
        requestInit: { headers: { Authorization: 'Bearer mv_full_token' } },
      });
      await fullClient.connect(fullTransport);

      const list = await fullClient.listTools();
      assert.equal(list.tools.length, MYVERSE_MCP_TOOLS.length);

      const daily = await fullClient.callTool({ name: 'finance.daily_summary', arguments: { date: '2027-01-01' } });
      assert.ok(!daily.isError);
      assert.equal(JSON.parse(daily.content[0].text).totalExpenseMinor, '45000');

      const created = await fullClient.callTool({ name: 'tasks.add', arguments: { title: 'Pay bill' } });
      assert.ok(!created.isError);
      assert.equal(JSON.parse(created.content[0].text).task.title, 'Pay bill');

      const sum = await fullClient.callTool({ name: 'journal.generate_daily_summary', arguments: { date: '2027-01-01' } });
      assert.ok(!sum.isError);
      assert.equal(JSON.parse(sum.content[0].text).summary.narrative, 'Good day!');

      const confirmed = await fullClient.callTool({ name: 'safety.confirm_action', arguments: { actionId: 'act-1' } });
      assert.ok(!confirmed.isError);
      assert.equal(JSON.parse(confirmed.content[0].text).action.status, 'EXECUTED');

      await fullClient.close();

      // 3) Read-only client gets error on write/confirm tools.
      const roClient = new Client({ name: 'ro-client', version: '0.1.0' });
      const roTransport = new StreamableHTTPClientTransport(new URL(`${mcpUrl}/mcp`), {
        requestInit: { headers: { Authorization: 'Bearer mv_read_only' } },
      });
      await roClient.connect(roTransport);
      const blocked = await roClient.callTool({ name: 'tasks.add', arguments: { title: 'Should fail' } });
      assert.equal(blocked.isError, true);
      assert.ok(blocked.content[0].text.includes('Missing required scope: write'));
      await roClient.close();
    });
  });
});

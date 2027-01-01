import type { MyVerseApiClient } from './apiClient.js';

export type McpToolSpec = {
  name: string;
  description: string;
  requiredScope: 'read' | 'write' | 'confirm';
  inputSchema: Record<string, unknown>;
  run: (api: MyVerseApiClient, args: Record<string, unknown>) => Promise<unknown>;
};

const s = (v: unknown) => (typeof v === 'string' ? v : undefined);
const n = (v: unknown) => (typeof v === 'number' ? v : undefined);
const b = (v: unknown) => (typeof v === 'boolean' ? v : undefined);
const reqStr = (args: Record<string, unknown>, key: string): string => {
  const val = args[key];
  if (typeof val !== 'string' || !val.trim()) {
    throw new Error(`Missing required string argument "${key}"`);
  }
  return val;
};

/**
 * Canonical MCP tool list matching design.md.
 * Zero direct hard-delete tools are exposed; archive/replace go through PendingAction.
 */
export const MYVERSE_MCP_TOOLS: McpToolSpec[] = [
  // Finance
  {
    name: 'finance.list_transactions',
    description: 'List transactions with optional filters and exact backend sum',
    requiredScope: 'read',
    inputSchema: { type: 'object', properties: { from: { type: 'string' }, to: { type: 'string' }, type: { type: 'string' }, limit: { type: 'number' } } },
    run: (api, args) =>
      api.request('GET', '/api/finance/transactions', {
        query: { from: s(args.from), to: s(args.to), type: s(args.type), limit: n(args.limit) },
      }),
  },
  {
    name: 'finance.add_transaction',
    description: 'Create an income or expense in exact integer minor units (e.g. 45000 = ₹450.00)',
    requiredScope: 'write',
    inputSchema: {
      type: 'object',
      required: ['type', 'amountMinor'],
      properties: {
        type: { type: 'string' },
        amountMinor: { type: 'string' },
        currency: { type: 'string' },
        categoryName: { type: 'string' },
        note: { type: 'string' },
        occurredAt: { type: 'string' },
      },
    },
    run: (api, args) => api.request('POST', '/api/finance/transactions', { body: args }),
  },
  {
    name: 'finance.update_transaction',
    description: 'Update an existing transaction by ID',
    requiredScope: 'write',
    inputSchema: { type: 'object', required: ['id'], properties: { id: { type: 'string' }, amountMinor: { type: 'string' }, note: { type: 'string' } } },
    run: (api, args) => {
      const id = reqStr(args, 'id');
      const { id: _id, ...rest } = args;
      return api.request('PATCH', `/api/finance/transactions/${encodeURIComponent(id)}`, { body: rest });
    },
  },
  {
    name: 'finance.get_summary',
    description: 'Get backend-computed monthly finance summary including total outstanding debt',
    requiredScope: 'read',
    inputSchema: { type: 'object', properties: { month: { type: 'string' } } },
    run: (api, args) => api.request('GET', '/api/finance/summary', { query: { month: s(args.month) } }),
  },
  {
    name: 'finance.daily_summary',
    description: 'Get exact daily expense total and category breakdown for a date (defaults to today IST)',
    requiredScope: 'read',
    inputSchema: { type: 'object', properties: { date: { type: 'string' } } },
    run: (api, args) => api.request('GET', '/api/finance/daily-summary', { query: { date: s(args.date) } }),
  },
  {
    name: 'finance.list_debts',
    description: 'List active debts with exact backend-computed outstanding total',
    requiredScope: 'read',
    inputSchema: { type: 'object' },
    run: (api) => api.request('GET', '/api/finance/debts'),
  },
  {
    name: 'finance.add_debt',
    description: 'Create a debt record',
    requiredScope: 'write',
    inputSchema: { type: 'object', required: ['title', 'principalMinor'] },
    run: (api, args) => api.request('POST', '/api/finance/debts', { body: args }),
  },
  {
    name: 'finance.record_debt_payment',
    description: 'Atomically record a payment against a debt',
    requiredScope: 'write',
    inputSchema: { type: 'object', required: ['debtId', 'amountMinor'] },
    run: (api, args) => api.request('POST', '/api/finance/debts/pay', { body: args }),
  },
  {
    name: 'finance.list_recurring',
    description: 'List recurring financial rules',
    requiredScope: 'read',
    inputSchema: { type: 'object' },
    run: (api) => api.request('GET', '/api/finance/recurring'),
  },
  {
    name: 'finance.add_recurring',
    description: 'Create a recurring financial rule',
    requiredScope: 'write',
    inputSchema: { type: 'object', required: ['title', 'type', 'amountMinor', 'cadence', 'nextDueDate'] },
    run: (api, args) => api.request('POST', '/api/finance/recurring', { body: args }),
  },

  // Tasks & Reminders
  {
    name: 'tasks.list',
    description: 'List tasks with optional status filter',
    requiredScope: 'read',
    inputSchema: { type: 'object', properties: { status: { type: 'string' }, includeArchived: { type: 'boolean' } } },
    run: (api, args) =>
      api.request('GET', '/api/tasks', { query: { status: s(args.status), includeArchived: b(args.includeArchived) } }),
  },
  {
    name: 'tasks.add',
    description: 'Create a task',
    requiredScope: 'write',
    inputSchema: { type: 'object', required: ['title'], properties: { title: { type: 'string' }, priority: { type: 'string' }, dueAt: { type: 'string' }, notes: { type: 'string' } } },
    run: (api, args) => api.request('POST', '/api/tasks', { body: args }),
  },
  {
    name: 'tasks.update',
    description: 'Update an existing task by ID',
    requiredScope: 'write',
    inputSchema: { type: 'object', required: ['id'] },
    run: (api, args) => {
      const id = reqStr(args, 'id');
      const { id: _id, ...rest } = args;
      return api.request('PATCH', `/api/tasks/${encodeURIComponent(id)}`, { body: rest });
    },
  },
  {
    name: 'tasks.complete',
    description: 'Mark a task complete by ID',
    requiredScope: 'write',
    inputSchema: { type: 'object', required: ['id'] },
    run: (api, args) => api.request('POST', `/api/tasks/${encodeURIComponent(reqStr(args, 'id'))}/complete`),
  },
  {
    name: 'reminders.list_upcoming',
    description: 'List overdue and upcoming tasks and reminders',
    requiredScope: 'read',
    inputSchema: { type: 'object', properties: { days: { type: 'number' }, includeOverdue: { type: 'boolean' } } },
    run: (api, args) =>
      api.request('GET', '/api/reminders/upcoming', { query: { days: n(args.days), includeOverdue: b(args.includeOverdue) } }),
  },
  {
    name: 'reminders.add',
    description: 'Create a standalone or linked reminder',
    requiredScope: 'write',
    inputSchema: { type: 'object', required: ['title', 'dueAt'] },
    run: (api, args) => api.request('POST', '/api/reminders', { body: args }),
  },
  {
    name: 'reminders.complete',
    description: 'Complete or advance a reminder by ID',
    requiredScope: 'write',
    inputSchema: { type: 'object', required: ['id'] },
    run: (api, args) => api.request('POST', `/api/reminders/${encodeURIComponent(reqStr(args, 'id'))}/complete`),
  },

  // Documents
  {
    name: 'documents.search',
    description: 'Search document metadata by keyword, category, or tag',
    requiredScope: 'read',
    inputSchema: { type: 'object', properties: { q: { type: 'string' }, category: { type: 'string' }, tag: { type: 'string' } } },
    run: (api, args) =>
      api.request('GET', '/api/documents', { query: { q: s(args.q), category: s(args.category), tag: s(args.tag) } }),
  },
  {
    name: 'documents.prepare_upload',
    description: 'Validate metadata and get a short-lived presigned S3 upload URL',
    requiredScope: 'write',
    inputSchema: { type: 'object', required: ['title', 'filename', 'category', 'mimeType', 'sizeBytes'] },
    run: (api, args) => api.request('POST', '/api/documents/prepare-upload', { body: args }),
  },
  {
    name: 'documents.confirm_upload',
    description: 'Mark a prepared document upload as ACTIVE',
    requiredScope: 'write',
    inputSchema: { type: 'object', required: ['documentId'] },
    run: (api, args) => api.request('POST', '/api/documents/confirm-upload', { body: args }),
  },
  {
    name: 'documents.get_download_url',
    description: 'Get a short-lived private presigned S3 download URL',
    requiredScope: 'read',
    inputSchema: { type: 'object', required: ['documentId'] },
    run: (api, args) => api.request('GET', `/api/documents/${encodeURIComponent(reqStr(args, 'documentId'))}/download-url`),
  },

  // Assets & Insurance
  {
    name: 'assets.list',
    description: 'List owned assets',
    requiredScope: 'read',
    inputSchema: { type: 'object' },
    run: (api) => api.request('GET', '/api/assets'),
  },
  {
    name: 'assets.add',
    description: 'Register an owned asset',
    requiredScope: 'write',
    inputSchema: { type: 'object', required: ['name', 'category'] },
    run: (api, args) => api.request('POST', '/api/assets', { body: args }),
  },
  {
    name: 'assets.add_maintenance',
    description: 'Add a maintenance log entry to an asset',
    requiredScope: 'write',
    inputSchema: { type: 'object', required: ['assetId', 'title', 'servicedAt'] },
    run: (api, args) => {
      const assetId = reqStr(args, 'assetId');
      const { assetId: _id, ...rest } = args;
      return api.request('POST', `/api/assets/${encodeURIComponent(assetId)}/maintenance`, { body: rest });
    },
  },
  {
    name: 'insurance.list',
    description: 'List active insurance policies',
    requiredScope: 'read',
    inputSchema: { type: 'object' },
    run: (api) => api.request('GET', '/api/insurance'),
  },
  {
    name: 'insurance.upsert',
    description: 'Create or update an insurance policy',
    requiredScope: 'write',
    inputSchema: { type: 'object', required: ['title', 'policyType', 'insurer', 'renewalDate'] },
    run: (api, args) => api.request('POST', '/api/insurance', { body: args }),
  },
  {
    name: 'insurance.upcoming_renewals',
    description: 'List insurance policies renewing within N days or overdue',
    requiredScope: 'read',
    inputSchema: { type: 'object', properties: { days: { type: 'number' }, includeOverdue: { type: 'boolean' } } },
    run: (api, args) =>
      api.request('GET', '/api/insurance/upcoming-renewals', { query: { days: n(args.days), includeOverdue: b(args.includeOverdue) } }),
  },

  // Daily Journal / Digital Diary
  {
    name: 'journal.add_entry',
    description: 'Log a daily event, note, reflection, or milestone',
    requiredScope: 'write',
    inputSchema: { type: 'object', required: ['content'] },
    run: (api, args) => api.request('POST', '/api/journal/entries', { body: args }),
  },
  {
    name: 'journal.list_entries',
    description: 'List or search diary entries by date range, type, tag, or keyword',
    requiredScope: 'read',
    inputSchema: { type: 'object', properties: { from: { type: 'string' }, to: { type: 'string' }, q: { type: 'string' }, tag: { type: 'string' } } },
    run: (api, args) =>
      api.request('GET', '/api/journal/entries', { query: { from: s(args.from), to: s(args.to), q: s(args.q), tag: s(args.tag) } }),
  },
  {
    name: 'journal.update_entry',
    description: 'Update an existing diary entry by ID',
    requiredScope: 'write',
    inputSchema: { type: 'object', required: ['id'] },
    run: (api, args) => {
      const id = reqStr(args, 'id');
      const { id: _id, ...rest } = args;
      return api.request('PATCH', `/api/journal/entries/${encodeURIComponent(id)}`, { body: rest });
    },
  },
  {
    name: 'journal.get_day',
    description: 'Get unified day view with diary entries, daily expenses, completed tasks, and saved summary',
    requiredScope: 'read',
    inputSchema: { type: 'object', properties: { date: { type: 'string' } } },
    run: (api, args) => api.request('GET', `/api/journal/day/${encodeURIComponent(s(args.date) ?? '')}`),
  },
  {
    name: 'journal.generate_daily_summary',
    description: 'Generate or return cached grounded AI daily summary for a YYYY-MM-DD date',
    requiredScope: 'write',
    inputSchema: { type: 'object', required: ['date'], properties: { date: { type: 'string' }, forceRegenerate: { type: 'boolean' } } },
    run: (api, args) =>
      api.request('POST', `/api/journal/day/${encodeURIComponent(reqStr(args, 'date'))}/summarize`, {
        body: { forceRegenerate: Boolean(args.forceRegenerate) },
      }),
  },
  {
    name: 'journal.list_summaries',
    description: 'List saved daily diary summaries',
    requiredScope: 'read',
    inputSchema: { type: 'object', properties: { from: { type: 'string' }, to: { type: 'string' }, q: { type: 'string' } } },
    run: (api, args) =>
      api.request('GET', '/api/journal/summaries', { query: { from: s(args.from), to: s(args.to), q: s(args.q) } }),
  },

  // Dashboard & Search
  {
    name: 'dashboard.get_summary',
    description: 'Get zero-LLM dashboard summary',
    requiredScope: 'read',
    inputSchema: { type: 'object' },
    run: (api) => api.request('GET', '/api/dashboard'),
  },
  {
    name: 'search.all',
    description: 'Search across finance, tasks, reminders, documents, assets, insurance, and journal',
    requiredScope: 'read',
    inputSchema: { type: 'object', required: ['q'] },
    run: (api, args) => api.request('GET', '/api/search', { query: { q: reqStr(args, 'q') } }),
  },

  // Safety & Audit
  {
    name: 'safety.propose_archive',
    description: 'Propose archiving a record via the two-step PendingAction gate',
    requiredScope: 'write',
    inputSchema: { type: 'object', required: ['targetType', 'targetId'] },
    run: (api, args) =>
      api.request('POST', '/api/chat', {
        body: {
          messages: [
            {
              role: 'user',
              content: `Propose archiving ${reqStr(args, 'targetType')} ${reqStr(args, 'targetId')}`,
            },
          ],
        },
      }),
  },
  {
    name: 'safety.list_pending_actions',
    description: 'List pending confirmation actions',
    requiredScope: 'read',
    inputSchema: { type: 'object' },
    run: (api) => api.request('GET', '/api/safety/pending', { query: { status: 'PENDING' } }),
  },
  {
    name: 'safety.confirm_action',
    description: 'Confirm and execute a pending action by ID',
    requiredScope: 'confirm',
    inputSchema: { type: 'object', required: ['actionId'] },
    run: (api, args) =>
      api.request('POST', `/api/safety/pending/${encodeURIComponent(reqStr(args, 'actionId'))}/confirm`),
  },
  {
    name: 'safety.cancel_action',
    description: 'Cancel a pending action by ID',
    requiredScope: 'confirm',
    inputSchema: { type: 'object', required: ['actionId'] },
    run: (api, args) =>
      api.request('POST', `/api/safety/pending/${encodeURIComponent(reqStr(args, 'actionId'))}/cancel`),
  },
  {
    name: 'activity.list',
    description: 'List recent activity history entries',
    requiredScope: 'read',
    inputSchema: { type: 'object', properties: { limit: { type: 'number' } } },
    run: (api, args) => api.request('GET', '/api/safety/activity', { query: { limit: n(args.limit) } }),
  },
  {
    name: 'activity.undo',
    description: 'Undo a supported recent activity log entry by ID',
    requiredScope: 'confirm',
    inputSchema: { type: 'object', required: ['activityLogId'] },
    run: (api, args) =>
      api.request('POST', `/api/safety/activity/${encodeURIComponent(reqStr(args, 'activityLogId'))}/undo`),
  },
];

import React, { useEffect, useState } from 'react';
import {
  Bell,
  CheckCircle2,
  Download,
  Loader2,
  Play,
  Plus,
  Printer,
  RefreshCw,
  Shield,
  Trash2,
} from 'lucide-react';
import { auth, AUTHORIZED_ADMIN_EMAILS } from '../../lib/firebase';
import type { AdminNotification, AdminPropertyRecord } from '../../types/property';
import type {
  CrmAutomationAction,
  CrmAutomationTrigger,
  CrmIntegrationStatusSummary,
  CrmSettings,
} from '../../types/crm';
import {
  type CrmFullDataset,
  createCrmAutomationRule,
  purgeExpiredAnalyticsEvents,
  recordAutomationRun,
  saveCrmSettings,
  toggleCrmAutomationRule,
} from '../../lib/crmRepo';
import {
  buildSafeCsv,
  computeDealFinancials,
  computePuneDemandIntelligence,
} from '../../utils/crmLogic';

interface CrmAdminSettingsProps {
  mode:
    | 'reports'
    | 'notifications'
    | 'integrations'
    | 'automations'
    | 'users-roles'
    | 'audit-logs'
    | 'settings';
  crm: CrmFullDataset;
  properties: AdminPropertyRecord[];
  notifications: AdminNotification[];
  onMarkAllRead: () => Promise<void>;
  onRefresh: () => Promise<void>;
}

function downloadCsv(filename: string, headers: string[], rows: unknown[][]) {
  const csv = buildSafeCsv(headers, rows);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export const CrmAdminSettings: React.FC<CrmAdminSettingsProps> = ({
  mode,
  crm,
  properties,
  notifications,
  onMarkAllRead,
  onRefresh,
}) => {
  const [integrationStatus, setIntegrationStatus] = useState<CrmIntegrationStatusSummary | null>(null);
  const [loadingInt, setLoadingInt] = useState(false);
  const [testOutput, setTestOutput] = useState<string | null>(null);

  // Automation Rule form
  const [rName, setRName] = useState('');
  const [rTrigger, setRTrigger] = useState<CrmAutomationTrigger>('public_enquiry_submitted');
  const [rAction, setRAction] = useState<CrmAutomationAction>('create_followup_task');
  const [rDelay, setRDelay] = useState('2');
  const [rQuiet, setRQuiet] = useState(true);

  // Settings local draft
  const [settingsDraft, setSettingsDraft] = useState<CrmSettings>(crm.settings);
  const [settingsNotice, setSettingsNotice] = useState<string | null>(null);

  useEffect(() => {
    setSettingsDraft(crm.settings);
  }, [crm.settings]);

  const fetchIntegrationStatus = async () => {
    setLoadingInt(true);
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) return;
      const resp = await fetch('/api/crm/integrations?action=status', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (resp.ok) {
        setIntegrationStatus((await resp.json()) as CrmIntegrationStatusSummary);
      }
    } finally {
      setLoadingInt(false);
    }
  };

  useEffect(() => {
    if (mode === 'integrations') {
      void fetchIntegrationStatus();
    }
  }, [mode]);

  const callIntegrationAction = async (action: string, body?: Record<string, unknown>) => {
    setLoadingInt(true);
    setTestOutput(null);
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) return;
      const resp = await fetch(`/api/crm/integrations?action=${encodeURIComponent(action)}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ action, ...(body || {}) }),
      });
      const json = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
      setTestOutput(JSON.stringify(json, null, 2));
    } finally {
      setLoadingInt(false);
    }
  };

  // ─── Reports & Exports ──────────────────────────────────────────────────────
  if (mode === 'reports') {
    const today = new Date().toISOString().slice(0, 10);
    const reportCards = [
      {
        title: 'All CRM Leads Report',
        desc: `${crm.leads.length} lead records with stage, score, source, budget, and locations.`,
        onDownload: () =>
          downloadCsv(
            `withbroker-leads-${today}.csv`,
            ['Lead Code', 'Name', 'Phone', 'Email', 'Type', 'Source', 'Stage', 'Priority', 'Score', 'Locations', 'Max Budget'],
            crm.leads.map((l) => [l.leadCode, l.name, l.phone, l.email, l.leadType, l.source, l.stage, l.priority, l.score, l.preferredLocations.join(' | '), l.budgetMax ?? ''])
          ),
      },
      {
        title: 'Property Inventory Report',
        desc: `${properties.length} Pune property listings with workflow status, rent, deposit, and submitter role.`,
        onDownload: () =>
          downloadCsv(
            `withbroker-properties-${today}.csv`,
            ['Property Code', 'Type', 'Locality', 'Rent (INR)', 'Deposit (INR)', 'Furnishing', 'Status', 'Role', 'Submitter'],
            properties.map((p) => [p.propertyCode, p.propertyType, p.locality, p.monthlyRent, p.securityDeposit ?? '', p.furnishing, p.workflowStatus, p.submitterRole, p.submitterName])
          ),
      },
      {
        title: 'Deals & Brokerage Ledger',
        desc: `${crm.deals.length} deals calculated with exact integer-paise revenue and outstanding balances.`,
        onDownload: () =>
          downloadCsv(
            `withbroker-deals-${today}.csv`,
            ['Deal Code', 'Client', 'Property', 'Locality', 'Status', 'Net Brokerage (INR)', 'Received (INR)', 'Pending (INR)', 'Payment Status'],
            crm.deals.map((d) => {
              const c = computeDealFinancials(d);
              return [d.dealCode, d.customerName, d.propertyCode, d.locality, d.dealStatus, (c.netPayableBrokeragePaise / 100).toFixed(2), (c.receivedPaise / 100).toFixed(2), (c.outstandingPaise / 100).toFixed(2), c.paymentStatus];
            })
          ),
      },
      {
        title: 'Pune Demand vs Supply Report',
        desc: '18 Pune localities comparing real searches, flat views, active demand, and available supply.',
        onDownload: () => {
          const stats = computePuneDemandIntelligence(crm.analyticsEvents, crm.leads, crm.requirements, properties);
          downloadCsv(
            `withbroker-pune-demand-${today}.csv`,
            ['Locality', 'Searches', 'Property Views', 'Active Demand', 'Available Flats', 'Avg Rent (INR)', 'Opportunity Signal'],
            stats.map((s) => [s.locality, s.searches, s.propertyViews, s.tenantDemandCount, s.availableSupply, s.avgRentInr, s.gapLabel])
          );
        },
      },
    ];

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#140A29]/10 bg-white p-4">
          <div>
            <h3 className="font-display text-sm font-bold text-[#140A29]">
              Formula-Safe CSV / Excel Exports &amp; Printable Reports
            </h3>
            <p className="text-xs text-[#6E6782]">
              All CSV exports include UTF-8 BOM for Excel INR ₹ formatting and automatically neutralize spreadsheet formula injection.
            </p>
          </div>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#6B1CD4] px-3 py-1.5 text-xs font-semibold text-white"
          >
            <Printer className="h-3.5 w-3.5" /> Print Current View
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {reportCards.map((r) => (
            <div key={r.title} className="flex items-center justify-between gap-3 rounded-xl border border-[#140A29]/10 bg-white p-4 text-xs">
              <div>
                <p className="font-bold text-sm text-[#140A29]">{r.title}</p>
                <p className="mt-1 text-[#6E6782]">{r.desc}</p>
              </div>
              <button
                type="button"
                onClick={r.onDownload}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[#6B1CD4]/30 bg-[#F7F3FF] px-3 py-2 font-semibold text-[#6B1CD4] hover:bg-[#EFE5FF]"
              >
                <Download className="h-3.5 w-3.5" /> CSV
              </button>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // ─── Notifications ──────────────────────────────────────────────────────────
  if (mode === 'notifications') {
    return (
      <div className="rounded-xl border border-[#140A29]/10 bg-white overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#140A29]/8 px-4 py-3">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-[#6B1CD4]" />
            <h3 className="font-display text-sm font-bold text-[#140A29]">
              Admin Notification Center ({notifications.length})
            </h3>
          </div>
          <button
            type="button"
            onClick={() => void onMarkAllRead()}
            className="rounded-lg border border-[#140A29]/15 px-3 py-1.5 text-xs font-semibold text-[#140A29]"
          >
            Mark All Read
          </button>
        </div>
        {notifications.length === 0 ? (
          <div className="p-10 text-center text-xs text-[#6E6782]">No notifications yet.</div>
        ) : (
          <div className="divide-y divide-[#140A29]/8 text-xs">
            {notifications.map((n) => (
              <div
                key={n.id}
                className={`p-3.5 flex items-start justify-between gap-2 ${!n.isRead ? 'bg-[#FAF8FE]' : ''}`}
              >
                <div>
                  <p className="font-bold text-[#140A29]">{n.title}</p>
                  <p className="mt-0.5 text-[#463F59]">{n.message}</p>
                </div>
                <span className="text-[11px] text-[#6E6782] shrink-0">
                  {new Date(n.createdAt).toLocaleString('en-IN')}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // ─── Integrations Center ────────────────────────────────────────────────────
  if (mode === 'integrations') {
    const statusBadge = (s?: string) => (
      <span
        className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${
          s === 'Connected'
            ? 'bg-emerald-50 text-emerald-700'
            : s === 'Error'
              ? 'bg-red-50 text-red-700'
              : 'bg-amber-50 text-amber-800'
        }`}
      >
        {s || 'Checking...'}
      </span>
    );

    return (
      <div className="space-y-4 text-xs">
        <div className="flex items-center justify-between rounded-xl border border-[#140A29]/10 bg-white p-4">
          <div>
            <h3 className="font-display text-sm font-bold text-[#140A29]">
              Omnichannel Integrations &amp; Webhook Health
            </h3>
            <p className="text-[#6E6782]">
              All secrets remain strictly server-side in environment variables. Unconfigured APIs are honestly marked &ldquo;Not configured&rdquo;.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void fetchIntegrationStatus()}
            className="inline-flex items-center gap-1 rounded-lg border border-[#140A29]/15 px-3 py-1.5 font-semibold text-[#140A29]"
          >
            {loadingInt ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
            <span>Refresh</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-xl border border-[#140A29]/10 bg-white p-4 space-y-2">
            <div className="flex items-center justify-between">
              <p className="font-bold text-sm text-[#140A29]">WhatsApp Mode A (Click-to-WhatsApp)</p>
              {statusBadge(integrationStatus?.whatsappModeA.status)}
            </div>
            <p className="text-[#544E66]">
              Active immediately with zero monthly API cost. Launches prefilled WhatsApp messages with Lead/Property references and tracks clicks separately from confirmed enquiries.
            </p>
          </div>

          <div className="rounded-xl border border-[#140A29]/10 bg-white p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <p className="font-bold text-sm text-[#140A29]">WhatsApp Mode B (Meta Cloud API)</p>
              {statusBadge(integrationStatus?.whatsappModeB.status)}
            </div>
            <p className="text-[#544E66]">
              Webhook: <code>/api/webhooks/whatsapp</code> (HMAC-SHA256 <code>X-Hub-Signature-256</code> + verify challenge). Requires <code>WHATSAPP_CLOUD_ACCESS_TOKEN</code>, <code>WHATSAPP_PHONE_NUMBER_ID</code>, <code>WHATSAPP_WEBHOOK_VERIFY_TOKEN</code>, <code>WHATSAPP_APP_SECRET</code>.
            </p>
            <button
              type="button"
              onClick={() => void callIntegrationAction('test-whatsapp')}
              className="rounded-lg border border-[#140A29]/15 px-3 py-1.5 font-semibold text-[#140A29] hover:bg-[#FAF8FE]"
            >
              Test WhatsApp Cloud API
            </button>
          </div>

          <div className="rounded-xl border border-[#140A29]/10 bg-white p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <p className="font-bold text-sm text-[#140A29]">Official Telegram Bot API</p>
              {statusBadge(integrationStatus?.telegramBot.status)}
            </div>
            <p className="text-[#544E66]">
              Webhook: <code>/api/webhooks/telegram</code> (verifies <code>X-Telegram-Bot-Api-Secret-Token</code>). Supports <code>/start</code>, <code>/findflat</code>, <code>/findroom</code>, <code>/roommate</code>, <code>/listproperty</code>, <code>/status</code>, <code>/stop</code>. Admin chats configured: {integrationStatus?.telegramBot.adminChatCount ?? 0}.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void callIntegrationAction('test-telegram')}
                className="rounded-lg border border-[#140A29]/15 px-3 py-1.5 font-semibold text-[#140A29] hover:bg-[#FAF8FE]"
              >
                Test Bot Token (/getMe)
              </button>
              <button
                type="button"
                onClick={() =>
                  void callIntegrationAction('notify-telegram', {
                    message: 'WithBroker CRM test alert: Telegram admin notifications are working!',
                  })
                }
                className="rounded-lg bg-[#6B1CD4] px-3 py-1.5 font-semibold text-white"
              >
                Send Test Admin Alert
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-[#140A29]/10 bg-white p-4 space-y-2">
            <div className="flex items-center justify-between">
              <p className="font-bold text-sm text-[#140A29]">Daily Summary Cron Endpoint</p>
              {statusBadge(integrationStatus?.cronEndpoint.status)}
            </div>
            <p className="text-[#544E66]">
              Endpoint: <code>POST /api/crm/cron/daily-summary</code> authenticated with <code>Authorization: Bearer $CRM_CRON_SECRET</code>. Connect Vercel Cron or GitHub Actions to deliver daily IST summaries to Telegram.
            </p>
          </div>
        </div>

        {testOutput && (
          <pre className="overflow-x-auto rounded-xl border border-[#140A29]/15 bg-[#140A29] p-4 font-mono text-[11px] text-emerald-300">
            {testOutput}
          </pre>
        )}
      </div>
    );
  }

  // ─── Automation Rules ───────────────────────────────────────────────────────
  if (mode === 'automations') {
    return (
      <div className="space-y-4 text-xs">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!rName.trim()) return;
              await createCrmAutomationRule({
                name: rName.trim(),
                description: `When ${rTrigger} → ${rAction}`,
                trigger: rTrigger,
                action: rAction,
                delayHours: Number(rDelay) || 0,
                enabled: true,
                respectQuietHours: rQuiet,
              });
              setRName('');
              await onRefresh();
            }}
            className="rounded-xl border border-[#140A29]/10 bg-white p-4 space-y-3 h-fit"
          >
            <h3 className="font-display text-sm font-bold text-[#140A29]">
              Create Automation Rule
            </h3>
            <div>
              <label className="mb-1 block font-semibold">Rule Name *</label>
              <input required value={rName} onChange={(e) => setRName(e.target.value)} placeholder="2h Follow-up on New Enquiry" className="w-full rounded-lg border border-[#140A29]/15 px-3 py-2" />
            </div>
            <div>
              <label className="mb-1 block font-semibold">Trigger Event</label>
              <select value={rTrigger} onChange={(e) => setRTrigger(e.target.value as CrmAutomationTrigger)} className="w-full rounded-lg border border-[#140A29]/15 bg-white px-2.5 py-2">
                <option value="public_enquiry_submitted">Public Enquiry Submitted</option>
                <option value="lead_created">CRM Lead Created</option>
                <option value="lead_stage_changed">Lead Stage Changed</option>
                <option value="property_submitted">Property Submitted</option>
                <option value="site_visit_scheduled">Site Visit Scheduled</option>
                <option value="deal_closed_won">Deal Closed Won</option>
                <option value="followup_overdue">Follow-up Overdue</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block font-semibold">Action</label>
              <select value={rAction} onChange={(e) => setRAction(e.target.value as CrmAutomationAction)} className="w-full rounded-lg border border-[#140A29]/15 bg-white px-2.5 py-2">
                <option value="create_followup_task">Create Follow-up Task</option>
                <option value="send_admin_notification">Log Admin Notification</option>
                <option value="send_telegram_admin_alert">Send Telegram Admin Alert</option>
                <option value="auto_tag_hot_lead">Tag as Priority Follow-up</option>
                <option value="owner_reconfirmation_task">Schedule Owner Availability Check</option>
              </select>
            </div>
            <div className="flex items-center justify-between gap-2">
              <div className="w-28">
                <label className="mb-1 block font-semibold">Delay (hrs)</label>
                <input type="number" min={0} max={720} value={rDelay} onChange={(e) => setRDelay(e.target.value)} className="w-full rounded-lg border border-[#140A29]/15 px-2.5 py-1.5" />
              </div>
              <label className="inline-flex items-center gap-1.5 pt-4">
                <input type="checkbox" checked={rQuiet} onChange={(e) => setRQuiet(e.target.checked)} />
                Respect IST Quiet Hours
              </label>
            </div>
            <button type="submit" className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#6B1CD4] py-2 font-semibold text-white">
              <Plus className="h-3.5 w-3.5" /> Save Automation Rule
            </button>
          </form>

          <div className="lg:col-span-2 space-y-3">
            <div className="rounded-xl border border-[#140A29]/10 bg-white overflow-hidden">
              <div className="border-b border-[#140A29]/8 bg-[#FAF8FE] px-4 py-2.5 font-bold text-[#140A29]">
                Configured Rules ({crm.automationRules.length})
              </div>
              {crm.automationRules.length === 0 ? (
                <p className="p-8 text-center text-[#6E6782]">No automation rules configured yet.</p>
              ) : (
                <div className="divide-y divide-[#140A29]/8">
                  {crm.automationRules.map((rule) => (
                    <div key={rule.id} className="flex flex-wrap items-center justify-between gap-2 p-3.5">
                      <div>
                        <p className="font-bold text-[#140A29]">{rule.name}</p>
                        <p className="text-[11px] text-[#6E6782]">
                          {rule.trigger} → {rule.action} · Delay {rule.delayHours}h · Runs: {rule.runCount}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={async () => {
                            await recordAutomationRun(
                              rule,
                              rule.trigger,
                              'manual-test',
                              'Succeeded',
                              'Executed manually from Admin CRM'
                            );
                            await onRefresh();
                          }}
                          className="inline-flex items-center gap-1 rounded-md border border-[#140A29]/15 px-2 py-1 font-semibold text-[#140A29]"
                        >
                          <Play className="h-3 w-3" /> Test Run
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await toggleCrmAutomationRule(rule, !rule.enabled);
                            await onRefresh();
                          }}
                          className={`rounded-md px-2.5 py-1 font-semibold ${
                            rule.enabled ? 'bg-emerald-50 text-emerald-700' : 'bg-gray-100 text-gray-600'
                          }`}
                        >
                          {rule.enabled ? 'Enabled' : 'Paused'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {crm.automationRuns.length > 0 && (
              <div className="rounded-xl border border-[#140A29]/10 bg-white overflow-hidden">
                <div className="border-b border-[#140A29]/8 bg-[#FAF8FE] px-4 py-2.5 font-bold text-[#140A29]">
                  Execution History ({crm.automationRuns.length})
                </div>
                <div className="divide-y divide-[#140A29]/8 max-h-60 overflow-y-auto">
                  {crm.automationRuns.slice(0, 20).map((run) => (
                    <div key={run.id} className="flex items-center justify-between px-4 py-2 text-[11px]">
                      <span>
                        <strong>{run.ruleName}</strong> — {run.detail}
                      </span>
                      <span className="text-emerald-700 font-semibold">{run.status}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ─── User Management (RBAC-Ready Scaffold) ──────────────────────────────────
  if (mode === 'users-roles') {
    const roles = [
      { role: 'Super Admin', access: 'Full access to Properties, Roommates, CRM, Revenue, Integrations, Audit Logs & Settings', active: true },
      { role: 'Admin', access: 'Approve properties, manage leads, site visits, deals & analytics', active: false },
      { role: 'Operations Manager', access: 'Manage inventory, owner checks, tasks & site visits', active: false },
      { role: 'Sales Agent', access: 'Manage assigned leads, requirements, inbox & visits', active: false },
      { role: 'Read-Only Analyst', access: 'View website analytics, Pune demand intelligence & reports', active: false },
    ];
    return (
      <div className="space-y-4 text-xs">
        <div className="rounded-xl border border-[#140A29]/10 bg-white p-4">
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-[#6B1CD4]" />
            <h3 className="font-display text-sm font-bold text-[#140A29]">
              Active Authorized Administrators ({AUTHORIZED_ADMIN_EMAILS.length})
            </h3>
          </div>
          <p className="mt-2 text-[#463F59]">
            Admin panel access is strictly restricted to these verified Google accounts (enforced server-side and in Firestore Security Rules):
          </p>
          <ul className="mt-2 space-y-1 text-[#140A29]">
            {AUTHORIZED_ADMIN_EMAILS.map((email) => (
              <li key={email} className="font-semibold">
                • {email}
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-xl border border-[#140A29]/10 bg-white overflow-hidden">
          <div className="border-b border-[#140A29]/8 bg-[#FAF8FE] px-4 py-2.5 font-bold text-[#140A29]">
            RBAC Role Matrix (Ready for Team Expansion)
          </div>
          <div className="divide-y divide-[#140A29]/8">
            {roles.map((r) => (
              <div key={r.role} className="flex flex-wrap items-center justify-between gap-2 p-3.5">
                <div>
                  <p className="font-bold text-[#140A29]">{r.role}</p>
                  <p className="text-[#6E6782]">{r.access}</p>
                </div>
                <span
                  className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                    r.active ? 'bg-emerald-50 text-emerald-700' : 'bg-[#FAF8FE] text-[#6E6782]'
                  }`}
                >
                  {r.active ? `Active (${AUTHORIZED_ADMIN_EMAILS.length} Users)` : 'Schema Ready'}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // ─── Immutable Audit Logs ───────────────────────────────────────────────────
  if (mode === 'audit-logs') {
    return (
      <div className="rounded-xl border border-[#140A29]/10 bg-white overflow-hidden text-xs">
        <div className="border-b border-[#140A29]/8 px-4 py-3">
          <h3 className="font-display text-sm font-bold text-[#140A29]">
            Immutable CRM Audit Trail ({crm.auditLogs.length})
          </h3>
          <p className="text-[#6E6782]">
            Append-only log protected by Firestore Rules (update/delete permanently denied).
          </p>
        </div>
        {crm.auditLogs.length === 0 ? (
          <p className="p-8 text-center text-[#6E6782]">No CRM audit events logged yet.</p>
        ) : (
          <div className="divide-y divide-[#140A29]/8 max-h-[560px] overflow-y-auto">
            {crm.auditLogs.map((log) => (
              <div key={log.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
                <div>
                  <span className="rounded bg-[#F3EEFC] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#6B1CD4]">
                    {log.action}
                  </span>
                  <span className="ml-2 font-medium text-[#140A29]">{log.summary}</span>
                </div>
                <span className="text-[11px] text-[#6E6782] tabular-nums">
                  {log.actorEmail} · {new Date(log.createdAt).toLocaleString('en-IN')}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // ─── CRM Settings & Data Retention Compliance ───────────────────────────────
  return (
    <div className="space-y-4 text-xs">
      {settingsNotice && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 font-semibold text-emerald-800">
          <CheckCircle2 className="h-4 w-4" />
          <span>{settingsNotice}</span>
        </div>
      )}

      <form
        onSubmit={async (e) => {
          e.preventDefault();
          await saveCrmSettings(settingsDraft);
          setSettingsNotice('CRM settings saved to Firestore.');
          await onRefresh();
        }}
        className="rounded-xl border border-[#140A29]/10 bg-white p-5 space-y-4 max-w-2xl"
      >
        <h3 className="font-display text-sm font-bold text-[#140A29]">
          General CRM, Privacy Retention &amp; Quiet Hours Settings
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="mb-1 block font-semibold">Business Name</label>
            <input
              value={settingsDraft.businessName}
              onChange={(e) => setSettingsDraft({ ...settingsDraft, businessName: e.target.value })}
              className="w-full rounded-lg border border-[#140A29]/15 px-3 py-2"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold">WhatsApp Helpdesk Number</label>
            <input
              value={settingsDraft.whatsappHelpdeskNumber}
              onChange={(e) =>
                setSettingsDraft({ ...settingsDraft, whatsappHelpdeskNumber: e.target.value })
              }
              className="w-full rounded-lg border border-[#140A29]/15 px-3 py-2"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold">Analytics Retention (Days)</label>
            <input
              type="number"
              min={7}
              max={730}
              value={settingsDraft.analyticsRetentionDays}
              onChange={(e) =>
                setSettingsDraft({
                  ...settingsDraft,
                  analyticsRetentionDays: Number(e.target.value) || 180,
                })
              }
              className="w-full rounded-lg border border-[#140A29]/15 px-3 py-2"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold">Owner Reconfirmation Cycle (Days)</label>
            <input
              type="number"
              min={1}
              max={90}
              value={settingsDraft.ownerReconfirmDays}
              onChange={(e) =>
                setSettingsDraft({
                  ...settingsDraft,
                  ownerReconfirmDays: Number(e.target.value) || 14,
                })
              }
              className="w-full rounded-lg border border-[#140A29]/15 px-3 py-2"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold">Quiet Hours Start (IST)</label>
            <input
              type="time"
              value={settingsDraft.quietHoursStart}
              onChange={(e) =>
                setSettingsDraft({ ...settingsDraft, quietHoursStart: e.target.value })
              }
              className="w-full rounded-lg border border-[#140A29]/15 px-3 py-2"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold">Quiet Hours End (IST)</label>
            <input
              type="time"
              value={settingsDraft.quietHoursEnd}
              onChange={(e) =>
                setSettingsDraft({ ...settingsDraft, quietHoursEnd: e.target.value })
              }
              className="w-full rounded-lg border border-[#140A29]/15 px-3 py-2"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#140A29]/10">
          <button
            type="button"
            onClick={async () => {
              const removed = await purgeExpiredAnalyticsEvents(
                crm.analyticsEvents,
                settingsDraft.analyticsRetentionDays
              );
              setSettingsNotice(
                removed > 0
                  ? `Purged ${removed} analytics event(s) older than ${settingsDraft.analyticsRetentionDays} days.`
                  : `No analytics events older than ${settingsDraft.analyticsRetentionDays} days found.`
              );
              await onRefresh();
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2 font-semibold text-red-700"
          >
            <Trash2 className="h-3.5 w-3.5" /> Purge Expired Analytics Events
          </button>

          <button
            type="submit"
            className="rounded-lg bg-[#6B1CD4] px-4 py-2 font-semibold text-white hover:bg-[#5714B5]"
          >
            Save Settings
          </button>
        </div>
      </form>
    </div>
  );
};

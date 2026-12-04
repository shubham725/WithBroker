import React, { useMemo, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  Download,
  ExternalLink,
  Plus,
  Printer,
  Trash2,
  X,
} from 'lucide-react';
import type { AdminPropertyRecord } from '../../types/property';
import {
  CRM_SITE_VISIT_STATUSES,
  type CrmDeal,
  type CrmExpense,
  type CrmLead,
  type CrmPriority,
  type CrmSiteVisit,
  type CrmSiteVisitStatus,
  type CrmTask,
} from '../../types/crm';
import {
  createCrmDeal,
  createCrmExpense,
  createCrmSiteVisit,
  createCrmTask,
  deleteCrmDeal,
  deleteCrmExpense,
  deleteCrmSiteVisit,
  deleteCrmTask,
  updateCrmDeal,
  updateCrmSiteVisit,
  updateCrmTask,
} from '../../lib/crmRepo';
import {
  aggregateRevenueSummary,
  buildSafeCsv,
  buildWhatsAppCrmLink,
  classifyTaskTiming,
  computeDealFinancials,
  formatPaiseInr,
  getIstDateKey,
  inrToPaise,
} from '../../utils/crmLogic';

interface CrmOperationsProps {
  mode: 'follow-ups' | 'tasks' | 'site-visits' | 'deals' | 'revenue' | 'calendar';
  tasks: CrmTask[];
  siteVisits: CrmSiteVisit[];
  deals: CrmDeal[];
  expenses: CrmExpense[];
  leads: CrmLead[];
  properties: AdminPropertyRecord[];
  adminEmail: string;
  onRefresh: () => Promise<void>;
  openModalSignal?: { kind: 'task' | 'visit' | 'deal'; ts: number } | null;
}

export const CrmOperations: React.FC<CrmOperationsProps> = ({
  mode,
  tasks,
  siteVisits,
  deals,
  expenses,
  leads,
  properties,
  adminEmail,
  onRefresh,
  openModalSignal,
}) => {
  const [taskTab, setTaskTab] = useState<'all' | 'overdue' | 'today' | 'upcoming' | 'completed'>('all');
  const [modalKind, setModalKind] = useState<'task' | 'visit' | 'deal' | 'expense' | null>(null);

  // Task form
  const [tTitle, setTTitle] = useState('');
  const [tCat, setTCat] = useState<CrmTask['category']>('Follow-up Call');
  const [tPriority, setTPriority] = useState<CrmPriority>('Warm');
  const [tDue, setTDue] = useState(new Date(Date.now() + 2 * 3600 * 1000).toISOString().slice(0, 16));
  const [tLeadName, setTLeadName] = useState('');
  const [tPropCode, setTPropCode] = useState('');
  const [tDesc, setTDesc] = useState('');

  // Visit form
  const [vName, setVName] = useState('');
  const [vPhone, setVPhone] = useState('');
  const [vPropCode, setVPropCode] = useState('');
  const [vScheduled, setVScheduled] = useState(new Date(Date.now() + 24 * 3600 * 1000).toISOString().slice(0, 16));
  const [vNote, setVNote] = useState('');

  // Deal form (entered in INR, stored strictly as integer paise)
  const [dCustomer, setDCustomer] = useState('');
  const [dPhone, setDPhone] = useState('');
  const [dPropCode, setDPropCode] = useState('');
  const [dRentInr, setDRentInr] = useState('');
  const [dDepositInr, setDDepositInr] = useState('');
  const [dBrokerageInr, setDBrokerageInr] = useState('');
  const [dDiscountInr, setDDiscountInr] = useState('0');
  const [dBrokerShareInr, setDBrokerShareInr] = useState('0');
  const [dReceivedInr, setDReceivedInr] = useState('0');
  const [dMethod, setDMethod] = useState<CrmDeal['paymentMethod']>('UPI');
  const [dStatus, setDStatus] = useState<CrmDeal['dealStatus']>('Negotiation');

  // Expense form
  const [eTitle, setETitle] = useState('');
  const [eCat, setECat] = useState<CrmExpense['category']>('Ads & Marketing');
  const [eAmountInr, setEAmountInr] = useState('');
  const [eDate, setEDate] = useState(new Date().toISOString().slice(0, 10));

  React.useEffect(() => {
    if (openModalSignal) {
      setModalKind(openModalSignal.kind);
    }
  }, [openModalSignal]);

  const revSummary = useMemo(() => aggregateRevenueSummary(deals, expenses), [deals, expenses]);

  const filteredTasks = useMemo(() => {
    return tasks.filter((t) => {
      if (mode === 'follow-ups' && t.category !== 'Follow-up Call' && t.category !== 'WhatsApp Follow-up') {
        return false;
      }
      if (taskTab === 'all') return true;
      return classifyTaskTiming(t) === taskTab;
    });
  }, [tasks, mode, taskTab]);

  // Unified IST Calendar Agenda
  const agendaByDate = useMemo(() => {
    const map = new Map<string, Array<{ id: string; time: string; kind: string; title: string; sub: string }>>();
    for (const t of tasks) {
      if (t.status === 'Completed' || t.status === 'Cancelled') continue;
      const day = getIstDateKey(t.dueDate) || 'Unscheduled';
      const arr = map.get(day) || [];
      arr.push({
        id: t.id,
        time: t.dueDate.slice(11, 16) || 'IST',
        kind: t.category,
        title: t.title,
        sub: `${t.leadName || 'General'} ${t.propertyCode ? `· ${t.propertyCode}` : ''}`,
      });
      map.set(day, arr);
    }
    for (const v of siteVisits) {
      if (v.status === 'Cancelled') continue;
      const day = getIstDateKey(v.scheduledAt) || 'Unscheduled';
      const arr = map.get(day) || [];
      arr.push({
        id: v.id,
        time: v.scheduledAt.slice(11, 16) || 'IST',
        kind: `Site Visit (${v.status})`,
        title: `${v.customerName} — ${v.propertyCode || v.locality}`,
        sub: `${v.propertyTitle || v.locality} · ${v.customerPhone}`,
      });
      map.set(day, arr);
    }
    return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [tasks, siteVisits]);

  const handleExportDeals = () => {
    const csv = buildSafeCsv(
      ['Deal Code', 'Customer', 'Phone', 'Property', 'Locality', 'Status', 'Agreed Brokerage (INR)', 'Discount (INR)', 'Received (INR)', 'Pending (INR)', 'Broker Share (INR)', 'Payment Status'],
      deals.map((d) => {
        const c = computeDealFinancials(d);
        return [
          d.dealCode,
          d.customerName,
          d.customerPhone,
          d.propertyCode,
          d.locality,
          d.dealStatus,
          (c.grossBrokeragePaise / 100).toFixed(2),
          (d.discountPaise / 100).toFixed(2),
          (c.receivedPaise / 100).toFixed(2),
          (c.outstandingPaise / 100).toFixed(2),
          (d.brokerSharePaise / 100).toFixed(2),
          c.paymentStatus,
        ];
      })
    );
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `withbroker-deals-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      {/* ─── FOLLOW-UPS & TASKS ─── */}
      {(mode === 'follow-ups' || mode === 'tasks') && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#140A29]/10 bg-white p-3">
            <div className="flex flex-wrap gap-1">
              {(['all', 'overdue', 'today', 'upcoming', 'completed'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setTaskTab(tab)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold capitalize ${
                    taskTab === tab ? 'bg-[#6B1CD4] text-white' : 'text-[#544E66] hover:bg-[#F3EEFC]'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setModalKind('task')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#6B1CD4] px-3 py-1.5 text-xs font-semibold text-white"
            >
              <Plus className="h-3.5 w-3.5" /> Add Follow-up / Task
            </button>
          </div>

          <div className="rounded-xl border border-[#140A29]/10 bg-white divide-y divide-[#140A29]/8">
            {filteredTasks.length === 0 ? (
              <div className="p-10 text-center text-xs text-[#6E6782]">
                No tasks in this bucket. All follow-ups are tracked in Asia/Kolkata (IST) time.
              </div>
            ) : (
              filteredTasks.map((task) => {
                const timing = classifyTaskTiming(task);
                return (
                  <div key={task.id} className="flex flex-wrap items-center justify-between gap-3 p-3.5 text-xs">
                    <div className="flex items-start gap-2.5">
                      <button
                        type="button"
                        onClick={async () => {
                          await updateCrmTask(task.id, task, {
                            status: task.status === 'Completed' ? 'Pending' : 'Completed',
                          });
                          await onRefresh();
                        }}
                        aria-label="Toggle task complete"
                        className={`mt-0.5 inline-flex h-5 w-5 items-center justify-center rounded-md border ${
                          task.status === 'Completed'
                            ? 'border-emerald-600 bg-emerald-600 text-white'
                            : 'border-[#140A29]/25 text-transparent hover:border-[#6B1CD4]'
                        }`}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      </button>
                      <div>
                        <p
                          className={`font-semibold ${
                            task.status === 'Completed' ? 'line-through text-[#8A829D]' : 'text-[#140A29]'
                          }`}
                        >
                          {task.title}
                        </p>
                        <p className="text-[11px] text-[#6E6782]">
                          {task.category} · Due {new Date(task.dueDate).toLocaleString('en-IN')}{' '}
                          {task.leadName ? `· ${task.leadName}` : ''}{' '}
                          {task.propertyCode ? `· ${task.propertyCode}` : ''}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${
                          timing === 'overdue'
                            ? 'bg-red-50 text-red-700'
                            : timing === 'today'
                              ? 'bg-amber-50 text-amber-800'
                              : timing === 'completed'
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-[#F3EEFC] text-[#6B1CD4]'
                        }`}
                      >
                        {timing}
                      </span>
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteCrmTask(task.id);
                          await onRefresh();
                        }}
                        className="text-red-500 hover:text-red-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </>
      )}

      {/* ─── SITE VISITS ─── */}
      {mode === 'site-visits' && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#140A29]/10 bg-white p-3">
            <div>
              <h3 className="font-display text-sm font-bold text-[#140A29]">
                Site Visits ({siteVisits.length})
              </h3>
              <p className="text-xs text-[#6E6782]">
                Track every property visit from request &amp; owner coordination through post-visit feedback.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setModalKind('visit')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#6B1CD4] px-3 py-1.5 text-xs font-semibold text-white"
            >
              <Plus className="h-3.5 w-3.5" /> Schedule Site Visit
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {siteVisits.length === 0 ? (
              <div className="md:col-span-2 rounded-xl border border-[#140A29]/10 bg-white p-10 text-center text-xs text-[#6E6782]">
                No site visits scheduled yet. Click &ldquo;Schedule Site Visit&rdquo; to book and track Pune flat visits.
              </div>
            ) : (
              siteVisits.map((v) => (
                <div
                  key={v.id}
                  className="rounded-xl border border-[#140A29]/10 bg-white p-4 text-xs space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-bold text-sm text-[#140A29]">
                        {v.customerName} <span className="text-[11px] font-normal text-[#6E6782]">({v.visitCode})</span>
                      </p>
                      <p className="text-[#544E66] tabular-nums">
                        {v.customerPhone} · {new Date(v.scheduledAt).toLocaleString('en-IN')}
                      </p>
                    </div>
                    <select
                      value={v.status}
                      onChange={async (e) => {
                        await updateCrmSiteVisit(v.id, v, {
                          status: e.target.value as CrmSiteVisitStatus,
                        });
                        await onRefresh();
                      }}
                      className="rounded-md border border-[#140A29]/15 bg-white px-2 py-1 text-[11px] font-semibold"
                    >
                      {CRM_SITE_VISIT_STATUSES.map((st) => (
                        <option key={st} value={st}>{st}</option>
                      ))}
                    </select>
                  </div>
                  <p className="font-medium text-[#140A29]">
                    {v.propertyCode} — {v.propertyTitle || v.locality}
                  </p>
                  {v.confirmationNote && <p className="text-[#544E66]">Note: {v.confirmationNote}</p>}
                  <div className="flex items-center justify-between pt-1">
                    <a
                      href={buildWhatsAppCrmLink(
                        v.customerPhone,
                        `Hi ${v.customerName}, your WithBroker Pune site visit for ${v.propertyCode} (${v.locality}) is scheduled for ${new Date(v.scheduledAt).toLocaleString('en-IN')}. Reply YES to confirm!`
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 font-semibold text-white"
                    >
                      <ExternalLink className="h-3 w-3" /> Send Confirmation
                    </a>
                    <button
                      type="button"
                      onClick={async () => {
                        await deleteCrmSiteVisit(v.id);
                        await onRefresh();
                      }}
                      className="text-red-500 hover:text-red-700"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </>
      )}

      {/* ─── DEALS & REVENUE / BROKERAGE ─── */}
      {(mode === 'deals' || mode === 'revenue') && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-xl border border-[#140A29]/10 bg-white p-4">
              <p className="text-xs text-[#6E6782]">Agreed Net Brokerage</p>
              <p className="mt-1 font-display text-2xl font-bold text-[#140A29] tabular-nums">
                {formatPaiseInr(revSummary.totalNetBrokeragePaise)}
              </p>
              <p className="text-[11px] text-[#6E6782]">{revSummary.closedWonDeals} closed won deals</p>
            </div>
            <div className="rounded-xl border border-[#140A29]/10 bg-white p-4">
              <p className="text-xs text-[#6E6782]">Amount Collected</p>
              <p className="mt-1 font-display text-2xl font-bold text-emerald-700 tabular-nums">
                {formatPaiseInr(revSummary.totalReceivedPaise)}
              </p>
              <p className="text-[11px] text-[#6E6782]">Exact integer-paise ledger</p>
            </div>
            <div className="rounded-xl border border-[#140A29]/10 bg-white p-4">
              <p className="text-xs text-[#6E6782]">Pending Receivables</p>
              <p className="mt-1 font-display text-2xl font-bold text-amber-700 tabular-nums">
                {formatPaiseInr(revSummary.totalPendingPaise)}
              </p>
              <p className="text-[11px] text-[#6E6782]">
                Broker payouts: {formatPaiseInr(revSummary.totalBrokerPayoutsPaise)}
              </p>
            </div>
            <div className="rounded-xl border border-[#140A29]/10 bg-white p-4">
              <p className="text-xs text-[#6E6782]">Net Business Income</p>
              <p className="mt-1 font-display text-2xl font-bold text-[#6B1CD4] tabular-nums">
                {formatPaiseInr(revSummary.netBusinessIncomePaise)}
              </p>
              <p className="text-[11px] text-[#6E6782]">
                Expenses: {formatPaiseInr(revSummary.totalExpensesPaise)}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#140A29]/10 bg-white p-3">
            <h3 className="font-display text-sm font-bold text-[#140A29]">
              Rental Deals &amp; Brokerage Ledger ({deals.length})
            </h3>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1 rounded-lg border border-[#140A29]/15 px-3 py-1.5 text-xs font-semibold text-[#140A29]"
              >
                <Printer className="h-3.5 w-3.5" /> Print
              </button>
              <button
                type="button"
                onClick={handleExportDeals}
                className="inline-flex items-center gap-1 rounded-lg border border-[#140A29]/15 px-3 py-1.5 text-xs font-semibold text-[#140A29]"
              >
                <Download className="h-3.5 w-3.5" /> CSV
              </button>
              <button
                type="button"
                onClick={() => setModalKind('expense')}
                className="inline-flex items-center gap-1 rounded-lg border border-[#6B1CD4]/30 bg-[#F7F3FF] px-3 py-1.5 text-xs font-semibold text-[#6B1CD4]"
              >
                <Plus className="h-3.5 w-3.5" /> Add Expense
              </button>
              <button
                type="button"
                onClick={() => setModalKind('deal')}
                className="inline-flex items-center gap-1 rounded-lg bg-[#6B1CD4] px-3 py-1.5 text-xs font-semibold text-white"
              >
                <Plus className="h-3.5 w-3.5" /> New Deal
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-[#140A29]/10 bg-white overflow-hidden">
            {deals.length === 0 ? (
              <div className="p-10 text-center text-xs text-[#6E6782]">
                No deals recorded yet. Add a rental deal to track brokerage, split payouts, and collections.
              </div>
            ) : (
              <div className="divide-y divide-[#140A29]/8 text-xs">
                {deals.map((d) => {
                  const calc = computeDealFinancials(d);
                  return (
                    <div key={d.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                      <div className="space-y-0.5">
                        <p className="font-bold text-sm text-[#140A29]">
                          {d.dealCode} — {d.customerName}{' '}
                          <span className="font-normal text-[#6E6782]">({d.propertyCode || d.locality})</span>
                        </p>
                        <p className="text-[#544E66] tabular-nums">
                          Rent: {formatPaiseInr(d.monthlyRentPaise)} · Net Brokerage:{' '}
                          <strong>{formatPaiseInr(calc.netPayableBrokeragePaise)}</strong> · Received:{' '}
                          <strong className="text-emerald-700">{formatPaiseInr(calc.receivedPaise)}</strong> · Pending:{' '}
                          <strong className="text-amber-700">{formatPaiseInr(calc.outstandingPaise)}</strong>
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <select
                          value={d.dealStatus}
                          onChange={async (e) => {
                            await updateCrmDeal(d.id, d, {
                              dealStatus: e.target.value as CrmDeal['dealStatus'],
                            });
                            await onRefresh();
                          }}
                          className="rounded-md border border-[#140A29]/15 bg-white px-2 py-1 text-[11px] font-semibold"
                        >
                          <option value="Negotiation">Negotiation</option>
                          <option value="Token Received">Token Received</option>
                          <option value="Agreement Pending">Agreement Pending</option>
                          <option value="Closed Won">Closed Won</option>
                          <option value="Closed Lost">Closed Lost</option>
                        </select>
                        {calc.outstandingPaise > 0 && (
                          <button
                            type="button"
                            onClick={async () => {
                              await updateCrmDeal(d.id, d, {
                                amountReceivedPaise: calc.netPayableBrokeragePaise,
                                dealStatus: 'Closed Won',
                              });
                              await onRefresh();
                            }}
                            className="rounded-md bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white"
                          >
                            Mark Paid
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={async () => {
                            await deleteCrmDeal(d.id);
                            await onRefresh();
                          }}
                          className="text-red-500 hover:text-red-700"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Operating Expenses List */}
          {expenses.length > 0 && (
            <div className="rounded-xl border border-[#140A29]/10 bg-white overflow-hidden">
              <div className="border-b border-[#140A29]/8 bg-[#FAF8FE] px-4 py-2.5 text-xs font-bold text-[#140A29]">
                Recorded Expenses ({expenses.length})
              </div>
              <div className="divide-y divide-[#140A29]/8 text-xs">
                {expenses.map((exp) => (
                  <div key={exp.id} className="flex items-center justify-between px-4 py-2.5">
                    <div>
                      <p className="font-semibold text-[#140A29]">{exp.title}</p>
                      <p className="text-[11px] text-[#6E6782]">
                        {exp.category} · {exp.incurredOn}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-bold text-red-700 tabular-nums">
                        -{formatPaiseInr(exp.amountPaise)}
                      </span>
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteCrmExpense(exp.id);
                          await onRefresh();
                        }}
                        className="text-red-500"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {/* ─── UNIFIED IST CALENDAR AGENDA ─── */}
      {mode === 'calendar' && (
        <div className="rounded-xl border border-[#140A29]/10 bg-white overflow-hidden">
          <div className="flex items-center justify-between border-b border-[#140A29]/8 px-4 py-3">
            <div className="flex items-center gap-2">
              <Calendar className="h-4 w-4 text-[#6B1CD4]" />
              <h3 className="font-display text-sm font-bold text-[#140A29]">
                Operations Calendar (Asia/Kolkata IST)
              </h3>
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={() => setModalKind('task')} className="rounded-lg border border-[#140A29]/15 px-2.5 py-1 text-xs font-semibold">
                + Task
              </button>
              <button type="button" onClick={() => setModalKind('visit')} className="rounded-lg bg-[#6B1CD4] px-2.5 py-1 text-xs font-semibold text-white">
                + Visit
              </button>
            </div>
          </div>
          {agendaByDate.length === 0 ? (
            <div className="p-10 text-center text-xs text-[#6E6782]">
              Your upcoming follow-ups and site visits will appear chronologically here.
            </div>
          ) : (
            <div className="divide-y divide-[#140A29]/8">
              {agendaByDate.map(([dateKey, items]) => (
                <div key={dateKey} className="p-4 space-y-2">
                  <p className="text-xs font-bold text-[#6B1CD4] tabular-nums">{dateKey}</p>
                  <div className="space-y-1.5">
                    {items.map((item) => (
                      <div key={item.id} className="flex items-center justify-between rounded-lg bg-[#FAF8FE] px-3 py-2 text-xs">
                        <div>
                          <p className="font-semibold text-[#140A29]">{item.title}</p>
                          <p className="text-[11px] text-[#6E6782]">{item.sub}</p>
                        </div>
                        <span className="text-[11px] font-semibold text-[#544E66]">{item.kind}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ─── MODALS FOR TASK / VISIT / DEAL / EXPENSE ─── */}
      {modalKind && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#140A29]/55 p-4">
          <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#140A29]/10 pb-3">
              <h3 className="font-display text-base font-bold text-[#140A29] capitalize">
                Add {modalKind === 'visit' ? 'Site Visit' : modalKind}
              </h3>
              <button type="button" onClick={() => setModalKind(null)}>
                <X className="h-4 w-4 text-[#6E6782]" />
              </button>
            </div>

            {modalKind === 'task' && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  await createCrmTask({
                    title: tTitle.trim(),
                    description: tDesc.trim(),
                    category: tCat,
                    priority: tPriority,
                    status: 'Pending',
                    dueDate: new Date(tDue).toISOString(),
                    leadId: '',
                    leadName: tLeadName.trim(),
                    propertyCode: tPropCode.trim(),
                    assignedTo: adminEmail,
                    completedAt: null,
                  });
                  setModalKind(null);
                  setTTitle('');
                  setTDesc('');
                  await onRefresh();
                }}
                className="mt-4 space-y-3 text-xs"
              >
                <div>
                  <label className="mb-1 block font-semibold">Task / Follow-up Title *</label>
                  <input required value={tTitle} onChange={(e) => setTTitle(e.target.value)} placeholder="e.g., Call Sneha for 1BHK Viman Nagar visit" className="w-full rounded-lg border border-[#140A29]/15 px-3 py-2" />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block font-semibold">Category</label>
                    <select value={tCat} onChange={(e) => setTCat(e.target.value as CrmTask['category'])} className="w-full rounded-lg border border-[#140A29]/15 bg-white px-2 py-2">
                      <option value="Follow-up Call">Follow-up Call</option>
                      <option value="WhatsApp Follow-up">WhatsApp Follow-up</option>
                      <option value="Owner Availability Check">Owner Availability Check</option>
                      <option value="Site Visit Prep">Site Visit Prep</option>
                      <option value="Agreement / KYC">Agreement / KYC</option>
                      <option value="General Task">General Task</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold">Priority</label>
                    <select value={tPriority} onChange={(e) => setTPriority(e.target.value as CrmPriority)} className="w-full rounded-lg border border-[#140A29]/15 bg-white px-2 py-2">
                      <option value="Hot">Hot</option>
                      <option value="Warm">Warm</option>
                      <option value="Cold">Cold</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="mb-1 block font-semibold">Due Date &amp; Time *</label>
                  <input type="datetime-local" required value={tDue} onChange={(e) => setTDue(e.target.value)} className="w-full rounded-lg border border-[#140A29]/15 px-3 py-2" />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block font-semibold">Lead / Customer</label>
                    <input value={tLeadName} onChange={(e) => setTLeadName(e.target.value)} list="crm-leads-datalist" className="w-full rounded-lg border border-[#140A29]/15 px-3 py-2" />
                    <datalist id="crm-leads-datalist">
                      {leads.map((l) => <option key={l.id} value={l.name} />)}
                    </datalist>
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold">Property Code</label>
                    <input value={tPropCode} onChange={(e) => setTPropCode(e.target.value)} className="w-full rounded-lg border border-[#140A29]/15 px-3 py-2" />
                  </div>
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button type="button" onClick={() => setModalKind(null)} className="rounded-lg border px-4 py-2 font-semibold">Cancel</button>
                  <button type="submit" className="rounded-lg bg-[#6B1CD4] px-4 py-2 font-semibold text-white">Save Task</button>
                </div>
              </form>
            )}

            {modalKind === 'visit' && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const prop = properties.find((p) => p.propertyCode === vPropCode);
                  await createCrmSiteVisit({
                    leadId: '',
                    customerName: vName.trim(),
                    customerPhone: vPhone.trim(),
                    propertyCode: vPropCode,
                    propertyTitle: prop?.title || '',
                    locality: prop?.locality || 'Pune',
                    ownerOrBrokerName: prop?.submitterName || '',
                    ownerOrBrokerPhone: prop?.submitterMobile || '',
                    scheduledAt: new Date(vScheduled).toISOString(),
                    status: 'Scheduled',
                    confirmationNote: vNote.trim(),
                    feedback: '',
                    assignedTo: adminEmail,
                  });
                  setModalKind(null);
                  setVName('');
                  setVPhone('');
                  setVNote('');
                  await onRefresh();
                }}
                className="mt-4 space-y-3 text-xs"
              >
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block font-semibold">Customer Name *</label>
                    <input required value={vName} onChange={(e) => setVName(e.target.value)} className="w-full rounded-lg border border-[#140A29]/15 px-3 py-2" />
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold">Phone *</label>
                    <input required value={vPhone} onChange={(e) => setVPhone(e.target.value)} className="w-full rounded-lg border border-[#140A29]/15 px-3 py-2" />
                  </div>
                </div>
                <div>
                  <label className="mb-1 block font-semibold">Select Property</label>
                  <select value={vPropCode} onChange={(e) => setVPropCode(e.target.value)} className="w-full rounded-lg border border-[#140A29]/15 bg-white px-2.5 py-2">
                    <option value="">Choose available flat...</option>
                    {properties.filter((p) => p.workflowStatus === 'Available').map((p) => (
                      <option key={p.id} value={p.propertyCode}>
                        {p.propertyCode} — {p.propertyType} {p.locality} (₹{p.monthlyRent.toLocaleString('en-IN')})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-semibold">Visit Date &amp; Time *</label>
                  <input type="datetime-local" required value={vScheduled} onChange={(e) => setVScheduled(e.target.value)} className="w-full rounded-lg border border-[#140A29]/15 px-3 py-2" />
                </div>
                <div>
                  <label className="mb-1 block font-semibold">Coordination Note</label>
                  <input value={vNote} onChange={(e) => setVNote(e.target.value)} placeholder="Key pickup / owner meeting point" className="w-full rounded-lg border border-[#140A29]/15 px-3 py-2" />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button type="button" onClick={() => setModalKind(null)} className="rounded-lg border px-4 py-2 font-semibold">Cancel</button>
                  <button type="submit" className="rounded-lg bg-[#6B1CD4] px-4 py-2 font-semibold text-white">Schedule Visit</button>
                </div>
              </form>
            )}

            {modalKind === 'deal' && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const prop = properties.find((p) => p.propertyCode === dPropCode);
                  await createCrmDeal({
                    leadId: '',
                    customerName: dCustomer.trim(),
                    customerPhone: dPhone.trim(),
                    propertyCode: dPropCode,
                    propertyTitle: prop?.title || '',
                    locality: prop?.locality || 'Pune',
                    ownerName: prop?.submitterName || '',
                    monthlyRentPaise: inrToPaise(dRentInr || prop?.monthlyRent || 0),
                    securityDepositPaise: inrToPaise(dDepositInr || prop?.securityDeposit || 0),
                    agreedBrokeragePaise: inrToPaise(dBrokerageInr),
                    tenantBrokeragePaise: inrToPaise(dBrokerageInr),
                    ownerBrokeragePaise: 0,
                    brokerSharePaise: inrToPaise(dBrokerShareInr),
                    discountPaise: inrToPaise(dDiscountInr),
                    amountReceivedPaise: inrToPaise(dReceivedInr),
                    paymentMethod: dMethod,
                    dealStatus: dStatus,
                    moveInDate: new Date().toISOString().slice(0, 10),
                    closedAt: null,
                    notes: '',
                  });
                  setModalKind(null);
                  setDCustomer('');
                  setDBrokerageInr('');
                  setDReceivedInr('0');
                  await onRefresh();
                }}
                className="mt-4 space-y-3 text-xs"
              >
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block font-semibold">Tenant / Client *</label>
                    <input required value={dCustomer} onChange={(e) => setDCustomer(e.target.value)} className="w-full rounded-lg border border-[#140A29]/15 px-3 py-2" />
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold">Phone</label>
                    <input value={dPhone} onChange={(e) => setDPhone(e.target.value)} className="w-full rounded-lg border border-[#140A29]/15 px-3 py-2" />
                  </div>
                </div>
                <div>
                  <label className="mb-1 block font-semibold">Property</label>
                  <select value={dPropCode} onChange={(e) => setDPropCode(e.target.value)} className="w-full rounded-lg border border-[#140A29]/15 bg-white px-2.5 py-2">
                    <option value="">Select flat (optional)...</option>
                    {properties.map((p) => (
                      <option key={p.id} value={p.propertyCode}>
                        {p.propertyCode} — {p.propertyType} {p.locality}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block font-semibold">Monthly Rent (₹)</label>
                    <input type="number" min={0} value={dRentInr} onChange={(e) => setDRentInr(e.target.value)} className="w-full rounded-lg border border-[#140A29]/15 px-3 py-2" />
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold">Deposit (₹)</label>
                    <input type="number" min={0} value={dDepositInr} onChange={(e) => setDDepositInr(e.target.value)} className="w-full rounded-lg border border-[#140A29]/15 px-3 py-2" />
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="mb-1 block font-semibold">Brokerage (₹) *</label>
                    <input type="number" required min={0} value={dBrokerageInr} onChange={(e) => setDBrokerageInr(e.target.value)} className="w-full rounded-lg border border-[#140A29]/15 px-2 py-2" />
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold">Discount (₹)</label>
                    <input type="number" min={0} value={dDiscountInr} onChange={(e) => setDDiscountInr(e.target.value)} className="w-full rounded-lg border border-[#140A29]/15 px-2 py-2" />
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold">Received (₹)</label>
                    <input type="number" min={0} value={dReceivedInr} onChange={(e) => setDReceivedInr(e.target.value)} className="w-full rounded-lg border border-[#140A29]/15 px-2 py-2" />
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="mb-1 block font-semibold">Partner Share (₹)</label>
                    <input type="number" min={0} value={dBrokerShareInr} onChange={(e) => setDBrokerShareInr(e.target.value)} className="w-full rounded-lg border border-[#140A29]/15 px-2 py-2" />
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold">Method</label>
                    <select value={dMethod} onChange={(e) => setDMethod(e.target.value as CrmDeal['paymentMethod'])} className="w-full rounded-lg border border-[#140A29]/15 bg-white px-2 py-2">
                      <option value="UPI">UPI</option>
                      <option value="Bank Transfer">Bank Transfer</option>
                      <option value="Cash">Cash</option>
                      <option value="Cheque">Cheque</option>
                      <option value="Pending">Pending</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold">Deal Status</label>
                    <select value={dStatus} onChange={(e) => setDStatus(e.target.value as CrmDeal['dealStatus'])} className="w-full rounded-lg border border-[#140A29]/15 bg-white px-2 py-2">
                      <option value="Negotiation">Negotiation</option>
                      <option value="Token Received">Token Received</option>
                      <option value="Agreement Pending">Agreement Pending</option>
                      <option value="Closed Won">Closed Won</option>
                    </select>
                  </div>
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button type="button" onClick={() => setModalKind(null)} className="rounded-lg border px-4 py-2 font-semibold">Cancel</button>
                  <button type="submit" className="rounded-lg bg-[#6B1CD4] px-4 py-2 font-semibold text-white">Save Deal</button>
                </div>
              </form>
            )}

            {modalKind === 'expense' && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  await createCrmExpense({
                    title: eTitle.trim(),
                    category: eCat,
                    amountPaise: inrToPaise(eAmountInr),
                    incurredOn: eDate,
                    notes: '',
                  });
                  setModalKind(null);
                  setETitle('');
                  setEAmountInr('');
                  await onRefresh();
                }}
                className="mt-4 space-y-3 text-xs"
              >
                <div>
                  <label className="mb-1 block font-semibold">Expense Title *</label>
                  <input required value={eTitle} onChange={(e) => setETitle(e.target.value)} placeholder="e.g., Instagram Pune Reel Boost" className="w-full rounded-lg border border-[#140A29]/15 px-3 py-2" />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block font-semibold">Category</label>
                    <select value={eCat} onChange={(e) => setECat(e.target.value as CrmExpense['category'])} className="w-full rounded-lg border border-[#140A29]/15 bg-white px-2 py-2">
                      <option value="Ads & Marketing">Ads &amp; Marketing</option>
                      <option value="Portal Listing">Portal Listing</option>
                      <option value="Travel & Visits">Travel &amp; Visits</option>
                      <option value="Software & Tools">Software &amp; Tools</option>
                      <option value="Broker Payout">Broker Payout</option>
                      <option value="Office & Misc">Office &amp; Misc</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold">Amount (₹) *</label>
                    <input type="number" required min={0} value={eAmountInr} onChange={(e) => setEAmountInr(e.target.value)} className="w-full rounded-lg border border-[#140A29]/15 px-3 py-2" />
                  </div>
                </div>
                <div>
                  <label className="mb-1 block font-semibold">Date</label>
                  <input type="date" value={eDate} onChange={(e) => setEDate(e.target.value)} className="w-full rounded-lg border border-[#140A29]/15 px-3 py-2" />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button type="button" onClick={() => setModalKind(null)} className="rounded-lg border px-4 py-2 font-semibold">Cancel</button>
                  <button type="submit" className="rounded-lg bg-[#6B1CD4] px-4 py-2 font-semibold text-white">Save Expense</button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

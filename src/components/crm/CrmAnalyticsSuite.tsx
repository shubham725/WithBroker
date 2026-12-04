import React, { useMemo, useState } from 'react';
import { Check, Copy, Plus, Trash2 } from 'lucide-react';
import type { AdminPropertyRecord } from '../../types/property';
import type { CrmDateRange } from '../../types/crm';
import type { CrmFullDataset } from '../../lib/crmRepo';
import { createCrmCampaign, deleteCrmCampaign } from '../../lib/crmRepo';
import {
  buildUtmCampaignUrl,
  computePuneDemandIntelligence,
  formatPaiseInr,
  inrToPaise,
  isWithinDateRange,
  resolveDateBounds,
} from '../../utils/crmLogic';

interface CrmAnalyticsSuiteProps {
  mode:
    | 'analytics-website'
    | 'analytics-users'
    | 'analytics-search'
    | 'analytics-sources'
    | 'analytics-conversion'
    | 'analytics-areas'
    | 'analytics-campaigns';
  crm: CrmFullDataset;
  properties: AdminPropertyRecord[];
  dateRange: CrmDateRange;
  onRefresh: () => Promise<void>;
}

export const CrmAnalyticsSuite: React.FC<CrmAnalyticsSuiteProps> = ({
  mode,
  crm,
  properties,
  dateRange,
  onRefresh,
}) => {
  const bounds = useMemo(() => resolveDateBounds(dateRange), [dateRange]);
  const events = useMemo(
    () => crm.analyticsEvents.filter((e) => isWithinDateRange(e.createdAt, bounds)),
    [crm.analyticsEvents, bounds]
  );
  const leads = useMemo(
    () => crm.leads.filter((l) => isWithinDateRange(l.createdAt, bounds)),
    [crm.leads, bounds]
  );

  // Campaign UTM Builder State
  const [cmpName, setCmpName] = useState('');
  const [cmpSource, setCmpSource] = useState('instagram');
  const [cmpMedium, setCmpMedium] = useState('reel');
  const [cmpCampaign, setCmpCampaign] = useState('pune_flats_promo');
  const [cmpPath, setCmpPath] = useState('/flats-for-rent-in-pune');
  const [cmpBudgetInr, setCmpBudgetInr] = useState('0');
  const [copiedUrl, setCopiedUrl] = useState(false);

  const generatedUtmUrl = useMemo(
    () =>
      buildUtmCampaignUrl({
        targetPath: cmpPath || '/',
        utmSource: cmpSource,
        utmMedium: cmpMedium,
        utmCampaign: cmpCampaign,
      }),
    [cmpPath, cmpSource, cmpMedium, cmpCampaign]
  );

  const puneDemand = useMemo(
    () => computePuneDemandIntelligence(events, leads, crm.requirements, properties),
    [events, leads, crm.requirements, properties]
  );

  // Top Pages
  const topPages = useMemo(() => {
    const map = new Map<string, number>();
    for (const ev of events) {
      if (ev.eventName !== 'page_view') continue;
      map.set(ev.pagePath, (map.get(ev.pagePath) || 0) + 1);
    }
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]).slice(0, 12);
  }, [events]);

  // Anonymous Session Journeys
  const sessions = useMemo(() => {
    const map = new Map<string, { sessionId: string; device: string; browser: string; utm: string; events: typeof events }>();
    for (const ev of events) {
      const cur = map.get(ev.sessionId) || {
        sessionId: ev.sessionId,
        device: ev.deviceCategory,
        browser: ev.browserCategory,
        utm: ev.utmSource ? `${ev.utmSource}/${ev.utmMedium || '-'}` : 'Direct/Organic',
        events: [],
      };
      cur.events.push(ev);
      map.set(ev.sessionId, cur);
    }
    return Array.from(map.values()).slice(0, 25);
  }, [events]);

  // Search & Filter Analytics
  const searchStats = useMemo(() => {
    const locCounts = new Map<string, number>();
    const typeCounts = new Map<string, number>();
    const budgetCounts = new Map<string, number>();
    for (const ev of events) {
      if (ev.locality) locCounts.set(ev.locality, (locCounts.get(ev.locality) || 0) + 1);
      if (ev.propertyType) typeCounts.set(ev.propertyType, (typeCounts.get(ev.propertyType) || 0) + 1);
      if (ev.budgetBucket) budgetCounts.set(ev.budgetBucket, (budgetCounts.get(ev.budgetBucket) || 0) + 1);
    }
    return {
      localities: Array.from(locCounts.entries()).sort((a, b) => b[1] - a[1]).slice(0, 10),
      types: Array.from(typeCounts.entries()).sort((a, b) => b[1] - a[1]),
      budgets: Array.from(budgetCounts.entries()).sort((a, b) => b[1] - a[1]).slice(0, 8),
    };
  }, [events]);

  // ─── Area-Wise Pune Demand Intelligence ─────────────────────────────────────
  if (mode === 'analytics-areas') {
    return (
      <div className="rounded-2xl border border-[#ECE8F6] bg-white overflow-hidden">
        <div className="border-b border-[#F2EFFA] px-4 sm:px-5 py-3.5">
          <h3 className="font-display text-sm font-bold text-[#18122B]">
            Pune Real Estate Demand vs Inventory Intelligence (18 Localities)
          </h3>
          <p className="text-xs text-[#645E78]">
            Computed strictly from live website searches, flat views, active CRM leads/requirements, and available Pune listings.
          </p>
        </div>

        {/* Desktop Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#ECE8F6] bg-[#FAF9FE] text-[11px] font-semibold uppercase text-[#645E78]">
              <tr>
                <th className="px-4 py-3">Pune Locality</th>
                <th className="px-3 py-3">Searches</th>
                <th className="px-3 py-3">Flat Views</th>
                <th className="px-3 py-3">Active Demand</th>
                <th className="px-3 py-3">Available Flats</th>
                <th className="px-3 py-3">Avg Rent</th>
                <th className="px-4 py-3">Opportunity Signal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F2EFFA] tabular-nums">
              {puneDemand.map((row) => (
                <tr key={row.locality} className="hover:bg-[#FAF9FE]">
                  <td className="px-4 py-3 font-semibold text-[#18122B]">{row.locality}</td>
                  <td className="px-3 py-3">{row.searches}</td>
                  <td className="px-3 py-3">{row.propertyViews}</td>
                  <td className="px-3 py-3 font-semibold text-[#6D28D9]">{row.tenantDemandCount}</td>
                  <td className="px-3 py-3 font-semibold text-emerald-700">{row.availableSupply}</td>
                  <td className="px-3 py-3">
                    {row.avgRentInr > 0 ? `₹${row.avgRentInr.toLocaleString('en-IN')}` : '—'}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                        row.gapLabel === 'High Demand / Low Supply'
                          ? 'bg-amber-50 text-amber-800'
                          : row.gapLabel === 'Balanced'
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-[#F5F3FB] text-[#645E78]'
                      }`}
                    >
                      {row.gapLabel}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Mobile-Friendly Cards */}
        <div className="md:hidden divide-y divide-[#F2EFFA]">
          {puneDemand.map((row) => (
            <div key={row.locality} className="p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h4 className="font-display text-sm font-bold text-[#18122B]">{row.locality}</h4>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                    row.gapLabel === 'High Demand / Low Supply'
                      ? 'bg-amber-50 text-amber-800'
                      : row.gapLabel === 'Balanced'
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-[#F5F3FB] text-[#645E78]'
                  }`}
                >
                  {row.gapLabel}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2 rounded-xl bg-[#FAF9FE] p-2.5 text-center tabular-nums">
                <div>
                  <p className="text-[10px] font-medium text-[#645E78]">Demand</p>
                  <p className="text-sm font-bold text-[#6D28D9]">{row.tenantDemandCount}</p>
                </div>
                <div>
                  <p className="text-[10px] font-medium text-[#645E78]">Available</p>
                  <p className="text-sm font-bold text-emerald-700">{row.availableSupply}</p>
                </div>
                <div>
                  <p className="text-[10px] font-medium text-[#645E78]">Avg Rent</p>
                  <p className="text-sm font-bold text-[#18122B]">
                    {row.avgRentInr > 0 ? `₹${row.avgRentInr.toLocaleString('en-IN')}` : '—'}
                  </p>
                </div>
              </div>
              <p className="text-[11px] text-[#645E78] tabular-nums">
                {row.searches} searches · {row.propertyViews} flat views
              </p>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // ─── Campaign & UTM Builder ─────────────────────────────────────────────────
  if (mode === 'analytics-campaigns') {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!cmpName.trim()) return;
              await createCrmCampaign({
                name: cmpName.trim(),
                channel: cmpSource,
                utmSource: cmpSource.trim(),
                utmMedium: cmpMedium.trim(),
                utmCampaign: cmpCampaign.trim(),
                utmContent: '',
                targetPath: cmpPath.trim() || '/',
                budgetPaise: inrToPaise(cmpBudgetInr),
                notes: '',
                status: 'Active',
              });
              setCmpName('');
              await onRefresh();
            }}
            className="rounded-xl border border-[#140A29]/10 bg-white p-4 space-y-3 text-xs"
          >
            <h3 className="font-display text-sm font-bold text-[#140A29]">
              UTM Campaign Link Builder
            </h3>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="mb-1 block font-semibold">Campaign Name *</label>
                <input required value={cmpName} onChange={(e) => setCmpName(e.target.value)} placeholder="Kharadi Reel Dec 2026" className="w-full rounded-lg border border-[#140A29]/15 px-3 py-2" />
              </div>
              <div>
                <label className="mb-1 block font-semibold">Budget (₹)</label>
                <input type="number" min={0} value={cmpBudgetInr} onChange={(e) => setCmpBudgetInr(e.target.value)} className="w-full rounded-lg border border-[#140A29]/15 px-3 py-2" />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="mb-1 block font-semibold">utm_source</label>
                <input value={cmpSource} onChange={(e) => setCmpSource(e.target.value)} className="w-full rounded-lg border border-[#140A29]/15 px-2.5 py-2" />
              </div>
              <div>
                <label className="mb-1 block font-semibold">utm_medium</label>
                <input value={cmpMedium} onChange={(e) => setCmpMedium(e.target.value)} className="w-full rounded-lg border border-[#140A29]/15 px-2.5 py-2" />
              </div>
              <div>
                <label className="mb-1 block font-semibold">utm_campaign</label>
                <input value={cmpCampaign} onChange={(e) => setCmpCampaign(e.target.value)} className="w-full rounded-lg border border-[#140A29]/15 px-2.5 py-2" />
              </div>
            </div>
            <div>
              <label className="mb-1 block font-semibold">Landing Path on withbrokers.in</label>
              <input value={cmpPath} onChange={(e) => setCmpPath(e.target.value)} className="w-full rounded-lg border border-[#140A29]/15 px-3 py-2" />
            </div>
            <div className="rounded-lg bg-[#FAF8FE] border border-[#140A29]/10 p-2.5">
              <p className="text-[11px] font-semibold text-[#6E6782]">Generated Tracked URL</p>
              <p className="mt-1 break-all font-mono text-[11px] text-[#6B1CD4]">{generatedUtmUrl}</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={async () => {
                  await navigator.clipboard.writeText(generatedUtmUrl);
                  setCopiedUrl(true);
                  window.setTimeout(() => setCopiedUrl(false), 1800);
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-[#140A29]/15 px-3 py-2 font-semibold text-[#140A29]"
              >
                {copiedUrl ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copiedUrl ? 'Copied URL' : 'Copy URL'}</span>
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1 rounded-lg bg-[#6B1CD4] px-4 py-2 font-semibold text-white"
              >
                <Plus className="h-3.5 w-3.5" /> Save Campaign
              </button>
            </div>
          </form>

          <div className="rounded-xl border border-[#140A29]/10 bg-white p-4 space-y-3 text-xs">
            <h3 className="font-display text-sm font-bold text-[#140A29]">
              Tracked Campaigns &amp; Attribution ({crm.campaigns.length})
            </h3>
            {crm.campaigns.length === 0 ? (
              <p className="py-8 text-center text-[#6E6782]">
                Save a UTM campaign on the left to measure real visitor clicks &amp; attributed CRM leads.
              </p>
            ) : (
              <div className="divide-y divide-[#140A29]/8">
                {crm.campaigns.map((c) => {
                  const visits = events.filter((e) => e.utmCampaign === c.utmCampaign).length;
                  const attributedLeads = leads.filter((l) => l.utmCampaign === c.utmCampaign).length;
                  return (
                    <div key={c.id} className="py-2.5 flex items-center justify-between gap-2">
                      <div>
                        <p className="font-bold text-[#140A29]">{c.name}</p>
                        <p className="text-[11px] text-[#6E6782]">
                          {c.utmSource} / {c.utmMedium} / {c.utmCampaign} · Spend {formatPaiseInr(c.budgetPaise)}
                        </p>
                      </div>
                      <div className="flex items-center gap-3 tabular-nums">
                        <span className="font-semibold text-[#6B1CD4]">{visits} events</span>
                        <span className="font-semibold text-emerald-700">{attributedLeads} leads</span>
                        <button
                          type="button"
                          onClick={async () => {
                            await deleteCrmCampaign(c.id);
                            await onRefresh();
                          }}
                          className="text-red-500"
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
        </div>
      </div>
    );
  }

  // ─── User Activity (Anonymous Session Explorer) ─────────────────────────────
  if (mode === 'analytics-users') {
    return (
      <div className="rounded-xl border border-[#140A29]/10 bg-white overflow-hidden">
        <div className="border-b border-[#140A29]/8 px-4 py-3">
          <h3 className="font-display text-sm font-bold text-[#140A29]">
            Anonymous Visitor Sessions ({sessions.length})
          </h3>
          <p className="text-xs text-[#6E6782]">
            Session journeys tracked with anonymous session IDs only (zero PII, zero browser fingerprinting).
          </p>
        </div>
        {sessions.length === 0 ? (
          <div className="p-10 text-center text-xs text-[#6E6782]">No visitor sessions recorded in this date window.</div>
        ) : (
          <div className="divide-y divide-[#140A29]/8 text-xs">
            {sessions.map((s) => (
              <div key={s.sessionId} className="p-3.5 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono font-semibold text-[#140A29]">{s.sessionId}</span>
                  <span className="text-[11px] text-[#6E6782]">
                    {s.device} · {s.browser} · {s.utm} · {s.events.length} events
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {s.events.slice(0, 8).map((ev) => (
                    <span
                      key={ev.id}
                      className="rounded-md bg-[#FAF8FE] border border-[#140A29]/10 px-2 py-0.5 text-[11px] text-[#463F59]"
                    >
                      {ev.eventName}: {ev.propertyCode || ev.locality || ev.pagePath}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // ─── Search Analytics ───────────────────────────────────────────────────────
  if (mode === 'analytics-search') {
    return (
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
        <div className="rounded-xl border border-[#140A29]/10 bg-white p-4">
          <h3 className="font-display text-sm font-bold text-[#140A29]">Top Searched Localities</h3>
          <div className="mt-3 space-y-2">
            {searchStats.localities.length === 0 ? (
              <p className="text-[#6E6782]">No locality search events recorded yet.</p>
            ) : (
              searchStats.localities.map(([loc, count]) => (
                <div key={loc} className="flex justify-between rounded-lg bg-[#FAF8FE] px-3 py-2">
                  <span className="font-medium text-[#140A29]">{loc}</span>
                  <span className="font-bold text-[#6B1CD4] tabular-nums">{count}</span>
                </div>
              ))
            )}
          </div>
        </div>
        <div className="rounded-xl border border-[#140A29]/10 bg-white p-4">
          <h3 className="font-display text-sm font-bold text-[#140A29]">Flat Type Demand</h3>
          <div className="mt-3 space-y-2">
            {searchStats.types.length === 0 ? (
              <p className="text-[#6E6782]">No flat type filter events recorded yet.</p>
            ) : (
              searchStats.types.map(([t, count]) => (
                <div key={t} className="flex justify-between rounded-lg bg-[#FAF8FE] px-3 py-2">
                  <span className="font-medium text-[#140A29]">{t}</span>
                  <span className="font-bold text-[#6B1CD4] tabular-nums">{count}</span>
                </div>
              ))
            )}
          </div>
        </div>
        <div className="rounded-xl border border-[#140A29]/10 bg-white p-4">
          <h3 className="font-display text-sm font-bold text-[#140A29]">Budget Filter Buckets</h3>
          <div className="mt-3 space-y-2">
            {searchStats.budgets.length === 0 ? (
              <p className="text-[#6E6782]">No budget filters recorded yet.</p>
            ) : (
              searchStats.budgets.map(([b, count]) => (
                <div key={b} className="flex justify-between rounded-lg bg-[#FAF8FE] px-3 py-2">
                  <span className="font-medium text-[#140A29]">{b}</span>
                  <span className="font-bold text-[#6B1CD4] tabular-nums">{count}</span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    );
  }

  // ─── Conversion Funnel / Sources / Website Analytics ────────────────────────
  const funnelSteps = [
    { label: 'Unique Sessions', value: new Set(events.map((e) => e.sessionId)).size },
    { label: 'Property Views', value: events.filter((e) => e.eventName === 'property_view').length },
    {
      label: 'WhatsApp Clicks + Form Enquiries',
      value:
        events.filter((e) => e.eventName === 'whatsapp_click' || e.eventName === 'enquiry_form_submitted').length,
    },
    { label: 'CRM Leads Created', value: leads.length },
    { label: 'Site Visits Scheduled', value: crm.siteVisits.length },
    { label: 'Deals Closed Won', value: crm.deals.filter((d) => d.dealStatus === 'Closed Won').length },
  ];
  const funnelMax = Math.max(1, ...funnelSteps.map((s) => s.value));

  const sourceMap = new Map<string, number>();
  for (const l of leads) {
    sourceMap.set(l.source, (sourceMap.get(l.source) || 0) + 1);
  }
  const sourceRows = Array.from(sourceMap.entries()).sort((a, b) => b[1] - a[1]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
      <div className="rounded-xl border border-[#140A29]/10 bg-white p-4">
        <h3 className="font-display text-sm font-bold text-[#140A29]">
          End-to-End Conversion Funnel
        </h3>
        <div className="mt-4 space-y-3">
          {funnelSteps.map((step) => (
            <div key={step.label}>
              <div className="flex justify-between">
                <span className="font-medium text-[#140A29]">{step.label}</span>
                <span className="font-bold text-[#6B1CD4] tabular-nums">{step.value}</span>
              </div>
              <div className="mt-1 h-2.5 w-full rounded-full bg-[#F3EEFC] overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#6B1CD4]"
                  style={{ width: `${Math.max(4, Math.round((step.value / funnelMax) * 100))}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-xl border border-[#140A29]/10 bg-white p-4">
        <h3 className="font-display text-sm font-bold text-[#140A29]">
          {mode === 'analytics-sources' ? 'Lead Sources Distribution' : 'Top Visited Pages'}
        </h3>
        <div className="mt-4 space-y-2">
          {mode === 'analytics-sources' ? (
            sourceRows.length === 0 ? (
              <p className="text-[#6E6782]">No leads captured in this range yet.</p>
            ) : (
              sourceRows.map(([src, count]) => (
                <div key={src} className="flex justify-between rounded-lg bg-[#FAF8FE] px-3 py-2">
                  <span className="font-semibold text-[#140A29]">{src}</span>
                  <span className="font-bold text-[#6B1CD4] tabular-nums">{count}</span>
                </div>
              ))
            )
          ) : topPages.length === 0 ? (
            <p className="text-[#6E6782]">No page views recorded in this range yet.</p>
          ) : (
            topPages.map(([p, count]) => (
              <div key={p} className="flex justify-between rounded-lg bg-[#FAF8FE] px-3 py-2">
                <span className="truncate font-medium text-[#140A29]">{p}</span>
                <span className="font-bold text-[#6B1CD4] tabular-nums">{count}</span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

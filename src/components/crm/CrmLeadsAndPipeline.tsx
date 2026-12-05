import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Download,
  ExternalLink,
  Kanban,
  MessageCircle,
  Phone,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { PropertyType } from '../../types/property';
import {
  CRM_LEAD_SOURCES,
  CRM_LEAD_STAGES,
  CRM_LEAD_TYPES,
  type CrmContact,
  type CrmLead,
  type CrmLeadSource,
  type CrmLeadStage,
  type CrmLeadType,
  type CrmPriority,
} from '../../types/crm';
import {
  createCrmLead,
  deleteCrmLead,
  updateCrmLead,
} from '../../lib/crmRepo';
import {
  PUNE_CORE_LOCALITIES,
  buildSafeCsv,
  buildWhatsAppCrmLink,
  computeLeadScore,
  detectDuplicates,
} from '../../utils/crmLogic';

interface CrmLeadsAndPipelineProps {
  mode: 'leads-all' | 'leads-new' | 'pipeline';
  leads: CrmLead[];
  contacts: CrmContact[];
  adminEmail: string;
  onRefresh: () => Promise<void>;
  openCreateSignal?: number;
}

const PROPERTY_TYPES: PropertyType[] = ['1RK', '1BHK', '2BHK', '3BHK'];

export const CrmLeadsAndPipeline: React.FC<CrmLeadsAndPipelineProps> = ({
  mode,
  leads,
  contacts,
  adminEmail,
  onRefresh,
  openCreateSignal,
}) => {
  const [searchText, setSearchText] = useState('');
  const [filterType, setFilterType] = useState<string>('all');
  const [filterSource, setFilterSource] = useState<string>('all');
  const [filterStage, setFilterStage] = useState<string>('all');
  const [filterPriority, setFilterPriority] = useState<string>('all');
  const [pipelineLens, setPipelineLens] = useState<'all' | 'Tenant' | 'Property Owner' | 'Roommate'>('all');

  const [showModal, setShowModal] = useState(false);
  const [editingLead, setEditingLead] = useState<CrmLead | null>(null);
  const [selectedLead, setSelectedLead] = useState<CrmLead | null>(null);
  const [noteInput, setNoteInput] = useState('');
  const [noteChannel, setNoteChannel] = useState<'note' | 'call' | 'whatsapp' | 'telegram' | 'visit'>('note');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [dragLeadId, setDragLeadId] = useState<string | null>(null);
  const [lostPrompt, setLostPrompt] = useState<{ lead: CrmLead; reason: string } | null>(null);

  // Create/Edit Form State
  const [fName, setFName] = useState('');
  const [fPhone, setFPhone] = useState('');
  const [fEmail, setFEmail] = useState('');
  const [fType, setFType] = useState<CrmLeadType>('Tenant');
  const [fSource, setFSource] = useState<CrmLeadSource>('WhatsApp');
  const [fStage, setFStage] = useState<CrmLeadStage>('New Lead');
  const [fPriority, setFPriority] = useState<CrmPriority>('Warm');
  const [fLocation, setFLocation] = useState('Viman Nagar');
  const [fBudgetMax, setFBudgetMax] = useState('');
  const [fPropType, setFPropType] = useState<PropertyType>('1BHK');
  const [fTimeline, setFTimeline] = useState('Immediate');
  const [fPropertyRef, setFPropertyRef] = useState('');
  const [fNextFollowUp, setFNextFollowUp] = useState('');

  React.useEffect(() => {
    if (openCreateSignal && openCreateSignal > 0) {
      openCreateModal();
    }
  }, [openCreateSignal]);

  const openCreateModal = () => {
    setEditingLead(null);
    setFName('');
    setFPhone('');
    setFEmail('');
    setFType('Tenant');
    setFSource('WhatsApp');
    setFStage('New Lead');
    setFPriority('Warm');
    setFLocation('Viman Nagar');
    setFBudgetMax('');
    setFPropType('1BHK');
    setFTimeline('Immediate');
    setFPropertyRef('');
    setFNextFollowUp('');
    setFormError(null);
    setShowModal(true);
  };

  const openEditModal = (lead: CrmLead) => {
    setEditingLead(lead);
    setFName(lead.name);
    setFPhone(lead.phone);
    setFEmail(lead.email);
    setFType(lead.leadType);
    setFSource(lead.source);
    setFStage(lead.stage);
    setFPriority(lead.priority);
    setFLocation(lead.preferredLocations[0] || 'Viman Nagar');
    setFBudgetMax(lead.budgetMax ? String(lead.budgetMax) : '');
    setFPropType(lead.propertyTypes[0] || '1BHK');
    setFTimeline(lead.moveInTimeline || '');
    setFPropertyRef(lead.propertyIdRef || '');
    setFNextFollowUp(lead.nextFollowUpAt ? lead.nextFollowUpAt.slice(0, 16) : '');
    setFormError(null);
    setShowModal(true);
  };

  const duplicateCheck = useMemo(() => {
    if (!showModal) return { hasDuplicates: false, matchedLeadIds: [], matchedContactIds: [], reasons: [] };
    return detectDuplicates(
      { phone: fPhone, email: fEmail, excludeLeadId: editingLead?.id },
      leads,
      contacts
    );
  }, [showModal, fPhone, fEmail, editingLead, leads, contacts]);

  const filteredLeads = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return leads.filter((l) => {
      if (mode === 'leads-new' && l.stage !== 'New Lead') return false;
      if (mode === 'pipeline') {
        if (pipelineLens === 'Tenant' && l.leadType !== 'Tenant') return false;
        if (pipelineLens === 'Property Owner' && l.leadType !== 'Property Owner' && l.leadType !== 'Broker') return false;
        if (
          pipelineLens === 'Roommate' &&
          l.leadType !== 'Roommate Seeker' &&
          l.leadType !== 'Existing Tenant (Roommate Needed)'
        ) {
          return false;
        }
      }
      if (filterType !== 'all' && l.leadType !== filterType) return false;
      if (filterSource !== 'all' && l.source !== filterSource) return false;
      if (filterStage !== 'all' && l.stage !== filterStage) return false;
      if (filterPriority !== 'all' && l.priority !== filterPriority) return false;
      if (q) {
        const hay = `${l.leadCode} ${l.name} ${l.phone} ${l.email} ${l.preferredLocations.join(' ')} ${l.propertyIdRef}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [leads, mode, pipelineLens, filterType, filterSource, filterStage, filterPriority, searchText]);

  const handleSaveLead = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fName.trim()) return;
    setSaving(true);
    setFormError(null);
    try {
      const parsedBudget = fBudgetMax.trim() ? Number(fBudgetMax) : null;
      const budgetMaxNum =
        parsedBudget !== null && Number.isFinite(parsedBudget) && parsedBudget >= 0
          ? Math.round(parsedBudget)
          : null;
      const followDate = fNextFollowUp ? new Date(fNextFollowUp) : null;
      const followIso =
        followDate && !Number.isNaN(followDate.getTime()) ? followDate.toISOString() : null;
      if (editingLead) {
        const stageChanged = editingLead.stage !== fStage;
        const nextHistory = stageChanged
          ? [
              ...editingLead.stageHistory,
              {
                fromStage: editingLead.stage,
                toStage: fStage,
                changedAt: new Date().toISOString(),
                changedBy: adminEmail,
              },
            ]
          : editingLead.stageHistory;
        await updateCrmLead(editingLead.id, editingLead, {
          name: fName.trim(),
          phone: fPhone.trim(),
          whatsapp: fPhone.trim(),
          email: fEmail.trim(),
          leadType: fType,
          source: fSource,
          stage: fStage,
          priority: fPriority,
          preferredLocations: fLocation ? [fLocation] : [],
          budgetMax: budgetMaxNum,
          propertyTypes: [fPropType],
          moveInTimeline: fTimeline,
          propertyIdRef: fPropertyRef.trim(),
          nextFollowUpAt: followIso,
          stageHistory: nextHistory,
          score: computeLeadScore({
            phone: fPhone,
            preferredLocations: fLocation ? [fLocation] : [],
            budgetMax: budgetMaxNum,
            moveInTimeline: fTimeline,
            stage: fStage,
            notes: editingLead.notes,
          }),
        });
      } else {
        await createCrmLead({
          name: fName.trim(),
          phone: fPhone.trim(),
          whatsapp: fPhone.trim(),
          email: fEmail.trim(),
          leadType: fType,
          source: fSource,
          stage: fStage,
          priority: fPriority,
          preferredLocations: fLocation ? [fLocation] : [],
          budgetMin: null,
          budgetMax: budgetMaxNum,
          propertyTypes: [fPropType],
          moveInTimeline: fTimeline,
          occupancyType: '',
          propertyIdRef: fPropertyRef.trim(),
          tags: [],
          notes: [],
          stageHistory: [],
          lostReason: '',
          assignedTo: adminEmail,
          nextFollowUpAt: followIso,
          lastContactedAt: null,
          utmSource: '',
          utmMedium: '',
          utmCampaign: '',
          optOutWhatsApp: false,
          optOutTelegram: false,
          consentNote: '',
          contactId: '',
        });
      }
      setShowModal(false);
      await onRefresh();
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Unable to save lead. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const handleTransitionStage = async (lead: CrmLead, nextStage: CrmLeadStage, lostReason = '') => {
    if (lead.stage === nextStage) return;
    if (nextStage === 'Closed Lost' && !lostReason.trim()) {
      setLostPrompt({ lead, reason: lead.lostReason || '' });
      return;
    }
    setSaving(true);
    try {
      await updateCrmLead(lead.id, lead, {
        stage: nextStage,
        lostReason: nextStage === 'Closed Lost' ? lostReason.trim() : lead.lostReason,
        stageHistory: [
          ...lead.stageHistory,
          {
            fromStage: lead.stage,
            toStage: nextStage,
            changedAt: new Date().toISOString(),
            changedBy: adminEmail,
            ...(lostReason.trim() ? { note: `Lost reason: ${lostReason.trim()}` } : {}),
          },
        ],
      });
      await onRefresh();
      if (selectedLead?.id === lead.id) {
        setSelectedLead({ ...lead, stage: nextStage, lostReason });
      }
    } finally {
      setSaving(false);
    }
  };

  const handleAddNote = async () => {
    if (!selectedLead || !noteInput.trim()) return;
    setSaving(true);
    try {
      const nextNotes = [
        {
          id: `n-${Date.now()}`,
          text: noteInput.trim(),
          createdAt: new Date().toISOString(),
          createdBy: adminEmail,
          channel: noteChannel,
        },
        ...selectedLead.notes,
      ];
      await updateCrmLead(selectedLead.id, selectedLead, {
        notes: nextNotes,
        lastContactedAt: noteChannel !== 'note' ? new Date().toISOString() : selectedLead.lastContactedAt,
      });
      setSelectedLead({ ...selectedLead, notes: nextNotes });
      setNoteInput('');
      await onRefresh();
    } finally {
      setSaving(false);
    }
  };

  const handleExportCsv = () => {
    const csv = buildSafeCsv(
      ['Lead Code', 'Name', 'Phone', 'Email', 'Type', 'Source', 'Stage', 'Priority', 'Score', 'Locations', 'Max Budget (INR)', 'Property Ref', 'Created At'],
      filteredLeads.map((l) => [
        l.leadCode,
        l.name,
        l.phone,
        l.email,
        l.leadType,
        l.source,
        l.stage,
        l.priority,
        l.score,
        l.preferredLocations.join(' | '),
        l.budgetMax ?? '',
        l.propertyIdRef,
        l.createdAt,
      ])
    );
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `withbroker-leads-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#140A29]/10 bg-white p-3">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[220px]">
          <div className="relative flex-1 min-w-[180px] max-w-xs">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[#6E6782]" />
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Search lead code, name, phone, area..."
              className="w-full rounded-lg border border-[#140A29]/15 pl-8 pr-3 py-1.5 text-xs text-[#140A29] outline-none focus:border-[#6B1CD4]"
            />
          </div>

          {mode === 'pipeline' ? (
            <div className="flex flex-wrap items-center gap-1">
              {(['all', 'Tenant', 'Property Owner', 'Roommate'] as const).map((lens) => (
                <button
                  key={lens}
                  type="button"
                  onClick={() => setPipelineLens(lens)}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold ${
                    pipelineLens === lens
                      ? 'bg-[#6B1CD4] text-white'
                      : 'border border-[#140A29]/12 text-[#544E66] hover:bg-[#F3EEFC]'
                  }`}
                >
                  {lens === 'all' ? 'All Pipelines' : `${lens}s`}
                </button>
              ))}
            </div>
          ) : (
            <>
              <select
                value={filterType}
                onChange={(e) => setFilterType(e.target.value)}
                className="rounded-lg border border-[#140A29]/15 bg-white px-2.5 py-1.5 text-xs text-[#140A29]"
              >
                <option value="all">All Types</option>
                {CRM_LEAD_TYPES.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
              <select
                value={filterSource}
                onChange={(e) => setFilterSource(e.target.value)}
                className="rounded-lg border border-[#140A29]/15 bg-white px-2.5 py-1.5 text-xs text-[#140A29]"
              >
                <option value="all">All Sources</option>
                {CRM_LEAD_SOURCES.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
              {mode === 'leads-all' && (
                <select
                  value={filterStage}
                  onChange={(e) => setFilterStage(e.target.value)}
                  className="rounded-lg border border-[#140A29]/15 bg-white px-2.5 py-1.5 text-xs text-[#140A29]"
                >
                  <option value="all">All Stages</option>
                  {CRM_LEAD_STAGES.map((st) => (
                    <option key={st} value={st}>{st}</option>
                  ))}
                </select>
              )}
              <select
                value={filterPriority}
                onChange={(e) => setFilterPriority(e.target.value)}
                className="rounded-lg border border-[#140A29]/15 bg-white px-2.5 py-1.5 text-xs text-[#140A29]"
              >
                <option value="all">All Priorities</option>
                <option value="Hot">Hot</option>
                <option value="Warm">Warm</option>
                <option value="Cold">Cold</option>
              </select>
            </>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#140A29]/15 bg-white px-3 py-1.5 text-xs font-semibold text-[#140A29] hover:bg-[#F7F3FF]"
          >
            <Download className="h-3.5 w-3.5" />
            <span>CSV</span>
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#6B1CD4] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#5714B5]"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>New Lead</span>
          </button>
        </div>
      </div>

      {/* ─── VISUAL 13-STAGE KANBAN PIPELINE ─── */}
      {mode === 'pipeline' ? (
        <div className="overflow-x-auto pb-2">
          <div className="flex gap-3 min-w-max">
            {CRM_LEAD_STAGES.map((stage) => {
              const stageLeads = filteredLeads.filter((l) => l.stage === stage);
              return (
                <div
                  key={stage}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => {
                    if (!dragLeadId) return;
                    const dragged = leads.find((x) => x.id === dragLeadId);
                    setDragLeadId(null);
                    if (dragged) void handleTransitionStage(dragged, stage);
                  }}
                  className="flex w-72 shrink-0 flex-col rounded-xl border border-[#140A29]/10 bg-[#FAF8FE]"
                >
                  <div className="flex items-center justify-between border-b border-[#140A29]/8 px-3 py-2.5 bg-white rounded-t-xl">
                    <span className="truncate text-xs font-bold text-[#140A29]">{stage}</span>
                    <span className="rounded-md bg-[#F3EEFC] px-1.5 py-0.5 text-[11px] font-bold text-[#6B1CD4] tabular-nums">
                      {stageLeads.length}
                    </span>
                  </div>
                  <div className="flex-1 space-y-2 p-2.5 min-h-[220px] max-h-[60vh] overflow-y-auto">
                    {stageLeads.length === 0 ? (
                      <div className="flex h-20 items-center justify-center rounded-lg border border-dashed border-[#140A29]/12 text-[11px] text-[#8A829D]">
                        Drop lead here
                      </div>
                    ) : (
                      stageLeads.map((lead) => (
                        <div
                          key={lead.id}
                          draggable
                          onDragStart={() => setDragLeadId(lead.id)}
                          className="cursor-grab rounded-lg border border-[#140A29]/10 bg-white p-3 shadow-2xs hover:border-[#6B1CD4]/40"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => setSelectedLead(lead)}
                              className="text-left text-xs font-bold text-[#140A29] hover:text-[#6B1CD4]"
                            >
                              {lead.name}
                            </button>
                            <span
                              className={`text-[10px] font-bold ${
                                lead.priority === 'Hot'
                                  ? 'text-red-600'
                                  : lead.priority === 'Warm'
                                    ? 'text-amber-700'
                                    : 'text-[#6E6782]'
                              }`}
                            >
                              {lead.priority}
                            </span>
                          </div>
                          <p className="mt-0.5 text-[11px] text-[#6E6782]">
                            {lead.leadCode} · {lead.leadType}
                          </p>
                          <p className="mt-1 text-[11px] font-medium text-[#140A29]">
                            {lead.preferredLocations.join(', ') || 'Pune'}{' '}
                            {lead.budgetMax ? `· ₹${lead.budgetMax.toLocaleString('en-IN')}` : ''}
                          </p>
                          {/* Accessible & touch-friendly stage switcher */}
                          <div className="mt-2 pt-2 border-t border-[#140A29]/8 flex items-center justify-between gap-1.5">
                            <select
                              aria-label={`Move ${lead.name} stage`}
                              value={lead.stage}
                              onChange={(e) =>
                                void handleTransitionStage(lead, e.target.value as CrmLeadStage)
                              }
                              className="min-w-0 flex-1 rounded-md border border-[#140A29]/12 bg-[#FAF8FE] px-1.5 py-1 text-[10px] font-medium text-[#140A29]"
                            >
                              {CRM_LEAD_STAGES.map((st) => (
                                <option key={st} value={st}>{st}</option>
                              ))}
                            </select>
                            <a
                              href={buildWhatsAppCrmLink(
                                lead.whatsapp || lead.phone,
                                `Hi ${lead.name}, following up from WithBroker Pune (Ref: ${lead.leadCode}).`
                              )}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="Open WhatsApp (Mode A)"
                              className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                            >
                              <MessageCircle className="h-3.5 w-3.5" />
                            </a>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        /* ─── LEADS TABLE (DESKTOP) + CARDS (MOBILE) ─── */
        <div className="rounded-xl border border-[#140A29]/10 bg-white overflow-hidden">
          {filteredLeads.length === 0 ? (
            <div className="px-6 py-14 text-center">
              <Kanban className="mx-auto h-8 w-8 text-[#B5A8D6]" />
              <p className="mt-2 text-sm font-semibold text-[#140A29]">No leads found</p>
              <p className="mt-1 text-xs text-[#6E6782]">
                Create your first lead or convert incoming public website enquiries into CRM leads.
              </p>
            </div>
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#140A29]/10 bg-[#FAF8FE] text-[11px] font-semibold uppercase tracking-wide text-[#6E6782]">
                    <tr>
                      <th className="px-4 py-3">Lead</th>
                      <th className="px-3 py-3">Type / Source</th>
                      <th className="px-3 py-3">Preference</th>
                      <th className="px-3 py-3">Stage</th>
                      <th className="px-3 py-3">Score</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#140A29]/8">
                    {filteredLeads.map((lead) => {
                      const dup = detectDuplicates(
                        { phone: lead.phone, email: lead.email, excludeLeadId: lead.id },
                        leads
                      );
                      return (
                        <tr key={lead.id} className="hover:bg-[#FAF8FE]">
                          <td className="px-4 py-3">
                            <button
                              type="button"
                              onClick={() => setSelectedLead(lead)}
                              className="font-semibold text-[#140A29] hover:text-[#6B1CD4]"
                            >
                              {lead.name}
                            </button>
                            <div className="flex items-center gap-1.5 text-[11px] text-[#6E6782] tabular-nums">
                              <span>{lead.leadCode}</span>
                              <span>·</span>
                              <span>{lead.phone}</span>
                              {dup.hasDuplicates && (
                                <span
                                  title={dup.reasons.join('; ')}
                                  className="inline-flex items-center gap-0.5 text-amber-700 font-semibold"
                                >
                                  <AlertTriangle className="h-3 w-3" /> Dup
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-3 py-3">
                            <p className="font-medium text-[#140A29]">{lead.leadType}</p>
                            <p className="text-[11px] text-[#6E6782]">{lead.source}</p>
                          </td>
                          <td className="px-3 py-3">
                            <p className="text-[#140A29]">
                              {lead.preferredLocations.join(', ') || 'Pune'}{' '}
                              {lead.propertyTypes.length ? `(${lead.propertyTypes.join('/')})` : ''}
                            </p>
                            <p className="text-[11px] text-[#6E6782] tabular-nums">
                              {lead.budgetMax ? `Up to ₹${lead.budgetMax.toLocaleString('en-IN')}` : 'Budget open'}
                            </p>
                          </td>
                          <td className="px-3 py-3">
                            <select
                              value={lead.stage}
                              onChange={(e) =>
                                void handleTransitionStage(lead, e.target.value as CrmLeadStage)
                              }
                              className="rounded-md border border-[#140A29]/14 bg-white px-2 py-1 text-[11px] font-semibold text-[#140A29]"
                            >
                              {CRM_LEAD_STAGES.map((st) => (
                                <option key={st} value={st}>{st}</option>
                              ))}
                            </select>
                          </td>
                          <td className="px-3 py-3 tabular-nums">
                            <span className="font-bold text-[#6B1CD4]">{lead.score}</span>
                            <span className="text-[#6E6782]">/100 · {lead.priority}</span>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <a
                                href={buildWhatsAppCrmLink(
                                  lead.whatsapp || lead.phone,
                                  `Hi ${lead.name}, reaching out from WithBroker Pune regarding your rental requirement (Ref: ${lead.leadCode}).`
                                )}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
                              >
                                WhatsApp
                              </a>
                              <button
                                type="button"
                                onClick={() => openEditModal(lead)}
                                className="rounded-md border border-[#140A29]/15 px-2 py-1 text-[11px] font-semibold text-[#140A29] hover:bg-[#F3EEFC]"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => setSelectedLead(lead)}
                                className="rounded-md bg-[#6B1CD4] px-2 py-1 text-[11px] font-semibold text-white hover:bg-[#5714B5]"
                              >
                                Open
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Card List */}
              <div className="md:hidden divide-y divide-[#F2EFFA]">
                {filteredLeads.map((lead) => (
                  <div key={lead.id} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <button
                          type="button"
                          onClick={() => setSelectedLead(lead)}
                          className="truncate text-sm font-bold text-[#18122B] hover:text-[#7C3AED]"
                        >
                          {lead.name}
                        </button>
                        <p className="text-[11px] text-[#645E78] tabular-nums">
                          {lead.leadCode} · {lead.phone} · {lead.source}
                        </p>
                      </div>
                      <span className="shrink-0 rounded-full bg-[#F3EEFF] px-2.5 py-0.5 text-[11px] font-semibold text-[#6D28D9]">
                        {lead.priority}
                      </span>
                    </div>
                    <p className="text-xs text-[#4C4563]">
                      {lead.leadType} · {lead.preferredLocations.join(', ') || 'Pune'}{' '}
                      {lead.budgetMax ? `· ₹${lead.budgetMax.toLocaleString('en-IN')}` : ''}
                    </p>
                    <div className="flex items-center gap-2">
                      <select
                        aria-label={`Stage for ${lead.name}`}
                        value={lead.stage}
                        onChange={(e) =>
                          void handleTransitionStage(lead, e.target.value as CrmLeadStage)
                        }
                        className="h-9 flex-1 rounded-xl border border-[#ECE8F6] bg-[#FAF9FE] px-2.5 text-xs font-semibold text-[#18122B]"
                      >
                        {CRM_LEAD_STAGES.map((st) => (
                          <option key={st} value={st}>{st}</option>
                        ))}
                      </select>
                      <a
                        href={buildWhatsAppCrmLink(
                          lead.whatsapp || lead.phone,
                          `Hi ${lead.name}, reaching out from WithBroker Pune regarding your rental requirement (Ref: ${lead.leadCode}).`
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`WhatsApp ${lead.name}`}
                        className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#22C55E] text-white"
                      >
                        <MessageCircle className="h-4 w-4" />
                      </a>
                      <button
                        type="button"
                        onClick={() => setSelectedLead(lead)}
                        className="inline-flex h-9 items-center justify-center rounded-xl bg-[#7C3AED] px-3 text-xs font-semibold text-white"
                      >
                        Open
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {/* ─── LEAD DETAIL DRAWER ─── */}
      {selectedLead && (
        <div className="fixed inset-0 z-50 flex justify-end bg-[#140A29]/45 backdrop-blur-xs">
          <div className="flex h-full w-full max-w-lg flex-col bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#140A29]/10 px-5 py-4">
              <div>
                <p className="text-[11px] font-semibold text-[#6B1CD4]">{selectedLead.leadCode}</p>
                <h3 className="font-display text-base font-bold text-[#140A29]">
                  {selectedLead.name}
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => openEditModal(selectedLead)}
                  className="rounded-lg border border-[#140A29]/15 px-2.5 py-1.5 text-xs font-semibold text-[#140A29]"
                >
                  Edit
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await deleteCrmLead(selectedLead.id, selectedLead.leadCode);
                    setSelectedLead(null);
                    await onRefresh();
                  }}
                  aria-label="Delete lead"
                  className="rounded-lg border border-red-200 p-1.5 text-red-600 hover:bg-red-50"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedLead(null)}
                  className="rounded-lg border border-[#140A29]/15 p-1.5 text-[#140A29]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3 rounded-xl bg-[#FAF8FE] p-3.5 border border-[#140A29]/8">
                <div>
                  <p className="text-[#6E6782]">Phone / WhatsApp</p>
                  <p className="font-semibold text-[#140A29] tabular-nums">{selectedLead.phone}</p>
                </div>
                <div>
                  <p className="text-[#6E6782]">Type &amp; Source</p>
                  <p className="font-semibold text-[#140A29]">
                    {selectedLead.leadType} ({selectedLead.source})
                  </p>
                </div>
                <div>
                  <p className="text-[#6E6782]">Preferred Area</p>
                  <p className="font-semibold text-[#140A29]">
                    {selectedLead.preferredLocations.join(', ') || 'Open'}
                  </p>
                </div>
                <div>
                  <p className="text-[#6E6782]">Max Budget</p>
                  <p className="font-semibold text-[#140A29] tabular-nums">
                    {selectedLead.budgetMax ? `₹${selectedLead.budgetMax.toLocaleString('en-IN')}/mo` : 'Not set'}
                  </p>
                </div>
              </div>

              {/* Quick Outreach */}
              <div className="flex flex-wrap gap-2">
                <a
                  href={`tel:${selectedLead.phone}`}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#140A29]/15 px-3 py-1.5 font-semibold text-[#140A29] hover:bg-[#F7F3FF]"
                >
                  <Phone className="h-3.5 w-3.5" /> Call
                </a>
                <a
                  href={buildWhatsAppCrmLink(
                    selectedLead.whatsapp || selectedLead.phone,
                    `Hello ${selectedLead.name}, following up from WithBroker Pune (Ref: ${selectedLead.leadCode}).`
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-700"
                >
                  <ExternalLink className="h-3.5 w-3.5" /> Open WhatsApp (Mode A)
                </a>
              </div>

              {/* Add Note / Call Outcome */}
              <div className="rounded-xl border border-[#140A29]/10 p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[#140A29]">Log Note or Call Outcome</span>
                  <select
                    value={noteChannel}
                    onChange={(e) => setNoteChannel(e.target.value as typeof noteChannel)}
                    className="rounded-md border border-[#140A29]/15 px-2 py-1 text-[11px]"
                  >
                    <option value="note">Internal Note</option>
                    <option value="call">Phone Call Log</option>
                    <option value="whatsapp">WhatsApp Log</option>
                    <option value="telegram">Telegram Log</option>
                    <option value="visit">Visit Feedback</option>
                  </select>
                </div>
                <textarea
                  rows={2}
                  value={noteInput}
                  onChange={(e) => setNoteInput(e.target.value)}
                  placeholder="Write call outcome, preference detail, or next step..."
                  className="w-full rounded-lg border border-[#140A29]/15 p-2 text-xs outline-none focus:border-[#6B1CD4]"
                />
                <button
                  type="button"
                  disabled={saving || !noteInput.trim()}
                  onClick={() => void handleAddNote()}
                  className="rounded-lg bg-[#6B1CD4] px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                >
                  Save Entry
                </button>
              </div>

              {/* Notes Timeline */}
              <div>
                <h4 className="font-bold text-[#140A29] mb-2">
                  Activity &amp; Notes ({selectedLead.notes.length})
                </h4>
                {selectedLead.notes.length === 0 ? (
                  <p className="text-[#6E6782]">No notes logged yet.</p>
                ) : (
                  <div className="space-y-2">
                    {selectedLead.notes.map((n) => (
                      <div key={n.id} className="rounded-lg border border-[#140A29]/8 bg-[#FAF8FE] p-2.5">
                        <div className="flex items-center justify-between text-[10px] text-[#6E6782]">
                          <span className="uppercase font-bold text-[#6B1CD4]">{n.channel || 'note'}</span>
                          <span>{new Date(n.createdAt).toLocaleString('en-IN')}</span>
                        </div>
                        <p className="mt-1 text-[#140A29]">{n.text}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Stage History */}
              <div>
                <h4 className="font-bold text-[#140A29] mb-2">
                  Stage History ({selectedLead.stageHistory.length})
                </h4>
                <div className="space-y-1.5">
                  {selectedLead.stageHistory.map((h, idx) => (
                    <div key={idx} className="flex items-center justify-between text-[11px] text-[#544E66]">
                      <span>
                        {h.fromStage ? `${h.fromStage} → ` : ''}
                        <strong className="text-[#140A29]">{h.toStage}</strong>
                        {h.note ? ` (${h.note})` : ''}
                      </span>
                      <span className="text-[10px] text-[#6E6782]">
                        {new Date(h.changedAt).toLocaleDateString('en-IN')}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ─── MANDATORY CLOSED LOST REASON MODAL ─── */}
      {lostPrompt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#140A29]/55 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl space-y-3">
            <h3 className="font-display text-base font-bold text-[#140A29]">
              Closed Lost Reason Required
            </h3>
            <p className="text-xs text-[#544E66]">
              Record why <strong>{lostPrompt.lead.name}</strong> was marked Closed Lost so conversion analytics remain accurate.
            </p>
            <input
              type="text"
              value={lostPrompt.reason}
              onChange={(e) => setLostPrompt({ ...lostPrompt, reason: e.target.value })}
              placeholder="e.g., Budget mismatch, Rented elsewhere, Plan postponed..."
              className="w-full rounded-xl border border-[#140A29]/15 px-3 py-2 text-sm outline-none focus:border-[#6B1CD4]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setLostPrompt(null)}
                className="rounded-lg border border-[#140A29]/15 px-3 py-1.5 text-xs font-semibold text-[#140A29]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!lostPrompt.reason.trim()}
                onClick={async () => {
                  const p = lostPrompt;
                  setLostPrompt(null);
                  await handleTransitionStage(p.lead, 'Closed Lost', p.reason);
                }}
                className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
              >
                Confirm Closed Lost
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── CREATE / EDIT LEAD MODAL ─── */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#140A29]/55 p-4">
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#140A29]/10 pb-3">
              <h3 className="font-display text-base font-bold text-[#140A29]">
                {editingLead ? `Edit Lead (${editingLead.leadCode})` : 'Create New CRM Lead'}
              </h3>
              <button type="button" onClick={() => setShowModal(false)} className="p-1 text-[#6E6782]">
                <X className="h-4 w-4" />
              </button>
            </div>

            {duplicateCheck.hasDuplicates && (
              <div className="mt-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
                <p className="font-bold flex items-center gap-1.5">
                  <AlertTriangle className="h-4 w-4 text-amber-700" />
                  Possible Duplicate Detected (No Auto-Merge)
                </p>
                <ul className="mt-1 list-disc pl-4 space-y-0.5">
                  {duplicateCheck.reasons.slice(0, 3).map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
              </div>
            )}

            {formError && (
              <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {formError}
              </div>
            )}

            <form onSubmit={handleSaveLead} className="mt-4 space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-semibold text-[#140A29]">Full Name *</label>
                  <input
                    required
                    value={fName}
                    onChange={(e) => setFName(e.target.value)}
                    className="w-full rounded-lg border border-[#140A29]/15 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-[#140A29]">Phone / WhatsApp *</label>
                  <input
                    required
                    value={fPhone}
                    onChange={(e) => setFPhone(e.target.value)}
                    placeholder="10-digit mobile"
                    className="w-full rounded-lg border border-[#140A29]/15 px-3 py-2"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="mb-1 block font-semibold text-[#140A29]">Lead Type</label>
                  <select
                    value={fType}
                    onChange={(e) => setFType(e.target.value as CrmLeadType)}
                    className="w-full rounded-lg border border-[#140A29]/15 bg-white px-2.5 py-2"
                  >
                    {CRM_LEAD_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-[#140A29]">Source</label>
                  <select
                    value={fSource}
                    onChange={(e) => setFSource(e.target.value as CrmLeadSource)}
                    className="w-full rounded-lg border border-[#140A29]/15 bg-white px-2.5 py-2"
                  >
                    {CRM_LEAD_SOURCES.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-[#140A29]">Priority</label>
                  <select
                    value={fPriority}
                    onChange={(e) => setFPriority(e.target.value as CrmPriority)}
                    className="w-full rounded-lg border border-[#140A29]/15 bg-white px-2.5 py-2"
                  >
                    <option value="Hot">Hot</option>
                    <option value="Warm">Warm</option>
                    <option value="Cold">Cold</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="mb-1 block font-semibold text-[#140A29]">Preferred Area</label>
                  <select
                    value={fLocation}
                    onChange={(e) => setFLocation(e.target.value)}
                    className="w-full rounded-lg border border-[#140A29]/15 bg-white px-2.5 py-2"
                  >
                    {PUNE_CORE_LOCALITIES.map((loc) => <option key={loc} value={loc}>{loc}</option>)}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-[#140A29]">Flat Type</label>
                  <select
                    value={fPropType}
                    onChange={(e) => setFPropType(e.target.value as PropertyType)}
                    className="w-full rounded-lg border border-[#140A29]/15 bg-white px-2.5 py-2"
                  >
                    {PROPERTY_TYPES.map((pt) => <option key={pt} value={pt}>{pt}</option>)}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-[#140A29]">Max Budget (₹)</label>
                  <input
                    type="number"
                    min={0}
                    value={fBudgetMax}
                    onChange={(e) => setFBudgetMax(e.target.value)}
                    placeholder="22000"
                    className="w-full rounded-lg border border-[#140A29]/15 px-3 py-2"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-semibold text-[#140A29]">Stage</label>
                  <select
                    value={fStage}
                    onChange={(e) => setFStage(e.target.value as CrmLeadStage)}
                    className="w-full rounded-lg border border-[#140A29]/15 bg-white px-2.5 py-2"
                  >
                    {CRM_LEAD_STAGES.map((st) => <option key={st} value={st}>{st}</option>)}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-[#140A29]">Next Follow-up</label>
                  <input
                    type="datetime-local"
                    value={fNextFollowUp}
                    onChange={(e) => setFNextFollowUp(e.target.value)}
                    className="w-full rounded-lg border border-[#140A29]/15 px-2.5 py-2"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-semibold text-[#140A29]">Email (Optional)</label>
                  <input
                    type="email"
                    value={fEmail}
                    onChange={(e) => setFEmail(e.target.value)}
                    className="w-full rounded-lg border border-[#140A29]/15 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-[#140A29]">Property Code Ref</label>
                  <input
                    value={fPropertyRef}
                    onChange={(e) => setFPropertyRef(e.target.value)}
                    placeholder="e.g., WB-2041"
                    className="w-full rounded-lg border border-[#140A29]/15 px-3 py-2"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="rounded-lg border border-[#140A29]/15 px-4 py-2 font-semibold text-[#140A29]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-[#6B1CD4] px-4 py-2 font-semibold text-white hover:bg-[#5714B5] disabled:opacity-50"
                >
                  {saving ? 'Saving...' : editingLead ? 'Save Changes' : 'Create Lead'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

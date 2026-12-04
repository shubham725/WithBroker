import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Inbox,
  Plus,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { AdminPropertyRecord } from '../../types/property';
import type {
  CrmCommChannel,
  CrmConversation,
  CrmLead,
  CrmMessage,
  CrmMessageTemplate,
  CrmPublicEnquiry,
} from '../../types/crm';
import {
  createCrmConversation,
  createCrmTemplate,
  deleteCrmTemplate,
  logCrmMessage,
  markConversationStatus,
  seedDefaultTemplatesIfEmpty,
} from '../../lib/crmRepo';
import {
  buildPropertyRecommendationMessage,
  buildWhatsAppCrmLink,
  renderMessageTemplate,
} from '../../utils/crmLogic';

interface CrmUnifiedInboxProps {
  mode: 'inbox' | 'channel-whatsapp' | 'channel-telegram' | 'channel-website' | 'templates' | 'comm-history';
  conversations: CrmConversation[];
  messages: CrmMessage[];
  templates: CrmMessageTemplate[];
  leads: CrmLead[];
  properties: AdminPropertyRecord[];
  publicEnquiries: CrmPublicEnquiry[];
  adminEmail: string;
  onRefresh: () => Promise<void>;
}

const DELIVERY_LABELS: Record<CrmMessage['deliveryStatus'], string> = {
  external_click: 'External Click (WhatsApp Mode A)',
  manual_log: 'Manual CRM Log',
  api_sent: 'API Sent',
  api_delivered: 'API Delivered',
  api_read: 'API Read',
  api_failed: 'API Failed',
  inbound_webhook: 'Inbound Webhook',
};

export const CrmUnifiedInbox: React.FC<CrmUnifiedInboxProps> = ({
  mode,
  conversations,
  messages,
  templates,
  leads,
  properties,
  publicEnquiries,
  adminEmail,
  onRefresh,
}) => {
  const [selectedConvId, setSelectedConvId] = useState<string>(conversations[0]?.id || '');
  const [channelFilter, setChannelFilter] = useState<string>(
    mode === 'channel-whatsapp'
      ? 'WhatsApp'
      : mode === 'channel-telegram'
        ? 'Telegram'
        : mode === 'channel-website'
          ? 'Website'
          : 'all'
  );
  const [composerText, setComposerText] = useState('');
  const [composerDir, setComposerDir] = useState<'outbound' | 'inbound'>('outbound');
  const [selectedPropCode, setSelectedPropCode] = useState('');
  const [showNewConv, setShowNewConv] = useState(false);
  const [newConvName, setNewConvName] = useState('');
  const [newConvPhone, setNewConvPhone] = useState('');
  const [newConvChannel, setNewConvChannel] = useState<CrmCommChannel>('WhatsApp');
  const [copiedTplId, setCopiedTplId] = useState<string | null>(null);

  // Template creator state
  const [tplName, setTplName] = useState('');
  const [tplCategory, setTplCategory] = useState<CrmMessageTemplate['category']>('New Lead Welcome');
  const [tplLang, setTplLang] = useState<CrmMessageTemplate['language']>('English');
  const [tplBody, setTplBody] = useState('');

  React.useEffect(() => {
    if (mode === 'channel-whatsapp') setChannelFilter('WhatsApp');
    else if (mode === 'channel-telegram') setChannelFilter('Telegram');
    else if (mode === 'channel-website') setChannelFilter('Website');
    else if (mode === 'inbox') setChannelFilter('all');
  }, [mode]);

  const filteredConversations = useMemo(() => {
    return conversations.filter((c) => {
      if (channelFilter !== 'all' && c.channel !== channelFilter) return false;
      return true;
    });
  }, [conversations, channelFilter]);

  const activeConv = useMemo(() => {
    return (
      filteredConversations.find((c) => c.id === selectedConvId) ||
      filteredConversations[0] ||
      null
    );
  }, [filteredConversations, selectedConvId]);

  const activeMessages = useMemo(() => {
    if (!activeConv) return [];
    return messages
      .filter((m) => m.conversationId === activeConv.id)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }, [messages, activeConv]);

  const linkedLead = useMemo(() => {
    if (!activeConv) return null;
    return (
      leads.find((l) => l.id === activeConv.leadId) ||
      leads.find((l) => l.phone === activeConv.customerPhone) ||
      null
    );
  }, [leads, activeConv]);

  // ─── Mode: Message Templates Manager ────────────────────────────────────────
  if (mode === 'templates') {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#140A29]/10 bg-white p-4">
          <div>
            <h3 className="font-display text-sm font-bold text-[#140A29]">
              WhatsApp &amp; Telegram Message Templates (English / Hindi / Marathi)
            </h3>
            <p className="text-xs text-[#6E6782]">
              Supports placeholders like <code>{'{{name}}'}</code>, <code>{'{{locality}}'}</code>, <code>{'{{propertyCode}}'}</code>, <code>{'{{rent}}'}</code>.
            </p>
          </div>
          {templates.length === 0 && (
            <button
              type="button"
              onClick={async () => {
                await seedDefaultTemplatesIfEmpty(templates);
                await onRefresh();
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#6B1CD4] px-3 py-1.5 text-xs font-semibold text-white"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Load Starter EN/HI/MR Templates</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Add Template Form */}
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!tplName.trim() || !tplBody.trim()) return;
              await createCrmTemplate({
                name: tplName.trim(),
                category: tplCategory,
                language: tplLang,
                channel: 'WhatsApp',
                body: tplBody.trim(),
                isDefault: false,
              });
              setTplName('');
              setTplBody('');
              await onRefresh();
            }}
            className="rounded-xl border border-[#140A29]/10 bg-white p-4 space-y-3 text-xs h-fit"
          >
            <h4 className="font-display text-sm font-bold text-[#140A29]">Create Template</h4>
            <div>
              <label className="mb-1 block font-semibold">Template Name *</label>
              <input
                required
                value={tplName}
                onChange={(e) => setTplName(e.target.value)}
                placeholder="e.g., Kharadi 1BHK Follow-up"
                className="w-full rounded-lg border border-[#140A29]/15 px-3 py-2"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block font-semibold">Category</label>
                <select
                  value={tplCategory}
                  onChange={(e) => setTplCategory(e.target.value as CrmMessageTemplate['category'])}
                  className="w-full rounded-lg border border-[#140A29]/15 bg-white px-2 py-2"
                >
                  <option value="New Lead Welcome">New Lead Welcome</option>
                  <option value="Property Suggestions">Property Suggestions</option>
                  <option value="Site Visit Confirmation">Site Visit Confirmation</option>
                  <option value="Visit Follow-up">Visit Follow-up</option>
                  <option value="Owner Availability Check">Owner Availability Check</option>
                  <option value="Roommate Match Intro">Roommate Match Intro</option>
                  <option value="Inactive Lead Reactivation">Inactive Lead Reactivation</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block font-semibold">Language</label>
                <select
                  value={tplLang}
                  onChange={(e) => setTplLang(e.target.value as CrmMessageTemplate['language'])}
                  className="w-full rounded-lg border border-[#140A29]/15 bg-white px-2 py-2"
                >
                  <option value="English">English</option>
                  <option value="Hindi">Hindi</option>
                  <option value="Marathi">Marathi</option>
                </select>
              </div>
            </div>
            <div>
              <label className="mb-1 block font-semibold">Message Body *</label>
              <textarea
                required
                rows={4}
                value={tplBody}
                onChange={(e) => setTplBody(e.target.value)}
                placeholder="Hello {{name}}, we have verified flats in {{locality}}..."
                className="w-full rounded-lg border border-[#140A29]/15 p-2"
              />
            </div>
            <button
              type="submit"
              className="w-full rounded-lg bg-[#6B1CD4] py-2 font-semibold text-white hover:bg-[#5714B5]"
            >
              Save Template
            </button>
          </form>

          {/* Saved Templates Grid */}
          <div className="lg:col-span-2 grid grid-cols-1 md:grid-cols-2 gap-3">
            {templates.length === 0 ? (
              <div className="md:col-span-2 rounded-xl border border-[#140A29]/10 bg-white p-10 text-center text-xs text-[#6E6782]">
                No message templates yet. Click &ldquo;Load Starter EN/HI/MR Templates&rdquo; above or create your own.
              </div>
            ) : (
              templates.map((tpl) => (
                <div
                  key={tpl.id}
                  className="flex flex-col justify-between rounded-xl border border-[#140A29]/10 bg-white p-4 text-xs"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-bold text-[#140A29]">{tpl.name}</p>
                        <p className="text-[11px] text-[#6B1CD4]">
                          {tpl.category} · {tpl.language}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteCrmTemplate(tpl.id);
                          await onRefresh();
                        }}
                        aria-label="Delete template"
                        className="text-red-500 hover:text-red-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <p className="mt-2.5 whitespace-pre-wrap rounded-lg bg-[#FAF8FE] p-2.5 text-[#3A334D] leading-relaxed">
                      {tpl.body}
                    </p>
                  </div>
                  <div className="mt-3 flex justify-end">
                    <button
                      type="button"
                      onClick={async () => {
                        await navigator.clipboard.writeText(tpl.body);
                        setCopiedTplId(tpl.id);
                        window.setTimeout(() => setCopiedTplId(null), 1800);
                      }}
                      className="inline-flex items-center gap-1 rounded-md border border-[#140A29]/15 px-2.5 py-1 font-semibold text-[#140A29]"
                    >
                      {copiedTplId === tpl.id ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                      <span>{copiedTplId === tpl.id ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    );
  }

  // ─── Mode: Communication History ────────────────────────────────────────────
  if (mode === 'comm-history') {
    return (
      <div className="rounded-xl border border-[#140A29]/10 bg-white overflow-hidden">
        <div className="border-b border-[#140A29]/8 px-4 py-3">
          <h3 className="font-display text-sm font-bold text-[#140A29]">
            All Logged Communications ({messages.length})
          </h3>
          <p className="text-xs text-[#6E6782]">
            Honest channel status: distinguishes External Click (WhatsApp Mode A), Manual CRM Logs, and verified Webhook/API deliveries.
          </p>
        </div>
        {messages.length === 0 ? (
          <div className="p-10 text-center text-xs text-[#6E6782]">
            No messages logged yet. Use Unified Inbox to log WhatsApp, Telegram, or Phone communications.
          </div>
        ) : (
          <div className="divide-y divide-[#140A29]/8 max-h-[600px] overflow-y-auto text-xs">
            {messages.map((m) => (
              <div key={m.id} className="p-3.5 flex flex-wrap items-start justify-between gap-2">
                <div className="space-y-1 max-w-2xl">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-[#140A29]">{m.channel}</span>
                    <span className="text-[11px] uppercase font-semibold text-[#6B1CD4]">
                      {m.direction}
                    </span>
                    <span className="rounded-md bg-[#FAF8FE] border border-[#140A29]/10 px-1.5 py-0.5 text-[10px] text-[#544E66]">
                      {DELIVERY_LABELS[m.deliveryStatus]}
                    </span>
                  </div>
                  <p className="text-[#3A334D] whitespace-pre-wrap">{m.body}</p>
                </div>
                <span className="text-[11px] text-[#6E6782] tabular-nums">
                  {new Date(m.createdAt).toLocaleString('en-IN')}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // ─── Mode: 3-Pane Responsive Unified Inbox ──────────────────────────────────
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#140A29]/10 bg-white p-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(['all', 'WhatsApp', 'Telegram', 'Website', 'Phone Call', 'Instagram', 'Facebook'] as const).map(
            (ch) => (
              <button
                key={ch}
                type="button"
                onClick={() => setChannelFilter(ch)}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                  channelFilter === ch
                    ? 'bg-[#6B1CD4] text-white'
                    : 'text-[#544E66] hover:bg-[#F3EEFC]'
                }`}
              >
                {ch === 'all' ? 'All Channels' : ch}
              </button>
            )
          )}
        </div>
        <button
          type="button"
          onClick={() => setShowNewConv(true)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#6B1CD4] px-3 py-1.5 text-xs font-semibold text-white"
        >
          <Plus className="h-3.5 w-3.5" /> New Thread
        </button>
      </div>

      {mode === 'channel-website' && publicEnquiries.length > 0 && (
        <div className="rounded-xl border border-[#6B1CD4]/20 bg-[#F8F4FF] p-3.5 text-xs">
          <p className="font-bold text-[#140A29]">
            Website Form Submissions ({publicEnquiries.length} total ·{' '}
            {publicEnquiries.filter((e) => e.status === 'new').length} new)
          </p>
          <p className="text-[#544E66]">
            Open Tenant Requirements to convert pending website enquiries directly into CRM Leads &amp; Requirements.
          </p>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Pane 1: Conversation List */}
        <div className="lg:col-span-4 rounded-xl border border-[#140A29]/10 bg-white overflow-hidden">
          <div className="border-b border-[#140A29]/8 bg-[#FAF8FE] px-4 py-2.5 text-xs font-bold text-[#140A29]">
            Conversations ({filteredConversations.length})
          </div>
          {filteredConversations.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#6E6782]">
              <Inbox className="mx-auto h-7 w-7 text-[#B5A8D6]" />
              <p className="mt-2">No threads in this channel yet. Click &ldquo;New Thread&rdquo; to log WhatsApp, Telegram, or Call interactions.</p>
            </div>
          ) : (
            <div className="divide-y divide-[#140A29]/8 max-h-[540px] overflow-y-auto">
              {filteredConversations.map((c) => {
                const selected = activeConv?.id === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSelectedConvId(c.id)}
                    className={`w-full p-3.5 text-left text-xs transition-colors ${
                      selected ? 'bg-[#F5F0FD] border-l-2 border-[#6B1CD4]' : 'hover:bg-[#FAF8FE]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[#140A29] truncate">{c.customerName}</span>
                      <span className="text-[10px] font-semibold text-[#6B1CD4]">{c.channel}</span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-[#6E6782] tabular-nums">{c.customerPhone}</p>
                    <p className="mt-1 truncate text-[#463F59]">
                      {c.lastMessagePreview || 'Thread opened'}
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Pane 2: Active Thread & Composer */}
        <div className="lg:col-span-5 flex flex-col rounded-xl border border-[#140A29]/10 bg-white overflow-hidden min-h-[460px]">
          {activeConv ? (
            <>
              <div className="flex items-center justify-between border-b border-[#140A29]/8 px-4 py-3 text-xs">
                <div>
                  <p className="font-bold text-[#140A29]">{activeConv.customerName}</p>
                  <p className="text-[11px] text-[#6E6782]">
                    {activeConv.channel} · {activeConv.customerPhone}
                  </p>
                </div>
                <select
                  value={activeConv.status}
                  onChange={async (e) => {
                    await markConversationStatus(
                      activeConv,
                      e.target.value as CrmConversation['status']
                    );
                    await onRefresh();
                  }}
                  className="rounded-md border border-[#140A29]/15 bg-white px-2 py-1 text-[11px] font-semibold"
                >
                  <option value="Open">Open</option>
                  <option value="Pending">Pending</option>
                  <option value="Closed">Closed</option>
                </select>
              </div>

              <div className="flex-1 space-y-2.5 overflow-y-auto p-4 bg-[#FAF8FE] max-h-[340px]">
                {activeMessages.length === 0 ? (
                  <p className="text-center text-xs text-[#6E6782] py-10">
                    No messages logged in this thread yet.
                  </p>
                ) : (
                  activeMessages.map((m) => (
                    <div
                      key={m.id}
                      className={`max-w-[85%] rounded-xl p-3 text-xs ${
                        m.direction === 'outbound'
                          ? 'ml-auto bg-[#6B1CD4] text-white'
                          : 'bg-white border border-[#140A29]/10 text-[#140A29]'
                      }`}
                    >
                      <p className="whitespace-pre-wrap leading-relaxed">{m.body}</p>
                      <p
                        className={`mt-1.5 text-[10px] ${
                          m.direction === 'outbound' ? 'text-white/75' : 'text-[#6E6782]'
                        }`}
                      >
                        {DELIVERY_LABELS[m.deliveryStatus]} ·{' '}
                        {new Date(m.createdAt).toLocaleTimeString('en-IN', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </p>
                    </div>
                  ))
                )}
              </div>

              {/* Composer */}
              <div className="border-t border-[#140A29]/10 p-3 space-y-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={composerDir}
                    onChange={(e) => setComposerDir(e.target.value as 'outbound' | 'inbound')}
                    className="rounded-md border border-[#140A29]/15 bg-white px-2 py-1 text-[11px]"
                  >
                    <option value="outbound">Outbound Message</option>
                    <option value="inbound">Log Inbound Reply</option>
                  </select>

                  {templates.length > 0 && (
                    <select
                      defaultValue=""
                      onChange={(e) => {
                        const tpl = templates.find((t) => t.id === e.target.value);
                        if (tpl) {
                          setComposerText(
                            renderMessageTemplate(tpl.body, {
                              name: activeConv.customerName,
                              locality: linkedLead?.preferredLocations[0] || 'Pune',
                              propertyCode: selectedPropCode || linkedLead?.propertyIdRef || 'WB-Flat',
                              rent: '',
                              visitTime: '',
                            })
                          );
                        }
                      }}
                      className="rounded-md border border-[#140A29]/15 bg-white px-2 py-1 text-[11px] max-w-[160px]"
                    >
                      <option value="">Insert Template...</option>
                      {templates.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                  )}

                  <select
                    value={selectedPropCode}
                    onChange={(e) => {
                      const code = e.target.value;
                      setSelectedPropCode(code);
                      const prop = properties.find((p) => p.propertyCode === code);
                      if (prop) {
                        setComposerText(
                          buildPropertyRecommendationMessage(activeConv.customerName, [prop])
                        );
                      }
                    }}
                    className="rounded-md border border-[#140A29]/15 bg-white px-2 py-1 text-[11px] max-w-[150px]"
                  >
                    <option value="">Insert Flat Link...</option>
                    {properties
                      .filter((p) => p.workflowStatus === 'Available')
                      .slice(0, 30)
                      .map((p) => (
                        <option key={p.id} value={p.propertyCode}>
                          {p.propertyCode} ({p.locality})
                        </option>
                      ))}
                  </select>
                </div>

                <textarea
                  rows={2}
                  value={composerText}
                  onChange={(e) => setComposerText(e.target.value)}
                  placeholder="Write message to log or launch in WhatsApp..."
                  className="w-full rounded-lg border border-[#140A29]/15 p-2 text-xs outline-none focus:border-[#6B1CD4]"
                />

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    disabled={!composerText.trim()}
                    onClick={async () => {
                      await logCrmMessage(activeConv, {
                        leadId: activeConv.leadId,
                        channel: activeConv.channel,
                        direction: composerDir,
                        body: composerText.trim(),
                        deliveryStatus: 'manual_log',
                        providerMessageId: '',
                        propertyCodeRef: selectedPropCode,
                      });
                      setComposerText('');
                      await onRefresh();
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#6B1CD4] px-3 py-1.5 font-semibold text-white disabled:opacity-50"
                  >
                    <Send className="h-3.5 w-3.5" /> Save Manual Log
                  </button>

                  {activeConv.customerPhone && (
                    <a
                      href={buildWhatsAppCrmLink(
                        activeConv.customerPhone,
                        composerText.trim() || `Hello ${activeConv.customerName}, WithBroker Pune here.`
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={async () => {
                        if (composerText.trim()) {
                          await logCrmMessage(activeConv, {
                            leadId: activeConv.leadId,
                            channel: 'WhatsApp',
                            direction: 'outbound',
                            body: composerText.trim(),
                            deliveryStatus: 'external_click',
                            providerMessageId: '',
                            propertyCodeRef: selectedPropCode,
                          });
                          setComposerText('');
                          await onRefresh();
                        }
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-700"
                    >
                      <ExternalLink className="h-3.5 w-3.5" /> Open in WhatsApp (Mode A)
                    </a>
                  )}
                </div>
              </div>
            </>
          ) : (
            <div className="flex flex-1 items-center justify-center p-8 text-xs text-[#6E6782]">
              Select a conversation thread or start a new one.
            </div>
          )}
        </div>

        {/* Pane 3: Linked Lead & Context */}
        <div className="lg:col-span-3 rounded-xl border border-[#140A29]/10 bg-white p-4 text-xs space-y-3">
          <h4 className="font-display text-sm font-bold text-[#140A29]">Customer Context</h4>
          {linkedLead ? (
            <div className="space-y-2">
              <p className="font-bold text-[#6B1CD4]">{linkedLead.leadCode}</p>
              <p className="text-[#140A29] font-semibold">{linkedLead.name}</p>
              <p className="text-[#544E66]">Stage: {linkedLead.stage}</p>
              <p className="text-[#544E66]">Type: {linkedLead.leadType}</p>
              <p className="text-[#544E66]">
                Areas: {linkedLead.preferredLocations.join(', ') || 'Pune'}
              </p>
              <p className="text-[#544E66]">
                Budget: {linkedLead.budgetMax ? `₹${linkedLead.budgetMax.toLocaleString('en-IN')}` : 'Open'}
              </p>
            </div>
          ) : (
            <p className="text-[#6E6782]">
              No linked CRM Lead matched by phone yet. Create a lead with matching mobile number to view pipeline &amp; requirement context here.
            </p>
          )}
        </div>
      </div>

      {/* New Conversation Modal */}
      {showNewConv && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#140A29]/55 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#140A29]/10 pb-3">
              <h3 className="font-display text-base font-bold text-[#140A29]">Start New Thread</h3>
              <button type="button" onClick={() => setShowNewConv(false)}>
                <X className="h-4 w-4 text-[#6E6782]" />
              </button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const id = await createCrmConversation({
                  leadId: '',
                  contactId: '',
                  customerName: newConvName.trim(),
                  customerPhone: newConvPhone.trim(),
                  channel: newConvChannel,
                  status: 'Open',
                  unreadCount: 0,
                  lastMessagePreview: 'Conversation started',
                  lastMessageAt: new Date().toISOString(),
                  assignedTo: adminEmail,
                  tags: [],
                });
                setSelectedConvId(id);
                setShowNewConv(false);
                setNewConvName('');
                setNewConvPhone('');
                await onRefresh();
              }}
              className="mt-4 space-y-3 text-xs"
            >
              <div>
                <label className="mb-1 block font-semibold">Customer Name *</label>
                <input required value={newConvName} onChange={(e) => setNewConvName(e.target.value)} className="w-full rounded-lg border border-[#140A29]/15 px-3 py-2" />
              </div>
              <div>
                <label className="mb-1 block font-semibold">Phone / Handle *</label>
                <input required value={newConvPhone} onChange={(e) => setNewConvPhone(e.target.value)} className="w-full rounded-lg border border-[#140A29]/15 px-3 py-2" />
              </div>
              <div>
                <label className="mb-1 block font-semibold">Channel</label>
                <select value={newConvChannel} onChange={(e) => setNewConvChannel(e.target.value as CrmCommChannel)} className="w-full rounded-lg border border-[#140A29]/15 bg-white px-2.5 py-2">
                  <option value="WhatsApp">WhatsApp</option>
                  <option value="Telegram">Telegram</option>
                  <option value="Website">Website</option>
                  <option value="Phone Call">Phone Call</option>
                  <option value="Instagram">Instagram</option>
                  <option value="Facebook">Facebook</option>
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowNewConv(false)} className="rounded-lg border border-[#140A29]/15 px-4 py-2 font-semibold">Cancel</button>
                <button type="submit" className="rounded-lg bg-[#6B1CD4] px-4 py-2 font-semibold text-white">Create Thread</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

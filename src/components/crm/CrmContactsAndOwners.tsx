import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { AdminPropertyRecord } from '../../types/property';
import type { RoommateListingRecord } from '../../types/roommate';
import type { CrmContact, CrmContactCategory, CrmLead } from '../../types/crm';
import {
  createCrmContact,
  createCrmTask,
  deleteCrmContact,
  syncOwnersAndBrokersFromProperties,
  updateCrmContact,
} from '../../lib/crmRepo';
import { buildSafeCsv, buildWhatsAppCrmLink } from '../../utils/crmLogic';

interface CrmContactsAndOwnersProps {
  mode: 'owners' | 'brokers' | 'roommate-crm' | 'contacts';
  contacts: CrmContact[];
  properties: AdminPropertyRecord[];
  roommates: RoommateListingRecord[];
  leads: CrmLead[];
  adminEmail: string;
  onRefresh: () => Promise<void>;
}

export const CrmContactsAndOwners: React.FC<CrmContactsAndOwnersProps> = ({
  mode,
  contacts,
  properties,
  roommates,
  leads,
  adminEmail,
  onRefresh,
}) => {
  const [search, setSearch] = useState('');
  const [syncing, setSyncing] = useState(false);
  const [syncMsg, setSyncMsg] = useState<string | null>(null);
  const [showModal, setShowModal] = useState(false);

  const [fName, setFName] = useState('');
  const [fCategory, setFCategory] = useState<CrmContactCategory>(
    mode === 'owners' ? 'Property Owner' : mode === 'brokers' ? 'Broker' : 'Tenant'
  );
  const [fPhone, setFPhone] = useState('');
  const [fEmail, setFEmail] = useState('');
  const [fCompany, setFCompany] = useState('');
  const [fAreas, setFAreas] = useState('Viman Nagar, Kharadi');
  const [fTerms, setFTerms] = useState('');
  const [fNotes, setFNotes] = useState('');

  const filteredContacts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return contacts.filter((c) => {
      if (mode === 'owners' && c.category !== 'Property Owner') return false;
      if (mode === 'brokers' && c.category !== 'Broker') return false;
      if (mode === 'roommate-crm' && c.category !== 'Roommate Seeker') return false;
      if (q) {
        const hay = `${c.contactCode} ${c.name} ${c.phone} ${c.email} ${c.operatingAreas.join(' ')} ${c.linkedPropertyCodes.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [contacts, mode, search]);

  const roommateLeads = useMemo(
    () =>
      leads.filter(
        (l) =>
          l.leadType === 'Roommate Seeker' || l.leadType === 'Existing Tenant (Roommate Needed)'
      ),
    [leads]
  );

  const handleSync = async () => {
    setSyncing(true);
    setSyncMsg(null);
    try {
      const added = await syncOwnersAndBrokersFromProperties(properties, contacts);
      setSyncMsg(
        added > 0
          ? `Synced ${added} new owner/broker contact(s) from existing property submissions.`
          : 'All property owners & brokers are already synced and linked.'
      );
      await onRefresh();
    } finally {
      setSyncing(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    await createCrmContact({
      name: fName.trim(),
      category: fCategory,
      phone: fPhone.trim(),
      whatsapp: fPhone.trim(),
      email: fEmail.trim(),
      companyOrAgency: fCompany.trim(),
      operatingAreas: fAreas
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      verificationStatus: 'Unverified',
      preferredChannel: 'WhatsApp',
      brokerageTerms: fTerms.trim(),
      linkedPropertyCodes: [],
      notes: fNotes.trim(),
      tags: [],
      lastConfirmedAt: null,
    });
    setShowModal(false);
    setFName('');
    setFPhone('');
    setFEmail('');
    setFCompany('');
    setFTerms('');
    setFNotes('');
    await onRefresh();
  };

  const handleExport = () => {
    const csv = buildSafeCsv(
      ['Code', 'Name', 'Category', 'Phone', 'Email', 'Agency', 'Operating Areas', 'Linked Properties', 'Verification'],
      filteredContacts.map((c) => [
        c.contactCode,
        c.name,
        c.category,
        c.phone,
        c.email,
        c.companyOrAgency,
        c.operatingAreas.join(' | '),
        c.linkedPropertyCodes.join(' | '),
        c.verificationStatus,
      ])
    );
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `withbroker-${mode}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#140A29]/10 bg-white p-3">
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[#6E6782]" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, phone, area, property code..."
            className="w-full rounded-lg border border-[#140A29]/15 pl-8 pr-3 py-1.5 text-xs outline-none focus:border-[#6B1CD4]"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {(mode === 'owners' || mode === 'brokers' || mode === 'contacts') && (
            <button
              type="button"
              disabled={syncing}
              onClick={() => void handleSync()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#6B1CD4]/30 bg-[#F7F3FF] px-3 py-1.5 text-xs font-semibold text-[#6B1CD4] hover:bg-[#EFE5FF] disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
              <span>Sync From Properties</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#140A29]/15 px-3 py-1.5 text-xs font-semibold text-[#140A29]"
          >
            <Download className="h-3.5 w-3.5" /> CSV
          </button>
          <button
            type="button"
            onClick={() => setShowModal(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#6B1CD4] px-3 py-1.5 text-xs font-semibold text-white"
          >
            <Plus className="h-3.5 w-3.5" /> Add Contact
          </button>
        </div>
      </div>

      {syncMsg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
          {syncMsg}
        </div>
      )}

      {/* Roommate CRM Bridge */}
      {mode === 'roommate-crm' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-xl border border-[#140A29]/10 bg-white p-4">
            <h3 className="font-display text-sm font-bold text-[#140A29]">
              Roommate Connect Live Listings ({roommates.length})
            </h3>
            <p className="text-xs text-[#6E6782]">
              Directly linked from Roommate Connect submissions without duplicating records.
            </p>
            <div className="mt-3 divide-y divide-[#140A29]/8 max-h-80 overflow-y-auto text-xs">
              {roommates.length === 0 ? (
                <p className="py-6 text-center text-[#6E6782]">No roommate listings submitted yet.</p>
              ) : (
                roommates.slice(0, 20).map((r) => (
                  <div key={r.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold text-[#140A29]">
                        {r.listingCode} · {r.name} ({r.status})
                      </p>
                      <p className="text-[11px] text-[#6E6782]">
                        {r.location} · {r.roomType} · ₹{r.rent.toLocaleString('en-IN')}/mo · {r.preferredGender}
                      </p>
                    </div>
                    <a
                      href={buildWhatsAppCrmLink(
                        r.whatsappNumber || r.contactNumber,
                        `Hello ${r.name}, checking in from WithBroker Roommate Connect regarding ${r.listingCode} in ${r.location}.`
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-700"
                    >
                      WhatsApp
                    </a>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="rounded-xl border border-[#140A29]/10 bg-white p-4">
            <h3 className="font-display text-sm font-bold text-[#140A29]">
              Roommate CRM Leads ({roommateLeads.length})
            </h3>
            <div className="mt-3 divide-y divide-[#140A29]/8 max-h-80 overflow-y-auto text-xs">
              {roommateLeads.length === 0 ? (
                <p className="py-6 text-center text-[#6E6782]">No roommate CRM leads yet.</p>
              ) : (
                roommateLeads.map((l) => (
                  <div key={l.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold text-[#140A29]">
                        {l.name} ({l.leadCode})
                      </p>
                      <p className="text-[11px] text-[#6E6782]">
                        {l.preferredLocations.join(', ') || 'Pune'} · {l.stage} · {l.phone}
                      </p>
                    </div>
                    <span className="text-[11px] font-semibold text-[#6B1CD4]">{l.priority}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Contacts / Owners / Brokers List */}
      <div className="rounded-xl border border-[#140A29]/10 bg-white overflow-hidden">
        {filteredContacts.length === 0 ? (
          <div className="p-10 text-center text-xs text-[#6E6782]">
            No records in this view yet. Click &ldquo;Sync From Properties&rdquo; to automatically link owners &amp; brokers from your existing Pune listings, or add a contact manually.
          </div>
        ) : (
          <div className="divide-y divide-[#140A29]/8">
            {filteredContacts.map((c) => (
              <div
                key={c.id}
                className="flex flex-wrap items-center justify-between gap-3 p-4 text-xs hover:bg-[#FAF8FE]"
              >
                <div className="space-y-1 min-w-[220px]">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-sm text-[#140A29]">{c.name}</span>
                    <span className="text-[11px] text-[#6E6782]">{c.contactCode}</span>
                    <span className="rounded-md bg-[#F3EEFC] px-1.5 py-0.5 text-[10px] font-semibold text-[#6B1CD4]">
                      {c.category}
                    </span>
                    {c.verificationStatus === 'Verified' && (
                      <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-emerald-700">
                        <CheckCircle2 className="h-3 w-3" /> Verified
                      </span>
                    )}
                  </div>
                  <p className="text-[#463F59] tabular-nums">
                    {c.phone} {c.email ? `· ${c.email}` : ''}{' '}
                    {c.companyOrAgency ? `· ${c.companyOrAgency}` : ''}
                  </p>
                  <p className="text-[11px] text-[#6E6782]">
                    Areas: {c.operatingAreas.join(', ') || 'Pune'}{' '}
                    {c.linkedPropertyCodes.length > 0 && (
                      <span>· Listings: {c.linkedPropertyCodes.join(', ')}</span>
                    )}
                    {c.brokerageTerms ? ` · Terms: ${c.brokerageTerms}` : ''}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <select
                    value={c.verificationStatus}
                    onChange={async (e) => {
                      await updateCrmContact(c.id, c, {
                        verificationStatus: e.target.value as CrmContact['verificationStatus'],
                      });
                      await onRefresh();
                    }}
                    className="rounded-md border border-[#140A29]/15 bg-white px-2 py-1 text-[11px]"
                  >
                    <option value="Verified">Verified</option>
                    <option value="Unverified">Unverified</option>
                    <option value="Flagged">Flagged</option>
                  </select>

                  {(c.category === 'Property Owner' || c.category === 'Broker') && (
                    <button
                      type="button"
                      onClick={async () => {
                        await createCrmTask({
                          title: `Confirm flat availability with ${c.name}`,
                          description: `Check availability for ${c.linkedPropertyCodes.join(', ') || 'listings'} (${c.phone})`,
                          category: 'Owner Availability Check',
                          priority: 'Warm',
                          status: 'Pending',
                          dueDate: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
                          leadId: '',
                          leadName: c.name,
                          propertyCode: c.linkedPropertyCodes[0] || '',
                          assignedTo: adminEmail,
                          completedAt: null,
                        });
                        setSyncMsg(`Created availability reconfirmation task for ${c.name}.`);
                        await onRefresh();
                      }}
                      className="inline-flex items-center gap-1 rounded-md border border-[#140A29]/15 px-2 py-1 text-[11px] font-semibold text-[#140A29] hover:bg-[#F3EEFC]"
                    >
                      <Clock className="h-3 w-3" /> Reconfirm Task
                    </button>
                  )}

                  <a
                    href={buildWhatsAppCrmLink(
                      c.whatsapp || c.phone,
                      `Hello ${c.name}, checking in from WithBroker Pune regarding availability of ${c.linkedPropertyCodes[0] || 'your Pune rental listing'}.`
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                  >
                    <ExternalLink className="h-3 w-3" /> WhatsApp
                  </a>

                  <button
                    type="button"
                    onClick={async () => {
                      await deleteCrmContact(c.id);
                      await onRefresh();
                    }}
                    aria-label="Delete contact"
                    className="rounded-md border border-red-200 p-1 text-red-600 hover:bg-red-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Add Contact Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#140A29]/55 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#140A29]/10 pb-3">
              <h3 className="font-display text-base font-bold text-[#140A29]">Add CRM Contact</h3>
              <button type="button" onClick={() => setShowModal(false)}>
                <X className="h-4 w-4 text-[#6E6782]" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="mt-4 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-semibold">Name *</label>
                  <input required value={fName} onChange={(e) => setFName(e.target.value)} className="w-full rounded-lg border border-[#140A29]/15 px-3 py-2" />
                </div>
                <div>
                  <label className="mb-1 block font-semibold">Category</label>
                  <select value={fCategory} onChange={(e) => setFCategory(e.target.value as CrmContactCategory)} className="w-full rounded-lg border border-[#140A29]/15 bg-white px-2.5 py-2">
                    <option value="Property Owner">Property Owner</option>
                    <option value="Broker">Broker</option>
                    <option value="Tenant">Tenant</option>
                    <option value="Roommate Seeker">Roommate Seeker</option>
                    <option value="Vendor / Partner">Vendor / Partner</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-semibold">Phone *</label>
                  <input required value={fPhone} onChange={(e) => setFPhone(e.target.value)} className="w-full rounded-lg border border-[#140A29]/15 px-3 py-2" />
                </div>
                <div>
                  <label className="mb-1 block font-semibold">Email</label>
                  <input type="email" value={fEmail} onChange={(e) => setFEmail(e.target.value)} className="w-full rounded-lg border border-[#140A29]/15 px-3 py-2" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-semibold">Agency / Company</label>
                  <input value={fCompany} onChange={(e) => setFCompany(e.target.value)} className="w-full rounded-lg border border-[#140A29]/15 px-3 py-2" />
                </div>
                <div>
                  <label className="mb-1 block font-semibold">Brokerage Terms</label>
                  <input value={fTerms} onChange={(e) => setFTerms(e.target.value)} placeholder="e.g., 1 month / Zero" className="w-full rounded-lg border border-[#140A29]/15 px-3 py-2" />
                </div>
              </div>
              <div>
                <label className="mb-1 block font-semibold">Operating Areas (comma separated)</label>
                <input value={fAreas} onChange={(e) => setFAreas(e.target.value)} className="w-full rounded-lg border border-[#140A29]/15 px-3 py-2" />
              </div>
              <div>
                <label className="mb-1 block font-semibold">Notes</label>
                <textarea rows={2} value={fNotes} onChange={(e) => setFNotes(e.target.value)} className="w-full rounded-lg border border-[#140A29]/15 p-2" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowModal(false)} className="rounded-lg border border-[#140A29]/15 px-4 py-2 font-semibold">Cancel</button>
                <button type="submit" className="rounded-lg bg-[#6B1CD4] px-4 py-2 font-semibold text-white">Save Contact</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

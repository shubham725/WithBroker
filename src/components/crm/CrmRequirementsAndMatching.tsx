import React, { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Plus,
  Sparkles,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import type { AdminPropertyRecord, FurnishingStatus, PropertyType } from '../../types/property';
import type { CrmPublicEnquiry, CrmRequirement } from '../../types/crm';
import {
  convertPublicEnquiryToLead,
  createCrmRequirement,
  deleteCrmRequirement,
  dismissPublicEnquiry,
  updateCrmRequirement,
} from '../../lib/crmRepo';
import {
  PUNE_CORE_LOCALITIES,
  buildPropertyRecommendationMessage,
  buildWhatsAppCrmLink,
  matchPropertiesForRequirement,
} from '../../utils/crmLogic';

interface CrmRequirementsAndMatchingProps {
  mode: 'requirements' | 'property-matching';
  requirements: CrmRequirement[];
  publicEnquiries: CrmPublicEnquiry[];
  properties: AdminPropertyRecord[];
  onRefresh: () => Promise<void>;
  openCreateSignal?: number;
}

const FLAT_TYPES: PropertyType[] = ['1RK', '1BHK', '2BHK', '3BHK'];

export const CrmRequirementsAndMatching: React.FC<CrmRequirementsAndMatchingProps> = ({
  mode,
  requirements,
  publicEnquiries,
  properties,
  onRefresh,
  openCreateSignal,
}) => {
  const [selectedReqId, setSelectedReqId] = useState<string>(requirements[0]?.id || '');
  const [strictLocality, setStrictLocality] = useState(false);
  const [strictMaxBudget, setStrictMaxBudget] = useState(false);
  const [strictFurnishing, setStrictFurnishing] = useState(false);
  const [selectedPropertyCodes, setSelectedPropertyCodes] = useState<string[]>([]);
  const [copiedMsg, setCopiedMsg] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);

  // Create Requirement Form
  const [cName, setCName] = useState('');
  const [cPhone, setCPhone] = useState('');
  const [cLocations, setCLocations] = useState<string[]>(['Viman Nagar']);
  const [cTypes, setCTypes] = useState<PropertyType[]>(['1BHK']);
  const [cBudgetMin, setCBudgetMin] = useState('12000');
  const [cBudgetMax, setCBudgetMax] = useState('22000');
  const [cFurnishing, setCFurnishing] = useState<FurnishingStatus | 'Any'>('Any');
  const [cOccupancy, setCOccupancy] = useState<CrmRequirement['occupancyType']>('Any');
  const [cUrgency, setCUrgency] = useState<CrmRequirement['urgency']>('Immediate');
  const [cParking, setCParking] = useState(false);
  const [cLift, setCLift] = useState(false);
  const [cBalcony, setCBalcony] = useState(false);
  const [cNotes, setCNotes] = useState('');

  React.useEffect(() => {
    if (openCreateSignal && openCreateSignal > 0) {
      setShowCreateModal(true);
    }
  }, [openCreateSignal]);

  const activeRequirement = useMemo(() => {
    return (
      requirements.find((r) => r.id === selectedReqId) ||
      requirements.find((r) => r.status === 'Active') ||
      requirements[0] ||
      null
    );
  }, [requirements, selectedReqId]);

  const matches = useMemo(() => {
    if (!activeRequirement) return [];
    return matchPropertiesForRequirement(activeRequirement, properties, {
      strictLocality,
      strictMaxBudget,
      strictFurnishing,
    });
  }, [activeRequirement, properties, strictLocality, strictMaxBudget, strictFurnishing]);

  const selectedPropertiesForShare = useMemo(() => {
    return matches
      .filter((m) => selectedPropertyCodes.includes(m.property.propertyCode))
      .map((m) => m.property);
  }, [matches, selectedPropertyCodes]);

  const recommendationText = useMemo(() => {
    if (!activeRequirement || selectedPropertiesForShare.length === 0) return '';
    return buildPropertyRecommendationMessage(
      activeRequirement.customerName,
      selectedPropertiesForShare
    );
  }, [activeRequirement, selectedPropertiesForShare]);

  const newEnquiries = useMemo(
    () => publicEnquiries.filter((e) => e.status === 'new'),
    [publicEnquiries]
  );

  const handleCreateRequirement = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyId('create');
    try {
      const id = await createCrmRequirement({
        leadId: '',
        contactId: '',
        customerName: cName.trim(),
        customerPhone: cPhone.trim(),
        category: 'Rental Flat',
        preferredLocations: cLocations,
        propertyTypes: cTypes,
        budgetMin: Number(cBudgetMin) || 0,
        budgetMax: Number(cBudgetMax) || 0,
        depositLimit: null,
        moveInDate: cUrgency,
        furnishingPreference: cFurnishing,
        occupancyType: cOccupancy,
        roommatePreference: '',
        parkingRequired: cParking,
        liftRequired: cLift,
        balconyRequired: cBalcony,
        amenities: [],
        urgency: cUrgency,
        specialNotes: cNotes.trim(),
        status: 'Active',
      });
      setSelectedReqId(id);
      setShowCreateModal(false);
      setCName('');
      setCPhone('');
      setCNotes('');
      await onRefresh();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Public Website Enquiries Intake Queue */}
      {mode === 'requirements' && newEnquiries.length > 0 && (
        <div className="rounded-xl border border-[#6B1CD4]/25 bg-[#F8F4FF] p-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-bold text-[#140A29]">
                Incoming Website &amp; Webhook Enquiries ({newEnquiries.length})
              </h3>
              <p className="text-xs text-[#544E66]">
                Convert verified enquiries into CRM Leads &amp; matchable Tenant Requirements in one click.
              </p>
            </div>
          </div>
          <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-3">
            {newEnquiries.map((enq) => (
              <div
                key={enq.id}
                className="rounded-xl border border-[#140A29]/10 bg-white p-3.5 text-xs space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-bold text-[#140A29]">{enq.name}</p>
                    <p className="text-[11px] text-[#6E6782] tabular-nums">
                      {enq.phone} · {enq.enquiryType} · {enq.sourcePage}
                    </p>
                  </div>
                  <span className="text-[10px] text-[#6E6782]">
                    {new Date(enq.createdAt).toLocaleDateString('en-IN')}
                  </span>
                </div>
                <p className="text-[#463F59]">
                  {enq.preferredLocation || 'Pune'} · {enq.propertyType || 'Any flat'} ·{' '}
                  {enq.budgetMax ? `Up to ₹${enq.budgetMax.toLocaleString('en-IN')}` : 'Budget open'}
                  {enq.propertyCode ? ` · Ref: ${enq.propertyCode}` : ''}
                </p>
                {enq.message && <p className="text-[11px] text-[#544E66] italic">“{enq.message}”</p>}
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={busyId === enq.id}
                    onClick={async () => {
                      setBusyId(enq.id);
                      try {
                        const res = await convertPublicEnquiryToLead(enq);
                        if (res.requirementId) setSelectedReqId(res.requirementId);
                        await onRefresh();
                      } finally {
                        setBusyId(null);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#6B1CD4] px-3 py-1.5 font-semibold text-white hover:bg-[#5714B5] disabled:opacity-50"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    <span>Convert to Lead</span>
                  </button>
                  <button
                    type="button"
                    disabled={busyId === enq.id}
                    onClick={async () => {
                      setBusyId(enq.id);
                      try {
                        await dismissPublicEnquiry(enq.id);
                        await onRefresh();
                      } finally {
                        setBusyId(null);
                      }
                    }}
                    className="rounded-lg border border-[#140A29]/15 px-3 py-1.5 font-semibold text-[#544E66] hover:bg-[#FAF8FE]"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#140A29]/10 bg-white p-3">
        <div>
          <h3 className="font-display text-sm font-bold text-[#140A29]">
            {mode === 'property-matching'
              ? 'Smart Property Matching Engine'
              : `Tenant & Roommate Requirements (${requirements.length})`}
          </h3>
          <p className="text-xs text-[#6E6782]">
            Weighted 0–100 scoring across Location (30%), Rent (30%), Type (15%), Availability (10%), Furnishing (10%), Amenities (5%). Excludes Rented &amp; Pending flats.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreateModal(true)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#6B1CD4] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#5714B5]"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Add Requirement</span>
        </button>
      </div>

      {/* Main Split: Requirements List + Live Matching Results */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left: Requirements List */}
        <div className="lg:col-span-4 rounded-xl border border-[#140A29]/10 bg-white overflow-hidden">
          <div className="border-b border-[#140A29]/8 bg-[#FAF8FE] px-4 py-2.5 text-xs font-bold text-[#140A29]">
            Select Requirement to Match
          </div>
          {requirements.length === 0 ? (
            <div className="p-6 text-center text-xs text-[#6E6782]">
              No requirements saved yet. Click &ldquo;Add Requirement&rdquo; to start smart matching against your live Pune inventory.
            </div>
          ) : (
            <div className="divide-y divide-[#140A29]/8 max-h-[600px] overflow-y-auto">
              {requirements.map((req) => {
                const selected = activeRequirement?.id === req.id;
                return (
                  <div
                    key={req.id}
                    onClick={() => {
                      setSelectedReqId(req.id);
                      setSelectedPropertyCodes([]);
                    }}
                    className={`cursor-pointer p-3.5 text-xs transition-colors ${
                      selected ? 'bg-[#F5F0FD] border-l-2 border-[#6B1CD4]' : 'hover:bg-[#FAF8FE]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-bold text-[#140A29]">{req.customerName}</p>
                        <p className="text-[11px] text-[#6E6782]">
                          {req.requirementCode} · {req.customerPhone}
                        </p>
                      </div>
                      <select
                        value={req.status}
                        onClick={(e) => e.stopPropagation()}
                        onChange={async (e) => {
                          await updateCrmRequirement(req.id, req, {
                            status: e.target.value as CrmRequirement['status'],
                          });
                          await onRefresh();
                        }}
                        className="rounded-md border border-[#140A29]/14 bg-white px-1.5 py-0.5 text-[10px] font-semibold"
                      >
                        <option value="Active">Active</option>
                        <option value="Paused">Paused</option>
                        <option value="Fulfilled">Fulfilled</option>
                        <option value="Cancelled">Cancelled</option>
                      </select>
                    </div>
                    <p className="mt-1.5 font-medium text-[#140A29]">
                      {req.propertyTypes.join('/') || 'Any'} in{' '}
                      {req.preferredLocations.join(', ') || 'Pune'}
                    </p>
                    <div className="mt-1 flex items-center justify-between text-[11px] text-[#6E6782]">
                      <span className="tabular-nums">
                        Budget: ₹{req.budgetMin.toLocaleString('en-IN')} – ₹
                        {req.budgetMax.toLocaleString('en-IN')}
                      </span>
                      <button
                        type="button"
                        onClick={async (e) => {
                          e.stopPropagation();
                          await deleteCrmRequirement(req.id);
                          await onRefresh();
                        }}
                        aria-label="Delete requirement"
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

        {/* Right: Matching Engine Output */}
        <div className="lg:col-span-8 space-y-3">
          {activeRequirement ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#140A29]/10 bg-white px-4 py-3 text-xs">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="font-bold text-[#140A29] flex items-center gap-1.5">
                    <Sparkles className="h-4 w-4 text-[#6B1CD4]" />
                    {matches.length} Available Matches for {activeRequirement.customerName}
                  </span>
                  <label className="inline-flex items-center gap-1.5 text-[#544E66]">
                    <input
                      type="checkbox"
                      checked={strictLocality}
                      onChange={(e) => setStrictLocality(e.target.checked)}
                    />
                    Strict Area
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-[#544E66]">
                    <input
                      type="checkbox"
                      checked={strictMaxBudget}
                      onChange={(e) => setStrictMaxBudget(e.target.checked)}
                    />
                    Strict Budget
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-[#544E66]">
                    <input
                      type="checkbox"
                      checked={strictFurnishing}
                      onChange={(e) => setStrictFurnishing(e.target.checked)}
                    />
                    Strict Furnishing
                  </label>
                </div>
              </div>

              {/* Multi-Property WhatsApp Recommendation Builder */}
              {selectedPropertiesForShare.length > 0 && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-emerald-900">
                      {selectedPropertiesForShare.length} flat(s) selected for recommendation
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          await navigator.clipboard.writeText(recommendationText);
                          setCopiedMsg(true);
                          window.setTimeout(() => setCopiedMsg(false), 2000);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-white px-2.5 py-1 font-semibold text-emerald-900"
                      >
                        {copiedMsg ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                        <span>{copiedMsg ? 'Copied' : 'Copy Message'}</span>
                      </button>
                      <a
                        href={buildWhatsAppCrmLink(
                          activeRequirement.customerPhone,
                          recommendationText
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1 font-semibold text-white hover:bg-emerald-700"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        <span>Send on WhatsApp</span>
                      </a>
                    </div>
                  </div>
                </div>
              )}

              {matches.length === 0 ? (
                <div className="rounded-xl border border-[#140A29]/10 bg-white p-10 text-center text-xs text-[#6E6782]">
                  No available flats match the current filters. Try relaxing Strict Area or Strict Budget filters.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {matches.slice(0, 15).map((m) => {
                    const checked = selectedPropertyCodes.includes(m.property.propertyCode);
                    return (
                      <div
                        key={m.property.id}
                        className={`rounded-xl border bg-white p-4 text-xs transition-colors ${
                          checked ? 'border-[#6B1CD4] bg-[#FAF8FE]' : 'border-[#140A29]/10'
                        }`}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <label className="flex items-start gap-2.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setSelectedPropertyCodes((prev) =>
                                  prev.includes(m.property.propertyCode)
                                    ? prev.filter((c) => c !== m.property.propertyCode)
                                    : [...prev, m.property.propertyCode]
                                )
                              }
                              className="mt-1"
                            />
                            <div>
                              <p className="font-display text-sm font-bold text-[#140A29]">
                                {m.property.propertyCode} — {m.property.propertyType} in{' '}
                                {m.property.locality}
                              </p>
                              <p className="text-[#544E66] tabular-nums">
                                ₹{m.property.monthlyRent.toLocaleString('en-IN')}/mo ·{' '}
                                {m.property.furnishing} · {m.property.availableFrom}
                                {m.rentDeltaInr !== 0 && (
                                  <span
                                    className={`ml-2 font-semibold ${
                                      m.rentDeltaInr <= 0 ? 'text-emerald-700' : 'text-amber-700'
                                    }`}
                                  >
                                    ({m.rentDeltaInr <= 0 ? '' : '+'}₹
                                    {m.rentDeltaInr.toLocaleString('en-IN')} vs max)
                                  </span>
                                )}
                              </p>
                            </div>
                          </label>

                          <div className="text-right">
                            <span
                              className={`inline-flex items-center rounded-lg px-2.5 py-1 font-display text-sm font-bold tabular-nums ${
                                m.score >= 80
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : m.score >= 55
                                    ? 'bg-[#F3EEFC] text-[#6B1CD4]'
                                    : 'bg-amber-50 text-amber-800'
                              }`}
                            >
                              {m.score}% Match
                            </span>
                          </div>
                        </div>

                        <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-[11px]">
                          {m.matchedReasons.map((r, i) => (
                            <span key={i} className="inline-flex items-center gap-1 text-emerald-700">
                              <CheckCircle2 className="h-3 w-3" /> {r}
                            </span>
                          ))}
                          {m.unmatchedReasons.map((r, i) => (
                            <span key={i} className="text-amber-700">
                              • {r}
                            </span>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          ) : (
            <div className="rounded-xl border border-[#140A29]/10 bg-white p-10 text-center text-xs text-[#6E6782]">
              Create or select a tenant requirement on the left to run live Pune flat matching.
            </div>
          )}
        </div>
      </div>

      {/* Create Requirement Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#140A29]/55 p-4">
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#140A29]/10 pb-3">
              <h3 className="font-display text-base font-bold text-[#140A29]">
                Add Tenant Requirement
              </h3>
              <button type="button" onClick={() => setShowCreateModal(false)}>
                <X className="h-4 w-4 text-[#6E6782]" />
              </button>
            </div>
            <form onSubmit={handleCreateRequirement} className="mt-4 space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-semibold">Customer Name *</label>
                  <input
                    required
                    value={cName}
                    onChange={(e) => setCName(e.target.value)}
                    className="w-full rounded-lg border border-[#140A29]/15 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold">Phone / WhatsApp *</label>
                  <input
                    required
                    value={cPhone}
                    onChange={(e) => setCPhone(e.target.value)}
                    className="w-full rounded-lg border border-[#140A29]/15 px-3 py-2"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block font-semibold">Preferred Pune Localities</label>
                <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto rounded-lg border border-[#140A29]/12 p-2">
                  {PUNE_CORE_LOCALITIES.map((loc) => {
                    const on = cLocations.includes(loc);
                    return (
                      <button
                        key={loc}
                        type="button"
                        onClick={() =>
                          setCLocations((prev) =>
                            on ? prev.filter((x) => x !== loc) : [...prev, loc]
                          )
                        }
                        className={`rounded-md px-2 py-1 text-[11px] font-medium ${
                          on ? 'bg-[#6B1CD4] text-white' : 'bg-[#FAF8FE] text-[#463F59]'
                        }`}
                      >
                        {loc}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="mb-1 block font-semibold">Flat Types</label>
                  <div className="flex flex-wrap gap-1">
                    {FLAT_TYPES.map((ft) => {
                      const on = cTypes.includes(ft);
                      return (
                        <button
                          key={ft}
                          type="button"
                          onClick={() =>
                            setCTypes((prev) =>
                              on ? prev.filter((x) => x !== ft) : [...prev, ft]
                            )
                          }
                          className={`rounded-md px-2 py-1 text-[11px] font-semibold ${
                            on ? 'bg-[#6B1CD4] text-white' : 'border border-[#140A29]/15'
                          }`}
                        >
                          {ft}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div>
                  <label className="mb-1 block font-semibold">Min Budget (₹)</label>
                  <input
                    type="number"
                    value={cBudgetMin}
                    onChange={(e) => setCBudgetMin(e.target.value)}
                    className="w-full rounded-lg border border-[#140A29]/15 px-2.5 py-2"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold">Max Budget (₹)</label>
                  <input
                    type="number"
                    required
                    value={cBudgetMax}
                    onChange={(e) => setCBudgetMax(e.target.value)}
                    className="w-full rounded-lg border border-[#140A29]/15 px-2.5 py-2"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="mb-1 block font-semibold">Furnishing</label>
                  <select
                    value={cFurnishing}
                    onChange={(e) => setCFurnishing(e.target.value as FurnishingStatus | 'Any')}
                    className="w-full rounded-lg border border-[#140A29]/15 bg-white px-2 py-2"
                  >
                    <option value="Any">Any</option>
                    <option value="Unfurnished">Unfurnished</option>
                    <option value="Semi-Furnished">Semi-Furnished</option>
                    <option value="Fully Furnished">Fully Furnished</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-semibold">Occupancy</label>
                  <select
                    value={cOccupancy}
                    onChange={(e) => setCOccupancy(e.target.value as CrmRequirement['occupancyType'])}
                    className="w-full rounded-lg border border-[#140A29]/15 bg-white px-2 py-2"
                  >
                    <option value="Any">Any</option>
                    <option value="Family">Family</option>
                    <option value="Bachelors">Bachelors</option>
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                    <option value="Couple">Couple</option>
                    <option value="Students">Students</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-semibold">Urgency</label>
                  <select
                    value={cUrgency}
                    onChange={(e) => setCUrgency(e.target.value as CrmRequirement['urgency'])}
                    className="w-full rounded-lg border border-[#140A29]/15 bg-white px-2 py-2"
                  >
                    <option value="Immediate">Immediate</option>
                    <option value="Within 15 Days">Within 15 Days</option>
                    <option value="Within 30 Days">Within 30 Days</option>
                    <option value="Flexible">Flexible</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap gap-4 pt-1">
                <label className="inline-flex items-center gap-1.5">
                  <input type="checkbox" checked={cParking} onChange={(e) => setCParking(e.target.checked)} />
                  Parking
                </label>
                <label className="inline-flex items-center gap-1.5">
                  <input type="checkbox" checked={cLift} onChange={(e) => setCLift(e.target.checked)} />
                  Lift
                </label>
                <label className="inline-flex items-center gap-1.5">
                  <input type="checkbox" checked={cBalcony} onChange={(e) => setCBalcony(e.target.checked)} />
                  Balcony
                </label>
              </div>

              <div>
                <label className="mb-1 block font-semibold">Special Notes</label>
                <textarea
                  rows={2}
                  value={cNotes}
                  onChange={(e) => setCNotes(e.target.value)}
                  className="w-full rounded-lg border border-[#140A29]/15 p-2"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="rounded-lg border border-[#140A29]/15 px-4 py-2 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busyId === 'create'}
                  className="rounded-lg bg-[#6B1CD4] px-4 py-2 font-semibold text-white"
                >
                  Save Requirement
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

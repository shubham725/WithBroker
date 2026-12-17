import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Compass,
  ExternalLink,
  FileSpreadsheet,
  ImagePlus,
  Inbox,
  Lock,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  collection,
  doc,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import {
  adminCreatePropertyFromAiDraft,
  compressImageFileToDataUrl,
} from '../lib/firestoreRepo';
import { createEmptyAiDraft } from '../types/aiPropertyChat';
import type {
  AdminPropertyRecord,
  PropertyType,
  FurnishingStatus,
} from '../types/property';
import {
  columns,
  finishes,
  fingerprint,
  getMissingRequiredFields,
  hasMinimumImportData,
  lead,
  sourceUrl,
  types,
  valid,
  type Lead,
} from '../lib/importLeads';
import {
  FREE_DISCOVERY_AREAS,
  buildFreePortalShortcuts,
  classifyImportBatch,
  findCatalogDuplicate,
  parseBulkPropertyFileContent,
  parseSmartPropertyText,
} from '../lib/smartPropertyParser';

type Row = { id: string; revision: number; data: Lead };
type ToolTab = 'smart' | 'bulk' | 'discover' | 'paid';

interface PreparedPhoto {
  id: string;
  file: File;
  previewUrl: string;
  originalBytes: number;
  compressedBytes: number;
  filename: string;
}

const labels: Record<(typeof columns)[number], string> = {
  location: 'Location *',
  society: 'Society / Building',
  type: 'Flat type *',
  rent: 'Rent ₹ *',
  deposit: 'Deposit ₹ *',
  furnishing: 'Furnishing *',
  name: 'Owner name *',
  mobile: 'Mobile (10-digit) *',
  available: 'Available from *',
  floor: 'Floor',
  area: 'Carpet sqft',
  baths: 'Bathrooms *',
  balconies: 'Balconies *',
  amenities: 'Amenities (comma separated)',
  posted: 'Posted date',
  source: 'Original Source URL (optional)',
  brokerage: 'Brokerage ₹ *',
};

const SMART_SAMPLES = [
  {
    label: 'WhatsApp (English)',
    text: '2BHK semi furnished flat for rent in Sunita Park, Wadgaon Sheri. Rent 24000, deposit 50000, no brokerage. 3rd floor out of 5, 820 sqft carpet, 2 bathrooms, 1 balcony, lift and covered parking, available immediately. Owner: Amit Deshmukh 9823012345',
  },
  {
    label: 'Hinglish Ad',
    text: '1BHK fully furnished flat Viman Nagar me khali hai. Kiraya 21k, deposit 45k, zero dalali, turant available. 2nd floor, 1 bathroom, 1 balcony, WiFi, AC, Fridge, Washing Machine. Sampark: Neha Kulkarni +91 9765011223',
  },
  {
    label: 'Hindi Ad',
    text: 'खराडी में गार्नेट पार्क सोसायटी में 2BHK सेमी फर्निश्ड फ्लैट किराए पर उपलब्ध है। किराया 28000, डिपॉज़िट 60000, बिना ब्रोकरेज, तुरंत उपलब्ध। 4वीं मंजिल, 900 वर्ग फुट, 2 बाथरूम, 2 बालकनी, लिफ्ट, पार्किंग, सुरक्षा। मालिक: राजेश पाटील 9890123456',
  },
];

const primaryBtn =
  'inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#6B1CD4] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#5412AD] disabled:cursor-not-allowed disabled:opacity-45';
const secondaryBtn =
  'inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#ECE8F6] bg-white px-3.5 py-2 text-xs font-semibold text-[#18122B] transition-colors hover:border-[#6B1CD4] hover:text-[#6B1CD4] disabled:cursor-not-allowed disabled:opacity-45';
const fieldCls =
  'mt-1 w-full min-w-0 rounded-xl border border-[#ECE8F6] bg-white px-3 py-2 text-xs text-[#18122B] placeholder:text-[#8B849E] focus:border-[#7C3AED] focus:outline-none';
const inbox = collection(db, 'wb_imports');

function formatKb(bytes: number): string {
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function RentalInbox({
  properties,
  refresh,
}: {
  properties: AdminPropertyRecord[];
  refresh: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [toolTab, setToolTab] = useState<ToolTab>('smart');
  const [rows, setRows] = useState<Row[]>([]);
  const [edit, setEdit] = useState<Row | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState('');

  // Smart Text Paste state
  const [smartText, setSmartText] = useState('');

  // Bulk JSON / CSV / Excel state
  const [bulkText, setBulkText] = useState('');
  const [bulkRows, setBulkRows] = useState<Lead[]>([]);
  const [bulkSourceLabel, setBulkSourceLabel] = useState('');
  const [bulkSkippedEmpty, setBulkSkippedEmpty] = useState(0);
  const [bulkWarnings, setBulkWarnings] = useState<string[]>([]);

  // Free Portal Discovery state
  const [discoverArea, setDiscoverArea] = useState(FREE_DISCOVERY_AREAS[0]);
  const [discoverBhk, setDiscoverBhk] = useState<'ALL' | '1RK' | '1BHK' | '2BHK' | '3BHK'>('ALL');

  // Photo Management state
  const [photos, setPhotos] = useState<PreparedPhoto[]>([]);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [verified, setVerified] = useState(false);

  useEffect(() => {
    if (!open) return;
    setProblem('');
    return onSnapshot(
      query(inbox, where('state', '==', 'review')),
      (snap) => {
        setRows(
          snap.docs.map((d) => ({
            id: d.id,
            revision: Number(d.data().revision ?? 0),
            data: lead((d.data().data as Record<string, unknown>) || {}),
          })),
        );
      },
      () =>
        setProblem(
          'Unable to load private wb_imports drafts. Check admin sign-in and deploy the wb_imports rule.',
        ),
    );
  }, [open]);

  const smartParsed = useMemo(() => {
    if (!smartText.trim()) return { rows: [], rawBlocks: 0, warnings: [] };
    return parseSmartPropertyText(smartText);
  }, [smartText]);

  const smartClassified = useMemo(
    () => classifyImportBatch(smartParsed.rows, rows, properties),
    [smartParsed.rows, rows, properties],
  );

  const bulkClassified = useMemo(
    () => classifyImportBatch(bulkRows, rows, properties),
    [bulkRows, rows, properties],
  );

  const portalShortcuts = useMemo(
    () => buildFreePortalShortcuts(discoverArea, discoverBhk),
    [discoverArea, discoverBhk],
  );

  function select(row: Row | null) {
    setEdit(row);
    setPhotos([]);
    setVerified(false);
    setNote('');
  }

  async function run(job: () => Promise<string>) {
    setBusy(true);
    setNote('Working…');
    try {
      setNote(await job());
    } catch (e) {
      setNote(
        e instanceof Error && !e.message.startsWith('{')
          ? e.message
          : 'Save failed. Check permissions and reload the latest draft.',
      );
    } finally {
      setBusy(false);
    }
  }

  async function queueDraftsToWbImports(candidates: Lead[]): Promise<{
    added: number;
    skippedDuplicate: number;
    skippedEmpty: number;
    createdRows: Row[];
  }> {
    let added = 0;
    let skippedDuplicate = 0;
    let skippedEmpty = 0;
    const createdRows: Row[] = [];

    for (const rawInput of candidates.slice(0, 100)) {
      const data = lead(rawInput);
      if (!hasMinimumImportData(data)) {
        skippedEmpty += 1;
        continue;
      }
      const hash = await crypto.subtle.digest(
        'SHA-256',
        new TextEncoder().encode(fingerprint(data)),
      );
      const id = Array.from(new Uint8Array(hash), (n) =>
        n.toString(16).padStart(2, '0'),
      ).join('');
      const ref = doc(inbox, id);
      const created = await runTransaction(db, async (t) => {
        if ((await t.get(ref)).exists()) return false;
        t.set(ref, {
          data,
          revision: 0,
          state: 'review',
          createdAt: serverTimestamp(),
        });
        return true;
      });
      if (created) {
        added += 1;
        createdRows.push({ id, revision: 0, data });
      } else {
        skippedDuplicate += 1;
      }
    }

    return { added, skippedDuplicate, skippedEmpty, createdRows };
  }

  async function handleSaveSmartImport(openFirstInForm = false): Promise<string> {
    if (!smartParsed.rows.length) {
      throw new Error('Paste property details first to extract fields.');
    }
    const res = await queueDraftsToWbImports(smartParsed.rows);
    if (res.added > 0 && res.skippedDuplicate === 0) {
      setSmartText('');
    }
    if (openFirstInForm && res.createdRows.length > 0) {
      select(res.createdRows[0]);
      return `Opened auto-filled form for ${res.createdRows[0].data.type || 'imported'} draft (${res.added} saved).`;
    }
    return `${res.added} smart draft(s) saved to wb_imports · ${res.skippedDuplicate} duplicate(s) skipped.`;
  }

  async function handleBulkFileUpload(fileList: FileList | null) {
    const file = fileList?.[0];
    if (!file) return;
    setNote('');
    try {
      const buf = await file.arrayBuffer();
      const result = await parseBulkPropertyFileContent(file.name, buf);
      setBulkRows(result.rows);
      setBulkSkippedEmpty(result.skippedEmpty);
      setBulkWarnings(result.warnings);
      setBulkSourceLabel(`${file.name} (${result.format.toUpperCase()})`);
      setNote(
        `Parsed ${result.rows.length} row(s) from ${file.name}. Review duplicates & import to queue.`,
      );
    } catch (e) {
      setBulkRows([]);
      setBulkWarnings([]);
      setNote(e instanceof Error ? e.message : 'Unable to parse uploaded file.');
    }
  }

  async function handleParseBulkText(): Promise<string> {
    if (!bulkText.trim()) throw new Error('Paste JSON or CSV rows first.');
    const trimmed = bulkText.trim();
    const guessName =
      trimmed.startsWith('[') || trimmed.startsWith('{') ? 'pasted.json' : 'pasted.csv';
    const result = await parseBulkPropertyFileContent(guessName, undefined, bulkText);
    setBulkRows(result.rows);
    setBulkSkippedEmpty(result.skippedEmpty);
    setBulkWarnings(result.warnings);
    setBulkSourceLabel(`Pasted ${result.format.toUpperCase()}`);
    if (!result.rows.length) {
      throw new Error(
        result.warnings[0] || 'No valid property rows found. Check headers or JSON structure.',
      );
    }
    return `Preview ready: ${result.rows.length} row(s) parsed.`;
  }

  async function handleQueueBulkRows(): Promise<string> {
    if (!bulkRows.length) throw new Error('Parse a JSON, CSV, or Excel file first.');
    const res = await queueDraftsToWbImports(bulkRows);
    if (res.added > 0) {
      setBulkRows([]);
      setBulkText('');
      setBulkSourceLabel('');
      setBulkSkippedEmpty(0);
      setBulkWarnings([]);
    }
    return `${res.added} bulk draft(s) saved to wb_imports · ${res.skippedDuplicate} duplicate(s) & ${res.skippedEmpty + bulkSkippedEmpty} empty row(s) skipped.`;
  }

  async function handlePhotoFilesSelected(fileList: FileList | null) {
    if (!fileList || !fileList.length) return;
    const incoming = Array.from(fileList);
    const remaining = Math.max(0, 8 - photos.length);
    if (remaining === 0) {
      setNote('Maximum 8 authorized photos allowed per flat.');
      return;
    }

    setPhotoBusy(true);
    setVerified(false);
    setNote('Compressing photos locally & stripping metadata…');
    const nextPrepared: PreparedPhoto[] = [];
    const errors: string[] = [];

    for (const file of incoming.slice(0, remaining)) {
      if (!/^image\/(jpeg|png|webp)$/i.test(file.type)) {
        errors.push(`Skipped ${file.name} (only JPG, PNG, WebP allowed).`);
        continue;
      }
      try {
        const compressed = await compressImageFileToDataUrl(file);
        const estimatedBytes = Math.round((compressed.dataUrl.length * 3) / 4);
        nextPrepared.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          file,
          previewUrl: compressed.dataUrl,
          originalBytes: file.size,
          compressedBytes: estimatedBytes,
          filename: compressed.filename,
        });
      } catch (err) {
        errors.push(err instanceof Error ? err.message : `Could not compress ${file.name}`);
      }
    }

    if (nextPrepared.length) {
      setPhotos((prev) => [...prev, ...nextPrepared].slice(0, 8));
    }
    setPhotoBusy(false);
    setNote(
      errors.length
        ? errors.join(' ')
        : `${nextPrepared.length} photo(s) compressed and ready for private upload.`,
    );
  }

  const l = edit?.data;
  const missingForEdit = l ? getMissingRequiredFields(l) : [];
  const catalogMatch = l ? findCatalogDuplicate(l, properties) : null;

  async function save(action: 'review' | 'rejected' | 'submitted') {
    if (!edit || !l) throw new Error('Select a draft.');
    const data = lead(l);
    if (action === 'submitted') {
      if (!verified || !valid(data))
        throw new Error('Complete all required (*) fields and confirm verification first.');
      const draft = {
        ...createEmptyAiDraft(),
        propertyType: data.type as PropertyType,
        location: data.location,
        societyName: data.society,
        monthlyRent: +data.rent,
        securityDeposit: +data.deposit,
        brokerageAmount: +data.brokerage,
        furnishingStatus: data.furnishing as FurnishingStatus,
        carpetArea: data.area,
        floorNumber: data.floor,
        bathrooms: +data.baths,
        balconies: +data.balconies,
        availableFrom: data.available,
        facilities: data.amenities
          .split(',')
          .map((v) => v.trim())
          .filter(Boolean)
          .slice(0, 15),
        waterAvailability: 'Ask on inquiry',
        submitterName: data.name,
        submitterMobile: data.mobile,
        submitterWhatsapp: data.mobile,
        description:
          data.type +
          ' for rent in ' +
          [data.society, data.location, 'Pune'].filter(Boolean).join(', ') +
          '. ' +
          data.furnishing +
          '. Monthly rent ₹' +
          data.rent +
          '. Deposit ₹' +
          data.deposit +
          '. Available from ' +
          data.available +
          '.',
      };
      const result = await adminCreatePropertyFromAiDraft(
        draft,
        photos.map((p) => p.file),
        'Pending',
        setNote,
        [],
        { ...edit, data },
      );
      select(null);
      refresh();
      return `${result.propertyCode} saved as Pending Approval (never auto-published).`;
    }
    await updateDoc(doc(inbox, edit.id), {
      data,
      revision: edit.revision + 1,
      state: action,
    });
    select(null);
    return action === 'review' ? 'Draft updated in wb_imports.' : 'Draft rejected.';
  }

  return (
    <section
      aria-label="Free Property Tools and Import Inbox"
      className="mb-4 rounded-2xl border border-[#ECE8F6] bg-white p-4 text-sm text-[#18122B] shadow-sm"
    >
      <button
        type="button"
        className="flex w-full items-center justify-between gap-3 text-left"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <div className="flex min-w-0 items-center gap-3">
          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#F5EFFD] text-[#6B1CD4]">
            <Inbox className="h-4.5 w-4.5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <strong className="font-display text-sm font-bold text-[#18122B] sm:text-base">
                Free Property Tools &amp; Import Inbox
              </strong>
              <span className="rounded-md bg-[#F5EFFD] px-2 py-0.5 text-[11px] font-semibold text-[#6B1CD4]">
                Zero-Cost Mode
              </span>
              {rows.length > 0 && (
                <span className="rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 ring-1 ring-amber-600/20">
                  {rows.length} in review
                </span>
              )}
            </div>
            <p className="mt-0.5 truncate text-xs text-[#645E78]">
              Smart EN/HI/Hinglish paste, JSON/CSV/Excel bulk import, free Pune portal shortcuts &amp; wb_imports review
            </p>
          </div>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#ECE8F6] bg-[#FAF9FE] px-2.5 py-1.5 text-xs font-semibold text-[#6B1CD4]">
          <span>{open ? 'Close' : 'Open Tools'}</span>
          {open ? (
            <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
          )}
        </span>
      </button>

      {open && (
        <div className="mt-4 space-y-4 border-t border-[#F2EFFA] pt-4">
          {problem && (
            <p
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
            >
              {problem}
            </p>
          )}

          <fieldset disabled={busy || !!problem} className="min-w-0 space-y-4">
            {!edit && (
              <>
                {/* Free Property Tools Tab Bar */}
                <div
                  role="tablist"
                  aria-label="Free Property Tools"
                  className="flex flex-wrap gap-2 border-b border-[#F2EFFA] pb-3"
                >
                  {(
                    [
                      { id: 'smart', label: 'Smart Paste (EN / HI / Hinglish)', icon: Sparkles },
                      { id: 'bulk', label: 'Bulk Import (JSON / CSV / Excel)', icon: FileSpreadsheet },
                      { id: 'discover', label: 'Free Portal Discovery', icon: Compass },
                      { id: 'paid', label: 'Paid Search (Disabled)', icon: Lock },
                    ] as const
                  ).map((tab) => {
                    const Icon = tab.icon;
                    const active = toolTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => {
                          setToolTab(tab.id);
                          setNote('');
                        }}
                        className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
                          active
                            ? 'bg-[#6B1CD4] text-white'
                            : 'border border-[#ECE8F6] bg-[#FAF9FE] text-[#645E78] hover:border-[#6B1CD4] hover:text-[#6B1CD4]'
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{tab.label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* TAB 1: FREE SMART PASTE */}
                {toolTab === 'smart' && (
                  <div className="space-y-3 rounded-2xl border border-[#ECE8F6] bg-[#FAF9FE] p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="font-display text-sm font-bold text-[#18122B]">
                          Free Smart Property Import (Local JS Regex · Zero API Cost)
                        </h3>
                        <p className="text-xs text-[#645E78]">
                          Paste WhatsApp forwards, ChatGPT output, or rental ads in English, Hindi, or Hinglish. Separate multiple listings with <code className="rounded bg-white px-1">---</code>. Missing fields stay blank &amp; editable.
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {SMART_SAMPLES.map((s) => (
                          <button
                            key={s.label}
                            type="button"
                            onClick={() => setSmartText(s.text)}
                            className="rounded-lg border border-[#ECE8F6] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#6B1CD4] hover:border-[#6B1CD4]"
                          >
                            Try {s.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <textarea
                      className={fieldCls}
                      rows={4}
                      aria-label="Paste WhatsApp or rental text in English, Hindi, or Hinglish"
                      placeholder="Paste WhatsApp message or rental flat details here… e.g. 2BHK semi furnished in Kharadi, rent 26k, deposit 50k, no brokerage, available immediately. Owner Rajesh 9823012345"
                      value={smartText}
                      onChange={(e) => setSmartText(e.target.value)}
                    />

                    {smartParsed.warnings.map((w) => (
                      <p key={w} className="text-xs font-medium text-amber-700">
                        {w}
                      </p>
                    ))}

                    {smartClassified.length > 0 && (
                      <div className="space-y-2 rounded-xl border border-[#ECE8F6] bg-white p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-bold text-[#18122B]">
                            Extracted Preview ({smartClassified.length} listing
                            {smartClassified.length === 1 ? '' : 's'})
                          </span>
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              className={secondaryBtn}
                              onClick={() => run(() => handleSaveSmartImport(false))}
                            >
                              Save to Review Queue (wb_imports)
                            </button>
                            <button
                              type="button"
                              className={primaryBtn}
                              onClick={() => run(() => handleSaveSmartImport(true))}
                            >
                              Save &amp; Auto-Fill Form →
                            </button>
                          </div>
                        </div>

                        <div className="grid gap-2.5">
                          {smartClassified.map((item, idx) => {
                            const missing = getMissingRequiredFields(item.lead);
                            return (
                              <div
                                key={`${item.fingerprint}-${idx}`}
                                className="rounded-xl border border-[#ECE8F6] bg-[#FAF9FE] p-3 text-xs"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <strong className="text-[#18122B]">
                                    {item.lead.type || 'Type missing'} ·{' '}
                                    {item.lead.society || item.lead.location || 'Location missing'}
                                  </strong>
                                  <span className="font-semibold text-[#6B1CD4]">
                                    {item.lead.rent
                                      ? `₹${Number(item.lead.rent).toLocaleString('en-IN')}/mo`
                                      : 'Rent missing'}
                                  </span>
                                </div>
                                <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[#524F61]">
                                  <span>Location: {item.lead.location || '—'}</span>
                                  <span>Deposit: {item.lead.deposit ? `₹${item.lead.deposit}` : '—'}</span>
                                  <span>Brokerage: {item.lead.brokerage ? `₹${item.lead.brokerage}` : '—'}</span>
                                  <span>Furnishing: {item.lead.furnishing || '—'}</span>
                                  <span>Owner: {item.lead.name || '—'}</span>
                                  <span>Mobile: {item.lead.mobile || '—'}</span>
                                  <span>Floor: {item.lead.floor || '—'}</span>
                                  <span>Area: {item.lead.area ? `${item.lead.area} sqft` : '—'}</span>
                                  <span>Available: {item.lead.available || '—'}</span>
                                </div>
                                {item.lead.amenities && (
                                  <p className="mt-1 text-[11px] text-[#645E78]">
                                    Amenities: {item.lead.amenities}
                                  </p>
                                )}
                                {item.duplicate.reason && (
                                  <p className="mt-1.5 flex items-center gap-1 text-[11px] font-semibold text-amber-800">
                                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                    <span>{item.duplicate.reason}</span>
                                  </p>
                                )}
                                {missing.length > 0 && (
                                  <p className="mt-1 text-[11px] text-amber-700">
                                    Editable missing fields: {missing.map((m) => m.label).join(', ')}
                                  </p>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* TAB 2: BULK IMPORT (JSON / CSV / EXCEL) */}
                {toolTab === 'bulk' && (
                  <div className="space-y-3 rounded-2xl border border-[#ECE8F6] bg-[#FAF9FE] p-4">
                    <div>
                      <h3 className="font-display text-sm font-bold text-[#18122B]">
                        Bulk Property Import (JSON, CSV &amp; Excel .xlsx / .xls)
                      </h3>
                      <p className="text-xs text-[#645E78]">
                        Upload a spreadsheet or paste JSON/CSV rows. Duplicates across your file, review queue, and catalog are flagged automatically. Missing fields stay blank &amp; editable.
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      <label className={secondaryBtn + ' cursor-pointer'}>
                        <Upload className="h-3.5 w-3.5 text-[#6B1CD4]" aria-hidden="true" />
                        <span>Upload JSON / CSV / Excel (.xlsx, .xls)</span>
                        <input
                          type="file"
                          className="sr-only"
                          accept=".json,.csv,.tsv,.txt,.xlsx,.xls,application/json,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
                          onChange={(e) => {
                            void handleBulkFileUpload(e.target.files);
                            e.target.value = '';
                          }}
                        />
                      </label>
                      {bulkSourceLabel && (
                        <span className="text-xs font-medium text-[#6B1CD4]">
                          Loaded: {bulkSourceLabel}
                        </span>
                      )}
                    </div>

                    <details className="rounded-xl border border-[#ECE8F6] bg-white p-3">
                      <summary className="cursor-pointer text-xs font-semibold text-[#18122B]">
                        Or paste JSON / CSV text directly
                      </summary>
                      <p className="mt-2 break-words text-[11px] text-[#645E78]">
                        Columns supported: {columns.join(', ')} (or friendly headers like Owner Name, Mobile, Monthly Rent, Security Deposit, Locality).
                      </p>
                      <textarea
                        className={fieldCls}
                        rows={4}
                        aria-label="Paste JSON or CSV property rows"
                        placeholder='[{"location":"Kharadi","type":"2BHK","rent":26000,"deposit":50000,"brokerage":0,"name":"Amit","mobile":"9823012345"}]'
                        value={bulkText}
                        onChange={(e) => setBulkText(e.target.value)}
                      />
                      <div className="mt-2">
                        <button
                          type="button"
                          className={secondaryBtn}
                          disabled={!bulkText.trim()}
                          onClick={() => run(handleParseBulkText)}
                        >
                          Parse Pasted Rows
                        </button>
                      </div>
                    </details>

                    {bulkWarnings.map((w) => (
                      <p key={w} className="text-xs font-medium text-amber-700">
                        {w}
                      </p>
                    ))}

                    {bulkClassified.length > 0 && (
                      <div className="space-y-2.5 rounded-xl border border-[#ECE8F6] bg-white p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="text-xs">
                            <strong className="text-[#18122B]">
                              {bulkClassified.length} rows parsed
                            </strong>
                            <span className="ml-2 text-[#645E78]">
                              ·{' '}
                              {
                                bulkClassified.filter(
                                  (r) => r.duplicate.inBatch || r.duplicate.inInbox,
                                ).length
                              }{' '}
                              queue duplicate(s) ·{' '}
                              {
                                bulkClassified.filter((r) => Boolean(r.duplicate.catalogMatchCode))
                                  .length
                              }{' '}
                              catalog match(es)
                            </span>
                          </div>
                          <button
                            type="button"
                            className={primaryBtn}
                            onClick={() => run(handleQueueBulkRows)}
                          >
                            Import Unique Drafts to wb_imports
                          </button>
                        </div>

                        <div className="max-h-56 overflow-y-auto divide-y divide-[#F2EFFA]">
                          {bulkClassified.map((item, idx) => {
                            const missing = getMissingRequiredFields(item.lead);
                            return (
                              <div
                                key={`${item.fingerprint}-${idx}`}
                                className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs"
                              >
                                <div className="min-w-0">
                                  <span className="font-semibold text-[#18122B]">
                                    {item.lead.type || '?'} ·{' '}
                                    {item.lead.society || item.lead.location || 'Location missing'}
                                  </span>
                                  <span className="ml-2 text-[#645E78]">
                                    {item.lead.name || 'Owner ?'} · {item.lead.mobile || 'Mobile ?'}
                                  </span>
                                  {item.duplicate.reason && (
                                    <span className="ml-2 rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                                      {item.duplicate.reason}
                                    </span>
                                  )}
                                </div>
                                <div className="flex items-center gap-2 text-[11px]">
                                  <span className="font-semibold text-[#6B1CD4]">
                                    {item.lead.rent ? `₹${item.lead.rent}` : 'Rent ?'}
                                  </span>
                                  {missing.length > 0 && (
                                    <span className="text-amber-700">
                                      {missing.length} editable field(s) missing
                                    </span>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* TAB 3: FREE PORTAL DISCOVERY */}
                {toolTab === 'discover' && (
                  <div className="space-y-3 rounded-2xl border border-[#ECE8F6] bg-[#FAF9FE] p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h3 className="font-display text-sm font-bold text-[#18122B]">
                          Free Property Discovery Shortcuts (East Pune)
                        </h3>
                        <p className="text-xs text-[#645E78]">
                          Open public search pages across top portals without paid search APIs. Respects portal login &amp; contact access rules—do not bypass paywalls; paste only listings you are authorized to list.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="text-xs font-semibold text-[#18122B]">
                          <span className="sr-only">Select Pune area</span>
                          <select
                            className="rounded-xl border border-[#ECE8F6] bg-white px-3 py-1.5 text-xs font-semibold text-[#18122B] focus:border-[#6B1CD4] focus:outline-none"
                            value={discoverArea}
                            onChange={(e) => setDiscoverArea(e.target.value)}
                          >
                            {FREE_DISCOVERY_AREAS.map((area) => (
                              <option key={area} value={area}>
                                {area}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="text-xs font-semibold text-[#18122B]">
                          <span className="sr-only">Select flat type</span>
                          <select
                            className="rounded-xl border border-[#ECE8F6] bg-white px-3 py-1.5 text-xs font-semibold text-[#18122B] focus:border-[#6B1CD4] focus:outline-none"
                            value={discoverBhk}
                            onChange={(e) =>
                              setDiscoverBhk(
                                e.target.value as 'ALL' | '1RK' | '1BHK' | '2BHK' | '3BHK',
                              )
                            }
                          >
                            <option value="ALL">All Types</option>
                            {types.map((t) => (
                              <option key={t} value={t}>
                                {t}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>
                    </div>

                    <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                      {portalShortcuts.map((portal) => (
                        <a
                          key={portal.id}
                          href={portal.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex flex-col justify-between rounded-xl border border-[#ECE8F6] bg-white p-3 transition-colors hover:border-[#6B1CD4] hover:bg-[#FAF7FF]"
                        >
                          <div>
                            <div className="flex items-center justify-between gap-2">
                              <strong className="font-display text-xs font-bold text-[#18122B]">
                                {portal.name}
                              </strong>
                              <ExternalLink
                                className="h-3.5 w-3.5 text-[#6B1CD4]"
                                aria-hidden="true"
                              />
                            </div>
                            <p className="mt-1 text-[11px] text-[#645E78]">{portal.tagline}</p>
                          </div>
                          <span className="mt-2.5 text-[11px] font-semibold text-[#6B1CD4]">
                            Open public search ↗
                          </span>
                        </a>
                      ))}
                    </div>
                  </div>
                )}

                {/* TAB 4: PAID SEARCH DISABLED */}
                {toolTab === 'paid' && (
                  <div className="rounded-2xl border border-[#ECE8F6] bg-[#FAF9FE] p-4">
                    <div className="flex items-start gap-3">
                      <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white text-[#6B1CD4] ring-1 ring-[#ECE8F6]">
                        <Lock className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <div className="space-y-1.5 text-xs">
                        <h3 className="font-display text-sm font-bold text-[#18122B]">
                          Paid Gemini Web Search Is Disabled (Zero-Cost Mode)
                        </h3>
                        <p className="text-[#645E78]">
                          Google Search grounding inside Gemini incurs API billing charges, so automated and manual paid web search are disabled by default on both the client and <code className="rounded bg-white px-1">/api/admin/rental-search</code>.
                        </p>
                        <p className="text-[#645E78]">
                          Use <strong>Smart Paste</strong>, <strong>Bulk Import</strong>, or <strong>Free Portal Discovery</strong> at zero additional cost.
                        </p>
                      </div>
                    </div>
                  </div>
                )}

                {/* WB_IMPORTS REVIEW QUEUE */}
                <div className="space-y-2 pt-1">
                  <div className="flex items-center justify-between">
                    <strong className="font-display text-xs font-bold uppercase tracking-wider text-[#645E78]">
                      wb_imports Review Queue · {rows.length}
                    </strong>
                    <span className="text-[11px] text-[#645E78]">
                      Never auto-published · Edit, verify &amp; send to Pending Approval
                    </span>
                  </div>

                  {rows.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-[#ECE8F6] bg-[#FAF9FE] p-4 text-center text-xs text-[#645E78]">
                      No imported drafts waiting in review. Use Smart Paste or Bulk Import above to add properties.
                    </p>
                  ) : (
                    <div className="max-h-80 overflow-y-auto rounded-xl border border-[#ECE8F6] divide-y divide-[#F2EFFA]">
                      {rows.map((r) => {
                        const missing = getMissingRequiredFields(r.data);
                        const dup = findCatalogDuplicate(r.data, properties);
                        return (
                          <button
                            key={r.id}
                            type="button"
                            onClick={() => select(r)}
                            className="flex w-full items-center justify-between gap-3 bg-white px-3.5 py-3 text-left transition-colors hover:bg-[#FAF7FF]"
                          >
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-semibold text-[#18122B]">
                                  {r.data.type || 'Flat type ?'} ·{' '}
                                  {[r.data.society, r.data.location].filter(Boolean).join(', ') ||
                                    'Location ?'}
                                </span>
                                {missing.length > 0 && (
                                  <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                                    {missing.length} missing
                                  </span>
                                )}
                                {dup && (
                                  <span className="rounded bg-red-50 px-1.5 py-0.5 text-[10px] font-semibold text-red-700">
                                    Matches {dup.propertyCode}
                                  </span>
                                )}
                              </div>
                              <small className="mt-0.5 block text-[11px] text-[#645E78]">
                                {r.data.name || 'Owner unknown'} ·{' '}
                                {r.data.mobile || 'Mobile missing'} ·{' '}
                                {r.data.posted || 'Imported draft'}
                              </small>
                            </div>
                            <strong className="shrink-0 text-xs font-bold text-[#6B1CD4]">
                              {r.data.rent
                                ? `₹${Number(r.data.rent).toLocaleString('en-IN')} →`
                                : 'Edit →'}
                            </strong>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </>
            )}

            {/* DRAFT EDITOR & PHOTO MANAGEMENT */}
            {edit && l && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    className={secondaryBtn}
                    onClick={() => select(null)}
                  >
                    <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>All drafts</span>
                  </button>
                  {sourceUrl(l.source) && (
                    <a
                      href={sourceUrl(l.source)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#6B1CD4] underline"
                    >
                      <span>Check original listing</span>
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    </a>
                  )}
                </div>

                {catalogMatch && (
                  <p className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900">
                    <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
                    <span>
                      Possible duplicate of existing catalog property{' '}
                      <strong>{catalogMatch.propertyCode}</strong> ({catalogMatch.title}). Compare before proceeding.
                    </span>
                  </p>
                )}

                {missingForEdit.length > 0 && (
                  <p className="rounded-xl border border-[#ECE8F6] bg-[#FAF9FE] px-3 py-2 text-xs text-[#645E78]">
                    <strong className="text-[#18122B]">Required before Pending Approval:</strong>{' '}
                    {missingForEdit.map((m) => m.label).join(', ')}
                  </p>
                )}

                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {columns.map((k) => {
                    const options =
                      k === 'type' ? types : k === 'furnishing' ? finishes : null;
                    const isMissing = missingForEdit.some((m) => m.key === k);
                    const change = (v: string) => {
                      setVerified(false);
                      setEdit({ ...edit, data: { ...l, [k]: v } });
                    };
                    return (
                      <label key={k} className="min-w-0 text-xs font-semibold text-[#18122B]">
                        <span className="flex items-center justify-between gap-1">
                          <span>{labels[k]}</span>
                          {isMissing && (
                            <span className="text-[10px] font-medium text-amber-700">
                              Missing
                            </span>
                          )}
                        </span>
                        {options ? (
                          <select
                            className={`${fieldCls} ${isMissing ? 'border-amber-300 bg-amber-50/30' : ''}`}
                            value={l[k]}
                            onChange={(e) => change(e.target.value)}
                          >
                            <option value="">Choose…</option>
                            {options.map((o) => (
                              <option key={o}>{o}</option>
                            ))}
                          </select>
                        ) : (
                          <input
                            className={`${fieldCls} ${isMissing ? 'border-amber-300 bg-amber-50/30' : ''}`}
                            value={l[k]}
                            onChange={(e) => change(e.target.value)}
                          />
                        )}
                      </label>
                    );
                  })}
                </div>

                {/* Authorized Photo Management */}
                <div className="space-y-2.5 rounded-2xl border border-[#ECE8F6] bg-[#FAF9FE] p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="flex items-center gap-1.5 text-xs font-bold text-[#18122B]">
                        <ImagePlus className="h-4 w-4 text-[#6B1CD4]" aria-hidden="true" />
                        <span>Authorized Property Photos ({photos.length}/8)</span>
                      </span>
                      <p className="mt-0.5 text-[11px] text-[#645E78]">
                        Photos are compressed locally (&lt; 380 KB JPEG, EXIF stripped) and kept private until a verified admin approves the listing.
                      </p>
                    </div>
                    <label className={secondaryBtn + ' cursor-pointer'}>
                      <Upload className="h-3.5 w-3.5 text-[#6B1CD4]" aria-hidden="true" />
                      <span>{photoBusy ? 'Compressing…' : 'Add Photos'}</span>
                      <input
                        type="file"
                        className="sr-only"
                        accept="image/jpeg,image/png,image/webp"
                        multiple
                        disabled={photoBusy || photos.length >= 8}
                        onChange={(e) => {
                          void handlePhotoFilesSelected(e.target.files);
                          e.target.value = '';
                        }}
                      />
                    </label>
                  </div>

                  {photos.length > 0 && (
                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                      {photos.map((photo) => (
                        <div
                          key={photo.id}
                          className="overflow-hidden rounded-xl border border-[#ECE8F6] bg-white"
                        >
                          <img
                            src={photo.previewUrl}
                            alt={photo.filename}
                            className="h-24 w-full object-cover"
                          />
                          <div className="flex items-center justify-between gap-1 px-2 py-1.5 text-[10px]">
                            <div className="min-w-0">
                              <p className="truncate font-semibold text-[#18122B]">
                                {photo.filename}
                              </p>
                              <p className="text-[#645E78]">
                                {formatKb(photo.originalBytes)} → {formatKb(photo.compressedBytes)}
                              </p>
                            </div>
                            <button
                              type="button"
                              aria-label={`Remove photo ${photo.filename}`}
                              onClick={() => {
                                setVerified(false);
                                setPhotos((prev) => prev.filter((p) => p.id !== photo.id));
                              }}
                              className="rounded-lg p-1 text-red-600 hover:bg-red-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <label className="flex items-start gap-2 rounded-xl border border-[#ECE8F6] bg-white p-3 text-xs text-[#18122B]">
                  <input
                    type="checkbox"
                    className="mt-0.5 accent-[#6B1CD4]"
                    checked={verified}
                    onChange={(e) => setVerified(e.target.checked)}
                  />
                  <span>
                    I verified availability, owner contact, rent/deposit/brokerage, public details, and permission to list &amp; use these photos. I checked for duplicates.
                  </span>
                </label>

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    className={primaryBtn}
                    disabled={!verified || !valid(l) || photos.length > 8 || photoBusy}
                    onClick={() => run(() => save('submitted'))}
                  >
                    <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Send to Pending Approval</span>
                  </button>
                  <button
                    type="button"
                    className={secondaryBtn}
                    disabled={photos.length > 0}
                    title={
                      photos.length > 0
                        ? 'Photos attach when sent to Pending Approval'
                        : 'Save edits to wb_imports draft'
                    }
                    onClick={() => run(() => save('review'))}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 text-[#6B1CD4]" aria-hidden="true" />
                    <span>Save Draft</span>
                  </button>
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-100"
                    onClick={() => run(() => save('rejected'))}
                  >
                    <span>Reject Draft</span>
                  </button>
                </div>
              </div>
            )}
          </fieldset>

          {note && (
            <p
              role="status"
              className="break-words rounded-xl bg-[#F5EFFD] px-3 py-2 text-xs font-medium text-[#6B1CD4]"
            >
              {note}
            </p>
          )}
        </div>
      )}
    </section>
  );
}

import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { WHATSAPP_NUMBER_DISPLAY } from '../data/properties';
import type { AdminPropertyRecord } from '../types/property';
import type {
  CrmAnalyticsEvent,
  CrmAuditLog,
  CrmAutomationRule,
  CrmAutomationRun,
  CrmAutomationTrigger,
  CrmCampaign,
  CrmContact,
  CrmConversation,
  CrmDeal,
  CrmExpense,
  CrmLead,
  CrmLeadNote,
  CrmLeadStage,
  CrmMessage,
  CrmMessageTemplate,
  CrmPublicEnquiry,
  CrmRequirement,
  CrmSettings,
  CrmSiteVisit,
  CrmTask,
} from '../types/crm';
import {
  DEFAULT_CRM_TEMPLATES,
  DEFAULT_MATCHING_WEIGHTS,
  computeDealFinancials,
  computeLeadScore,
  normalizeIndianPhone,
} from '../utils/crmLogic';
import { OperationType, auth, db, handleFirestoreError } from './firebase';

const COLLECTIONS = {
  leads: 'crm_leads',
  contacts: 'crm_contacts',
  requirements: 'crm_requirements',
  publicEnquiries: 'crm_public_enquiries',
  analyticsEvents: 'crm_analytics_events',
  tasks: 'crm_tasks',
  siteVisits: 'crm_site_visits',
  deals: 'crm_deals',
  expenses: 'crm_expenses',
  conversations: 'crm_conversations',
  messages: 'crm_messages',
  templates: 'crm_templates',
  campaigns: 'crm_campaigns',
  automationRules: 'crm_automation_rules',
  automationRuns: 'crm_automation_runs',
  auditLogs: 'crm_audit_logs',
  settings: 'crm_settings',
} as const;

function makeId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 14)
      : Math.random().toString(36).slice(2, 12);
  return `${prefix}-${Date.now()}-${rand}`;
}

function makeShortCode(prefix: string): string {
  const n = Math.floor(1000 + Math.random() * 8999);
  return `${prefix}-${n}`;
}

function toIso(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string' && val.length > 0) return val;
  return new Date().toISOString();
}

function toOptIso(val: unknown): string | null {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string' && val.length > 0) return val;
  return null;
}

function str(val: unknown, maxLen = 200): string {
  return String(val ?? '').trim().slice(0, maxLen);
}

function optNum(val: unknown, min = 0, max = 100000000): number | null {
  if (val === null || val === undefined || val === '') return null;
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return null;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function stripUndefinedFields<T extends Record<string, unknown>>(items: T[], maxItems = 100): Record<string, unknown>[] {
  if (!Array.isArray(items)) return [];
  return items.slice(0, maxItems).map((item) => {
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(item)) {
      if (v !== undefined) clean[k] = v;
    }
    return clean;
  });
}

function strArr(val: unknown, maxItems = 20, itemMax = 120): string[] {
  if (!Array.isArray(val)) return [];
  return val
    .map((v) => String(v ?? '').trim().slice(0, itemMax))
    .filter(Boolean)
    .slice(0, maxItems);
}

function actorEmail(): string {
  return auth.currentUser?.email || 'admin@withbrokers.in';
}

// ─── Public Create-Only Enquiry Submission ────────────────────────────────────

export interface PublicEnquiryInput {
  name: string;
  phone: string;
  whatsapp?: string;
  enquiryType: CrmPublicEnquiry['enquiryType'];
  preferredLocation?: string;
  propertyType?: string;
  budgetMax?: number | null;
  moveInDate?: string;
  propertyCode?: string;
  message?: string;
  sourcePage?: string;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
}

export async function submitPublicCrmEnquiry(input: PublicEnquiryInput): Promise<string> {
  const phone = normalizeIndianPhone(input.phone);
  if (!/^[6-9]\d{9}$/.test(phone)) {
    throw new Error('Please enter a valid 10-digit Indian mobile number.');
  }
  const cleanName = str(input.name, 100);
  if (cleanName.length < 2) {
    throw new Error('Please enter your full name.');
  }

  const id = makeId('enq');
  const payload = {
    name: cleanName,
    phone,
    whatsapp: normalizeIndianPhone(input.whatsapp || phone).slice(0, 16),
    enquiryType: input.enquiryType || 'Tenant',
    preferredLocation: str(input.preferredLocation, 120),
    propertyType: str(input.propertyType, 32),
    budgetMax:
      typeof input.budgetMax === 'number' && Number.isFinite(input.budgetMax) && input.budgetMax >= 0
        ? Math.min(5_000_000, Math.round(input.budgetMax))
        : null,
    moveInDate: str(input.moveInDate, 40),
    propertyCode: str(input.propertyCode, 32),
    message: str(input.message, 1000),
    sourcePage: str(input.sourcePage || (typeof window !== 'undefined' ? window.location.pathname : '/'), 200),
    utmSource: str(input.utmSource, 80),
    utmMedium: str(input.utmMedium, 80),
    utmCampaign: str(input.utmCampaign, 100),
    status: 'new',
    convertedLeadId: '',
    createdAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, COLLECTIONS.publicEnquiries, id), payload);
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `${COLLECTIONS.publicEnquiries}/${id}`);
  }
}

// ─── Audit Log Helper ─────────────────────────────────────────────────────────

export async function recordCrmAuditLog(
  action: string,
  entityType: string,
  entityId: string,
  summary: string
): Promise<void> {
  const id = makeId('aud');
  try {
    await setDoc(doc(db, COLLECTIONS.auditLogs, id), {
      actorEmail: str(actorEmail(), 160),
      action: str(action, 80),
      entityType: str(entityType, 60),
      entityId: str(entityId, 128),
      summary: str(summary, 400),
      createdAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking audit log write
  }
}

// ─── Unified Admin CRM Loader ─────────────────────────────────────────────────

export interface CrmFullDataset {
  leads: CrmLead[];
  contacts: CrmContact[];
  requirements: CrmRequirement[];
  publicEnquiries: CrmPublicEnquiry[];
  analyticsEvents: CrmAnalyticsEvent[];
  tasks: CrmTask[];
  siteVisits: CrmSiteVisit[];
  deals: CrmDeal[];
  expenses: CrmExpense[];
  conversations: CrmConversation[];
  messages: CrmMessage[];
  templates: CrmMessageTemplate[];
  campaigns: CrmCampaign[];
  automationRules: CrmAutomationRule[];
  automationRuns: CrmAutomationRun[];
  auditLogs: CrmAuditLog[];
  settings: CrmSettings;
}

export const DEFAULT_CRM_SETTINGS: CrmSettings = {
  id: 'default',
  businessName: 'WithBroker Pune',
  whatsappHelpdeskNumber: WHATSAPP_NUMBER_DISPLAY,
  telegramBotUsername: '',
  telegramBotUrl: '',
  analyticsRetentionDays: 180,
  quietHoursStart: '22:00',
  quietHoursEnd: '08:00',
  ownerReconfirmDays: 14,
  matchingWeights: { ...DEFAULT_MATCHING_WEIGHTS },
  ga4MeasurementId: '',
  searchConsolePropertyUrl: 'https://www.withbrokers.in/',
  updatedAt: new Date().toISOString(),
};

export async function loadAllCrmData(): Promise<CrmFullDataset> {
  try {
    const [
      leadsSnap,
      contactsSnap,
      reqsSnap,
      enqSnap,
      eventsSnap,
      tasksSnap,
      visitsSnap,
      dealsSnap,
      expensesSnap,
      convsSnap,
      msgsSnap,
      tplSnap,
      campSnap,
      rulesSnap,
      runsSnap,
      auditSnap,
      settingsSnap,
    ] = await Promise.all([
      getDocs(query(collection(db, COLLECTIONS.leads), orderBy('updatedAt', 'desc'), limit(500))),
      getDocs(query(collection(db, COLLECTIONS.contacts), orderBy('updatedAt', 'desc'), limit(500))),
      getDocs(query(collection(db, COLLECTIONS.requirements), orderBy('updatedAt', 'desc'), limit(500))),
      getDocs(query(collection(db, COLLECTIONS.publicEnquiries), orderBy('createdAt', 'desc'), limit(300))),
      getDocs(query(collection(db, COLLECTIONS.analyticsEvents), orderBy('createdAt', 'desc'), limit(1500))),
      getDocs(query(collection(db, COLLECTIONS.tasks), orderBy('createdAt', 'desc'), limit(500))),
      getDocs(query(collection(db, COLLECTIONS.siteVisits), orderBy('createdAt', 'desc'), limit(400))),
      getDocs(query(collection(db, COLLECTIONS.deals), orderBy('updatedAt', 'desc'), limit(400))),
      getDocs(query(collection(db, COLLECTIONS.expenses), orderBy('createdAt', 'desc'), limit(400))),
      getDocs(query(collection(db, COLLECTIONS.conversations), orderBy('updatedAt', 'desc'), limit(300))),
      getDocs(query(collection(db, COLLECTIONS.messages), orderBy('createdAt', 'desc'), limit(1000))),
      getDocs(query(collection(db, COLLECTIONS.templates), orderBy('updatedAt', 'desc'), limit(100))),
      getDocs(query(collection(db, COLLECTIONS.campaigns), orderBy('updatedAt', 'desc'), limit(100))),
      getDocs(query(collection(db, COLLECTIONS.automationRules), orderBy('updatedAt', 'desc'), limit(100))),
      getDocs(query(collection(db, COLLECTIONS.automationRuns), orderBy('createdAt', 'desc'), limit(200))),
      getDocs(query(collection(db, COLLECTIONS.auditLogs), orderBy('createdAt', 'desc'), limit(200))),
      getDocs(collection(db, COLLECTIONS.settings)),
    ]);

    const leads: CrmLead[] = leadsSnap.docs.map((d) => {
      const x = d.data();
      return {
        id: d.id,
        leadCode: str(x.leadCode || d.id, 32),
        name: str(x.name, 120),
        phone: str(x.phone, 24),
        normalizedPhone: str(x.normalizedPhone || normalizeIndianPhone(str(x.phone)), 16),
        whatsapp: str(x.whatsapp, 24),
        email: str(x.email, 160),
        leadType: (x.leadType as CrmLead['leadType']) || 'Tenant',
        source: (x.source as CrmLead['source']) || 'Website',
        stage: (x.stage as CrmLeadStage) || 'New Lead',
        priority: (x.priority as CrmLead['priority']) || 'Warm',
        score: Number(x.score ?? 50),
        preferredLocations: strArr(x.preferredLocations, 20),
        budgetMin: typeof x.budgetMin === 'number' ? x.budgetMin : null,
        budgetMax: typeof x.budgetMax === 'number' ? x.budgetMax : null,
        propertyTypes: strArr(x.propertyTypes, 10) as CrmLead['propertyTypes'],
        moveInTimeline: str(x.moveInTimeline, 80),
        occupancyType: str(x.occupancyType, 60),
        propertyIdRef: str(x.propertyIdRef, 32),
        tags: strArr(x.tags, 20),
        notes: Array.isArray(x.notes) ? (x.notes as CrmLeadNote[]) : [],
        stageHistory: Array.isArray(x.stageHistory) ? x.stageHistory : [],
        lostReason: str(x.lostReason, 240),
        assignedTo: str(x.assignedTo, 160),
        nextFollowUpAt: toOptIso(x.nextFollowUpAt),
        lastContactedAt: toOptIso(x.lastContactedAt),
        utmSource: str(x.utmSource, 80),
        utmMedium: str(x.utmMedium, 80),
        utmCampaign: str(x.utmCampaign, 100),
        optOutWhatsApp: Boolean(x.optOutWhatsApp),
        optOutTelegram: Boolean(x.optOutTelegram),
        consentNote: str(x.consentNote, 240),
        contactId: str(x.contactId, 128),
        createdAt: toIso(x.createdAt),
        updatedAt: toIso(x.updatedAt),
      };
    });

    const contacts: CrmContact[] = contactsSnap.docs.map((d) => {
      const x = d.data();
      return {
        id: d.id,
        contactCode: str(x.contactCode || d.id, 32),
        name: str(x.name, 120),
        category: (x.category as CrmContact['category']) || 'Tenant',
        phone: str(x.phone, 24),
        normalizedPhone: str(x.normalizedPhone || normalizeIndianPhone(str(x.phone)), 16),
        whatsapp: str(x.whatsapp, 24),
        email: str(x.email, 160),
        companyOrAgency: str(x.companyOrAgency, 120),
        operatingAreas: strArr(x.operatingAreas, 20),
        verificationStatus: (x.verificationStatus as CrmContact['verificationStatus']) || 'Unverified',
        preferredChannel: (x.preferredChannel as CrmContact['preferredChannel']) || 'WhatsApp',
        brokerageTerms: str(x.brokerageTerms, 200),
        linkedPropertyCodes: strArr(x.linkedPropertyCodes, 50),
        notes: str(x.notes, 2000),
        tags: strArr(x.tags, 20),
        lastConfirmedAt: toOptIso(x.lastConfirmedAt),
        createdAt: toIso(x.createdAt),
        updatedAt: toIso(x.updatedAt),
      };
    });

    const requirements: CrmRequirement[] = reqsSnap.docs.map((d) => {
      const x = d.data();
      return {
        id: d.id,
        requirementCode: str(x.requirementCode || d.id, 32),
        leadId: str(x.leadId, 128),
        contactId: str(x.contactId, 128),
        customerName: str(x.customerName, 120),
        customerPhone: str(x.customerPhone, 24),
        category: (x.category as CrmRequirement['category']) || 'Rental Flat',
        preferredLocations: strArr(x.preferredLocations, 20),
        propertyTypes: strArr(x.propertyTypes, 10) as CrmRequirement['propertyTypes'],
        budgetMin: Number(x.budgetMin ?? 0),
        budgetMax: Number(x.budgetMax ?? 0),
        depositLimit: typeof x.depositLimit === 'number' ? x.depositLimit : null,
        moveInDate: str(x.moveInDate, 60),
        furnishingPreference: (x.furnishingPreference as CrmRequirement['furnishingPreference']) || 'Any',
        occupancyType: (x.occupancyType as CrmRequirement['occupancyType']) || 'Any',
        roommatePreference: str(x.roommatePreference, 200),
        parkingRequired: Boolean(x.parkingRequired),
        liftRequired: Boolean(x.liftRequired),
        balconyRequired: Boolean(x.balconyRequired),
        amenities: strArr(x.amenities, 20),
        urgency: (x.urgency as CrmRequirement['urgency']) || 'Immediate',
        specialNotes: str(x.specialNotes, 1500),
        status: (x.status as CrmRequirement['status']) || 'Active',
        createdAt: toIso(x.createdAt),
        updatedAt: toIso(x.updatedAt),
      };
    });

    const publicEnquiries: CrmPublicEnquiry[] = enqSnap.docs.map((d) => {
      const x = d.data();
      return {
        id: d.id,
        name: str(x.name, 100),
        phone: str(x.phone, 16),
        whatsapp: str(x.whatsapp, 16),
        enquiryType: (x.enquiryType as CrmPublicEnquiry['enquiryType']) || 'Tenant',
        preferredLocation: str(x.preferredLocation, 120),
        propertyType: str(x.propertyType, 32),
        budgetMax: typeof x.budgetMax === 'number' ? x.budgetMax : null,
        moveInDate: str(x.moveInDate, 40),
        propertyCode: str(x.propertyCode, 32),
        message: str(x.message, 1000),
        sourcePage: str(x.sourcePage, 200),
        utmSource: str(x.utmSource, 80),
        utmMedium: str(x.utmMedium, 80),
        utmCampaign: str(x.utmCampaign, 100),
        status: (x.status as CrmPublicEnquiry['status']) || 'new',
        convertedLeadId: str(x.convertedLeadId, 128),
        createdAt: toIso(x.createdAt),
      };
    });

    const analyticsEvents: CrmAnalyticsEvent[] = eventsSnap.docs.map((d) => {
      const x = d.data();
      return {
        id: d.id,
        eventName: x.eventName as CrmAnalyticsEvent['eventName'],
        sessionId: str(x.sessionId, 64),
        pagePath: str(x.pagePath, 200),
        referrerDomain: str(x.referrerDomain, 120),
        deviceCategory: (x.deviceCategory as CrmAnalyticsEvent['deviceCategory']) || 'desktop',
        browserCategory: str(x.browserCategory, 48),
        utmSource: str(x.utmSource, 80),
        utmMedium: str(x.utmMedium, 80),
        utmCampaign: str(x.utmCampaign, 100),
        utmContent: str(x.utmContent, 100),
        utmTerm: str(x.utmTerm, 100),
        propertyCode: str(x.propertyCode, 32),
        locality: str(x.locality, 100),
        propertyType: str(x.propertyType, 32),
        searchQuery: str(x.searchQuery, 160),
        budgetBucket: str(x.budgetBucket, 48),
        channel: str(x.channel, 40),
        createdAt: toIso(x.createdAt),
      };
    });

    const tasks: CrmTask[] = tasksSnap.docs.map((d) => {
      const x = d.data();
      return {
        id: d.id,
        title: str(x.title, 180),
        description: str(x.description, 1000),
        category: (x.category as CrmTask['category']) || 'Follow-up Call',
        priority: (x.priority as CrmTask['priority']) || 'Warm',
        status: (x.status as CrmTask['status']) || 'Pending',
        dueDate: str(x.dueDate, 40),
        leadId: str(x.leadId, 128),
        leadName: str(x.leadName, 120),
        propertyCode: str(x.propertyCode, 32),
        assignedTo: str(x.assignedTo, 160),
        completedAt: toOptIso(x.completedAt),
        createdAt: toIso(x.createdAt),
        updatedAt: toIso(x.updatedAt),
      };
    });

    const siteVisits: CrmSiteVisit[] = visitsSnap.docs.map((d) => {
      const x = d.data();
      return {
        id: d.id,
        visitCode: str(x.visitCode || d.id, 32),
        leadId: str(x.leadId, 128),
        customerName: str(x.customerName, 120),
        customerPhone: str(x.customerPhone, 24),
        propertyCode: str(x.propertyCode, 32),
        propertyTitle: str(x.propertyTitle, 180),
        locality: str(x.locality, 100),
        ownerOrBrokerName: str(x.ownerOrBrokerName, 120),
        ownerOrBrokerPhone: str(x.ownerOrBrokerPhone, 24),
        scheduledAt: str(x.scheduledAt, 40),
        status: (x.status as CrmSiteVisit['status']) || 'Scheduled',
        confirmationNote: str(x.confirmationNote, 400),
        feedback: str(x.feedback, 1200),
        assignedTo: str(x.assignedTo, 160),
        createdAt: toIso(x.createdAt),
        updatedAt: toIso(x.updatedAt),
      };
    });

    const deals: CrmDeal[] = dealsSnap.docs.map((d) => {
      const x = d.data();
      return {
        id: d.id,
        dealCode: str(x.dealCode || d.id, 32),
        leadId: str(x.leadId, 128),
        customerName: str(x.customerName, 120),
        customerPhone: str(x.customerPhone, 24),
        propertyCode: str(x.propertyCode, 32),
        propertyTitle: str(x.propertyTitle, 180),
        locality: str(x.locality, 100),
        ownerName: str(x.ownerName, 120),
        monthlyRentPaise: Number(x.monthlyRentPaise ?? 0),
        securityDepositPaise: Number(x.securityDepositPaise ?? 0),
        agreedBrokeragePaise: Number(x.agreedBrokeragePaise ?? 0),
        tenantBrokeragePaise: Number(x.tenantBrokeragePaise ?? 0),
        ownerBrokeragePaise: Number(x.ownerBrokeragePaise ?? 0),
        brokerSharePaise: Number(x.brokerSharePaise ?? 0),
        discountPaise: Number(x.discountPaise ?? 0),
        amountReceivedPaise: Number(x.amountReceivedPaise ?? 0),
        paymentStatus: (x.paymentStatus as CrmDeal['paymentStatus']) || 'Unpaid',
        paymentMethod: (x.paymentMethod as CrmDeal['paymentMethod']) || 'Pending',
        dealStatus: (x.dealStatus as CrmDeal['dealStatus']) || 'Negotiation',
        moveInDate: str(x.moveInDate, 40),
        closedAt: toOptIso(x.closedAt),
        notes: str(x.notes, 1500),
        createdAt: toIso(x.createdAt),
        updatedAt: toIso(x.updatedAt),
      };
    });

    const expenses: CrmExpense[] = expensesSnap.docs.map((d) => {
      const x = d.data();
      return {
        id: d.id,
        title: str(x.title, 160),
        category: (x.category as CrmExpense['category']) || 'Office & Misc',
        amountPaise: Number(x.amountPaise ?? 0),
        incurredOn: str(x.incurredOn, 24),
        notes: str(x.notes, 500),
        createdAt: toIso(x.createdAt),
      };
    });

    const conversations: CrmConversation[] = convsSnap.docs.map((d) => {
      const x = d.data();
      return {
        id: d.id,
        leadId: str(x.leadId, 128),
        contactId: str(x.contactId, 128),
        customerName: str(x.customerName, 120),
        customerPhone: str(x.customerPhone, 24),
        channel: (x.channel as CrmConversation['channel']) || 'WhatsApp',
        status: (x.status as CrmConversation['status']) || 'Open',
        unreadCount: Number(x.unreadCount ?? 0),
        lastMessagePreview: str(x.lastMessagePreview, 300),
        lastMessageAt: str(x.lastMessageAt, 40),
        assignedTo: str(x.assignedTo, 160),
        tags: strArr(x.tags, 20),
        createdAt: toIso(x.createdAt),
        updatedAt: toIso(x.updatedAt),
      };
    });

    const messages: CrmMessage[] = msgsSnap.docs.map((d) => {
      const x = d.data();
      return {
        id: d.id,
        conversationId: str(x.conversationId, 128),
        leadId: str(x.leadId, 128),
        channel: (x.channel as CrmMessage['channel']) || 'WhatsApp',
        direction: (x.direction as CrmMessage['direction']) || 'outbound',
        body: str(x.body, 4000),
        deliveryStatus: (x.deliveryStatus as CrmMessage['deliveryStatus']) || 'manual_log',
        providerMessageId: str(x.providerMessageId, 160),
        propertyCodeRef: str(x.propertyCodeRef, 32),
        createdBy: str(x.createdBy, 160),
        createdAt: toIso(x.createdAt),
      };
    });

    const templates: CrmMessageTemplate[] = tplSnap.docs.map((d) => {
      const x = d.data();
      return {
        id: d.id,
        name: str(x.name, 120),
        category: (x.category as CrmMessageTemplate['category']) || 'New Lead Welcome',
        language: (x.language as CrmMessageTemplate['language']) || 'English',
        channel: (x.channel as CrmMessageTemplate['channel']) || 'WhatsApp',
        body: str(x.body, 3000),
        isDefault: Boolean(x.isDefault),
        createdAt: toIso(x.createdAt),
        updatedAt: toIso(x.updatedAt),
      };
    });

    const campaigns: CrmCampaign[] = campSnap.docs.map((d) => {
      const x = d.data();
      return {
        id: d.id,
        name: str(x.name, 120),
        channel: str(x.channel, 60),
        utmSource: str(x.utmSource, 80),
        utmMedium: str(x.utmMedium, 80),
        utmCampaign: str(x.utmCampaign, 100),
        utmContent: str(x.utmContent, 100),
        targetPath: str(x.targetPath, 200),
        budgetPaise: Number(x.budgetPaise ?? 0),
        notes: str(x.notes, 1000),
        status: (x.status as CrmCampaign['status']) || 'Active',
        createdAt: toIso(x.createdAt),
        updatedAt: toIso(x.updatedAt),
      };
    });

    const automationRules: CrmAutomationRule[] = rulesSnap.docs.map((d) => {
      const x = d.data();
      return {
        id: d.id,
        name: str(x.name, 140),
        description: str(x.description, 400),
        trigger: x.trigger as CrmAutomationRule['trigger'],
        action: x.action as CrmAutomationRule['action'],
        delayHours: Number(x.delayHours ?? 0),
        enabled: Boolean(x.enabled),
        respectQuietHours: Boolean(x.respectQuietHours),
        runCount: Number(x.runCount ?? 0),
        lastRunAt: toOptIso(x.lastRunAt),
        createdAt: toIso(x.createdAt),
        updatedAt: toIso(x.updatedAt),
      };
    });

    const automationRuns: CrmAutomationRun[] = runsSnap.docs.map((d) => {
      const x = d.data();
      return {
        id: d.id,
        ruleId: str(x.ruleId, 128),
        ruleName: str(x.ruleName, 140),
        trigger: x.trigger as CrmAutomationRun['trigger'],
        action: x.action as CrmAutomationRun['action'],
        targetRef: str(x.targetRef, 120),
        status: (x.status as CrmAutomationRun['status']) || 'Succeeded',
        detail: str(x.detail, 400),
        createdAt: toIso(x.createdAt),
      };
    });

    const auditLogs: CrmAuditLog[] = auditSnap.docs.map((d) => {
      const x = d.data();
      return {
        id: d.id,
        actorEmail: str(x.actorEmail, 160),
        action: str(x.action, 80),
        entityType: str(x.entityType, 60),
        entityId: str(x.entityId, 128),
        summary: str(x.summary, 400),
        createdAt: toIso(x.createdAt),
      };
    });

    const defaultSettingsDoc = settingsSnap.docs.find((d) => d.id === 'default');
    const settings: CrmSettings = defaultSettingsDoc
      ? {
          ...DEFAULT_CRM_SETTINGS,
          ...(defaultSettingsDoc.data() as Partial<CrmSettings>),
          id: 'default',
          updatedAt: toIso(defaultSettingsDoc.data().updatedAt),
        }
      : DEFAULT_CRM_SETTINGS;

    return {
      leads,
      contacts,
      requirements,
      publicEnquiries,
      analyticsEvents,
      tasks,
      siteVisits,
      deals,
      expenses,
      conversations,
      messages,
      templates,
      campaigns,
      automationRules,
      automationRuns,
      auditLogs,
      settings,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'crm_*');
  }
}

// ─── Lead CRUD ────────────────────────────────────────────────────────────────

export async function createCrmLead(
  input: Omit<CrmLead, 'id' | 'leadCode' | 'normalizedPhone' | 'score' | 'createdAt' | 'updatedAt'> & {
    leadCode?: string;
    score?: number;
  }
): Promise<string> {
  const id = makeId('lead');
  const rawCode = str(input.leadCode || makeShortCode('WB-LD'), 32);
  const leadCode = rawCode.length >= 3 ? rawCode : makeShortCode('WB-LD');
  const normPhone = normalizeIndianPhone(input.phone);
  const rawScore =
    typeof input.score === 'number' && Number.isFinite(input.score)
      ? input.score
      : computeLeadScore(input);
  const score = Math.max(0, Math.min(100, Math.round(Number.isFinite(rawScore) ? rawScore : 20)));
  const cleanName = str(input.name, 120) || 'Unnamed Lead';

  const payload = {
    leadCode,
    name: cleanName,
    phone: str(input.phone, 24),
    normalizedPhone: str(normPhone, 16),
    whatsapp: str(input.whatsapp || normPhone, 24),
    email: str(input.email, 160),
    leadType: input.leadType || 'Tenant',
    source: input.source || 'Manual Entry',
    stage: input.stage || 'New Lead',
    priority: input.priority || 'Warm',
    score,
    preferredLocations: strArr(input.preferredLocations, 20),
    budgetMin: optNum(input.budgetMin, 0, 100000000),
    budgetMax: optNum(input.budgetMax, 0, 100000000),
    propertyTypes: strArr(input.propertyTypes, 10),
    moveInTimeline: str(input.moveInTimeline, 80),
    occupancyType: str(input.occupancyType, 60),
    propertyIdRef: str(input.propertyIdRef, 32),
    tags: strArr(input.tags, 20),
    notes: stripUndefinedFields((input.notes ?? []) as unknown as Record<string, unknown>[], 100),
    stageHistory:
      Array.isArray(input.stageHistory) && input.stageHistory.length > 0
        ? stripUndefinedFields(input.stageHistory as unknown as Record<string, unknown>[], 100)
        : [
            {
              fromStage: null,
              toStage: input.stage || 'New Lead',
              changedAt: new Date().toISOString(),
              changedBy: actorEmail(),
              note: 'Lead created',
            },
          ],
    lostReason: str(input.lostReason, 240),
    assignedTo: str(input.assignedTo || actorEmail(), 160),
    nextFollowUpAt: input.nextFollowUpAt ? str(input.nextFollowUpAt, 40) : null,
    lastContactedAt: input.lastContactedAt ? str(input.lastContactedAt, 40) : null,
    utmSource: str(input.utmSource, 80),
    utmMedium: str(input.utmMedium, 80),
    utmCampaign: str(input.utmCampaign, 100),
    optOutWhatsApp: Boolean(input.optOutWhatsApp),
    optOutTelegram: Boolean(input.optOutTelegram),
    consentNote: str(input.consentNote, 240),
    contactId: str(input.contactId, 128),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, COLLECTIONS.leads, id), payload);
    await recordCrmAuditLog('create_lead', 'lead', id, `Created lead ${leadCode} (${payload.name})`);
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `${COLLECTIONS.leads}/${id}`);
  }
}

export async function updateCrmLead(leadId: string, existingLead: CrmLead, patch: Partial<CrmLead>): Promise<void> {
  const merged = { ...existingLead, ...patch };
  const normPhone = normalizeIndianPhone(merged.phone);
  const rawCode = str(merged.leadCode, 32);
  const rawScore = merged.score ?? computeLeadScore(merged);
  const payload = {
    leadCode: rawCode.length >= 3 ? rawCode : makeShortCode('WB-LD'),
    name: str(merged.name, 120) || 'Unnamed Lead',
    phone: str(merged.phone, 24),
    normalizedPhone: str(normPhone, 16),
    whatsapp: str(merged.whatsapp, 24),
    email: str(merged.email, 160),
    leadType: merged.leadType || 'Tenant',
    source: merged.source || 'Manual Entry',
    stage: merged.stage || 'New Lead',
    priority: merged.priority || 'Warm',
    score: Math.max(0, Math.min(100, Math.round(Number.isFinite(rawScore) ? rawScore : 20))),
    preferredLocations: strArr(merged.preferredLocations, 20),
    budgetMin: optNum(merged.budgetMin, 0, 100000000),
    budgetMax: optNum(merged.budgetMax, 0, 100000000),
    propertyTypes: strArr(merged.propertyTypes, 10),
    moveInTimeline: str(merged.moveInTimeline, 80),
    occupancyType: str(merged.occupancyType, 60),
    propertyIdRef: str(merged.propertyIdRef, 32),
    tags: strArr(merged.tags, 20),
    notes: stripUndefinedFields((merged.notes ?? []) as unknown as Record<string, unknown>[], 100),
    stageHistory: stripUndefinedFields((merged.stageHistory ?? []) as unknown as Record<string, unknown>[], 100),
    lostReason: str(merged.lostReason, 240),
    assignedTo: str(merged.assignedTo, 160),
    nextFollowUpAt: merged.nextFollowUpAt ? str(merged.nextFollowUpAt, 40) : null,
    lastContactedAt: merged.lastContactedAt ? str(merged.lastContactedAt, 40) : null,
    utmSource: str(merged.utmSource, 80),
    utmMedium: str(merged.utmMedium, 80),
    utmCampaign: str(merged.utmCampaign, 100),
    optOutWhatsApp: Boolean(merged.optOutWhatsApp),
    optOutTelegram: Boolean(merged.optOutTelegram),
    consentNote: str(merged.consentNote, 240),
    contactId: str(merged.contactId, 128),
    updatedAt: serverTimestamp(),
  };

  try {
    await updateDoc(doc(db, COLLECTIONS.leads, leadId), payload);
    await recordCrmAuditLog(
      'update_lead',
      'lead',
      leadId,
      `Updated lead ${merged.leadCode} (${merged.stage})`
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `${COLLECTIONS.leads}/${leadId}`);
  }
}

export async function deleteCrmLead(leadId: string, leadCode: string): Promise<void> {
  try {
    await deleteDoc(doc(db, COLLECTIONS.leads, leadId));
    await recordCrmAuditLog('delete_lead', 'lead', leadId, `Deleted lead ${leadCode}`);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `${COLLECTIONS.leads}/${leadId}`);
  }
}

// ─── Public Enquiry Conversion ────────────────────────────────────────────────

export async function convertPublicEnquiryToLead(
  enquiry: CrmPublicEnquiry
): Promise<{ leadId: string; requirementId?: string }> {
  const leadId = await createCrmLead({
    name: enquiry.name,
    phone: enquiry.phone,
    whatsapp: enquiry.whatsapp || enquiry.phone,
    email: '',
    leadType: enquiry.enquiryType,
    source: enquiry.utmSource ? 'Campaign' : 'Website',
    stage: 'New Lead',
    priority: enquiry.budgetMax && enquiry.budgetMax > 0 ? 'Hot' : 'Warm',
    preferredLocations: enquiry.preferredLocation ? [enquiry.preferredLocation] : [],
    budgetMin: null,
    budgetMax: enquiry.budgetMax,
    propertyTypes: enquiry.propertyType
      ? ([enquiry.propertyType] as CrmLead['propertyTypes'])
      : [],
    moveInTimeline: enquiry.moveInDate || '',
    occupancyType: '',
    propertyIdRef: enquiry.propertyCode || '',
    tags: ['Website Enquiry'],
    notes: enquiry.message
      ? [
          {
            id: makeId('note'),
            text: `Website Enquiry (${enquiry.sourcePage}): ${enquiry.message}`,
            createdAt: new Date().toISOString(),
            createdBy: actorEmail(),
            channel: 'note',
          },
        ]
      : [],
    stageHistory: [
      {
        fromStage: null,
        toStage: 'New Lead',
        changedAt: new Date().toISOString(),
        changedBy: actorEmail(),
        note: `Converted from public website enquiry (${enquiry.sourcePage})`,
      },
    ],
    lostReason: '',
    assignedTo: actorEmail(),
    nextFollowUpAt: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
    lastContactedAt: null,
    utmSource: enquiry.utmSource,
    utmMedium: enquiry.utmMedium,
    utmCampaign: enquiry.utmCampaign,
    optOutWhatsApp: false,
    optOutTelegram: false,
    consentNote: 'Submitted enquiry via WithBroker website',
    contactId: '',
  });

  let requirementId: string | undefined;
  if (enquiry.enquiryType === 'Tenant' || enquiry.enquiryType === 'Roommate Seeker') {
    requirementId = await createCrmRequirement({
      leadId,
      contactId: '',
      customerName: enquiry.name,
      customerPhone: enquiry.phone,
      category: enquiry.enquiryType === 'Roommate Seeker' ? 'Roommate / Shared' : 'Rental Flat',
      preferredLocations: enquiry.preferredLocation ? [enquiry.preferredLocation] : [],
      propertyTypes:
        enquiry.propertyType && ['1RK', '1BHK', '2BHK', '3BHK'].includes(enquiry.propertyType)
          ? ([enquiry.propertyType] as CrmRequirement['propertyTypes'])
          : [],
      budgetMin: 0,
      budgetMax: enquiry.budgetMax ?? 0,
      depositLimit: null,
      moveInDate: enquiry.moveInDate || 'Immediate',
      furnishingPreference: 'Any',
      occupancyType: 'Any',
      roommatePreference: '',
      parkingRequired: false,
      liftRequired: false,
      balconyRequired: false,
      amenities: [],
      urgency: 'Immediate',
      specialNotes: enquiry.message || '',
      status: 'Active',
    });
  }

  await updateDoc(doc(db, COLLECTIONS.publicEnquiries, enquiry.id), {
    status: 'converted',
    convertedLeadId: leadId,
  });
  await recordCrmAuditLog(
    'convert_enquiry',
    'public_enquiry',
    enquiry.id,
    `Converted enquiry from ${enquiry.name} into lead ${leadId}`
  );

  return { leadId, requirementId };
}

export async function dismissPublicEnquiry(enquiryId: string): Promise<void> {
  await updateDoc(doc(db, COLLECTIONS.publicEnquiries, enquiryId), {
    status: 'dismissed',
    convertedLeadId: '',
  });
}

// ─── Contacts CRUD & Owner/Broker Sync ────────────────────────────────────────

export async function createCrmContact(
  input: Omit<CrmContact, 'id' | 'contactCode' | 'normalizedPhone' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = makeId('cnt');
  const contactCode = makeShortCode('WB-CT');
  const payload = {
    contactCode,
    name: str(input.name, 120),
    category: input.category,
    phone: str(input.phone, 24),
    normalizedPhone: str(normalizeIndianPhone(input.phone), 16),
    whatsapp: str(input.whatsapp || input.phone, 24),
    email: str(input.email, 160),
    companyOrAgency: str(input.companyOrAgency, 120),
    operatingAreas: strArr(input.operatingAreas, 20),
    verificationStatus: input.verificationStatus || 'Unverified',
    preferredChannel: input.preferredChannel || 'WhatsApp',
    brokerageTerms: str(input.brokerageTerms, 200),
    linkedPropertyCodes: strArr(input.linkedPropertyCodes, 50),
    notes: str(input.notes, 2000),
    tags: strArr(input.tags, 20),
    lastConfirmedAt: input.lastConfirmedAt ? str(input.lastConfirmedAt, 40) : null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, COLLECTIONS.contacts, id), payload);
    await recordCrmAuditLog('create_contact', 'contact', id, `Added contact ${contactCode} (${payload.name})`);
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `${COLLECTIONS.contacts}/${id}`);
  }
}

export async function updateCrmContact(
  contactId: string,
  existing: CrmContact,
  patch: Partial<CrmContact>
): Promise<void> {
  const merged = { ...existing, ...patch };
  await updateDoc(doc(db, COLLECTIONS.contacts, contactId), {
    contactCode: str(merged.contactCode, 32),
    name: str(merged.name, 120),
    category: merged.category,
    phone: str(merged.phone, 24),
    normalizedPhone: str(normalizeIndianPhone(merged.phone), 16),
    whatsapp: str(merged.whatsapp, 24),
    email: str(merged.email, 160),
    companyOrAgency: str(merged.companyOrAgency, 120),
    operatingAreas: strArr(merged.operatingAreas, 20),
    verificationStatus: merged.verificationStatus,
    preferredChannel: merged.preferredChannel,
    brokerageTerms: str(merged.brokerageTerms, 200),
    linkedPropertyCodes: strArr(merged.linkedPropertyCodes, 50),
    notes: str(merged.notes, 2000),
    tags: strArr(merged.tags, 20),
    lastConfirmedAt: merged.lastConfirmedAt ? str(merged.lastConfirmedAt, 40) : null,
    updatedAt: serverTimestamp(),
  });
}

export async function deleteCrmContact(contactId: string): Promise<void> {
  await deleteDoc(doc(db, COLLECTIONS.contacts, contactId));
}

/**
 * Links existing property owners & brokers from property_submissions into crm_contacts
 * without duplicating any property records.
 */
export async function syncOwnersAndBrokersFromProperties(
  properties: AdminPropertyRecord[],
  existingContacts: CrmContact[]
): Promise<number> {
  const byPhone = new Map<string, CrmContact>();
  for (const c of existingContacts) {
    if (c.normalizedPhone) byPhone.set(c.normalizedPhone, c);
  }

  let createdCount = 0;
  for (const prop of properties) {
    const norm = normalizeIndianPhone(prop.submitterMobile);
    if (norm.length !== 10 || norm === '9834626078') continue;
    const existing = byPhone.get(norm);
    if (existing) {
      if (!existing.linkedPropertyCodes.includes(prop.propertyCode)) {
        const nextCodes = [...existing.linkedPropertyCodes, prop.propertyCode].slice(0, 50);
        const nextAreas = Array.from(new Set([...existing.operatingAreas, prop.locality])).slice(0, 20);
        await updateCrmContact(existing.id, existing, {
          linkedPropertyCodes: nextCodes,
          operatingAreas: nextAreas,
        });
        existing.linkedPropertyCodes = nextCodes;
      }
      continue;
    }

    const id = await createCrmContact({
      name: prop.submitterName || `${prop.submitterRole} (${prop.locality})`,
      category: prop.submitterRole === 'Broker' ? 'Broker' : 'Property Owner',
      phone: norm,
      whatsapp: normalizeIndianPhone(prop.submitterWhatsapp) || norm,
      email: '',
      companyOrAgency: '',
      operatingAreas: prop.locality ? [prop.locality] : [],
      verificationStatus: prop.workflowStatus === 'Available' ? 'Verified' : 'Unverified',
      preferredChannel: 'WhatsApp',
      brokerageTerms:
        prop.brokerageAmount > 0
          ? `₹${prop.brokerageAmount.toLocaleString('en-IN')}`
          : prop.brokerageStatus,
      linkedPropertyCodes: [prop.propertyCode],
      notes: `Synced from listing ${prop.propertyCode}`,
      tags: [prop.submitterRole],
      lastConfirmedAt: prop.approvedAt,
    });

    byPhone.set(norm, {
      id,
      contactCode: '',
      name: prop.submitterName,
      category: prop.submitterRole === 'Broker' ? 'Broker' : 'Property Owner',
      phone: norm,
      normalizedPhone: norm,
      whatsapp: norm,
      email: '',
      companyOrAgency: '',
      operatingAreas: [prop.locality],
      verificationStatus: 'Unverified',
      preferredChannel: 'WhatsApp',
      brokerageTerms: '',
      linkedPropertyCodes: [prop.propertyCode],
      notes: '',
      tags: [],
      lastConfirmedAt: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    createdCount += 1;
  }

  return createdCount;
}

// ─── Requirements CRUD ────────────────────────────────────────────────────────

export async function createCrmRequirement(
  input: Omit<CrmRequirement, 'id' | 'requirementCode' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = makeId('req');
  const requirementCode = makeShortCode('WB-RQ');
  const payload = {
    requirementCode,
    leadId: str(input.leadId, 128),
    contactId: str(input.contactId, 128),
    customerName: str(input.customerName, 120),
    customerPhone: str(input.customerPhone, 24),
    category: input.category || 'Rental Flat',
    preferredLocations: strArr(input.preferredLocations, 20),
    propertyTypes: strArr(input.propertyTypes, 10),
    budgetMin: Math.max(0, Math.round(input.budgetMin || 0)),
    budgetMax: Math.max(0, Math.round(input.budgetMax || 0)),
    depositLimit: input.depositLimit !== null ? Math.max(0, Math.round(input.depositLimit)) : null,
    moveInDate: str(input.moveInDate, 60),
    furnishingPreference: input.furnishingPreference || 'Any',
    occupancyType: input.occupancyType || 'Any',
    roommatePreference: str(input.roommatePreference, 200),
    parkingRequired: Boolean(input.parkingRequired),
    liftRequired: Boolean(input.liftRequired),
    balconyRequired: Boolean(input.balconyRequired),
    amenities: strArr(input.amenities, 20),
    urgency: input.urgency || 'Immediate',
    specialNotes: str(input.specialNotes, 1500),
    status: input.status || 'Active',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  await setDoc(doc(db, COLLECTIONS.requirements, id), payload);
  await recordCrmAuditLog(
    'create_requirement',
    'requirement',
    id,
    `Created requirement ${requirementCode} for ${payload.customerName}`
  );
  return id;
}

export async function updateCrmRequirement(
  reqId: string,
  existing: CrmRequirement,
  patch: Partial<CrmRequirement>
): Promise<void> {
  const m = { ...existing, ...patch };
  await updateDoc(doc(db, COLLECTIONS.requirements, reqId), {
    requirementCode: str(m.requirementCode, 32),
    leadId: str(m.leadId, 128),
    contactId: str(m.contactId, 128),
    customerName: str(m.customerName, 120),
    customerPhone: str(m.customerPhone, 24),
    category: m.category,
    preferredLocations: strArr(m.preferredLocations, 20),
    propertyTypes: strArr(m.propertyTypes, 10),
    budgetMin: Math.max(0, Math.round(m.budgetMin || 0)),
    budgetMax: Math.max(0, Math.round(m.budgetMax || 0)),
    depositLimit: m.depositLimit !== null ? Math.max(0, Math.round(m.depositLimit)) : null,
    moveInDate: str(m.moveInDate, 60),
    furnishingPreference: m.furnishingPreference,
    occupancyType: m.occupancyType,
    roommatePreference: str(m.roommatePreference, 200),
    parkingRequired: Boolean(m.parkingRequired),
    liftRequired: Boolean(m.liftRequired),
    balconyRequired: Boolean(m.balconyRequired),
    amenities: strArr(m.amenities, 20),
    urgency: m.urgency,
    specialNotes: str(m.specialNotes, 1500),
    status: m.status,
    updatedAt: serverTimestamp(),
  });
}

export async function deleteCrmRequirement(reqId: string): Promise<void> {
  await deleteDoc(doc(db, COLLECTIONS.requirements, reqId));
}

// ─── Tasks & Follow-ups CRUD ──────────────────────────────────────────────────

export async function createCrmTask(
  input: Omit<CrmTask, 'id' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = makeId('tsk');
  await setDoc(doc(db, COLLECTIONS.tasks, id), {
    title: str(input.title, 180),
    description: str(input.description, 1000),
    category: input.category,
    priority: input.priority || 'Warm',
    status: input.status || 'Pending',
    dueDate: str(input.dueDate, 40),
    leadId: str(input.leadId, 128),
    leadName: str(input.leadName, 120),
    propertyCode: str(input.propertyCode, 32),
    assignedTo: str(input.assignedTo || actorEmail(), 160),
    completedAt: input.completedAt ? str(input.completedAt, 40) : null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return id;
}

export async function updateCrmTask(taskId: string, existing: CrmTask, patch: Partial<CrmTask>): Promise<void> {
  const m = { ...existing, ...patch };
  await updateDoc(doc(db, COLLECTIONS.tasks, taskId), {
    title: str(m.title, 180),
    description: str(m.description, 1000),
    category: m.category,
    priority: m.priority,
    status: m.status,
    dueDate: str(m.dueDate, 40),
    leadId: str(m.leadId, 128),
    leadName: str(m.leadName, 120),
    propertyCode: str(m.propertyCode, 32),
    assignedTo: str(m.assignedTo, 160),
    completedAt: m.status === 'Completed' ? m.completedAt || new Date().toISOString() : null,
    updatedAt: serverTimestamp(),
  });
}

export async function deleteCrmTask(taskId: string): Promise<void> {
  await deleteDoc(doc(db, COLLECTIONS.tasks, taskId));
}

// ─── Site Visits CRUD ─────────────────────────────────────────────────────────

export async function createCrmSiteVisit(
  input: Omit<CrmSiteVisit, 'id' | 'visitCode' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = makeId('vis');
  const visitCode = makeShortCode('WB-VS');
  await setDoc(doc(db, COLLECTIONS.siteVisits, id), {
    visitCode,
    leadId: str(input.leadId, 128),
    customerName: str(input.customerName, 120),
    customerPhone: str(input.customerPhone, 24),
    propertyCode: str(input.propertyCode, 32),
    propertyTitle: str(input.propertyTitle, 180),
    locality: str(input.locality, 100),
    ownerOrBrokerName: str(input.ownerOrBrokerName, 120),
    ownerOrBrokerPhone: str(input.ownerOrBrokerPhone, 24),
    scheduledAt: str(input.scheduledAt, 40),
    status: input.status || 'Scheduled',
    confirmationNote: str(input.confirmationNote, 400),
    feedback: str(input.feedback, 1200),
    assignedTo: str(input.assignedTo || actorEmail(), 160),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  await recordCrmAuditLog('create_visit', 'site_visit', id, `Scheduled visit ${visitCode} for ${input.customerName}`);
  return id;
}

export async function updateCrmSiteVisit(
  visitId: string,
  existing: CrmSiteVisit,
  patch: Partial<CrmSiteVisit>
): Promise<void> {
  const m = { ...existing, ...patch };
  await updateDoc(doc(db, COLLECTIONS.siteVisits, visitId), {
    visitCode: str(m.visitCode, 32),
    leadId: str(m.leadId, 128),
    customerName: str(m.customerName, 120),
    customerPhone: str(m.customerPhone, 24),
    propertyCode: str(m.propertyCode, 32),
    propertyTitle: str(m.propertyTitle, 180),
    locality: str(m.locality, 100),
    ownerOrBrokerName: str(m.ownerOrBrokerName, 120),
    ownerOrBrokerPhone: str(m.ownerOrBrokerPhone, 24),
    scheduledAt: str(m.scheduledAt, 40),
    status: m.status,
    confirmationNote: str(m.confirmationNote, 400),
    feedback: str(m.feedback, 1200),
    assignedTo: str(m.assignedTo, 160),
    updatedAt: serverTimestamp(),
  });
}

export async function deleteCrmSiteVisit(visitId: string): Promise<void> {
  await deleteDoc(doc(db, COLLECTIONS.siteVisits, visitId));
}

// ─── Deals & Expenses CRUD (Integer Paise Accounting) ─────────────────────────

export async function createCrmDeal(
  input: Omit<CrmDeal, 'id' | 'dealCode' | 'paymentStatus' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = makeId('dl');
  const dealCode = makeShortCode('WB-DL');
  const calc = computeDealFinancials({
    agreedBrokeragePaise: input.agreedBrokeragePaise,
    discountPaise: input.discountPaise,
    brokerSharePaise: input.brokerSharePaise,
    amountReceivedPaise: input.amountReceivedPaise,
  });

  await setDoc(doc(db, COLLECTIONS.deals, id), {
    dealCode,
    leadId: str(input.leadId, 128),
    customerName: str(input.customerName, 120),
    customerPhone: str(input.customerPhone, 24),
    propertyCode: str(input.propertyCode, 32),
    propertyTitle: str(input.propertyTitle, 180),
    locality: str(input.locality, 100),
    ownerName: str(input.ownerName, 120),
    monthlyRentPaise: Math.max(0, Math.round(input.monthlyRentPaise || 0)),
    securityDepositPaise: Math.max(0, Math.round(input.securityDepositPaise || 0)),
    agreedBrokeragePaise: calc.grossBrokeragePaise,
    tenantBrokeragePaise: Math.max(0, Math.round(input.tenantBrokeragePaise || 0)),
    ownerBrokeragePaise: Math.max(0, Math.round(input.ownerBrokeragePaise || 0)),
    brokerSharePaise: Math.max(0, Math.round(input.brokerSharePaise || 0)),
    discountPaise: Math.max(0, Math.round(input.discountPaise || 0)),
    amountReceivedPaise: calc.receivedPaise,
    paymentStatus: calc.paymentStatus,
    paymentMethod: input.paymentMethod || 'Pending',
    dealStatus: input.dealStatus || 'Negotiation',
    moveInDate: str(input.moveInDate, 40),
    closedAt:
      input.dealStatus === 'Closed Won'
        ? input.closedAt || new Date().toISOString()
        : input.closedAt || null,
    notes: str(input.notes, 1500),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  await recordCrmAuditLog('create_deal', 'deal', id, `Created deal ${dealCode} for ${input.customerName}`);
  return id;
}

export async function updateCrmDeal(dealId: string, existing: CrmDeal, patch: Partial<CrmDeal>): Promise<void> {
  const m = { ...existing, ...patch };
  const calc = computeDealFinancials({
    agreedBrokeragePaise: m.agreedBrokeragePaise,
    discountPaise: m.discountPaise,
    brokerSharePaise: m.brokerSharePaise,
    amountReceivedPaise: m.amountReceivedPaise,
  });

  await updateDoc(doc(db, COLLECTIONS.deals, dealId), {
    dealCode: str(m.dealCode, 32),
    leadId: str(m.leadId, 128),
    customerName: str(m.customerName, 120),
    customerPhone: str(m.customerPhone, 24),
    propertyCode: str(m.propertyCode, 32),
    propertyTitle: str(m.propertyTitle, 180),
    locality: str(m.locality, 100),
    ownerName: str(m.ownerName, 120),
    monthlyRentPaise: Math.max(0, Math.round(m.monthlyRentPaise || 0)),
    securityDepositPaise: Math.max(0, Math.round(m.securityDepositPaise || 0)),
    agreedBrokeragePaise: calc.grossBrokeragePaise,
    tenantBrokeragePaise: Math.max(0, Math.round(m.tenantBrokeragePaise || 0)),
    ownerBrokeragePaise: Math.max(0, Math.round(m.ownerBrokeragePaise || 0)),
    brokerSharePaise: Math.max(0, Math.round(m.brokerSharePaise || 0)),
    discountPaise: Math.max(0, Math.round(m.discountPaise || 0)),
    amountReceivedPaise: calc.receivedPaise,
    paymentStatus: calc.paymentStatus,
    paymentMethod: m.paymentMethod,
    dealStatus: m.dealStatus,
    moveInDate: str(m.moveInDate, 40),
    closedAt: m.dealStatus === 'Closed Won' ? m.closedAt || new Date().toISOString() : m.closedAt || null,
    notes: str(m.notes, 1500),
    updatedAt: serverTimestamp(),
  });
}

export async function deleteCrmDeal(dealId: string): Promise<void> {
  await deleteDoc(doc(db, COLLECTIONS.deals, dealId));
}

export async function createCrmExpense(
  input: Omit<CrmExpense, 'id' | 'createdAt'>
): Promise<string> {
  const id = makeId('exp');
  await setDoc(doc(db, COLLECTIONS.expenses, id), {
    title: str(input.title, 160),
    category: str(input.category, 60),
    amountPaise: Math.max(0, Math.round(input.amountPaise || 0)),
    incurredOn: str(input.incurredOn, 24),
    notes: str(input.notes, 500),
    createdAt: serverTimestamp(),
  });
  return id;
}

export async function deleteCrmExpense(expenseId: string): Promise<void> {
  await deleteDoc(doc(db, COLLECTIONS.expenses, expenseId));
}

// ─── Unified Inbox Conversations & Messages ───────────────────────────────────

export async function createCrmConversation(
  input: Omit<CrmConversation, 'id' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = makeId('conv');
  await setDoc(doc(db, COLLECTIONS.conversations, id), {
    leadId: str(input.leadId, 128),
    contactId: str(input.contactId, 128),
    customerName: str(input.customerName, 120),
    customerPhone: str(input.customerPhone, 24),
    channel: input.channel,
    status: input.status || 'Open',
    unreadCount: Math.max(0, Math.round(input.unreadCount || 0)),
    lastMessagePreview: str(input.lastMessagePreview, 300),
    lastMessageAt: str(input.lastMessageAt || new Date().toISOString(), 40),
    assignedTo: str(input.assignedTo || actorEmail(), 160),
    tags: strArr(input.tags, 20),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return id;
}

export async function logCrmMessage(
  conversation: CrmConversation,
  msg: Omit<CrmMessage, 'id' | 'conversationId' | 'createdBy' | 'createdAt'>
): Promise<string> {
  const id = makeId('msg');
  const nowIso = new Date().toISOString();
  await setDoc(doc(db, COLLECTIONS.messages, id), {
    conversationId: conversation.id,
    leadId: str(msg.leadId || conversation.leadId, 128),
    channel: msg.channel,
    direction: msg.direction,
    body: str(msg.body, 4000),
    deliveryStatus: msg.deliveryStatus,
    providerMessageId: str(msg.providerMessageId, 160),
    propertyCodeRef: str(msg.propertyCodeRef, 32),
    createdBy: str(actorEmail(), 160),
    createdAt: serverTimestamp(),
  });

  await updateDoc(doc(db, COLLECTIONS.conversations, conversation.id), {
    leadId: str(conversation.leadId, 128),
    contactId: str(conversation.contactId, 128),
    customerName: str(conversation.customerName, 120),
    customerPhone: str(conversation.customerPhone, 24),
    channel: conversation.channel,
    status: conversation.status,
    unreadCount: msg.direction === 'inbound' ? conversation.unreadCount + 1 : 0,
    lastMessagePreview: str(msg.body, 300),
    lastMessageAt: nowIso,
    assignedTo: str(conversation.assignedTo, 160),
    tags: strArr(conversation.tags, 20),
    updatedAt: serverTimestamp(),
  });

  return id;
}

export async function markConversationStatus(
  conversation: CrmConversation,
  status: CrmConversation['status']
): Promise<void> {
  await updateDoc(doc(db, COLLECTIONS.conversations, conversation.id), {
    leadId: str(conversation.leadId, 128),
    contactId: str(conversation.contactId, 128),
    customerName: str(conversation.customerName, 120),
    customerPhone: str(conversation.customerPhone, 24),
    channel: conversation.channel,
    status,
    unreadCount: 0,
    lastMessagePreview: str(conversation.lastMessagePreview, 300),
    lastMessageAt: str(conversation.lastMessageAt, 40),
    assignedTo: str(conversation.assignedTo, 160),
    tags: strArr(conversation.tags, 20),
    updatedAt: serverTimestamp(),
  });
}

// ─── Templates, Campaigns, Automation Rules & Settings ────────────────────────

export async function seedDefaultTemplatesIfEmpty(existing: CrmMessageTemplate[]): Promise<boolean> {
  if (existing.length > 0) return false;
  const batch = writeBatch(db);
  for (const tpl of DEFAULT_CRM_TEMPLATES) {
    const ref = doc(db, COLLECTIONS.templates, makeId('tpl'));
    batch.set(ref, {
      ...tpl,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
  await batch.commit();
  return true;
}

export async function createCrmTemplate(
  input: Omit<CrmMessageTemplate, 'id' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = makeId('tpl');
  await setDoc(doc(db, COLLECTIONS.templates, id), {
    name: str(input.name, 120),
    category: str(input.category, 80),
    language: input.language,
    channel: input.channel,
    body: str(input.body, 3000),
    isDefault: Boolean(input.isDefault),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return id;
}

export async function deleteCrmTemplate(id: string): Promise<void> {
  await deleteDoc(doc(db, COLLECTIONS.templates, id));
}

export async function createCrmCampaign(
  input: Omit<CrmCampaign, 'id' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = makeId('cmp');
  await setDoc(doc(db, COLLECTIONS.campaigns, id), {
    name: str(input.name, 120),
    channel: str(input.channel, 60),
    utmSource: str(input.utmSource, 80),
    utmMedium: str(input.utmMedium, 80),
    utmCampaign: str(input.utmCampaign, 100),
    utmContent: str(input.utmContent, 100),
    targetPath: str(input.targetPath || '/', 200),
    budgetPaise: Math.max(0, Math.round(input.budgetPaise || 0)),
    notes: str(input.notes, 1000),
    status: input.status || 'Active',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return id;
}

export async function deleteCrmCampaign(id: string): Promise<void> {
  await deleteDoc(doc(db, COLLECTIONS.campaigns, id));
}

export async function createCrmAutomationRule(
  input: Omit<CrmAutomationRule, 'id' | 'runCount' | 'lastRunAt' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = makeId('aut');
  await setDoc(doc(db, COLLECTIONS.automationRules, id), {
    name: str(input.name, 140),
    description: str(input.description, 400),
    trigger: input.trigger,
    action: input.action,
    delayHours: Math.max(0, Math.min(720, Math.round(input.delayHours || 0))),
    enabled: Boolean(input.enabled),
    respectQuietHours: Boolean(input.respectQuietHours),
    runCount: 0,
    lastRunAt: null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return id;
}

export async function toggleCrmAutomationRule(rule: CrmAutomationRule, enabled: boolean): Promise<void> {
  await updateDoc(doc(db, COLLECTIONS.automationRules, rule.id), {
    name: str(rule.name, 140),
    description: str(rule.description, 400),
    trigger: rule.trigger,
    action: rule.action,
    delayHours: rule.delayHours,
    enabled,
    respectQuietHours: rule.respectQuietHours,
    runCount: rule.runCount,
    lastRunAt: rule.lastRunAt,
    updatedAt: serverTimestamp(),
  });
}

export async function recordAutomationRun(
  rule: CrmAutomationRule,
  trigger: CrmAutomationTrigger,
  targetRef: string,
  status: CrmAutomationRun['status'],
  detail: string
): Promise<void> {
  const id = makeId('run');
  await setDoc(doc(db, COLLECTIONS.automationRuns, id), {
    ruleId: rule.id,
    ruleName: str(rule.name, 140),
    trigger,
    action: rule.action,
    targetRef: str(targetRef, 120),
    status,
    detail: str(detail, 400),
    createdAt: serverTimestamp(),
  });
  await updateDoc(doc(db, COLLECTIONS.automationRules, rule.id), {
    name: str(rule.name, 140),
    description: str(rule.description, 400),
    trigger: rule.trigger,
    action: rule.action,
    delayHours: rule.delayHours,
    enabled: rule.enabled,
    respectQuietHours: rule.respectQuietHours,
    runCount: (rule.runCount || 0) + 1,
    lastRunAt: new Date().toISOString(),
    updatedAt: serverTimestamp(),
  });
}

export async function saveCrmSettings(settings: CrmSettings): Promise<void> {
  await setDoc(doc(db, COLLECTIONS.settings, 'default'), {
    businessName: str(settings.businessName || 'WithBroker Pune', 120),
    whatsappHelpdeskNumber: str(settings.whatsappHelpdeskNumber, 24),
    telegramBotUsername: str(settings.telegramBotUsername, 64),
    telegramBotUrl: str(settings.telegramBotUrl, 200),
    analyticsRetentionDays: Math.max(7, Math.min(730, Math.round(settings.analyticsRetentionDays || 180))),
    quietHoursStart: str(settings.quietHoursStart || '22:00', 10),
    quietHoursEnd: str(settings.quietHoursEnd || '08:00', 10),
    ownerReconfirmDays: Math.max(1, Math.min(90, Math.round(settings.ownerReconfirmDays || 14))),
    matchingWeights: settings.matchingWeights || { ...DEFAULT_MATCHING_WEIGHTS },
    ga4MeasurementId: str(settings.ga4MeasurementId, 64),
    searchConsolePropertyUrl: str(settings.searchConsolePropertyUrl, 200),
    updatedAt: serverTimestamp(),
  });
  await recordCrmAuditLog('update_settings', 'settings', 'default', 'Updated CRM settings');
}

export async function purgeExpiredAnalyticsEvents(
  events: CrmAnalyticsEvent[],
  retentionDays: number
): Promise<number> {
  const cutoffMs = Date.now() - Math.max(7, retentionDays) * 24 * 60 * 60 * 1000;
  const expired = events.filter((e) => {
    const ms = new Date(e.createdAt).getTime();
    return !Number.isNaN(ms) && ms < cutoffMs;
  });
  if (expired.length === 0) return 0;

  let deleted = 0;
  const chunkSize = 400;
  for (let i = 0; i < expired.length; i += chunkSize) {
    const batch = writeBatch(db);
    const slice = expired.slice(i, i + chunkSize);
    for (const ev of slice) {
      batch.delete(doc(db, COLLECTIONS.analyticsEvents, ev.id));
    }
    await batch.commit();
    deleted += slice.length;
  }
  await recordCrmAuditLog(
    'purge_analytics',
    'analytics',
    'retention',
    `Purged ${deleted} analytics events older than ${retentionDays} days`
  );
  return deleted;
}

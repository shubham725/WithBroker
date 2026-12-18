import type { FurnishingStatus, PropertyType } from './property';

export type CrmNavSection =
  // Overview
  | 'dashboard'
  | 'live-activity'
  | 'performance'
  // CRM Management
  | 'leads-all'
  | 'leads-new'
  | 'requirements'
  | 'owners'
  | 'brokers'
  | 'roommate-crm'
  | 'contacts'
  | 'pipeline'
  // Property Management (existing + CRM)
  | 'properties-all'
  | 'properties-pending'
  | 'properties-available'
  | 'properties-rented'
  | 'roommate-listings'
  | 'property-matching'
  // Communication
  | 'inbox'
  | 'channel-whatsapp'
  | 'channel-telegram'
  | 'channel-website'
  | 'templates'
  | 'comm-history'
  // Business Operations
  | 'follow-ups'
  | 'tasks'
  | 'site-visits'
  | 'deals'
  | 'revenue'
  | 'calendar'
  // Analytics
  | 'analytics-website'
  | 'analytics-users'
  | 'analytics-search'
  | 'analytics-sources'
  | 'analytics-conversion'
  | 'analytics-areas'
  | 'analytics-campaigns'
  // Marketing
  | 'instagram-marketing'
  // Administration
  | 'reports'
  | 'notifications'
  | 'integrations'
  | 'automations'
  | 'users-roles'
  | 'audit-logs'
  | 'settings';

export type CrmLeadStage =
  | 'New Lead'
  | 'Contacted'
  | 'Requirement Captured'
  | 'Properties Suggested'
  | 'Interested'
  | 'Visit Scheduled'
  | 'Visit Completed'
  | 'Negotiation'
  | 'Token / Advance Received'
  | 'Agreement in Progress'
  | 'Closed Won'
  | 'Closed Lost'
  | 'Dormant / Future Follow-up';

export const CRM_LEAD_STAGES: readonly CrmLeadStage[] = [
  'New Lead',
  'Contacted',
  'Requirement Captured',
  'Properties Suggested',
  'Interested',
  'Visit Scheduled',
  'Visit Completed',
  'Negotiation',
  'Token / Advance Received',
  'Agreement in Progress',
  'Closed Won',
  'Closed Lost',
  'Dormant / Future Follow-up',
] as const;

export type CrmLeadType =
  | 'Tenant'
  | 'Property Owner'
  | 'Broker'
  | 'Roommate Seeker'
  | 'Existing Tenant (Roommate Needed)'
  | 'General Enquiry';

export const CRM_LEAD_TYPES: readonly CrmLeadType[] = [
  'Tenant',
  'Property Owner',
  'Broker',
  'Roommate Seeker',
  'Existing Tenant (Roommate Needed)',
  'General Enquiry',
] as const;

export type CrmLeadSource =
  | 'Website'
  | 'WhatsApp'
  | 'Telegram'
  | 'Phone Call'
  | 'Instagram'
  | 'Facebook'
  | 'Google Search'
  | 'Referral'
  | 'Manual Entry'
  | 'Campaign';

export const CRM_LEAD_SOURCES: readonly CrmLeadSource[] = [
  'Website',
  'WhatsApp',
  'Telegram',
  'Phone Call',
  'Instagram',
  'Facebook',
  'Google Search',
  'Referral',
  'Manual Entry',
  'Campaign',
] as const;

export type CrmPriority = 'Hot' | 'Warm' | 'Cold';

export interface CrmStageHistoryEntry {
  fromStage: CrmLeadStage | null;
  toStage: CrmLeadStage;
  changedAt: string;
  changedBy: string;
  note?: string;
}

export interface CrmLeadNote {
  id: string;
  text: string;
  createdAt: string;
  createdBy: string;
  channel?: 'note' | 'call' | 'whatsapp' | 'telegram' | 'visit';
  outcome?: string;
}

export interface CrmLead {
  id: string;
  leadCode: string; // e.g., WB-LD-1042
  name: string;
  phone: string;
  normalizedPhone: string;
  whatsapp: string;
  email: string;
  leadType: CrmLeadType;
  source: CrmLeadSource;
  stage: CrmLeadStage;
  priority: CrmPriority;
  score: number; // 0-100
  preferredLocations: string[];
  budgetMin: number | null;
  budgetMax: number | null;
  propertyTypes: PropertyType[];
  moveInTimeline: string;
  occupancyType: string;
  propertyIdRef: string;
  tags: string[];
  notes: CrmLeadNote[];
  stageHistory: CrmStageHistoryEntry[];
  lostReason: string;
  assignedTo: string;
  nextFollowUpAt: string | null;
  lastContactedAt: string | null;
  utmSource: string;
  utmMedium: string;
  utmCampaign: string;
  optOutWhatsApp: boolean;
  optOutTelegram: boolean;
  consentNote: string;
  contactId: string;
  createdAt: string;
  updatedAt: string;
}

export type CrmContactCategory =
  | 'Tenant'
  | 'Property Owner'
  | 'Broker'
  | 'Roommate Seeker'
  | 'Vendor / Partner';

export interface CrmContact {
  id: string;
  contactCode: string;
  name: string;
  category: CrmContactCategory;
  phone: string;
  normalizedPhone: string;
  whatsapp: string;
  email: string;
  companyOrAgency: string;
  operatingAreas: string[];
  verificationStatus: 'Verified' | 'Unverified' | 'Flagged';
  preferredChannel: 'WhatsApp' | 'Phone Call' | 'Telegram' | 'Email';
  brokerageTerms: string;
  linkedPropertyCodes: string[];
  notes: string;
  tags: string[];
  lastConfirmedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export type CrmRequirementStatus = 'Active' | 'Paused' | 'Fulfilled' | 'Cancelled';

export interface CrmRequirement {
  id: string;
  requirementCode: string;
  leadId: string;
  contactId: string;
  customerName: string;
  customerPhone: string;
  category: 'Rental Flat' | 'Roommate / Shared';
  preferredLocations: string[];
  propertyTypes: PropertyType[];
  budgetMin: number;
  budgetMax: number;
  depositLimit: number | null;
  moveInDate: string;
  furnishingPreference: FurnishingStatus | 'Any';
  occupancyType: 'Family' | 'Bachelors' | 'Male' | 'Female' | 'Couple' | 'Students' | 'Any';
  roommatePreference: string;
  parkingRequired: boolean;
  liftRequired: boolean;
  balconyRequired: boolean;
  amenities: string[];
  urgency: 'Immediate' | 'Within 15 Days' | 'Within 30 Days' | 'Flexible';
  specialNotes: string;
  status: CrmRequirementStatus;
  createdAt: string;
  updatedAt: string;
}

export type CrmPublicEnquiryStatus = 'new' | 'converted' | 'dismissed';

export interface CrmPublicEnquiry {
  id: string;
  name: string;
  phone: string;
  whatsapp: string;
  enquiryType: 'Tenant' | 'Property Owner' | 'Broker' | 'Roommate Seeker' | 'General Enquiry';
  preferredLocation: string;
  propertyType: string;
  budgetMax: number | null;
  moveInDate: string;
  propertyCode: string;
  message: string;
  sourcePage: string;
  utmSource: string;
  utmMedium: string;
  utmCampaign: string;
  status: CrmPublicEnquiryStatus;
  convertedLeadId: string;
  createdAt: string;
}

export type CrmTaskStatus = 'Pending' | 'In Progress' | 'Completed' | 'Cancelled';
export type CrmTaskCategory =
  | 'Follow-up Call'
  | 'WhatsApp Follow-up'
  | 'Owner Availability Check'
  | 'Site Visit Prep'
  | 'Agreement / KYC'
  | 'General Task';

export interface CrmTask {
  id: string;
  title: string;
  description: string;
  category: CrmTaskCategory;
  priority: CrmPriority;
  status: CrmTaskStatus;
  dueDate: string; // ISO string or YYYY-MM-DDTHH:mm
  leadId: string;
  leadName: string;
  propertyCode: string;
  assignedTo: string;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export type CrmSiteVisitStatus =
  | 'Requested'
  | 'Scheduled'
  | 'Confirmed'
  | 'Completed'
  | 'Rescheduled'
  | 'Cancelled'
  | 'No-show';

export const CRM_SITE_VISIT_STATUSES: readonly CrmSiteVisitStatus[] = [
  'Requested',
  'Scheduled',
  'Confirmed',
  'Completed',
  'Rescheduled',
  'Cancelled',
  'No-show',
] as const;

export interface CrmSiteVisit {
  id: string;
  visitCode: string;
  leadId: string;
  customerName: string;
  customerPhone: string;
  propertyCode: string;
  propertyTitle: string;
  locality: string;
  ownerOrBrokerName: string;
  ownerOrBrokerPhone: string;
  scheduledAt: string;
  status: CrmSiteVisitStatus;
  confirmationNote: string;
  feedback: string;
  assignedTo: string;
  createdAt: string;
  updatedAt: string;
}

export type CrmDealStatus =
  | 'Negotiation'
  | 'Token Received'
  | 'Agreement Pending'
  | 'Closed Won'
  | 'Closed Lost';

export type CrmPaymentStatus = 'Unpaid' | 'Partially Paid' | 'Paid';

export interface CrmDeal {
  id: string;
  dealCode: string;
  leadId: string;
  customerName: string;
  customerPhone: string;
  propertyCode: string;
  propertyTitle: string;
  locality: string;
  ownerName: string;
  // All financial amounts stored as integer paise (INR * 100) for exact accounting
  monthlyRentPaise: number;
  securityDepositPaise: number;
  agreedBrokeragePaise: number;
  tenantBrokeragePaise: number;
  ownerBrokeragePaise: number;
  brokerSharePaise: number;
  discountPaise: number;
  amountReceivedPaise: number;
  paymentStatus: CrmPaymentStatus;
  paymentMethod: 'UPI' | 'Bank Transfer' | 'Cash' | 'Cheque' | 'Pending';
  dealStatus: CrmDealStatus;
  moveInDate: string;
  closedAt: string | null;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface CrmExpense {
  id: string;
  title: string;
  category: 'Ads & Marketing' | 'Portal Listing' | 'Travel & Visits' | 'Software & Tools' | 'Broker Payout' | 'Office & Misc';
  amountPaise: number;
  incurredOn: string; // YYYY-MM-DD
  notes: string;
  createdAt: string;
}

export type CrmCommChannel =
  | 'WhatsApp'
  | 'Telegram'
  | 'Website'
  | 'Phone Call'
  | 'Instagram'
  | 'Facebook';

export type CrmMessageDeliveryStatus =
  | 'external_click'
  | 'manual_log'
  | 'api_sent'
  | 'api_delivered'
  | 'api_read'
  | 'api_failed'
  | 'inbound_webhook';

export interface CrmConversation {
  id: string;
  leadId: string;
  contactId: string;
  customerName: string;
  customerPhone: string;
  channel: CrmCommChannel;
  status: 'Open' | 'Pending' | 'Closed';
  unreadCount: number;
  lastMessagePreview: string;
  lastMessageAt: string;
  assignedTo: string;
  tags: string[];
  createdAt: string;
  updatedAt: string;
}

export interface CrmMessage {
  id: string;
  conversationId: string;
  leadId: string;
  channel: CrmCommChannel;
  direction: 'inbound' | 'outbound';
  body: string;
  deliveryStatus: CrmMessageDeliveryStatus;
  providerMessageId: string;
  propertyCodeRef: string;
  createdBy: string;
  createdAt: string;
}

export interface CrmMessageTemplate {
  id: string;
  name: string;
  category:
    | 'New Lead Welcome'
    | 'Property Suggestions'
    | 'Site Visit Confirmation'
    | 'Visit Follow-up'
    | 'Owner Availability Check'
    | 'Roommate Match Intro'
    | 'Inactive Lead Reactivation';
  language: 'English' | 'Hindi' | 'Marathi';
  channel: 'WhatsApp' | 'Telegram' | 'Any';
  body: string;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}

export type CrmAnalyticsEventName =
  | 'page_view'
  | 'session_start'
  | 'property_view'
  | 'property_search'
  | 'location_search'
  | 'filter_applied'
  | 'property_shared'
  | 'property_saved'
  | 'whatsapp_click'
  | 'telegram_click'
  | 'phone_call_click'
  | 'enquiry_form_started'
  | 'enquiry_form_submitted'
  | 'property_submission_started'
  | 'property_submission_completed'
  | 'roommate_listing_view'
  | 'roommate_requirement_submitted'
  | 'signup_completed'
  | 'login_completed'
  | 'site_visit_requested'
  | 'consent_updated';

export const CRM_ANALYTICS_EVENT_NAMES: readonly CrmAnalyticsEventName[] = [
  'page_view',
  'session_start',
  'property_view',
  'property_search',
  'location_search',
  'filter_applied',
  'property_shared',
  'property_saved',
  'whatsapp_click',
  'telegram_click',
  'phone_call_click',
  'enquiry_form_started',
  'enquiry_form_submitted',
  'property_submission_started',
  'property_submission_completed',
  'roommate_listing_view',
  'roommate_requirement_submitted',
  'signup_completed',
  'login_completed',
  'site_visit_requested',
  'consent_updated',
] as const;

export interface CrmAnalyticsEvent {
  id: string;
  eventName: CrmAnalyticsEventName;
  sessionId: string;
  pagePath: string;
  referrerDomain: string;
  deviceCategory: 'mobile' | 'tablet' | 'desktop';
  browserCategory: string;
  utmSource: string;
  utmMedium: string;
  utmCampaign: string;
  utmContent: string;
  utmTerm: string;
  propertyCode: string;
  locality: string;
  propertyType: string;
  searchQuery: string;
  budgetBucket: string;
  channel: string;
  createdAt: string;
}

export interface CrmCampaign {
  id: string;
  name: string;
  channel: string;
  utmSource: string;
  utmMedium: string;
  utmCampaign: string;
  utmContent: string;
  targetPath: string;
  budgetPaise: number;
  notes: string;
  status: 'Active' | 'Paused' | 'Completed';
  createdAt: string;
  updatedAt: string;
}

export type CrmAutomationTrigger =
  | 'public_enquiry_submitted'
  | 'lead_created'
  | 'lead_stage_changed'
  | 'property_submitted'
  | 'site_visit_scheduled'
  | 'deal_closed_won'
  | 'followup_overdue';

export type CrmAutomationAction =
  | 'create_followup_task'
  | 'send_admin_notification'
  | 'send_telegram_admin_alert'
  | 'auto_tag_hot_lead'
  | 'owner_reconfirmation_task';

export interface CrmAutomationRule {
  id: string;
  name: string;
  description: string;
  trigger: CrmAutomationTrigger;
  action: CrmAutomationAction;
  delayHours: number;
  enabled: boolean;
  respectQuietHours: boolean;
  runCount: number;
  lastRunAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CrmAutomationRun {
  id: string;
  ruleId: string;
  ruleName: string;
  trigger: CrmAutomationTrigger;
  action: CrmAutomationAction;
  targetRef: string;
  status: 'Succeeded' | 'Skipped (Quiet Hours)' | 'Failed';
  detail: string;
  createdAt: string;
}

export interface CrmAuditLog {
  id: string;
  actorEmail: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  createdAt: string;
}

export interface CrmSettings {
  id: 'default';
  businessName: string;
  whatsappHelpdeskNumber: string;
  telegramBotUsername: string;
  telegramBotUrl: string;
  analyticsRetentionDays: number;
  quietHoursStart: string; // HH:mm IST
  quietHoursEnd: string;   // HH:mm IST
  ownerReconfirmDays: number;
  matchingWeights: {
    location: number;
    rent: number;
    propertyType: number;
    availability: number;
    furnishing: number;
    amenities: number;
  };
  ga4MeasurementId: string;
  searchConsolePropertyUrl: string;
  updatedAt: string;
}

export type CrmIntegrationConnectionState =
  | 'Not configured'
  | 'Test mode'
  | 'Connected'
  | 'Disconnected'
  | 'Error';

export interface CrmIntegrationStatusSummary {
  whatsappModeA: {
    status: CrmIntegrationConnectionState;
    number: string;
  };
  whatsappModeB: {
    status: CrmIntegrationConnectionState;
    hasAccessToken: boolean;
    hasPhoneNumberId: boolean;
    hasVerifyToken: boolean;
    hasAppSecret: boolean;
    webhookPath: string;
  };
  telegramBot: {
    status: CrmIntegrationConnectionState;
    hasBotToken: boolean;
    hasWebhookSecret: boolean;
    adminChatCount: number;
    webhookPath: string;
  };
  cronEndpoint: {
    status: CrmIntegrationConnectionState;
    hasCronSecret: boolean;
    endpointPath: string;
  };
}

export type CrmDatePreset =
  | 'today'
  | 'yesterday'
  | '7d'
  | '30d'
  | 'this_month'
  | 'last_month'
  | 'all'
  | 'custom';

export interface CrmDateRange {
  preset: CrmDatePreset;
  startDate?: string; // YYYY-MM-DD
  endDate?: string;   // YYYY-MM-DD
}

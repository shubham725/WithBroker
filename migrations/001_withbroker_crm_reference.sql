-- WithBroker CRM & First-Party Analytics Reference Schema (PostgreSQL / RLS Blueprint)
-- Note: The live production WithBroker deployment currently runs on Firebase Firestore
-- (ai-studio-withbroker-27c2512f-6329-4c63-a8d3-25d926a9fd8c) with equivalent collections
-- and strict sole-admin Firestore Security Rules. This additive SQL migration is provided
-- as a backward-compatible relational blueprint for optional future PostgreSQL/Supabase migration.

CREATE TABLE IF NOT EXISTS crm_contacts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  contact_code VARCHAR(24) UNIQUE NOT NULL,
  name VARCHAR(120) NOT NULL,
  category VARCHAR(40) NOT NULL,
  phone VARCHAR(24) NOT NULL,
  normalized_phone VARCHAR(16) NOT NULL,
  whatsapp VARCHAR(24) DEFAULT '',
  email VARCHAR(160) DEFAULT '',
  company_or_agency VARCHAR(120) DEFAULT '',
  operating_areas TEXT[] DEFAULT '{}',
  verification_status VARCHAR(24) DEFAULT 'Unverified',
  preferred_channel VARCHAR(24) DEFAULT 'WhatsApp',
  brokerage_terms VARCHAR(180) DEFAULT '',
  linked_property_codes TEXT[] DEFAULT '{}',
  notes TEXT DEFAULT '',
  tags TEXT[] DEFAULT '{}',
  last_confirmed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS crm_leads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_code VARCHAR(24) UNIQUE NOT NULL,
  contact_id UUID REFERENCES crm_contacts(id) ON DELETE SET NULL,
  name VARCHAR(120) NOT NULL,
  phone VARCHAR(24) NOT NULL,
  normalized_phone VARCHAR(16) NOT NULL,
  whatsapp VARCHAR(24) DEFAULT '',
  email VARCHAR(160) DEFAULT '',
  lead_type VARCHAR(48) NOT NULL,
  source VARCHAR(40) NOT NULL,
  stage VARCHAR(48) NOT NULL DEFAULT 'New Lead',
  priority VARCHAR(16) NOT NULL DEFAULT 'Warm',
  score SMALLINT NOT NULL DEFAULT 50 CHECK (score BETWEEN 0 AND 100),
  preferred_locations TEXT[] DEFAULT '{}',
  budget_min INTEGER,
  budget_max INTEGER,
  property_types TEXT[] DEFAULT '{}',
  move_in_timeline VARCHAR(60) DEFAULT '',
  occupancy_type VARCHAR(40) DEFAULT '',
  property_id_ref VARCHAR(32) DEFAULT '',
  tags TEXT[] DEFAULT '{}',
  notes JSONB NOT NULL DEFAULT '[]'::jsonb,
  stage_history JSONB NOT NULL DEFAULT '[]'::jsonb,
  lost_reason VARCHAR(240) DEFAULT '',
  assigned_to VARCHAR(160) DEFAULT '',
  next_follow_up_at TIMESTAMPTZ,
  last_contacted_at TIMESTAMPTZ,
  utm_source VARCHAR(80) DEFAULT '',
  utm_medium VARCHAR(80) DEFAULT '',
  utm_campaign VARCHAR(100) DEFAULT '',
  opt_out_whatsapp BOOLEAN NOT NULL DEFAULT FALSE,
  opt_out_telegram BOOLEAN NOT NULL DEFAULT FALSE,
  consent_note VARCHAR(240) DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_crm_leads_norm_phone ON crm_leads (normalized_phone);
CREATE INDEX IF NOT EXISTS idx_crm_leads_stage ON crm_leads (stage);
CREATE INDEX IF NOT EXISTS idx_crm_leads_created_at ON crm_leads (created_at DESC);

CREATE TABLE IF NOT EXISTS crm_requirements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  requirement_code VARCHAR(24) UNIQUE NOT NULL,
  lead_id UUID REFERENCES crm_leads(id) ON DELETE SET NULL,
  contact_id UUID REFERENCES crm_contacts(id) ON DELETE SET NULL,
  customer_name VARCHAR(120) NOT NULL,
  customer_phone VARCHAR(24) NOT NULL,
  category VARCHAR(32) NOT NULL DEFAULT 'Rental Flat',
  preferred_locations TEXT[] DEFAULT '{}',
  property_types TEXT[] DEFAULT '{}',
  budget_min INTEGER NOT NULL DEFAULT 0,
  budget_max INTEGER NOT NULL DEFAULT 0,
  deposit_limit INTEGER,
  move_in_date VARCHAR(40) DEFAULT '',
  furnishing_preference VARCHAR(32) DEFAULT 'Any',
  occupancy_type VARCHAR(32) DEFAULT 'Any',
  roommate_preference VARCHAR(160) DEFAULT '',
  parking_required BOOLEAN NOT NULL DEFAULT FALSE,
  lift_required BOOLEAN NOT NULL DEFAULT FALSE,
  balcony_required BOOLEAN NOT NULL DEFAULT FALSE,
  amenities TEXT[] DEFAULT '{}',
  urgency VARCHAR(32) DEFAULT 'Immediate',
  special_notes TEXT DEFAULT '',
  status VARCHAR(24) NOT NULL DEFAULT 'Active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS crm_deals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  deal_code VARCHAR(24) UNIQUE NOT NULL,
  lead_id UUID REFERENCES crm_leads(id) ON DELETE SET NULL,
  customer_name VARCHAR(120) NOT NULL,
  customer_phone VARCHAR(24) NOT NULL,
  property_code VARCHAR(32) DEFAULT '',
  property_title VARCHAR(180) DEFAULT '',
  locality VARCHAR(100) DEFAULT '',
  owner_name VARCHAR(120) DEFAULT '',
  -- All currency columns stored in integer paise (INR * 100) to avoid floating-point drift
  monthly_rent_paise BIGINT NOT NULL DEFAULT 0,
  security_deposit_paise BIGINT NOT NULL DEFAULT 0,
  agreed_brokerage_paise BIGINT NOT NULL DEFAULT 0,
  tenant_brokerage_paise BIGINT NOT NULL DEFAULT 0,
  owner_brokerage_paise BIGINT NOT NULL DEFAULT 0,
  broker_share_paise BIGINT NOT NULL DEFAULT 0,
  discount_paise BIGINT NOT NULL DEFAULT 0,
  amount_received_paise BIGINT NOT NULL DEFAULT 0,
  payment_status VARCHAR(24) NOT NULL DEFAULT 'Unpaid',
  payment_method VARCHAR(24) NOT NULL DEFAULT 'Pending',
  deal_status VARCHAR(32) NOT NULL DEFAULT 'Negotiation',
  move_in_date VARCHAR(32) DEFAULT '',
  closed_at TIMESTAMPTZ,
  notes TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS crm_analytics_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_name VARCHAR(64) NOT NULL,
  session_id VARCHAR(64) NOT NULL,
  page_path VARCHAR(200) NOT NULL,
  referrer_domain VARCHAR(120) DEFAULT '',
  device_category VARCHAR(16) NOT NULL,
  browser_category VARCHAR(48) DEFAULT '',
  utm_source VARCHAR(80) DEFAULT '',
  utm_medium VARCHAR(80) DEFAULT '',
  utm_campaign VARCHAR(100) DEFAULT '',
  utm_content VARCHAR(100) DEFAULT '',
  utm_term VARCHAR(100) DEFAULT '',
  property_code VARCHAR(32) DEFAULT '',
  locality VARCHAR(100) DEFAULT '',
  property_type VARCHAR(24) DEFAULT '',
  search_query VARCHAR(160) DEFAULT '',
  budget_bucket VARCHAR(40) DEFAULT '',
  channel VARCHAR(40) DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_crm_events_name_time ON crm_analytics_events (event_name, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_crm_events_session ON crm_analytics_events (session_id, created_at DESC);

-- Enable Row Level Security across all CRM tables (default deny for anon/public reads)
ALTER TABLE crm_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE crm_leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE crm_requirements ENABLE ROW LEVEL SECURITY;
ALTER TABLE crm_deals ENABLE ROW LEVEL SECURITY;
ALTER TABLE crm_analytics_events ENABLE ROW LEVEL SECURITY;

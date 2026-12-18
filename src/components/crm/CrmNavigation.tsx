import React, { useState } from 'react';
import {
  Activity,
  BarChart3,
  Bell,
  Bot,
  Briefcase,
  Building2,
  Calendar,
  CalendarClock,
  CheckSquare,
  ChevronDown,
  Clock,
  Contact,
  Download,
  FileSearch,
  Filter,
  GitBranch,
  Handshake,
  History,
  Home,
  Inbox,
  IndianRupee,
  Instagram,
  Kanban,
  LogOut,
  MapPin,
  Megaphone,
  MessageCircle,
  MessageSquareText,
  Plug,
  Send,
  Settings,
  Shield,
  Sparkles,
  Target,
  TrendingUp,
  UserCheck,
  Users,
  Workflow,
  X,
} from 'lucide-react';
import { WITHBROKER_LOGO_URL } from '../../data/properties';
import type { CrmNavSection } from '../../types/crm';

export interface CrmNavBadges {
  pendingProperties: number;
  pendingRoommates: number;
  newEnquiries: number;
  newLeads: number;
  overdueTasks: number;
  unreadInbox: number;
  unreadNotifications: number;
}

export interface CrmSubNavItem {
  id: CrmNavSection;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
  badgeKey?: keyof CrmNavBadges;
}

export interface CrmWorkspaceGroup {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  defaultSection: CrmNavSection;
  getBadgeCount?: (badges: CrmNavBadges) => number;
  items: CrmSubNavItem[];
}

/**
 * Clean 8-Workspace CRM Navigation Architecture:
 * Matches the minimal purple-and-white WithBroker CRM layout with zero vertical sidebar scroll,
 * while keeping all 43 CRM modules 1-click reachable via contextual sub-tabs.
 */
export const CRM_WORKSPACES: CrmWorkspaceGroup[] = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    icon: Home,
    defaultSection: 'dashboard',
    items: [
      { id: 'dashboard', label: 'Dashboard', shortLabel: 'Dashboard', icon: Home },
    ],
  },
  {
    id: 'leads',
    label: 'Leads',
    icon: Users,
    defaultSection: 'leads-all',
    getBadgeCount: (b) => b.newLeads,
    items: [
      { id: 'leads-all', label: 'All Leads', shortLabel: 'All Leads', icon: Users },
      { id: 'leads-new', label: 'New Leads', shortLabel: 'New Leads', icon: Sparkles, badgeKey: 'newLeads' },
      { id: 'pipeline', label: 'Lead Pipeline', shortLabel: 'Pipeline', icon: Kanban },
      { id: 'contacts', label: 'All Contacts', shortLabel: 'Contacts', icon: Contact },
      { id: 'owners', label: 'Property Owners', shortLabel: 'Owners', icon: Home },
      { id: 'brokers', label: 'Brokers', shortLabel: 'Brokers', icon: Briefcase },
      { id: 'roommate-crm', label: 'Roommate CRM', shortLabel: 'Roommate CRM', icon: UserCheck },
    ],
  },
  {
    id: 'properties',
    label: 'Properties',
    icon: Building2,
    defaultSection: 'properties-all',
    getBadgeCount: (b) => b.pendingProperties + b.pendingRoommates,
    items: [
      { id: 'properties-all', label: 'All Properties', shortLabel: 'All Flats', icon: Building2 },
      { id: 'properties-pending', label: 'Pending Approvals', shortLabel: 'Pending', icon: Clock, badgeKey: 'pendingProperties' },
      { id: 'properties-available', label: 'Available Flats', shortLabel: 'Available', icon: Home },
      { id: 'properties-rented', label: 'Rented Out', shortLabel: 'Rented', icon: CheckSquare },
      { id: 'roommate-listings', label: 'Roommate Listings', shortLabel: 'Roommates', icon: Users, badgeKey: 'pendingRoommates' },
    ],
  },
  {
    id: 'requirements',
    label: 'Requirements',
    icon: Target,
    defaultSection: 'requirements',
    getBadgeCount: (b) => b.newEnquiries + b.unreadInbox,
    items: [
      { id: 'requirements', label: 'Tenant Requirements', shortLabel: 'Requirements', icon: Target, badgeKey: 'newEnquiries' },
      { id: 'property-matching', label: 'Smart Matching', shortLabel: 'Matching', icon: Sparkles },
      { id: 'inbox', label: 'Unified Inbox', shortLabel: 'Inbox', icon: Inbox, badgeKey: 'unreadInbox' },
      { id: 'channel-whatsapp', label: 'WhatsApp', shortLabel: 'WhatsApp', icon: MessageCircle },
      { id: 'channel-telegram', label: 'Telegram', shortLabel: 'Telegram', icon: Send },
      { id: 'channel-website', label: 'Website Enquiries', shortLabel: 'Website', icon: MessageSquareText },
      { id: 'templates', label: 'Templates', shortLabel: 'Templates', icon: FileSearch },
      { id: 'comm-history', label: 'Comm History', shortLabel: 'History', icon: History },
    ],
  },
  {
    id: 'follow-ups',
    label: 'Follow-ups',
    icon: CalendarClock,
    defaultSection: 'follow-ups',
    getBadgeCount: (b) => b.overdueTasks,
    items: [
      { id: 'follow-ups', label: 'Follow-ups', shortLabel: 'Follow-ups', icon: CalendarClock, badgeKey: 'overdueTasks' },
      { id: 'tasks', label: 'Tasks', shortLabel: 'Tasks', icon: CheckSquare },
      { id: 'site-visits', label: 'Site Visits', shortLabel: 'Site Visits', icon: MapPin },
      { id: 'calendar', label: 'Calendar', shortLabel: 'Calendar', icon: Calendar },
    ],
  },
  {
    id: 'deals',
    label: 'Deals',
    icon: Handshake,
    defaultSection: 'deals',
    items: [
      { id: 'deals', label: 'Rental Deals', shortLabel: 'Deals', icon: Handshake },
      { id: 'revenue', label: 'Revenue & Brokerage', shortLabel: 'Revenue', icon: IndianRupee },
    ],
  },
  {
    id: 'instagram-marketing',
    label: 'Instagram Marketing',
    icon: Instagram,
    defaultSection: 'instagram-marketing',
    items: [
      { id: 'instagram-marketing', label: 'Instagram Marketing', shortLabel: 'Instagram', icon: Instagram },
    ],
  },
  {
    id: 'reports',
    label: 'Reports',
    icon: BarChart3,
    defaultSection: 'reports',
    items: [
      { id: 'reports', label: 'Reports & Exports', shortLabel: 'Reports', icon: Download },
      { id: 'performance', label: 'Business Performance', shortLabel: 'Performance', icon: TrendingUp },
      { id: 'live-activity', label: 'Live Website Activity', shortLabel: 'Live Activity', icon: Activity },
      { id: 'analytics-website', label: 'Website Analytics', shortLabel: 'Website', icon: BarChart3 },
      { id: 'analytics-users', label: 'User Activity', shortLabel: 'User Activity', icon: Users },
      { id: 'analytics-search', label: 'Search Analytics', shortLabel: 'Searches', icon: Filter },
      { id: 'analytics-sources', label: 'Lead Sources', shortLabel: 'Sources', icon: TrendingUp },
      { id: 'analytics-conversion', label: 'Conversion Funnel', shortLabel: 'Funnel', icon: GitBranch },
      { id: 'analytics-areas', label: 'Pune Area Demand', shortLabel: 'Pune Areas', icon: MapPin },
      { id: 'analytics-campaigns', label: 'Campaigns & UTM', shortLabel: 'Campaigns', icon: Megaphone },
    ],
  },
  {
    id: 'settings',
    label: 'Settings',
    icon: Settings,
    defaultSection: 'settings',
    getBadgeCount: (b) => b.unreadNotifications,
    items: [
      { id: 'settings', label: 'CRM Settings', shortLabel: 'General', icon: Settings },
      { id: 'notifications', label: 'Notifications', shortLabel: 'Alerts', icon: Bell, badgeKey: 'unreadNotifications' },
      { id: 'integrations', label: 'Integrations', shortLabel: 'Integrations', icon: Plug },
      { id: 'automations', label: 'Automations', shortLabel: 'Automations', icon: Workflow },
      { id: 'users-roles', label: 'Roles & Access', shortLabel: 'Roles', icon: Shield },
      { id: 'audit-logs', label: 'Audit Logs', shortLabel: 'Audit Logs', icon: History },
    ],
  },
];

export function getWorkspaceForSection(section: CrmNavSection): CrmWorkspaceGroup {
  for (const ws of CRM_WORKSPACES) {
    if (ws.items.some((item) => item.id === section)) {
      return ws;
    }
  }
  return CRM_WORKSPACES[0];
}

export function getNavSectionTitle(section: CrmNavSection): string {
  for (const ws of CRM_WORKSPACES) {
    const found = ws.items.find((i) => i.id === section);
    if (found) return found.label;
  }
  return 'Dashboard';
}

interface CrmSidebarProps {
  activeSection: CrmNavSection;
  onSelectSection: (section: CrmNavSection) => void;
  badges: CrmNavBadges;
  collapsed: boolean;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  adminEmail: string;
  onOpenAiChat: () => void;
  onBackToWebsite: () => void;
  onLogout: () => void;
}

export const CrmSidebar: React.FC<CrmSidebarProps> = ({
  activeSection,
  onSelectSection,
  badges,
  collapsed,
  mobileOpen,
  onCloseMobile,
  adminEmail,
  onOpenAiChat,
  onBackToWebsite,
  onLogout,
}) => {
  const activeWorkspace = getWorkspaceForSection(activeSection);
  const [mobileExpandedId, setMobileExpandedId] = useState<string>(activeWorkspace.id);

  return (
    <>
      {/* Desktop Deep Purple Executive Sidebar — Clean 8 Items, Zero Scroll */}
      <aside
        aria-label="CRM Primary Navigation"
        className={`relative hidden lg:flex h-full shrink-0 flex-col overflow-hidden bg-gradient-to-b from-[#2A1158] via-[#2F1363] to-[#3B1778] text-white transition-all duration-200 ${
          collapsed ? 'w-[76px]' : 'w-[240px]'
        }`}
      >
        {/* Brand Header */}
        <div
          className={`flex h-20 shrink-0 items-center ${
            collapsed ? 'justify-center px-2' : 'px-5'
          }`}
        >
          <button
            type="button"
            onClick={() => onSelectSection('dashboard')}
            className="flex items-center gap-2.5 text-left"
            title="WithBroker CRM Dashboard"
          >
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white p-1.5 shadow-xs">
              <img
                src={WITHBROKER_LOGO_URL}
                alt="WithBroker"
                className="h-full w-full object-contain"
              />
            </span>
            {!collapsed && (
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="font-display text-[17px] font-bold tracking-tight text-white leading-none">
                    WithBroker
                  </span>
                  <span className="rounded-md bg-[#7C3AED] px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-white leading-none">
                    CRM
                  </span>
                </div>
                <p className="mt-1 text-[9px] font-medium tracking-[0.14em] text-white/60 whitespace-nowrap">
                  RENT · SEARCH · CONNECT
                </p>
              </div>
            )}
          </button>
        </div>

        {/* Core Navigation Items */}
        <nav className="relative z-10 flex-1 overflow-y-auto no-scrollbar px-3 py-1 space-y-1.5" aria-label="Primary CRM Sections">
          {CRM_WORKSPACES.map((ws) => {
            const Icon = ws.icon;
            const isActive = activeWorkspace.id === ws.id;
            const badgeVal = ws.getBadgeCount ? ws.getBadgeCount(badges) : 0;

            return (
              <button
                key={ws.id}
                type="button"
                title={collapsed ? ws.label : undefined}
                onClick={() => onSelectSection(isActive ? activeSection : ws.defaultSection)}
                className={`group relative flex h-11 w-full items-center gap-3 rounded-xl px-3.5 text-left text-[14px] transition-colors ${
                  isActive
                    ? 'bg-gradient-to-r from-[#7C3AED] to-[#9333EA] font-semibold text-white shadow-sm'
                    : 'font-medium text-white/80 hover:bg-white/10 hover:text-white'
                } ${collapsed ? 'justify-center px-0' : ''}`}
              >
                <Icon
                  className={`h-[18px] w-[18px] shrink-0 ${
                    isActive ? 'text-white' : 'text-white/70 group-hover:text-white'
                  }`}
                />
                {!collapsed && <span className="min-w-0 flex-1 truncate">{ws.label}</span>}
                {!collapsed && badgeVal > 0 && (
                  <span className="inline-flex h-5 min-w-[22px] items-center justify-center rounded-full bg-[#F43F5E] px-1.5 text-[11px] font-bold text-white tabular-nums">
                    {badgeVal > 99 ? '99+' : badgeVal}
                  </span>
                )}
                {collapsed && badgeVal > 0 && (
                  <span
                    aria-label={`${badgeVal} pending`}
                    className="absolute top-2 right-2 h-2 w-2 rounded-full bg-[#F43F5E]"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Subtle Architectural Skyline Footer Accent */}
        <div className="relative mt-auto shrink-0 pt-10 pb-5 text-center select-none">
          <svg
            aria-hidden="true"
            viewBox="0 0 240 88"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-24 w-full opacity-20"
            preserveAspectRatio="none"
          >
            <path
              d="M0 88V58h14V44h16v14h10V36h18v22h12V28h20v30h10V40h18v18h14V24h22v34h12V46h18v12h16V34h20v24h20v30H0Z"
              fill="#A78BFA"
            />
            <path
              d="M0 88C45 64 95 66 138 78C178 88 212 72 240 66V88H0Z"
              fill="#7C3AED"
              opacity="0.55"
            />
          </svg>
          {!collapsed ? (
            <p className="relative z-10 text-xs font-medium tracking-wide text-white/75">
              Pune Rental CRM
            </p>
          ) : (
            <button
              type="button"
              onClick={onLogout}
              title="Sign Out"
              aria-label="Sign Out"
              className="relative z-10 mx-auto inline-flex h-9 w-9 items-center justify-center rounded-lg text-white/75 hover:bg-white/10 hover:text-white"
            >
              <LogOut className="h-4 w-4" />
            </button>
          )}
        </div>
      </aside>

      {/* Mobile Clean Slide-Over Navigation Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[#1B0B3A]/55 backdrop-blur-xs"
            onClick={onCloseMobile}
          />
          <aside className="relative z-10 flex h-full w-80 max-w-[86vw] flex-col bg-gradient-to-b from-[#2A1158] to-[#3B1778] text-white shadow-2xl">
            <div className="flex h-16 shrink-0 items-center justify-between border-b border-white/10 px-4">
              <div className="flex items-center gap-2.5">
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-white p-1.5">
                  <img
                    src={WITHBROKER_LOGO_URL}
                    alt="WithBroker"
                    className="h-full w-full object-contain"
                  />
                </span>
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="font-display text-sm font-bold text-white">WithBroker</span>
                    <span className="rounded bg-[#7C3AED] px-1.5 py-0.5 text-[9px] font-bold text-white">
                      CRM
                    </span>
                  </div>
                  <p className="text-[11px] text-white/60 truncate max-w-[160px]">{adminEmail}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Close navigation menu"
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-white/80 hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-1" aria-label="Mobile CRM Navigation">
              {CRM_WORKSPACES.map((ws) => {
                const Icon = ws.icon;
                const isGroupActive = activeWorkspace.id === ws.id;
                const isExpanded = mobileExpandedId === ws.id;
                const badgeVal = ws.getBadgeCount ? ws.getBadgeCount(badges) : 0;
                const hasMultiple = ws.items.length > 1;

                return (
                  <div key={ws.id} className="rounded-xl overflow-hidden">
                    <button
                      type="button"
                      onClick={() => {
                        if (!hasMultiple) {
                          onSelectSection(ws.defaultSection);
                          onCloseMobile();
                        } else {
                          setMobileExpandedId(isExpanded ? '' : ws.id);
                        }
                      }}
                      className={`flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3.5 text-left text-sm font-medium transition-colors ${
                        isGroupActive
                          ? 'bg-gradient-to-r from-[#7C3AED] to-[#9333EA] text-white font-semibold'
                          : 'text-white/85 hover:bg-white/10 hover:text-white'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span className="flex-1 truncate">{ws.label}</span>
                      {badgeVal > 0 && (
                        <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[#F43F5E] px-1.5 text-[11px] font-bold text-white tabular-nums">
                          {badgeVal > 99 ? '99+' : badgeVal}
                        </span>
                      )}
                      {hasMultiple && (
                        <ChevronDown
                          className={`h-4 w-4 shrink-0 opacity-75 transition-transform ${
                            isExpanded ? 'rotate-180' : ''
                          }`}
                        />
                      )}
                    </button>

                    {hasMultiple && isExpanded && (
                      <div className="mt-1 ml-4 border-l border-white/15 pl-2.5 space-y-0.5 pb-1">
                        {ws.items.map((sub) => {
                          const subActive = activeSection === sub.id;
                          const subBadge = sub.badgeKey ? badges[sub.badgeKey] : 0;
                          return (
                            <button
                              key={sub.id}
                              type="button"
                              onClick={() => {
                                onSelectSection(sub.id);
                                onCloseMobile();
                              }}
                              className={`flex min-h-[40px] w-full items-center justify-between rounded-lg px-2.5 text-xs font-medium transition-colors ${
                                subActive
                                  ? 'bg-white/15 text-white font-semibold'
                                  : 'text-white/70 hover:bg-white/8 hover:text-white'
                              }`}
                            >
                              <span className="truncate">{sub.label}</span>
                              {subBadge > 0 && (
                                <span className="text-[11px] font-bold tabular-nums text-[#F9A8D4]">
                                  {subBadge > 99 ? '99+' : subBadge}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </nav>

            {/* Quick Channel & Account Footer */}
            <div className="shrink-0 border-t border-white/10 p-3 space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onSelectSection('channel-whatsapp');
                    onCloseMobile();
                  }}
                  className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-[#22C55E] px-3 text-xs font-semibold text-white"
                >
                  <MessageCircle className="h-4 w-4" />
                  <span>WhatsApp</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onSelectSection('channel-telegram');
                    onCloseMobile();
                  }}
                  className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-[#229ED9] px-3 text-xs font-semibold text-white"
                >
                  <Send className="h-4 w-4" />
                  <span>Telegram</span>
                </button>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onCloseMobile();
                    onOpenAiChat();
                  }}
                  className="flex-1 inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-[#7C3AED] px-3 text-xs font-semibold text-white"
                >
                  <Bot className="h-4 w-4" />
                  <span>AI Add Flat</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onCloseMobile();
                    onBackToWebsite();
                  }}
                  className="inline-flex h-10 items-center justify-center rounded-xl border border-white/15 px-3 text-xs font-semibold text-white/90 hover:bg-white/10"
                >
                  Site
                </button>
                <button
                  type="button"
                  onClick={onLogout}
                  aria-label="Sign Out"
                  className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/15 text-white/85 hover:bg-red-500/80"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </div>
            </div>
          </aside>
        </div>
      )}
    </>
  );
};

interface CrmSubNavBarProps {
  activeSection: CrmNavSection;
  onSelectSection: (section: CrmNavSection) => void;
  badges: CrmNavBadges;
}

/**
 * Contextual Horizontal Sub-Navigation Strip:
 * Hidden automatically on single-view workspaces (like Executive Dashboard) to keep the UI minimal,
 * and shown cleanly on multi-view workspaces so all 43 CRM screens remain 1-click reachable.
 */
export const CrmSubNavBar: React.FC<CrmSubNavBarProps> = ({
  activeSection,
  onSelectSection,
  badges,
}) => {
  const workspace = getWorkspaceForSection(activeSection);
  if (workspace.items.length <= 1) return null;

  return (
    <div className="shrink-0 border-b border-[#ECE8F6] bg-white px-4 sm:px-6">
      <div
        role="tablist"
        aria-label={`${workspace.label} views`}
        className="flex items-center gap-1 overflow-x-auto no-scrollbar -mb-px"
      >
        {workspace.items.map((item) => {
          const isActive = activeSection === item.id;
          const badgeVal = item.badgeKey ? badges[item.badgeKey] : 0;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => onSelectSection(item.id)}
              className={`inline-flex h-11 shrink-0 items-center gap-1.5 border-b-2 px-3 text-xs font-semibold whitespace-nowrap transition-colors ${
                isActive
                  ? 'border-[#7C3AED] text-[#6D28D9]'
                  : 'border-transparent text-[#645E78] hover:border-[#D4CBE8] hover:text-[#18122B]'
              }`}
            >
              <span>{item.shortLabel}</span>
              {badgeVal > 0 && (
                <span
                  className={`text-[11px] font-bold tabular-nums ${
                    isActive ? 'text-[#7C3AED]' : 'text-[#8B849E]'
                  }`}
                >
                  ({badgeVal > 99 ? '99+' : badgeVal})
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
};

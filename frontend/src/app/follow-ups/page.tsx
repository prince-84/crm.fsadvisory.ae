'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import Sidebar from '@/components/Sidebar';
import Navbar from '@/components/Navbar';
import ContactDrawer from '@/components/ContactDrawer';
import QualifyLeadModal from '@/components/QualifyLeadModal';
import { fetchApi } from '@/lib/api';
import { getCurrentUser } from '@/lib/permissions';
import { launch3cxCallDialog } from '@/lib/callDialer';
import Swal from 'sweetalert2';
import {
  PhoneCall,
  Clock,
  Calendar,
  AlertCircle,
  CheckCircle2,
  Search,
  RefreshCw,
  Sparkles,
  CalendarClock,
  Copy,
  Check,
  Eye,
  User,
  RotateCcw,
  Users
} from 'lucide-react';

const formatDateTime = (iso: string | null | undefined) => {
  if (!iso) return 'Not Scheduled';
  try {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return 'Not Scheduled';
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const min = String(d.getMinutes()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd} ${hh}:${min}`;
  } catch {
    return 'Not Scheduled';
  }
};

export default function FollowUpsPage() {
  const [mounted, setMounted] = useState(false);
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [followUps, setFollowUps] = useState<any[]>([]);
  const [counts, setCounts] = useState({
    all: 0,
    overdue: 0,
    today: 0,
    upcoming: 0,
    unscheduled: 0,
    callbacks: 0,
  });
  const [canFilterAdvisor, setCanFilterAdvisor] = useState(false);
  const [advisors, setAdvisors] = useState<any[]>([]);

  // Filters
  const [activeTab, setActiveTab] = useState<'all' | 'overdue' | 'today' | 'upcoming' | 'unscheduled' | 'callbacks'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedOutcome, setSelectedOutcome] = useState('all');
  const [selectedAdvisor, setSelectedAdvisor] = useState('all');
  const [copiedId, setCopiedId] = useState<number | null>(null);

  // Drawer & Qualify Modal
  const [selectedContact, setSelectedContact] = useState<any | null>(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [qualifyContact, setQualifyContact] = useState<any | null>(null);
  const [isQualifyOpen, setIsQualifyOpen] = useState(false);

  useEffect(() => {
    setMounted(true);
    setCurrentUser(getCurrentUser());
  }, []);

  const loadFollowUps = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (selectedAdvisor && selectedAdvisor !== 'all') {
        params.append('advisor', selectedAdvisor);
      }
      if (searchQuery.trim()) {
        params.append('search', searchQuery.trim());
      }
      const res = await fetchApi(`/follow-ups?${params.toString()}`);
      setFollowUps(res?.follow_ups || []);
      setCounts(res?.counts || { all: 0, overdue: 0, today: 0, upcoming: 0, unscheduled: 0, callbacks: 0 });
      setCanFilterAdvisor(!!res?.can_filter_advisor);
      setAdvisors(res?.advisors || []);
    } catch (err) {
      console.error('Failed to load follow-ups:', err);
    } finally {
      setLoading(false);
    }
  }, [selectedAdvisor, searchQuery]);

  useEffect(() => {
    if (mounted) {
      loadFollowUps();
    }
  }, [mounted, loadFollowUps]);

  const filteredItems = useMemo(() => {
    return followUps.filter((item) => {
      if (activeTab === 'overdue' && item.follow_up_status !== 'overdue') return false;
      if (activeTab === 'today' && item.follow_up_status !== 'today') return false;
      if (activeTab === 'upcoming' && item.follow_up_status !== 'upcoming') return false;
      if (activeTab === 'unscheduled' && item.follow_up_status !== 'unscheduled') return false;
      if (activeTab === 'callbacks' && !['Callback', 'Follow-up', 'Follow up'].includes(item.call_outcome)) return false;

      if (selectedOutcome !== 'all') {
        const o = (item.call_outcome || '').toLowerCase();
        if (selectedOutcome === 'callback' && !o.includes('callback')) return false;
        if (selectedOutcome === 'follow_up' && !o.includes('follow')) return false;
        if (selectedOutcome === 'interested' && !o.includes('interested')) return false;
        if (selectedOutcome === 'no_answer' && !o.includes('no answer')) return false;
      }

      return true;
    });
  }, [followUps, activeTab, selectedOutcome]);

  const handleCopyPhone = (id: number, phone: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!phone) return;
    navigator.clipboard.writeText(phone);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  const handleQuickCall = async (item: any, e: React.MouseEvent) => {
    e.stopPropagation();
    await launch3cxCallDialog({
      phone: item.phone || '',
      contactId: item.id,
      contactName: item.name || 'Client',
      opportunityId: null,
      currentUser: currentUser || getCurrentUser(),
      onSuccess: () => {
        loadFollowUps();
      },
    });
  };

  const handleReschedule = async (item: any, e: React.MouseEvent) => {
    e.stopPropagation();

    const defaultDate = new Date(Date.now() + 24 * 60 * 60 * 1000);
    defaultDate.setHours(11, 0, 0, 0);
    const pad = (n: number) => String(n).padStart(2, '0');
    const defaultLocal = `${defaultDate.getFullYear()}-${pad(defaultDate.getMonth() + 1)}-${pad(defaultDate.getDate())}T${pad(defaultDate.getHours())}:${pad(defaultDate.getMinutes())}`;

    const { value: formValues } = await Swal.fire({
      title: 'Reschedule Follow-Up',
      html: `
        <div class="text-left space-y-3 mt-2">
          <div class="text-xs text-slate-600 bg-slate-50 p-2.5 rounded border border-slate-200">
            <strong>Client:</strong> ${item.name} (${item.phone || 'No phone'})
          </div>
          <div>
            <label class="block text-[11px] font-bold text-slate-700 uppercase mb-1">Quick Preset</label>
            <div class="flex flex-wrap gap-1.5" id="preset-btns">
              <button type="button" data-days="1" class="preset-btn px-2.5 py-1 text-[11px] font-semibold bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 rounded cursor-pointer">Tomorrow 11 AM</button>
              <button type="button" data-days="2" class="preset-btn px-2.5 py-1 text-[11px] font-semibold bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 rounded cursor-pointer">+2 Days</button>
              <button type="button" data-days="3" class="preset-btn px-2.5 py-1 text-[11px] font-semibold bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 rounded cursor-pointer">+3 Days</button>
              <button type="button" data-days="7" class="preset-btn px-2.5 py-1 text-[11px] font-semibold bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 rounded cursor-pointer">+1 Week</button>
            </div>
          </div>
          <div>
            <label class="block text-[11px] font-bold text-slate-700 uppercase mb-1">Follow-Up Date & Time *</label>
            <input id="swal-due-at" type="datetime-local" value="${defaultLocal}" class="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg" />
          </div>
          <div>
            <label class="block text-[11px] font-bold text-slate-700 uppercase mb-1">Next Action / Reminder</label>
            <input id="swal-next-action" type="text" value="${(item.next_action || 'Callback Follow-up').replace(/"/g, '&quot;')}" class="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg" />
          </div>
          <div>
            <label class="block text-[11px] font-bold text-slate-700 uppercase mb-1">Notes (Optional)</label>
            <textarea id="swal-notes" rows="2" placeholder="e.g. Client asked to call back after salary / weekend..." class="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"></textarea>
          </div>
        </div>
      `,
      showCancelButton: true,
      confirmButtonText: 'Save Follow-Up',
      confirmButtonColor: '#C8A147',
      didOpen: () => {
        const btns = document.querySelectorAll('.preset-btn');
        const input = document.getElementById('swal-due-at') as HTMLInputElement;
        btns.forEach((btn) => {
          btn.addEventListener('click', () => {
            const days = Number(btn.getAttribute('data-days') || 1);
            const d = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
            d.setHours(11, 0, 0, 0);
            input.value = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T11:00`;
          });
        });
      },
      preConfirm: () => {
        const dueAt = (document.getElementById('swal-due-at') as HTMLInputElement)?.value;
        const nextAction = (document.getElementById('swal-next-action') as HTMLInputElement)?.value;
        const notes = (document.getElementById('swal-notes') as HTMLTextAreaElement)?.value;
        if (!dueAt) {
          Swal.showValidationMessage('Please select a follow-up date and time');
          return false;
        }
        return { dueAt, nextAction, notes };
      },
    });

    if (!formValues) return;

    try {
      await fetchApi(`/contacts/${item.id}/reschedule-followup`, {
        method: 'POST',
        body: JSON.stringify({
          next_action_due_at: formValues.dueAt,
          next_action: formValues.nextAction,
          notes: formValues.notes,
        }),
      });
      Swal.fire({
        icon: 'success',
        title: 'Follow-Up Scheduled',
        timer: 1800,
        showConfirmButton: false,
      });
      loadFollowUps();
    } catch (err: any) {
      Swal.fire('Error', err?.message || 'Failed to reschedule follow-up', 'error');
    }
  };

  if (!mounted) return null;

  const isTelesales = Boolean(
    currentUser && (
      (currentUser.role || '').toLowerCase().includes('tele') ||
      (currentUser.department || '').toLowerCase().includes('tele')
    )
  );

  return (
    <div className="min-h-screen bg-[#FAF8F5] text-[#081428] flex font-['Poppins',sans-serif]">
      <Sidebar />

      <div className="flex-1 ml-56 flex flex-col min-w-0">
        <Navbar />

        <main className="flex-1 p-6 space-y-5 max-w-[1600px] w-full mx-auto">
          {/* Page Header */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#081428] flex items-center justify-center shadow-sm border border-[#C8A147]/40">
                  <CalendarClock className="w-5 h-5 text-[#C8A147]" />
                </div>
                <div>
                  <h1 className="text-xl font-black text-[#081428] tracking-tight">
                    Follow-Ups & Callbacks
                  </h1>
                  <p className="text-xs text-[#6E6E6E]">
                    {isTelesales
                      ? 'Your scheduled callbacks and multi-day follow-up reminders before qualification'
                      : 'Monitor team-wide Tele Sales & Advisor callbacks, overdue reminders, and scheduled follow-ups'}
                  </p>
                </div>
              </div>
            </div>

            <button
              onClick={loadFollowUps}
              disabled={loading}
              className="px-3.5 py-2 bg-white hover:bg-slate-50 border border-[#E8E4DC] rounded-lg text-xs font-bold text-[#081428] flex items-center gap-1.5 shadow-2xs cursor-pointer transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-[#C8A147] ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>

          {/* 5 KPI Summary Cards */}
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            {[
              { id: 'all', label: 'Total Follow-Ups', value: counts.all, sub: 'Active reminders', icon: CalendarClock, bg: 'bg-slate-100 text-[#081428]' },
              { id: 'overdue', label: 'Overdue', value: counts.overdue, sub: 'Missed callback time', icon: AlertCircle, bg: 'bg-red-100 text-red-700' },
              { id: 'today', label: 'Due Today', value: counts.today, sub: 'Call today', icon: Clock, bg: 'bg-amber-100 text-amber-800' },
              { id: 'upcoming', label: 'Upcoming', value: counts.upcoming, sub: 'Scheduled future days', icon: Calendar, bg: 'bg-blue-100 text-blue-700' },
              { id: 'callbacks', label: 'Callbacks', value: counts.callbacks, sub: 'Callback / Follow-up status', icon: PhoneCall, bg: 'bg-emerald-100 text-emerald-700' },
            ].map((card) => {
              const Icon = card.icon;
              const isCardActive = activeTab === card.id;
              return (
                <button
                  key={card.id}
                  onClick={() => setActiveTab(card.id as any)}
                  className={`p-4 rounded-xl border text-left transition-all cursor-pointer shadow-2xs ${
                    isCardActive
                      ? 'bg-white border-[#C8A147] ring-1 ring-[#C8A147]'
                      : 'bg-white border-[#E8E4DC] hover:border-[#C8A147]/60'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#6E6E6E]">
                      {card.label}
                    </span>
                    <div className={`w-7 h-7 rounded-lg flex items-center justify-center ${card.bg}`}>
                      <Icon className="w-3.5 h-3.5" />
                    </div>
                  </div>
                  <div className="text-2xl font-black text-[#081428] mt-1">{card.value}</div>
                  <div className="text-[10px] text-[#6E6E6E] mt-0.5">{card.sub}</div>
                </button>
              );
            })}
          </div>

          {/* Filter & Tabs Bar */}
          <div className="bg-white border border-[#E8E4DC] rounded-xl p-4 space-y-3 shadow-2xs">
            <div className="flex flex-wrap items-center gap-3">
              {/* Search */}
              <div className="relative flex-1 min-w-[220px]">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search client name, phone, email, or note..."
                  className="w-full pl-9 pr-3 py-2 text-xs border border-[#E8E4DC] rounded-lg focus:outline-hidden focus:border-[#C8A147]"
                />
              </div>

              {/* Outcome Filter */}
              <select
                value={selectedOutcome}
                onChange={(e) => setSelectedOutcome(e.target.value)}
                className="px-3 py-2 text-xs font-semibold border border-[#E8E4DC] rounded-lg bg-white text-[#081428]"
              >
                <option value="all">All Call Outcomes</option>
                <option value="callback">Callback</option>
                <option value="follow_up">Follow-up</option>
                <option value="interested">Interested</option>
                <option value="no_answer">No Answer</option>
              </select>

              {/* Manager / Admin Advisor Filter */}
              {canFilterAdvisor && (
                <div className="flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-[#C8A147]" />
                  <select
                    value={selectedAdvisor}
                    onChange={(e) => setSelectedAdvisor(e.target.value)}
                    className="px-3 py-2 text-xs font-semibold border border-[#E8E4DC] rounded-lg bg-white text-[#081428]"
                  >
                    <option value="all">All Agents (Entire Team)</option>
                    {advisors.map((adv) => (
                      <option key={adv.id} value={adv.name}>
                        {adv.name} ({adv.role || 'Agent'})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {(searchQuery || selectedOutcome !== 'all' || selectedAdvisor !== 'all' || activeTab !== 'all') && (
                <button
                  onClick={() => {
                    setSearchQuery('');
                    setSelectedOutcome('all');
                    setSelectedAdvisor('all');
                    setActiveTab('all');
                  }}
                  className="px-3 py-2 text-xs font-bold text-[#6E6E6E] hover:text-[#081428] flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset</span>
                </button>
              )}
            </div>

            {/* Sub-Tabs */}
            <div className="flex items-center gap-2 border-t border-[#E8E4DC]/70 pt-3 overflow-x-auto">
              {[
                { id: 'all', label: 'All Follow-Ups', count: counts.all },
                { id: 'overdue', label: '🚨 Overdue', count: counts.overdue },
                { id: 'today', label: '⏰ Due Today', count: counts.today },
                { id: 'upcoming', label: '📅 Upcoming', count: counts.upcoming },
                { id: 'unscheduled', label: '🕒 Needs Date', count: counts.unscheduled },
              ].map((t) => {
                const active = activeTab === t.id;
                return (
                  <button
                    key={t.id}
                    onClick={() => setActiveTab(t.id as any)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-[#081428] text-[#C8A147] shadow-2xs'
                        : 'bg-slate-50 text-[#6E6E6E] hover:bg-slate-100 hover:text-[#081428]'
                    }`}
                  >
                    <span>{t.label}</span>
                    <span className={`px-1.5 py-0.2 rounded-full text-[10px] ${active ? 'bg-[#C8A147] text-[#081428]' : 'bg-white text-slate-600 border border-slate-200'}`}>
                      {t.count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Follow-Ups Table */}
          <div className="bg-white border border-[#E8E4DC] rounded-xl shadow-2xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#FAF8F5] border-b border-[#E8E4DC] text-[10px] font-black uppercase tracking-wider text-[#6E6E6E]">
                    <th className="p-3.5">Client Profile</th>
                    <th className="p-3.5">Phone</th>
                    <th className="p-3.5">Call Outcome</th>
                    <th className="p-3.5">Follow-Up Due</th>
                    <th className="p-3.5">Next Action & Notes</th>
                    <th className="p-3.5">Assigned Agent</th>
                    <th className="p-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8E4DC]/70 text-xs">
                  {loading ? (
                    <tr>
                      <td colSpan={7} className="p-10 text-center text-[#6E6E6E]">
                        <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-[#C8A147]" />
                        Loading scheduled follow-ups...
                      </td>
                    </tr>
                  ) : filteredItems.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="p-12 text-center text-[#6E6E6E]">
                        <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto mb-2 opacity-70" />
                        <div className="font-bold text-[#081428]">No pending follow-ups in this view</div>
                        <div className="text-[11px] mt-1">
                          When a client asks for a callback or follow-up after X days, log Call Outcome as <strong>Callback</strong> or <strong>Follow-up</strong> and it will appear here automatically.
                        </div>
                      </td>
                    </tr>
                  ) : (
                    filteredItems.map((item) => {
                      const isOverdue = item.follow_up_status === 'overdue';
                      const isToday = item.follow_up_status === 'today';
                      const isUpcoming = item.follow_up_status === 'upcoming';

                      return (
                        <tr
                          key={item.id}
                          onClick={() => {
                            setSelectedContact(item.contact);
                            setIsDrawerOpen(true);
                          }}
                          className="hover:bg-[#FAF8F5]/80 transition-colors cursor-pointer"
                        >
                          {/* Client Profile */}
                          <td className="p-3.5">
                            <div className="flex items-center gap-2.5">
                              <div className="w-8 h-8 rounded-full bg-[#081428] text-[#C8A147] flex items-center justify-center font-bold text-[11px] shrink-0">
                                {item.initials || (item.name || 'C').slice(0, 2).toUpperCase()}
                              </div>
                              <div className="min-w-0">
                                <div className="font-bold text-[#081428] truncate max-w-[180px]">
                                  {item.name}
                                </div>
                                <div className="text-[10px] text-[#6E6E6E] flex items-center gap-1.5">
                                  <span className="px-1.5 py-0.2 bg-slate-100 rounded font-semibold uppercase text-[9px]">
                                    {item.source || 'Lead'}
                                  </span>
                                  {item.qualification_status === 'rejected' && (
                                    <span className="px-1.5 py-0.2 bg-red-100 text-red-700 rounded font-bold uppercase text-[9px]">
                                      Returned by Manager
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                          </td>

                          {/* Phone */}
                          <td className="p-3.5 whitespace-nowrap">
                            <div className="flex items-center gap-1.5 font-mono text-[11px] text-[#081428]">
                              <span>{item.phone || '—'}</span>
                              {item.phone && (
                                <button
                                  onClick={(e) => handleCopyPhone(item.id, item.phone, e)}
                                  className="p-1 hover:bg-slate-200 rounded text-slate-400 hover:text-slate-700"
                                  title="Copy phone"
                                >
                                  {copiedId === item.id ? (
                                    <Check className="w-3 h-3 text-emerald-600" />
                                  ) : (
                                    <Copy className="w-3 h-3" />
                                  )}
                                </button>
                              )}
                            </div>
                          </td>

                          {/* Call Outcome */}
                          <td className="p-3.5 whitespace-nowrap">
                            {item.call_outcome ? (
                              <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase border ${
                                item.call_outcome === 'Callback'
                                  ? 'bg-amber-50 text-amber-800 border-amber-300'
                                  : item.call_outcome.includes('Follow')
                                  ? 'bg-blue-50 text-blue-800 border-blue-300'
                                  : item.call_outcome === 'Interested'
                                  ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                                  : 'bg-slate-100 text-slate-700 border-slate-300'
                              }`}>
                                {item.call_outcome}
                              </span>
                            ) : (
                              <span className="text-slate-400 text-[11px]">Scheduled</span>
                            )}
                          </td>

                          {/* Follow-Up Due */}
                          <td className="p-3.5 whitespace-nowrap">
                            <div className="flex flex-col gap-1">
                              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-extrabold uppercase w-fit ${
                                isOverdue
                                  ? 'bg-red-100 text-red-700 border border-red-300'
                                  : isToday
                                  ? 'bg-amber-100 text-amber-900 border border-amber-300'
                                  : isUpcoming
                                  ? 'bg-blue-50 text-blue-700 border border-blue-200'
                                  : 'bg-slate-100 text-slate-600 border border-slate-200'
                              }`}>
                                {isOverdue ? <AlertCircle className="w-3 h-3" /> : <Clock className="w-3 h-3" />}
                                <span>
                                  {isOverdue ? 'Overdue' : isToday ? 'Due Today' : isUpcoming ? 'Upcoming' : 'Needs Date'}
                                </span>
                              </span>
                              <span className="font-mono text-[11px] text-[#081428]">
                                {formatDateTime(item.next_action_due_at)}
                              </span>
                            </div>
                          </td>

                          {/* Next Action & Notes */}
                          <td className="p-3.5 max-w-[260px]">
                            <div className="font-semibold text-[#081428] truncate">
                              {item.next_action}
                            </div>
                            {item.latest_call_notes && (
                              <div className="text-[10px] text-[#6E6E6E] truncate mt-0.5" title={item.latest_call_notes}>
                                {item.latest_call_notes}
                              </div>
                            )}
                          </td>

                          {/* Assigned Agent */}
                          <td className="p-3.5 whitespace-nowrap">
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#081428]">
                              <User className="w-3 h-3 text-[#C8A147]" />
                              {item.assigned_to}
                            </span>
                          </td>

                          {/* Actions */}
                          <td className="p-3.5 whitespace-nowrap text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                onClick={(e) => handleQuickCall(item, e)}
                                className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[10px] font-bold flex items-center gap-1 cursor-pointer shadow-2xs"
                                title="Call client now & log outcome"
                              >
                                <PhoneCall className="w-3 h-3" />
                                <span>Call</span>
                              </button>

                              <button
                                onClick={(e) => handleReschedule(item, e)}
                                className="px-2.5 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 rounded-lg text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                                title="Reschedule follow-up date & time"
                              >
                                <CalendarClock className="w-3 h-3" />
                                <span>Reschedule</span>
                              </button>

                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setQualifyContact(item.contact);
                                  setIsQualifyOpen(true);
                                }}
                                className="px-2.5 py-1.5 bg-amber-50 hover:bg-[#C8A147] text-amber-900 hover:text-[#081428] border border-amber-300 rounded-lg text-[10px] font-black flex items-center gap-1 cursor-pointer transition-colors"
                                title="Qualify Lead & Handover to Sales Manager"
                              >
                                <Sparkles className="w-3 h-3" />
                                <span>Qualify</span>
                              </button>

                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedContact(item.contact);
                                  setIsDrawerOpen(true);
                                }}
                                className="p-1.5 hover:bg-slate-100 rounded-lg text-slate-500 hover:text-[#081428] cursor-pointer"
                                title="View full profile & history"
                              >
                                <Eye className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </main>
      </div>

      {/* Slide-over Contact Drawer */}
      <ContactDrawer
        contact={selectedContact}
        isOpen={isDrawerOpen}
        onClose={() => setIsDrawerOpen(false)}
        allowOpportunityCreation={!isTelesales}
        onQuickCall={async (ct) => {
          await launch3cxCallDialog({
            phone: ct.phone || '',
            contactId: ct.id,
            contactName: ct.name || 'Client',
            opportunityId: null,
            currentUser: currentUser || getCurrentUser(),
            onSuccess: () => loadFollowUps(),
          });
        }}
        onContactUpdated={() => loadFollowUps()}
        onQualify={(ct) => {
          setIsDrawerOpen(false);
          setQualifyContact(ct);
          setIsQualifyOpen(true);
        }}
      />

      {/* Qualify & Handover Modal */}
      <QualifyLeadModal
        isOpen={isQualifyOpen}
        onClose={() => {
          setIsQualifyOpen(false);
          setQualifyContact(null);
        }}
        contact={qualifyContact}
        onSuccess={() => {
          loadFollowUps();
        }}
      />
    </div>
  );
}

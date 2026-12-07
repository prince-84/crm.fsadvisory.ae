'use client';

import React, { useState, useEffect } from 'react';
import { 
  X, 
  Sparkles, 
  UserCheck, 
  Phone, 
  DollarSign, 
  MapPin, 
  Clock, 
  FileText, 
  CheckCircle2, 
  Loader2,
  AlertCircle,
  Building2,
  User,
  ArrowRight,
  RotateCcw,
  ShieldCheck,
  Briefcase
} from 'lucide-react';
import Swal from 'sweetalert2';
import { fetchApi } from '@/lib/api';

interface ConfirmHandoverModalProps {
  isOpen: boolean;
  onClose: () => void;
  contact: any | null;
  onSuccess?: (updatedContact: any, opportunity?: any) => void;
}

export default function ConfirmHandoverModal({
  isOpen,
  onClose,
  contact,
  onSuccess,
}: ConfirmHandoverModalProps) {
  const [submitting, setSubmitting] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [showRejectBox, setShowRejectBox] = useState(false);
  const [rejectionReason, setRejectionReason] = useState('');

  // Agents list for assignment
  const [agents, setAgents] = useState<any[]>([]);
  const [loadingAgents, setLoadingAgents] = useState(false);

  // Form states (Manager re-qualification)
  const [assignedAgent, setAssignedAgent] = useState('');
  const [stage, setStage] = useState('qualified');
  const [budgetMin, setBudgetMin] = useState<number | ''>('');
  const [budgetMax, setBudgetMax] = useState<number | ''>('');
  const [propertyType, setPropertyType] = useState('Apartment');
  const [locations, setLocations] = useState('');
  const [purpose, setPurpose] = useState('Investment');
  const [bedrooms, setBedrooms] = useState('');
  const [timeline, setTimeline] = useState('Within 3 months');
  const [paymentMethod, setPaymentMethod] = useState('Cash / Mortgage');
  const [notes, setNotes] = useState('');

  const pending = contact?.pending_qualification_data || {};

  useEffect(() => {
    if (!isOpen || !contact) return;

    setShowRejectBox(false);
    setRejectionReason('');

    // Pre-fill from pending_qualification_data if available, otherwise from contact/opp
    const p = contact.pending_qualification_data || {};
    setBudgetMin(p.budget_min !== undefined && p.budget_min !== null ? p.budget_min : '');
    setBudgetMax(p.budget_max !== undefined && p.budget_max !== null ? p.budget_max : '');
    setPropertyType(p.property_type || 'Apartment');
    setLocations(p.locations || '');
    setPurpose(p.purpose || 'Investment');
    setBedrooms(p.bedrooms || '');
    setTimeline(p.timeline || 'Within 3 months');
    setPaymentMethod(p.payment_method || 'Cash / Mortgage');
    setNotes(p.notes || '');
    setStage('qualified');

    // Pre-set assigned agent
    setAssignedAgent(contact.assigned_to || '');

    // Fetch active users for assignment
    setLoadingAgents(true);
    fetchApi('/users')
      .then((res) => {
        const list = Array.isArray(res) ? res : (res?.data || res?.users || []);
        const activeUsers = list.filter((u: any) => u.is_active !== false);
        setAgents(activeUsers);
        if (!contact.assigned_to && activeUsers.length > 0) {
          setAssignedAgent(activeUsers[0].name);
        }
      })
      .catch((err) => {
        console.error('Failed to load agents:', err);
      })
      .finally(() => {
        setLoadingAgents(false);
      });
  }, [isOpen, contact]);

  if (!isOpen || !contact) return null;

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);

    try {
      const payload = {
        assigned_agent_name: assignedAgent,
        stage,
        budget_min: budgetMin !== '' ? Number(budgetMin) : null,
        budget_max: budgetMax !== '' ? Number(budgetMax) : null,
        property_type: propertyType,
        locations,
        purpose,
        bedrooms,
        timeline,
        payment_method: paymentMethod,
        notes,
      };

      const res = await fetchApi(`/contacts/${contact.id}/confirm-handover`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      if (res?.success) {
        Swal.fire({
          icon: 'success',
          title: 'Handover Confirmed!',
          text: res.message || 'Deal has been created and assigned to advisor.',
          timer: 2500,
          timerProgressBar: true,
          confirmButtonColor: '#C8A147',
        });

        if (onSuccess) {
          onSuccess(res.contact, res.opportunity);
        }
        onClose();
      } else {
        throw new Error(res?.error || res?.message || 'Failed to confirm handover');
      }
    } catch (err: any) {
      console.error('Error confirming handover:', err);
      Swal.fire({
        icon: 'error',
        title: 'Confirmation Failed',
        text: err?.message || 'Something went wrong while confirming handover.',
        confirmButtonColor: '#C8A147',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleReject = async () => {
    if (!rejectionReason.trim()) {
      Swal.fire({
        icon: 'warning',
        title: 'Reason Required',
        text: 'Please provide a reason for returning the lead back to Tele Sales.',
        confirmButtonColor: '#C8A147',
      });
      return;
    }

    setRejecting(true);
    try {
      const res = await fetchApi(`/contacts/${contact.id}/reject-handover`, {
        method: 'POST',
        body: JSON.stringify({ rejection_reason: rejectionReason.trim() }),
      });

      if (res?.success) {
        Swal.fire({
          icon: 'info',
          title: 'Handover Returned',
          text: `Lead returned back to ${contact.qualified_by || 'Tele Sales'}.`,
          timer: 2500,
          timerProgressBar: true,
          confirmButtonColor: '#C8A147',
        });

        if (onSuccess) {
          onSuccess(res.contact);
        }
        onClose();
      } else {
        throw new Error(res?.error || res?.message || 'Failed to reject handover');
      }
    } catch (err: any) {
      console.error('Error returning handover:', err);
      Swal.fire({
        icon: 'error',
        title: 'Action Failed',
        text: err?.message || 'Something went wrong while returning handover.',
        confirmButtonColor: '#C8A147',
      });
    } finally {
      setRejecting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div 
        className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-3xl overflow-hidden flex flex-col max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="bg-[#081428] text-white px-6 py-4 flex items-center justify-between border-b border-amber-500/20">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-400/40 flex items-center justify-center text-amber-300 shadow-inner">
              <ShieldCheck className="w-5 h-5 text-[#C8A147]" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-white tracking-wide">
                  Manager Review & Confirmation
                </h2>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-amber-400/20 text-amber-300 border border-amber-400/30">
                  Tele Sales Handover
                </span>
              </div>
              <p className="text-xs text-slate-300">
                Verify Tele Sales qualification details, fine-tune requirements, and confirm deal creation
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-6 overflow-y-auto space-y-5 bg-[#FAF8F5]/50 flex-1">
          {/* Client Identity & Submitter Banner */}
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-[#081428] text-sm">{contact.name}</span>
                <span className="text-[10px] px-2 py-0.5 rounded font-bold uppercase bg-slate-100 text-slate-700">
                  {contact.source || 'Lead Pool'}
                </span>
              </div>
              <div className="flex items-center gap-4 text-xs text-slate-500 mt-1">
                {contact.phone && (
                  <span className="flex items-center gap-1">
                    <Phone className="w-3 h-3 text-[#C8A147]" />
                    {contact.phone}
                  </span>
                )}
                {contact.email && (
                  <span className="truncate max-w-[200px]">{contact.email}</span>
                )}
              </div>
            </div>

            <div className="text-right">
              <span className="text-[10px] text-slate-400 uppercase font-semibold block">Qualified By</span>
              <span className="inline-flex items-center gap-1 text-xs font-black text-amber-900 bg-amber-50 px-2.5 py-1 rounded-full border border-amber-200">
                <Sparkles className="w-3 h-3 text-[#C8A147]" />
                {contact.qualified_by || pending.tele_sales_agent_name || 'Tele Sales'}
              </span>
            </div>
          </div>

          {/* Tele Sales Submission Snapshot */}
          <div className="bg-gradient-to-br from-amber-50/70 to-orange-50/50 p-4 rounded-xl border border-amber-200/80 shadow-2xs space-y-3">
            <div className="flex items-center justify-between border-b border-amber-200/60 pb-2">
              <span className="text-[11px] font-black uppercase tracking-wider text-amber-950 flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5 text-[#C8A147]" />
                Tele Sales Agent Recorded Requirements
              </span>
              <span className="text-[10px] text-amber-800 font-medium">
                {pending.submitted_at ? new Date(pending.submitted_at).toLocaleString() : 'Recent submission'}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
              <div className="bg-white/80 p-2 rounded-lg border border-amber-200/40">
                <span className="text-[10px] text-slate-400 uppercase font-medium block">Lead Type</span>
                <span className="font-bold text-[#081428] uppercase text-[11px]">
                  {pending.sub_type || pending.lead_type || 'Buyer'}
                </span>
              </div>

              <div className="bg-white/80 p-2 rounded-lg border border-amber-200/40">
                <span className="text-[10px] text-slate-400 uppercase font-medium block">Purpose</span>
                <span className="font-bold text-[#081428]">{pending.purpose || 'Investment'}</span>
              </div>

              <div className="bg-white/80 p-2 rounded-lg border border-amber-200/40">
                <span className="text-[10px] text-slate-400 uppercase font-medium block">Reported Budget</span>
                <span className="font-bold text-[#081428]">
                  {pending.budget_raw ? `AED ${pending.budget_raw}` : (pending.budget_min ? `AED ${pending.budget_min.toLocaleString()}` : 'Not Specified')}
                </span>
              </div>

              <div className="bg-white/80 p-2 rounded-lg border border-amber-200/40">
                <span className="text-[10px] text-slate-400 uppercase font-medium block">Property Type</span>
                <span className="font-bold text-[#081428]">{pending.property_type || 'Villa / Apartment'}</span>
              </div>

              <div className="bg-white/80 p-2 rounded-lg border border-amber-200/40">
                <span className="text-[10px] text-slate-400 uppercase font-medium block">Locations</span>
                <span className="font-bold text-[#081428] truncate block" title={pending.locations}>
                  {pending.locations || 'Any Prime Dubai'}
                </span>
              </div>

              <div className="bg-white/80 p-2 rounded-lg border border-amber-200/40">
                <span className="text-[10px] text-slate-400 uppercase font-medium block">Timeline</span>
                <span className="font-bold text-[#081428]">{pending.timeline || 'Within 3 months'}</span>
              </div>
            </div>

            {pending.notes && (
              <div className="bg-white/90 p-2.5 rounded-lg border border-amber-200/40 text-xs">
                <span className="text-[10px] text-slate-400 uppercase font-semibold block mb-0.5">Tele Sales Call Notes:</span>
                <p className="text-slate-700 italic font-mono text-[11px] leading-relaxed">
                  "{pending.notes}"
                </p>
              </div>
            )}
          </div>

          {/* Rejection / Return Box (If toggled) */}
          {showRejectBox && (
            <div className="p-4 bg-red-50 border border-red-200 rounded-xl space-y-3 animate-in fade-in duration-150">
              <div className="flex items-center gap-2 text-red-800 font-bold text-xs">
                <AlertCircle className="w-4 h-4 text-red-600" />
                <span>Return Lead Back to Tele Sales Agent</span>
              </div>
              <p className="text-[11px] text-red-700">
                Specify why this lead is not qualified or needs re-contacting. The lead will be returned to the Tele Sales agent's queue.
              </p>
              <textarea
                value={rejectionReason}
                onChange={(e) => setRejectionReason(e.target.value)}
                placeholder="e.g. Budget below minimum project threshold, client requested callback tomorrow, wrong number..."
                rows={2}
                className="w-full text-xs p-2.5 border border-red-300 rounded-lg bg-white focus:ring-1 focus:ring-red-500 focus:outline-hidden"
              />
              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowRejectBox(false)}
                  className="px-3 py-1.5 text-xs text-slate-600 hover:text-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleReject}
                  disabled={rejecting}
                  className="px-4 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-lg text-xs font-bold transition-colors disabled:opacity-50 flex items-center gap-1.5 shadow-2xs"
                >
                  {rejecting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RotateCcw className="w-3.5 h-3.5" />}
                  <span>Confirm Return to Tele Sales</span>
                </button>
              </div>
            </div>
          )}

          {/* Manager Confirmation Form */}
          <form onSubmit={handleConfirm} className="bg-white p-5 rounded-xl border border-slate-200 shadow-2xs space-y-4">
            <div className="border-b border-slate-100 pb-2 flex items-center justify-between">
              <span className="text-xs font-black uppercase tracking-wider text-[#081428] flex items-center gap-1.5">
                <Briefcase className="w-3.5 h-3.5 text-[#C8A147]" />
                Manager Deal Re-Qualification & Advisor Assignment
              </span>
              <span className="text-[10px] text-slate-400">Step 2: Manager Approval</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              {/* Sales Advisor Assignment */}
              <div>
                <label className="block text-[11px] font-bold text-[#081428] uppercase mb-1">
                  Assign Sales Advisor / Agent *
                </label>
                <div className="relative">
                  <select
                    value={assignedAgent}
                    onChange={(e) => setAssignedAgent(e.target.value)}
                    required
                    className="w-full h-9 px-3 bg-white border border-slate-300 rounded-lg text-xs font-medium text-[#081428] focus:ring-1 focus:ring-[#C8A147] focus:border-[#C8A147]"
                  >
                    <option value="">Select Sales Advisor...</option>
                    {agents.map((ag) => (
                      <option key={ag.id} value={ag.name}>
                        {ag.name} ({ag.role || 'Sales'})
                      </option>
                    ))}
                  </select>
                </div>
                <span className="text-[10px] text-slate-400 mt-0.5 block">
                  You can keep yourself or assign to any member of your sales team
                </span>
              </div>

              {/* Initial Pipeline Stage */}
              <div>
                <label className="block text-[11px] font-bold text-[#081428] uppercase mb-1">
                  Deal Pipeline Stage *
                </label>
                <select
                  value={stage}
                  onChange={(e) => setStage(e.target.value)}
                  className="w-full h-9 px-3 bg-white border border-slate-300 rounded-lg text-xs font-medium text-[#081428] focus:ring-1 focus:ring-[#C8A147] focus:border-[#C8A147]"
                >
                  <option value="qualified">Qualified (Deal Created)</option>
                  <option value="contacted">Contacted / Discovery</option>
                  <option value="meeting_scheduled">Meeting Scheduled</option>
                  <option value="viewing">Viewing / Property Tour</option>
                  <option value="proposal_sent">Proposal Sent</option>
                </select>
              </div>

              {/* Confirmed Budget Min & Max */}
              <div>
                <label className="block text-[11px] font-bold text-[#081428] uppercase mb-1">
                  Budget Min (AED)
                </label>
                <input
                  type="number"
                  value={budgetMin}
                  onChange={(e) => setBudgetMin(e.target.value ? Number(e.target.value) : '')}
                  placeholder="e.g. 2000000"
                  className="w-full h-9 px-3 border border-slate-300 rounded-lg text-xs text-[#081428] focus:ring-1 focus:ring-[#C8A147]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[#081428] uppercase mb-1">
                  Budget Max (AED)
                </label>
                <input
                  type="number"
                  value={budgetMax}
                  onChange={(e) => setBudgetMax(e.target.value ? Number(e.target.value) : '')}
                  placeholder="e.g. 5000000"
                  className="w-full h-9 px-3 border border-slate-300 rounded-lg text-xs text-[#081428] focus:ring-1 focus:ring-[#C8A147]"
                />
              </div>

              {/* Property Type & Locations */}
              <div>
                <label className="block text-[11px] font-bold text-[#081428] uppercase mb-1">
                  Confirmed Property Type
                </label>
                <input
                  type="text"
                  value={propertyType}
                  onChange={(e) => setPropertyType(e.target.value)}
                  placeholder="e.g. Villa, Townhouse, Apartment"
                  className="w-full h-9 px-3 border border-slate-300 rounded-lg text-xs text-[#081428] focus:ring-1 focus:ring-[#C8A147]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[#081428] uppercase mb-1">
                  Target Locations / Communities
                </label>
                <input
                  type="text"
                  value={locations}
                  onChange={(e) => setLocations(e.target.value)}
                  placeholder="e.g. Dubai Hills, Downtown, Palm Jumeirah"
                  className="w-full h-9 px-3 border border-slate-300 rounded-lg text-xs text-[#081428] focus:ring-1 focus:ring-[#C8A147]"
                />
              </div>
            </div>

            {/* Manager Notes */}
            <div>
              <label className="block text-[11px] font-bold text-[#081428] uppercase mb-1">
                Manager Instructions / Deal Strategy
              </label>
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={2}
                placeholder="Add special instructions for the assigned advisor (e.g. prioritize off-plan Emaar inventory, schedule Zoom call this evening)..."
                className="w-full p-2.5 border border-slate-300 rounded-lg text-xs text-[#081428] focus:ring-1 focus:ring-[#C8A147]"
              />
            </div>

            {/* Action Bar */}
            <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-3">
              {!showRejectBox ? (
                <button
                  type="button"
                  onClick={() => setShowRejectBox(true)}
                  className="px-3.5 py-2 text-xs font-bold text-red-600 hover:text-red-700 hover:bg-red-50 border border-red-200 rounded-lg transition-colors flex items-center gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Return to Tele Sales</span>
                </button>
              ) : (
                <div />
              )}

              <div className="flex items-center gap-2 ml-auto">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={submitting}
                  className="px-4 py-2 border border-slate-300 hover:bg-slate-100 rounded-lg text-xs font-semibold text-slate-700 transition-colors"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 bg-gradient-to-r from-[#C8A147] to-[#B38D36] hover:from-[#B38D36] hover:to-[#9E7A2A] text-[#081428] rounded-lg text-xs font-black uppercase tracking-wider transition-all shadow-md hover:shadow-lg disabled:opacity-50 flex items-center gap-2 cursor-pointer"
                >
                  {submitting ? (
                    <Loader2 className="w-4 h-4 animate-spin text-[#081428]" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 text-[#081428]" />
                  )}
                  <span>Confirm & Create Opportunity</span>
                </button>
              </div>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}

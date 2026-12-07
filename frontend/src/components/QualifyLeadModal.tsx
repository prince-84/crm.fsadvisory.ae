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
  ShoppingCart,
  Home,
  Check,
  RotateCcw,
  Plus
} from 'lucide-react';
import Swal from 'sweetalert2';
import { fetchApi } from '@/lib/api';

interface SalesManager {
  id: number;
  name: string;
  email: string;
  role: string;
  department?: string;
}

interface QualifyLeadModalProps {
  isOpen: boolean;
  onClose: () => void;
  contact: any | null;
  onSuccess?: (updatedContact: any) => void;
}

const TOP_COMMUNITIES = [
  'The Oasis',
  'Dubai Hills',
  'Downtown Dubai',
  'Palm Jumeirah',
  'Dubai Marina',
  'Business Bay',
  'Jumeirah Village Circle (JVC)',
  'MBR City / Sobha Hartland',
  'Arabian Ranches',
  'Damac Hills',
  'Creek Harbour',
  'Bluewaters Island',
  'Jumeirah Golf Estates',
  'City Walk',
];

export default function QualifyLeadModal({
  isOpen,
  onClose,
  contact,
  onSuccess
}: QualifyLeadModalProps) {
  const [managers, setManagers] = useState<SalesManager[]>([]);
  const [loadingManagers, setLoadingManagers] = useState(false);
  const [selectedManager, setSelectedManager] = useState<string>('');
  const [assignNow, setAssignNow] = useState<boolean>(true);

  // Section 1: Lead Type
  const [leadType, setLeadType] = useState<'buyer_tenant' | 'seller_landlord'>('buyer_tenant');

  // Section 2: Sub-Type Segment
  const [subType, setSubType] = useState<'buyer' | 'tenant' | 'seller' | 'landlord'>('buyer');

  // Fields (Start completely empty unless pre-existing data is found)
  const [purpose, setPurpose] = useState<string>('');
  const [budget, setBudget] = useState<string>('');
  const [propertyType, setPropertyType] = useState<string>('');
  const [selectedLocations, setSelectedLocations] = useState<string[]>([]);
  const [bedrooms, setBedrooms] = useState<string>('');
  const [timeline, setTimeline] = useState<string>('');
  const [paymentMethod, setPaymentMethod] = useState<string>('');
  const [preference, setPreference] = useState<string>('');
  const [notes, setNotes] = useState<string>('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Fetch Sales Managers when modal opens
  useEffect(() => {
    if (!isOpen) return;

    setErrorMsg(null);
    setSubmitting(false);

    // Populate pre-existing specs from contact strictly if present; otherwise leave completely empty
    const s = contact?.inquiry_specs || {};
    setPurpose(s.purpose || s.client_intent ? String(s.purpose || s.client_intent) : '');
    
    if (s.budget) {
      setBudget(String(s.budget));
    } else if (s.budget_min && s.budget_max) {
      setBudget(`${s.budget_min} - ${s.budget_max}`);
    } else if (s.budget_min) {
      setBudget(String(s.budget_min));
    } else {
      setBudget('');
    }

    setPropertyType(s.property_type ? String(s.property_type) : '');
    
    if (s.community || s.project) {
      const locs = [s.community, s.project].filter(Boolean).map(String);
      setSelectedLocations(Array.from(new Set(locs)));
    } else {
      setSelectedLocations([]);
    }

    setBedrooms(s.bedrooms ? String(s.bedrooms) : '');
    setTimeline(s.timeline || s.purchase_timeline ? String(s.timeline || s.purchase_timeline) : '');
    setPaymentMethod(s.payment_method || s.cash_or_finance ? String(s.payment_method || s.cash_or_finance) : '');
    setPreference(s.preference || s.market ? String(s.preference || s.market) : '');
    setNotes(s.key_requirement || s.qualification_notes || s.notes ? String(s.key_requirement || s.qualification_notes || s.notes) : '');

    setLoadingManagers(true);
    fetchApi('/users/sales-managers')
      .then((res) => {
        const list = res?.managers || [];
        setManagers(list);
        if (list.length > 0) {
          const defaultMgr = list.find((m: SalesManager) => m.name.toLowerCase().includes('faraz')) || list[0];
          setSelectedManager(defaultMgr.name);
        }
      })
      .catch((err) => {
        console.error('Failed to load sales managers:', err);
      })
      .finally(() => {
        setLoadingManagers(false);
      });
  }, [isOpen, contact]);

  if (!isOpen || !contact) return null;

  const handleAddLocation = (loc: string) => {
    const trimmed = loc.trim();
    if (!trimmed) return;
    if (!selectedLocations.includes(trimmed)) {
      setSelectedLocations([...selectedLocations, trimmed]);
    }
  };

  const handleRemoveLocation = (locToRemove: string) => {
    setSelectedLocations(selectedLocations.filter((l) => l !== locToRemove));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (assignNow && !selectedManager) {
      setErrorMsg('Please select a Sales Manager from the dropdown.');
      return;
    }
    if (!budget.trim()) {
      setErrorMsg('Please specify target budget (AED).');
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);

    try {
      const res = await fetchApi(`/contacts/${contact.id}/qualify-handover`, {
        method: 'POST',
        body: JSON.stringify({
          sales_manager_name: assignNow ? selectedManager : '',
          assign_to_sales_now: assignNow,
          lead_type: leadType,
          sub_type: subType,
          purpose: purpose.trim(),
          budget: budget.trim(),
          property_type: propertyType.trim(),
          preferred_locations: selectedLocations,
          bedrooms: bedrooms.trim(),
          timeline: timeline.trim(),
          payment_method: paymentMethod.trim(),
          preference: preference.trim(),
          qualification_notes: notes.trim(),
          additional_requirements: notes.trim(),
        }),
      });

      if (res && res.success) {
        const Toast = Swal.mixin({
          toast: true,
          position: 'top-end',
          showConfirmButton: false,
          timer: 3000,
          timerProgressBar: true,
        });
        Toast.fire({
          icon: 'success',
          title: `Lead Qualified! ${assignNow ? `Handed over to ${selectedManager}` : 'Saved'}`,
        });

        // Broadcast CRM update events
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('crm:contact-updated', { detail: { contactId: contact.id } }));
          window.dispatchEvent(new CustomEvent('crm_call_logged'));
        }

        if (onSuccess) {
          onSuccess(res.contact || contact);
        }
        onClose();
      } else {
        throw new Error(res?.message || 'Failed to qualify and handover lead.');
      }
    } catch (err: any) {
      console.error('Qualify Handover Error:', err);
      setErrorMsg(err.message || 'An error occurred while qualifying this lead.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-xs z-50 flex items-center justify-center p-3 sm:p-5 font-['Poppins',sans-serif]">
      {/* Spacious Modal Dialog Box */}
      <div 
        className="bg-white rounded-2xl shadow-2xl border border-[#E8E4DC] max-w-3xl w-full overflow-hidden animate-in fade-in zoom-in-95 duration-150 flex flex-col max-h-[94vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Bar */}
        <div className="bg-[#081428] text-white px-6 py-3.5 border-b border-[#152744] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-[#C8A147]/20 border border-[#C8A147]/60 flex items-center justify-center text-[#C8A147]">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-bold text-sm sm:text-base text-white tracking-tight flex items-center gap-2">
                <span>Create Lead – Qualification</span>
                <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-[#C8A147] text-[#081428]">
                  Sales Handover
                </span>
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-[#152744] transition-colors cursor-pointer"
            title="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Form Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-5 overflow-y-auto flex-1 text-xs">
          
          {/* Client Mini Summary Bar */}
          <div className="bg-[#FAF8F5] border border-[#E8E4DC] rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 shadow-2xs">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-full bg-[#081428] text-[#C8A147] font-bold text-xs flex items-center justify-center shrink-0">
                {(contact.name || 'CL').substring(0, 2).toUpperCase()}
              </div>
              <div>
                <div className="font-bold text-[#081428] text-sm leading-tight">{contact.name || 'Client Contact'}</div>
                <div className="text-slate-500 font-mono text-[11px] flex items-center gap-1.5 mt-0.5">
                  <Phone className="w-3 h-3 text-[#C8A147]" />
                  <span>{contact.phone || 'No phone'}</span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded bg-blue-50 text-blue-800 border border-blue-200">
                {contact.source || 'Website (UAE-Offplan)'}
              </span>
              <span className="text-[11px] text-slate-500">
                Current: <strong className="text-[#081428]">{contact.assigned_to || 'Unassigned'}</strong>
              </span>
            </div>
          </div>

          {errorMsg && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* SECTION 1: 1. Lead Type (Client Requirement) */}
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-[#081428]">
              <span className="w-5 h-5 rounded-full bg-emerald-500 text-white flex items-center justify-center text-[10px] shrink-0 font-bold">
                ✓
              </span>
              <span>1. Lead Type (Client Requirement)</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-0.5">
              {/* Option A: Buyer / Tenant */}
              <div
                onClick={() => {
                  setLeadType('buyer_tenant');
                  if (subType === 'seller' || subType === 'landlord') setSubType('buyer');
                }}
                className={`p-3.5 rounded-xl border-2 transition-all cursor-pointer flex items-center justify-between ${
                  leadType === 'buyer_tenant'
                    ? 'border-emerald-500 bg-emerald-50/50 shadow-xs'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                    leadType === 'buyer_tenant' ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-500'
                  }`}>
                    <ShoppingCart className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="font-bold text-sm text-[#081428]">Buyer / Tenant</div>
                    <div className="text-[11px] text-slate-500">(Looking to purchase or rent)</div>
                  </div>
                </div>

                <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${
                  leadType === 'buyer_tenant' ? 'border-emerald-600 bg-white' : 'border-slate-300'
                }`}>
                  {leadType === 'buyer_tenant' && (
                    <div className="w-2.5 h-2.5 rounded-full bg-emerald-600" />
                  )}
                </div>
              </div>

              {/* Option B: Seller / Landlord */}
              <div
                onClick={() => {
                  setLeadType('seller_landlord');
                  if (subType === 'buyer' || subType === 'tenant') setSubType('seller');
                }}
                className={`p-3.5 rounded-xl border-2 transition-all cursor-pointer flex items-center justify-between ${
                  leadType === 'seller_landlord'
                    ? 'border-amber-500 bg-amber-50/50 shadow-xs'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                    leadType === 'seller_landlord' ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-500'
                  }`}>
                    <Home className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="font-bold text-sm text-[#081428]">Seller / Landlord</div>
                    <div className="text-[11px] text-slate-500">(Wants to sell or rent out a property)</div>
                  </div>
                </div>

                <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${
                  leadType === 'seller_landlord' ? 'border-amber-600 bg-white' : 'border-slate-300'
                }`}>
                  {leadType === 'seller_landlord' && (
                    <div className="w-2.5 h-2.5 rounded-full bg-amber-600" />
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* SECTION 2: 2. Qualification Details */}
          <div className="bg-[#FAF8F5]/80 border border-[#E8E4DC] rounded-2xl p-4 sm:p-5 space-y-4">
            
            {/* Header with Step and Toggle Pills */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[#E8E4DC] pb-3">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#081428]">
                <span className="w-5 h-5 rounded-full bg-blue-500 text-white flex items-center justify-center text-[10px] shrink-0 font-bold">
                  ⚡
                </span>
                <span>
                  2. Qualification Details – {leadType === 'buyer_tenant' ? 'Buyer / Tenant' : 'Seller / Landlord'}
                </span>
              </div>

              {/* Segmented Control Pills */}
              <div className="flex p-0.5 bg-slate-200/80 rounded-lg border border-slate-300 text-xs">
                {leadType === 'buyer_tenant' ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setSubType('buyer')}
                      className={`px-3 py-1 rounded-md font-bold transition-all cursor-pointer ${
                        subType === 'buyer'
                          ? 'bg-[#081428] text-white shadow-xs'
                          : 'text-slate-600 hover:text-[#081428]'
                      }`}
                    >
                      Buyer (Purchase)
                    </button>
                    <button
                      type="button"
                      onClick={() => setSubType('tenant')}
                      className={`px-3 py-1 rounded-md font-bold transition-all cursor-pointer ${
                        subType === 'tenant'
                          ? 'bg-[#081428] text-white shadow-xs'
                          : 'text-slate-600 hover:text-[#081428]'
                      }`}
                    >
                      Tenant (Rent)
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => setSubType('seller')}
                      className={`px-3 py-1 rounded-md font-bold transition-all cursor-pointer ${
                        subType === 'seller'
                          ? 'bg-[#081428] text-white shadow-xs'
                          : 'text-slate-600 hover:text-[#081428]'
                      }`}
                    >
                      Seller (Sell)
                    </button>
                    <button
                      type="button"
                      onClick={() => setSubType('landlord')}
                      className={`px-3 py-1 rounded-md font-bold transition-all cursor-pointer ${
                        subType === 'landlord'
                          ? 'bg-[#081428] text-white shadow-xs'
                          : 'text-slate-600 hover:text-[#081428]'
                      }`}
                    >
                      Landlord (Rent Out)
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* 2-Column Grid Fields */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              
              {/* Row 1, Col 1: Purpose */}
              <div>
                <label className="block text-[#081428] font-bold text-xs mb-1">
                  Purpose
                </label>
                <select
                  value={purpose}
                  onChange={(e) => setPurpose(e.target.value)}
                  className="w-full p-2.5 bg-white border border-[#E8E4DC] rounded-lg text-xs text-[#081428] font-medium focus:border-[#C8A147] focus:ring-1 focus:ring-[#C8A147] focus:outline-none cursor-pointer"
                >
                  <option value="">Select Purpose...</option>
                  <option value="Investment">Investment</option>
                  <option value="End-use">End-use (Primary Residence)</option>
                  <option value="Capital Appreciation">Capital Appreciation</option>
                  <option value="Rental Income">Rental Income / High Yield</option>
                  <option value="Holiday Home">Holiday Home / Vacation</option>
                  <option value="Relocation to Dubai">Relocation to Dubai</option>
                  <option value="Liquidate Asset">Liquidate / Exit</option>
                </select>
              </div>

              {/* Row 1, Col 2: Budget (AED) */}
              <div>
                <label className="block text-[#081428] font-bold text-xs mb-1 flex items-center justify-between">
                  <span>
                    Budget (AED)
                  </span>
                  {budget && (
                    <button
                      type="button"
                      onClick={() => setBudget('')}
                      className="text-[10px] text-slate-400 hover:text-[#C8A147] flex items-center gap-0.5 cursor-pointer"
                      title="Clear budget"
                    >
                      <RotateCcw className="w-2.5 h-2.5" />
                      <span>Clear</span>
                    </button>
                  )}
                </label>
                <div className="relative">
                  <input
                    type="text"
                    value={budget}
                    onChange={(e) => setBudget(e.target.value)}
                    placeholder="Enter Budget (e.g. 10,000,000 - 15,000,000)"
                    className="w-full p-2.5 bg-white border border-[#E8E4DC] rounded-lg text-xs text-[#081428] font-medium focus:border-[#C8A147] focus:ring-1 focus:ring-[#C8A147] focus:outline-none"
                  />
                </div>
              </div>

              {/* Row 2, Col 1: Property Type */}
              <div>
                <label className="block text-[#081428] font-bold text-xs mb-1">
                  Property Type
                </label>
                <select
                  value={propertyType}
                  onChange={(e) => setPropertyType(e.target.value)}
                  className="w-full p-2.5 bg-white border border-[#E8E4DC] rounded-lg text-xs text-[#081428] font-medium focus:border-[#C8A147] focus:ring-1 focus:ring-[#C8A147] focus:outline-none cursor-pointer"
                >
                  <option value="">Select Property Type...</option>
                  <option value="Villa">Villa</option>
                  <option value="Apartment">Apartment</option>
                  <option value="Townhouse">Townhouse</option>
                  <option value="Penthouse">Penthouse</option>
                  <option value="Duplex">Duplex</option>
                  <option value="Mansion">Mansion</option>
                  <option value="Plot">Plot / Residential Land</option>
                  <option value="Commercial">Commercial / Office</option>
                  <option value="Whole Building">Whole Building</option>
                </select>
              </div>

              {/* Row 2, Col 2: Preferred Location(s) (Interactive Tag Selector) */}
              <div>
                <label className="block text-[#081428] font-bold text-xs mb-1 flex items-center justify-between">
                  <span>Preferred Location(s)</span>
                  <span className="text-[10px] text-slate-400">Click tag to remove or select below</span>
                </label>

                {/* Tag Pills Display Container */}
                <div className="min-h-[42px] p-1.5 bg-white border border-[#E8E4DC] rounded-lg flex flex-wrap items-center gap-1.5">
                  {selectedLocations.length === 0 && (
                    <span className="text-[11px] text-slate-400 italic px-1 py-0.5">
                      No location selected yet
                    </span>
                  )}
                  {selectedLocations.map((loc) => (
                    <span
                      key={loc}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold bg-slate-100 text-slate-800 border border-slate-300 shadow-2xs"
                    >
                      <span>{loc}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveLocation(loc)}
                        className="p-0.5 rounded-full hover:bg-slate-300 text-slate-500 hover:text-slate-800 transition-colors cursor-pointer"
                        title="Remove location"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}

                  {/* Inline quick add dropdown / input */}
                  <div className="flex-1 min-w-[120px]">
                    <select
                      value=""
                      onChange={(e) => {
                        if (e.target.value) handleAddLocation(e.target.value);
                      }}
                      className="w-full text-xs text-slate-500 bg-transparent border-0 focus:ring-0 focus:outline-none cursor-pointer p-1"
                    >
                      <option value="">+ Add Location ⌄</option>
                      {TOP_COMMUNITIES.filter((c) => !selectedLocations.includes(c)).map((comm) => (
                        <option key={comm} value={comm}>
                          📍 {comm}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* Row 3, Col 1: Bedrooms */}
              <div>
                <label className="block text-[#081428] font-bold text-xs mb-1">
                  Bedrooms
                </label>
                <select
                  value={bedrooms}
                  onChange={(e) => setBedrooms(e.target.value)}
                  className="w-full p-2.5 bg-white border border-[#E8E4DC] rounded-lg text-xs text-[#081428] font-medium focus:border-[#C8A147] focus:ring-1 focus:ring-[#C8A147] focus:outline-none cursor-pointer"
                >
                  <option value="">Select Bedrooms...</option>
                  <option value="Studio">Studio</option>
                  <option value="1">1</option>
                  <option value="2">2</option>
                  <option value="3">3</option>
                  <option value="4 - 5">4 – 5</option>
                  <option value="6+">6+</option>
                </select>
              </div>

              {/* Row 3, Col 2: Timeline */}
              <div>
                <label className="block text-[#081428] font-bold text-xs mb-1">
                  Timeline
                </label>
                <select
                  value={timeline}
                  onChange={(e) => setTimeline(e.target.value)}
                  className="w-full p-2.5 bg-white border border-[#E8E4DC] rounded-lg text-xs text-[#081428] font-medium focus:border-[#C8A147] focus:ring-1 focus:ring-[#C8A147] focus:outline-none cursor-pointer"
                >
                  <option value="">Select Timeline...</option>
                  <option value="Immediate (Ready to buy)">Immediate (Ready to buy)</option>
                  <option value="Within 30 days">Within 30 days</option>
                  <option value="Within 3 months">Within 3 months</option>
                  <option value="3 - 6 months">3 – 6 months</option>
                  <option value="6+ months">6+ months (Future Prospectus)</option>
                </select>
              </div>

              {/* Row 4, Col 1: Payment Method */}
              <div>
                <label className="block text-[#081428] font-bold text-xs mb-1">
                  Payment Method
                </label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value)}
                  className="w-full p-2.5 bg-white border border-[#E8E4DC] rounded-lg text-xs text-[#081428] font-medium focus:border-[#C8A147] focus:ring-1 focus:ring-[#C8A147] focus:outline-none cursor-pointer"
                >
                  <option value="">Select Payment Method...</option>
                  <option value="Cash / Mortgage">Cash / Mortgage</option>
                  <option value="Cash Only">Cash Only</option>
                  <option value="Mortgage / Pre-approved">Mortgage (Pre-approved)</option>
                  <option value="Developer Payment Plan">Developer Payment Plan (Post-handover)</option>
                  <option value="Crypto">Crypto (USDT / BTC)</option>
                  <option value="1 - 2 Cheques">1 – 2 Cheques (Rental)</option>
                </select>
              </div>

              {/* Row 4, Col 2: Preference */}
              <div>
                <label className="block text-[#081428] font-bold text-xs mb-1">
                  Preference
                </label>
                <select
                  value={preference}
                  onChange={(e) => setPreference(e.target.value)}
                  className="w-full p-2.5 bg-white border border-[#E8E4DC] rounded-lg text-xs text-[#081428] font-medium focus:border-[#C8A147] focus:ring-1 focus:ring-[#C8A147] focus:outline-none cursor-pointer"
                >
                  <option value="">Select Preference...</option>
                  <option value="Ready & Off-plan">Ready & Off-plan</option>
                  <option value="Ready Only">Ready Only</option>
                  <option value="Off-plan Only">Off-plan Only</option>
                  <option value="Near Handover">Near Handover (Within 6 months)</option>
                </select>
              </div>

              {/* Row 5: Additional Requirements / Notes (Full 2 Columns) */}
              <div className="md:col-span-2">
                <label className="block text-[#081428] font-bold text-xs mb-1">
                  Additional Requirements / Notes
                </label>
                <textarea
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Enter additional requirements, discussion notes, or agreed next steps..."
                  className="w-full p-3 bg-white border border-[#E8E4DC] rounded-lg text-xs text-[#081428] focus:border-[#C8A147] focus:ring-1 focus:ring-[#C8A147] focus:outline-none resize-none leading-relaxed"
                />
              </div>

            </div>
          </div>

          {/* SECTION 3: Bottom Assignment & Submission */}
          <div className="pt-2 space-y-4">
            
            {/* Checkbox: Assign to Sales Now & Dropdown */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 bg-amber-50/50 border border-amber-200/80 rounded-xl">
              <label className="flex items-center gap-2.5 text-xs font-bold text-[#081428] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={assignNow}
                  onChange={(e) => setAssignNow(e.target.checked)}
                  className="w-4 h-4 rounded text-[#C8A147] focus:ring-[#C8A147] cursor-pointer"
                />
                <span className="flex items-center gap-1.5">
                  <UserCheck className="w-4 h-4 text-[#C8A147]" />
                  <span>Assign to Sales Now</span>
                </span>
              </label>

              {assignNow && (
                <div className="flex items-center gap-2 flex-1 sm:max-w-xs">
                  <span className="text-xs font-bold text-[#081428] whitespace-nowrap">
                    Sales Agent <span className="text-red-500">*</span>:
                  </span>
                  <select
                    value={selectedManager}
                    onChange={(e) => setSelectedManager(e.target.value)}
                    disabled={loadingManagers || submitting}
                    className="w-full p-2 bg-white border border-[#C8A147] rounded-lg text-xs text-[#081428] font-bold focus:ring-2 focus:ring-[#C8A147] focus:outline-none cursor-pointer"
                    required={assignNow}
                  >
                    {managers.length === 0 ? (
                      <option value="">No active Sales Managers</option>
                    ) : (
                      managers.map((m) => (
                        <option key={m.id} value={m.name}>
                          {m.name}
                        </option>
                      ))
                    )}
                  </select>
                </div>
              )}
            </div>

            {/* Main Action CTA Button (Create Qualified Lead) */}
            <div className="pt-1">
              <button
                type="submit"
                disabled={submitting || (assignNow && !selectedManager)}
                className="w-full py-3.5 px-6 rounded-xl font-heading font-extrabold text-sm text-[#081428] bg-gradient-to-r from-[#D4AF37] via-[#C8A147] to-[#B38D35] hover:opacity-95 shadow-md hover:shadow-lg transition-all cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" />
                    <span>Creating Qualified Lead & Handing Over...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4 text-[#081428]" />
                    <span>Create Qualified Lead</span>
                  </>
                )}
              </button>
            </div>

          </div>

        </form>
      </div>
    </div>
  );
}

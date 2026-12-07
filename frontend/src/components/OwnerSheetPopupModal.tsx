'use client';

import React, { useState, useEffect } from 'react';
import {
  X,
  ChevronLeft,
  ChevronRight,
  Phone,
  Mail,
  Plus,
  Zap,
  ChevronDown,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  Trophy,
  MessageSquare,
  Save,
  User,
  Sparkles
} from 'lucide-react';
import Swal from 'sweetalert2';
import { fetchApi } from '@/lib/api';
import { launch3cxCallDialog } from '@/lib/callDialer';
import { getCurrentUser } from '@/lib/permissions';
import QualifyLeadModal from '@/components/QualifyLeadModal';

interface OwnerSheetPopupModalProps {
  isOpen: boolean;
  onClose: () => void;
  records: any[];
  currentIndex: number;
  onNavigate: (newIndex: number) => void;
  onRecordUpdated: (updatedRecord: any) => void;
  agents?: any[];
}

const ACTIVITY_OUTCOMES = [
  { key: 'Answered', label: '📞 Answered', type: 'call', color: 'text-emerald-600' },
  { key: 'Unanswered', label: '📞 Unanswered', type: 'call', color: 'text-red-600' },
  { key: 'Callback', label: '📞 Callback', type: 'call', color: 'text-amber-600' },
  { key: 'Follow-up', label: '📅 Follow-up', type: 'call', color: 'text-blue-600' },
  { key: 'Interested', label: '⭐ Interested', type: 'call', color: 'text-emerald-700' },
  { key: 'Not Interested', label: '✖ Not Interested', type: 'call', color: 'text-slate-600' },
  { key: 'Wrong Number', label: '⚠ Wrong Number', type: 'call', color: 'text-red-700' },
  { key: 'DNC', label: '🚫 DNC (Do Not Call)', type: 'call', color: 'text-rose-700' },
  { key: '', label: '💬 Comment / Note Only', type: 'note', color: 'text-slate-700' },
];

export default function OwnerSheetPopupModal({
  isOpen,
  onClose,
  records,
  currentIndex,
  onNavigate,
  onRecordUpdated,
  agents = [],
}: OwnerSheetPopupModalProps) {
  const record = records[currentIndex] || null;
  const [activities, setActivities] = useState<any[]>([]);
  const [loadingActivities, setLoadingActivities] = useState(false);
  const [showAllComments, setShowAllComments] = useState(false);

  // Editable left-column fields
  const [ownerName, setOwnerName] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [email, setEmail] = useState('');
  const [area, setArea] = useState('');
  const [buildingName, setBuildingName] = useState('');
  const [propertyNumber, setPropertyNumber] = useState('');
  const [propertyType, setPropertyType] = useState('');
  const [bedrooms, setBedrooms] = useState('');
  const [assignedTo, setAssignedTo] = useState('');
  const [isDirty, setIsDirty] = useState(false);
  const [savingFields, setSavingFields] = useState(false);

  // Right-column activity logger
  const [commentText, setCommentText] = useState('');
  const [selectedOutcome, setSelectedOutcome] = useState('Answered');
  const [activityMenuOpen, setActivityMenuOpen] = useState(false);
  const [actionsMenuOpen, setActionsMenuOpen] = useState(false);
  const [savingActivity, setSavingActivity] = useState(false);
  const [convertingLead, setConvertingLead] = useState(false);
  const [qualifyContact, setQualifyContact] = useState<any | null>(null);
  const [isQualifyOpen, setIsQualifyOpen] = useState(false);

  const currentUser = getCurrentUser();
  const isTelesales = Boolean(
    currentUser && (
      (currentUser.role || '').toLowerCase().includes('tele') ||
      (currentUser.department || '').toLowerCase().includes('tele')
    )
  );

  useEffect(() => {
    if (!isOpen || !record) return;
    setOwnerName(record.owner_name || '');
    setMobileNumber(record.mobile_number || '');
    setPhoneNumber(record.phone_number || '');
    setEmail(record.email || '');
    setArea(record.area || '');
    setBuildingName(record.building_name || record.property_name || '');
    setPropertyNumber(record.property_number || '');
    setPropertyType(record.property_type || '');
    setBedrooms(record.bedrooms || '');
    setAssignedTo(record.assigned_to || '');
    setIsDirty(false);
    setCommentText('');
    setShowAllComments(false);
    setActivityMenuOpen(false);
    setActionsMenuOpen(false);

    // Fetch full activities for this owner record
    setLoadingActivities(true);
    fetchApi(`/owner-data/${record.id}/activities`)
      .then((res) => {
        if (res?.success && Array.isArray(res.activities)) {
          setActivities(res.activities);
        } else {
          setActivities(record.activities || []);
        }
      })
      .catch(() => {
        setActivities(record.activities || []);
      })
      .finally(() => setLoadingActivities(false));
  }, [isOpen, record?.id]);

  if (!isOpen || !record) return null;

  const handleSaveFields = async () => {
    setSavingFields(true);
    try {
      const res = await fetchApi(`/owner-data/${record.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          owner_name: ownerName,
          mobile_number: mobileNumber,
          phone_number: phoneNumber,
          email,
          area,
          building_name: buildingName,
          property_name: buildingName,
          property_number: propertyNumber,
          property_type: propertyType,
          bedrooms,
          assigned_to: assignedTo || null,
        }),
      });
      const updated = res?.data || res?.record || { ...record, owner_name: ownerName, mobile_number: mobileNumber, phone_number: phoneNumber, email, area, building_name: buildingName, property_number: propertyNumber, property_type: propertyType, bedrooms, assigned_to: assignedTo };
      setIsDirty(false);
      onRecordUpdated(updated);
      Swal.fire({ icon: 'success', title: 'Updated', timer: 1200, showConfirmButton: false });
    } catch (err: any) {
      Swal.fire('Error', err?.message || 'Failed to update owner record', 'error');
    } finally {
      setSavingFields(false);
    }
  };

  const handleSaveActivity = async () => {
    const selectedOpt = ACTIVITY_OUTCOMES.find((o) => o.key === selectedOutcome) || ACTIVITY_OUTCOMES[0];
    if (!commentText.trim() && !selectedOpt.key) {
      Swal.fire('Required', 'Please enter a comment or select an activity outcome.', 'warning');
      return;
    }

    setSavingActivity(true);
    try {
      const res = await fetchApi(`/owner-data/${record.id}/activity`, {
        method: 'POST',
        body: JSON.stringify({
          type: selectedOpt.type,
          call_outcome: selectedOpt.key || null,
          description: commentText.trim(),
        }),
      });
      if (res?.activity) {
        setActivities((prev) => [res.activity, ...prev]);
      }
      if (res?.record) {
        onRecordUpdated(res.record);
      }
      setCommentText('');
    } catch (err: any) {
      Swal.fire('Error', err?.message || 'Failed to save activity', 'error');
    } finally {
      setSavingActivity(false);
    }
  };

  const handleConvertToLead = async () => {
    setConvertingLead(true);
    try {
      const res = await fetchApi(`/owner-data/${record.id}/convert-to-lead`, {
        method: 'POST',
        body: JSON.stringify({ qualify_only: isTelesales }),
      });
      if (res?.success) {
        if (res.record) {
          onRecordUpdated(res.record);
          if (res.record.activities) setActivities(res.record.activities);
        }
        if (res.qualify_only && res.contact) {
          // Tele Sales: open QualifyLeadModal to assign to Sales Manager / Sales Agent (no Opportunity created)
          setQualifyContact(res.contact);
          setIsQualifyOpen(true);
          return;
        }
        Swal.fire({
          icon: 'success',
          title: 'Lead Created!',
          text: res.message || 'Owner converted to CRM Lead & Opportunity.',
          confirmButtonColor: '#10b981',
        });
      }
    } catch (err: any) {
      Swal.fire('Error', err?.message || 'Failed to convert owner to lead', 'error');
    } finally {
      setConvertingLead(false);
    }
  };

  const handleDial = async (phoneToCall: string) => {
    if (!phoneToCall) return;
    await launch3cxCallDialog({
      phone: phoneToCall,
      contactName: ownerName || 'Owner',
      opportunityId: null,
      currentUser: getCurrentUser(),
      onSuccess: () => {
        // Refresh activities after call
        fetchApi(`/owner-data/${record.id}/activities`).then((res) => {
          if (res?.activities) setActivities(res.activities);
        });
      },
    });
  };

  const displayedActivities = showAllComments ? activities : activities.slice(0, 4);
  const olderCount = Math.max(0, activities.length - 4);
  const selectedOutcomeObj = ACTIVITY_OUTCOMES.find((o) => o.key === selectedOutcome) || ACTIVITY_OUTCOMES[0];

  const createdDateStr = record.created_at
    ? new Date(record.created_at).toLocaleDateString('en-GB')
    : '';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-xs animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-5xl overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Bar (Image 2 Style: Status/Alert + < 1/200 > + Close) */}
        <div className="px-5 py-3 border-b border-slate-200 bg-white flex items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-xs">
            {record.status === 'converted' ? (
              <span className="inline-flex items-center gap-1.5 text-emerald-700 font-bold bg-emerald-50 px-2.5 py-1 rounded border border-emerald-200">
                <Trophy className="w-3.5 h-3.5 text-emerald-600" />
                <span>Converted to CRM Lead / Opportunity</span>
              </span>
            ) : record.call_outcome ? (
              <span className="inline-flex items-center gap-1.5 text-amber-800 font-semibold bg-amber-50 px-2.5 py-1 rounded border border-amber-200">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
                <span>Status: {record.call_outcome}</span>
              </span>
            ) : (
              <span className="text-slate-500 font-medium">
                Owner Data Sheet Record #{record.id}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {/* < 1 / 200 > Navigation */}
            <div className="inline-flex items-center border border-slate-200 rounded-md overflow-hidden bg-slate-50 text-xs">
              <button
                type="button"
                disabled={currentIndex <= 0}
                onClick={() => onNavigate(currentIndex - 1)}
                className="px-2 py-1 hover:bg-slate-200 disabled:opacity-35 cursor-pointer transition-colors"
                title="Previous row"
              >
                <ChevronLeft className="w-3.5 h-3.5 text-slate-600" />
              </button>
              <span className="px-2.5 py-1 font-semibold text-slate-700 bg-white border-x border-slate-200">
                {currentIndex + 1}/{records.length}
              </span>
              <button
                type="button"
                disabled={currentIndex >= records.length - 1}
                onClick={() => onNavigate(currentIndex + 1)}
                className="px-2 py-1 hover:bg-slate-200 disabled:opacity-35 cursor-pointer transition-colors"
                title="Next row"
              >
                <ChevronRight className="w-3.5 h-3.5 text-slate-600" />
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer transition-colors"
              title="Close popup"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* 2-Column Body (Image 2 Layout) */}
        <div className="flex-1 overflow-y-auto grid grid-cols-1 md:grid-cols-12 gap-0">
          {/* LEFT COLUMN: Light-blue Tinted Owner Details Card */}
          <div className="md:col-span-5 p-5 bg-[#FAFBFD] border-r border-slate-200">
            <div className="rounded-lg border border-blue-200/80 bg-[#EFF6FF]/60 overflow-hidden">
              {/* Highlighted Top Title Row */}
              <div className="px-3.5 py-2.5 bg-[#E0EEFF]/80 border-b border-blue-200/70 grid grid-cols-12 items-center gap-2">
                <span className="col-span-4 text-xs font-semibold text-slate-700">Owner&apos;s name</span>
                <input
                  type="text"
                  value={ownerName}
                  onChange={(e) => { setOwnerName(e.target.value); setIsDirty(true); }}
                  className="col-span-8 px-2.5 py-1.5 text-xs font-bold text-[#081428] bg-white border border-slate-200 rounded focus:outline-hidden focus:border-blue-400"
                />
              </div>

              {/* Form Fields */}
              <div className="p-3.5 space-y-2.5 text-xs">
                {/* Mobile with green Call icon */}
                <div className="grid grid-cols-12 items-center gap-2">
                  <span className="col-span-4 text-slate-600 font-medium">Mobile</span>
                  <div className="col-span-8 flex items-center bg-white border border-slate-200 rounded overflow-hidden">
                    <input
                      type="text"
                      value={mobileNumber}
                      onChange={(e) => { setMobileNumber(e.target.value); setIsDirty(true); }}
                      placeholder="No mobile"
                      className="flex-1 px-2.5 py-1.5 text-xs text-slate-800 focus:outline-hidden min-w-0"
                    />
                    {mobileNumber && (
                      <button
                        type="button"
                        onClick={() => handleDial(mobileNumber)}
                        className="px-2 py-1.5 bg-emerald-500 hover:bg-emerald-600 text-white cursor-pointer transition-colors shrink-0"
                        title="Call Mobile via 3CX"
                      >
                        <Phone className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Secondary Phone */}
                <div className="grid grid-cols-12 items-center gap-2">
                  <span className="col-span-4 text-slate-600 font-medium">Phone</span>
                  <div className="col-span-8 flex items-center bg-white border border-slate-200 rounded overflow-hidden">
                    <input
                      type="text"
                      value={phoneNumber}
                      onChange={(e) => { setPhoneNumber(e.target.value); setIsDirty(true); }}
                      placeholder="No phone"
                      className="flex-1 px-2.5 py-1.5 text-xs text-slate-800 focus:outline-hidden min-w-0"
                    />
                    {phoneNumber && (
                      <button
                        type="button"
                        onClick={() => handleDial(phoneNumber)}
                        className="px-2 py-1.5 bg-emerald-500 hover:bg-emerald-600 text-white cursor-pointer transition-colors shrink-0"
                        title="Call Phone via 3CX"
                      >
                        <Phone className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Email with Email icon */}
                <div className="grid grid-cols-12 items-center gap-2">
                  <span className="col-span-4 text-slate-600 font-medium">Email</span>
                  <div className="col-span-8 flex items-center bg-white border border-slate-200 rounded overflow-hidden">
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => { setEmail(e.target.value); setIsDirty(true); }}
                      placeholder="No email"
                      className="flex-1 px-2.5 py-1.5 text-xs text-slate-800 focus:outline-hidden min-w-0"
                    />
                    {email && (
                      <a
                        href={`mailto:${email}`}
                        className="px-2 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-600 border-l border-slate-200 shrink-0"
                        title="Send Email"
                      >
                        <Mail className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                </div>

                {/* Area / Community */}
                <div className="grid grid-cols-12 items-center gap-2">
                  <span className="col-span-4 text-slate-600 font-medium">Area</span>
                  <input
                    type="text"
                    value={area}
                    onChange={(e) => { setArea(e.target.value); setIsDirty(true); }}
                    className="col-span-8 px-2.5 py-1.5 text-xs text-slate-800 bg-white border border-slate-200 rounded focus:outline-hidden focus:border-blue-400"
                  />
                </div>

                {/* Building / Project */}
                <div className="grid grid-cols-12 items-center gap-2">
                  <span className="col-span-4 text-slate-600 font-medium">Building</span>
                  <input
                    type="text"
                    value={buildingName}
                    onChange={(e) => { setBuildingName(e.target.value); setIsDirty(true); }}
                    className="col-span-8 px-2.5 py-1.5 text-xs text-slate-800 bg-white border border-slate-200 rounded focus:outline-hidden focus:border-blue-400"
                  />
                </div>

                {/* Unit / Property Number */}
                <div className="grid grid-cols-12 items-center gap-2">
                  <span className="col-span-4 text-slate-600 font-medium">Unit No.</span>
                  <input
                    type="text"
                    value={propertyNumber}
                    onChange={(e) => { setPropertyNumber(e.target.value); setIsDirty(true); }}
                    className="col-span-8 px-2.5 py-1.5 text-xs text-slate-800 bg-white border border-slate-200 rounded focus:outline-hidden focus:border-blue-400"
                  />
                </div>

                {/* Property Type & Bedrooms */}
                <div className="grid grid-cols-12 items-center gap-2">
                  <span className="col-span-4 text-slate-600 font-medium">Type / Beds</span>
                  <div className="col-span-8 grid grid-cols-2 gap-1.5">
                    <input
                      type="text"
                      value={propertyType}
                      onChange={(e) => { setPropertyType(e.target.value); setIsDirty(true); }}
                      placeholder="Type"
                      className="px-2 py-1.5 text-xs text-slate-800 bg-white border border-slate-200 rounded focus:outline-hidden"
                    />
                    <input
                      type="text"
                      value={bedrooms}
                      onChange={(e) => { setBedrooms(e.target.value); setIsDirty(true); }}
                      placeholder="Beds"
                      className="px-2 py-1.5 text-xs text-slate-800 bg-white border border-slate-200 rounded focus:outline-hidden"
                    />
                  </div>
                </div>

                {/* Assigned Agent */}
                <div className="grid grid-cols-12 items-center gap-2">
                  <span className="col-span-4 text-slate-600 font-medium">Agent</span>
                  <select
                    value={assignedTo}
                    onChange={(e) => { setAssignedTo(e.target.value); setIsDirty(true); }}
                    className="col-span-8 px-2.5 py-1.5 text-xs text-slate-800 bg-white border border-slate-200 rounded focus:outline-hidden focus:border-blue-400"
                  >
                    <option value="">Unassigned</option>
                    {agents.map((ag) => (
                      <option key={ag.id} value={ag.name}>
                        {ag.name}
                      </option>
                    ))}
                    {assignedTo && !agents.some((a) => a.name === assignedTo) && (
                      <option value={assignedTo}>{assignedTo}</option>
                    )}
                  </select>
                </div>

                {/* created_at */}
                <div className="grid grid-cols-12 items-center gap-2">
                  <span className="col-span-4 text-slate-600 font-medium">created_at</span>
                  <input
                    type="text"
                    readOnly
                    value={createdDateStr}
                    className="col-span-8 px-2.5 py-1.5 text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded"
                  />
                </div>

                {isDirty && (
                  <div className="pt-2 flex justify-end">
                    <button
                      type="button"
                      onClick={handleSaveFields}
                      disabled={savingFields}
                      className="px-3 py-1.5 bg-[#081428] hover:bg-[#102546] text-[#C9A84C] text-xs font-bold rounded flex items-center gap-1.5 cursor-pointer"
                    >
                      {savingFields ? <Loader2 className="w-3 h-3 animate-spin" /> : <Save className="w-3 h-3" />}
                      <span>Save Changes</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* RIGHT COLUMN: + Lead, Call/Email/Actions, Activity Timeline & Comment Logger */}
          <div className="md:col-span-7 p-5 flex flex-col justify-between bg-white space-y-4">
            {/* Top Action Row */}
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={handleConvertToLead}
                disabled={convertingLead || record.status === 'converted'}
                className="px-4 py-2 bg-[#16A34A] hover:bg-[#15803D] disabled:opacity-60 text-white font-bold text-xs rounded-md flex items-center gap-1.5 shadow-xs cursor-pointer transition-colors"
              >
                {convertingLead ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : record.status === 'converted' ? (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                ) : isTelesales ? (
                  <Sparkles className="w-3.5 h-3.5" />
                ) : (
                  <Plus className="w-3.5 h-3.5" />
                )}
                <span>
                  {record.status === 'converted'
                    ? (record.call_outcome === 'Qualified' ? 'Qualified & Assigned' : 'Lead Created')
                    : isTelesales
                    ? '⭐ Qualify & Assign'
                    : '+ Lead'}
                </span>
              </button>

              <div className="flex items-center gap-2 relative">
                <button
                  type="button"
                  onClick={() => handleDial(mobileNumber || phoneNumber)}
                  disabled={!mobileNumber && !phoneNumber}
                  className="p-2 border border-slate-200 hover:bg-emerald-50 rounded-md text-emerald-600 disabled:opacity-40 cursor-pointer"
                  title="Call Owner via 3CX"
                >
                  <Phone className="w-4 h-4" />
                </button>

                {email && (
                  <a
                    href={`mailto:${email}`}
                    className="p-2 border border-slate-200 hover:bg-blue-50 rounded-md text-blue-600"
                    title="Email Owner"
                  >
                    <Mail className="w-4 h-4" />
                  </a>
                )}

                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setActionsMenuOpen((p) => !p)}
                    className="px-3 py-1.5 border border-slate-200 hover:bg-slate-50 rounded-md text-xs font-semibold text-blue-600 flex items-center gap-1 cursor-pointer"
                  >
                    <span>Actions</span>
                    <ChevronDown className="w-3.5 h-3.5" />
                  </button>
                  {actionsMenuOpen && (
                    <div className="absolute right-0 mt-1 w-44 bg-white border border-slate-200 rounded-lg shadow-lg z-20 py-1 text-xs">
                      {['Interested', 'Callback', 'Follow-up', 'Unanswered', 'Not Interested', 'Wrong Number', 'DNC'].map((statusOpt) => (
                        <button
                          key={statusOpt}
                          type="button"
                          onClick={async () => {
                            setActionsMenuOpen(false);
                            setSelectedOutcome(statusOpt);
                            const res = await fetchApi(`/owner-data/${record.id}/activity`, {
                              method: 'POST',
                              body: JSON.stringify({
                                type: 'call',
                                call_outcome: statusOpt,
                                description: `Quick status marked as: ${statusOpt}`,
                              }),
                            });
                            if (res?.activity) setActivities((prev) => [res.activity, ...prev]);
                            if (res?.record) onRecordUpdated(res.record);
                          }}
                          className="w-full text-left px-3 py-1.5 hover:bg-slate-50 text-slate-700 cursor-pointer"
                        >
                          Mark: {statusOpt}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Activity & Comments Timeline */}
            <div className="flex-1 space-y-3 min-h-[180px] max-h-[280px] overflow-y-auto pr-1">
              {olderCount > 0 && !showAllComments && (
                <button
                  type="button"
                  onClick={() => setShowAllComments(true)}
                  className="w-full py-1.5 bg-slate-100 hover:bg-slate-200 rounded text-xs font-semibold text-slate-700 flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  <span>See older comments</span>
                  <span className="px-1.5 py-0.2 bg-blue-600 text-white rounded-full text-[10px] font-bold">
                    {olderCount}
                  </span>
                </button>
              )}

              {loadingActivities ? (
                <div className="py-8 text-center text-xs text-slate-400">
                  <Loader2 className="w-4 h-4 animate-spin mx-auto mb-1" />
                  Loading activity history...
                </div>
              ) : displayedActivities.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-lg">
                  <MessageSquare className="w-5 h-5 mx-auto mb-1 opacity-50" />
                  No call logs or comments yet. Log your first call below!
                </div>
              ) : (
                <div className="space-y-3">
                  {displayedActivities.map((act) => {
                    const uName = act.user_name || 'Agent';
                    const initials = uName.split(' ').map((w: string) => w[0]).join('').slice(0, 2).toUpperCase();
                    const outcomeLower = (act.call_outcome || '').toLowerCase();
                    const isUnanswered = outcomeLower.includes('unanswered') || outcomeLower.includes('no answer') || outcomeLower.includes('dnc') || outcomeLower.includes('wrong');
                    const isPositive = outcomeLower.includes('answered') || outcomeLower.includes('interested') || outcomeLower.includes('converted');

                    return (
                      <div key={act.id} className="flex items-start gap-2.5 text-xs">
                        <div className="w-7 h-7 rounded-full bg-rose-100 text-rose-700 font-bold text-[10px] flex items-center justify-center shrink-0 mt-0.5">
                          {initials || 'AG'}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-bold text-[#081428]">{uName}</span>
                            {act.call_outcome && (
                              <span className={`inline-flex items-center gap-1 font-bold ${isUnanswered ? 'text-red-600' : isPositive ? 'text-emerald-600' : 'text-blue-600'}`}>
                                <Phone className="w-3 h-3" />
                                <span>{act.call_outcome}</span>
                              </span>
                            )}
                            <span className="text-[10px] text-slate-400">
                              {act.created_at ? new Date(act.created_at).toLocaleString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : ''}
                            </span>
                          </div>
                          {act.description && (
                            <p className="text-slate-700 mt-0.5 leading-relaxed">{act.description}</p>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Bottom Activity Logger Box (Image 2 Style) */}
            <div className="border-2 border-blue-200 rounded-lg p-2.5 bg-white focus-within:border-blue-400 transition-colors">
              <textarea
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                rows={2}
                placeholder="Log your activity or enter a comment here..."
                className="w-full text-xs text-slate-800 placeholder:text-slate-400 focus:outline-hidden resize-none"
              />
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 mt-1 relative">
                {/* Activity Type Dropdown */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setActivityMenuOpen((p) => !p)}
                    className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <Zap className="w-3 h-3 text-amber-500" />
                    <span>{selectedOutcomeObj.key ? selectedOutcomeObj.key : 'Note Only'}</span>
                    <ChevronDown className="w-3 h-3" />
                  </button>

                  {activityMenuOpen && (
                    <div className="absolute right-0 bottom-full mb-1 w-48 bg-white border border-slate-200 rounded-lg shadow-xl z-30 py-1 text-xs">
                      {ACTIVITY_OUTCOMES.map((opt) => (
                        <button
                          key={opt.label}
                          type="button"
                          onClick={() => {
                            setSelectedOutcome(opt.key);
                            setActivityMenuOpen(false);
                          }}
                          className={`w-full text-left px-3 py-1.5 hover:bg-slate-50 flex items-center justify-between cursor-pointer ${opt.color}`}
                        >
                          <span className="font-medium">{opt.label}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Green Save Button */}
                <button
                  type="button"
                  onClick={handleSaveActivity}
                  disabled={savingActivity}
                  className="px-3.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50 shadow-2xs"
                >
                  {savingActivity && <Loader2 className="w-3 h-3 animate-spin" />}
                  <span>Save</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Tele Sales Qualification & Sales Manager / Agent Handover Modal */}
      <QualifyLeadModal
        isOpen={isQualifyOpen}
        onClose={() => {
          setIsQualifyOpen(false);
          setQualifyContact(null);
        }}
        contact={qualifyContact}
        onSuccess={async (updatedContact) => {
          const mgrName = updatedContact?.assigned_to || 'Sales Manager / Agent';
          try {
            const actRes = await fetchApi(`/owner-data/${record.id}/activity`, {
              method: 'POST',
              body: JSON.stringify({
                type: 'qualification',
                call_outcome: 'Qualified',
                status: 'converted',
                description: `⭐ Qualified & Assigned to ${mgrName} (No Opportunity created).`,
              }),
            });
            if (actRes?.activity) {
              setActivities((prev) => [actRes.activity, ...prev]);
            }
            if (actRes?.record) {
              onRecordUpdated(actRes.record);
            }
          } catch (err) {
            console.error('Failed to log owner qualification activity:', err);
          }
        }}
      />
    </div>
  );
}

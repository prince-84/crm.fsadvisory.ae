'use client';

import { useState, useEffect } from 'react';
import {
  X, Mail, Lock, Eye, EyeOff, Server, CheckCircle2, AlertCircle,
  Send, Trash2, Loader2, ChevronDown, ChevronUp, ShieldCheck
} from 'lucide-react';
import { fetchApi } from '@/lib/api';
import Swal from 'sweetalert2';

interface MyEmailSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onUpdated?: (configured: boolean, smtpUsername?: string) => void;
}

export default function MyEmailSettingsModal({ isOpen, onClose, onUpdated }: MyEmailSettingsModalProps) {
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);

  const [emailConfigured, setEmailConfigured] = useState(false);
  const [hasPassword, setHasPassword] = useState(false);
  const [smtpUsername, setSmtpUsername] = useState('');
  const [smtpPassword, setSmtpPassword] = useState('');
  const [smtpFromName, setSmtpFromName] = useState('');
  const [smtpHost, setSmtpHost] = useState('');
  const [smtpPort, setSmtpPort] = useState('465');
  const [smtpScheme, setSmtpScheme] = useState('smtps');
  const [showPassword, setShowPassword] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);

  const [testRecipient, setTestRecipient] = useState('');
  const [feedback, setFeedback] = useState<{ success: boolean; message: string } | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setFeedback(null);
    setSmtpPassword('');
    loadSettings();
  }, [isOpen]);

  const loadSettings = async () => {
    setLoading(true);
    try {
      const res = await fetchApi('/my-email-settings');
      if (res?.success && res.settings) {
        setEmailConfigured(!!res.email_configured);
        setHasPassword(!!res.settings.has_password);
        setSmtpUsername(res.settings.smtp_username || '');
        setSmtpFromName(res.settings.smtp_from_name || '');
        setSmtpHost(res.settings.smtp_host || res.defaults?.mail_host || '');
        setSmtpPort(String(res.settings.smtp_port || res.defaults?.mail_port || 465));
        setSmtpScheme(res.settings.smtp_scheme ?? res.defaults?.mail_scheme ?? 'smtps');
        setTestRecipient(res.settings.smtp_username || '');
      }
    } catch (err: any) {
      setFeedback({ success: false, message: err?.message || 'Failed to load email settings.' });
    } finally {
      setLoading(false);
    }
  };

  const syncUserStorage = (configured: boolean, username?: string | null) => {
    for (const key of ['crm_user', 'user']) {
      try {
        const raw = localStorage.getItem(key);
        if (raw) {
          const parsed = JSON.parse(raw);
          parsed.email_configured = configured;
          if (username !== undefined) parsed.smtp_username = username;
          localStorage.setItem(key, JSON.stringify(parsed));
        }
      } catch { }
    }
    window.dispatchEvent(new Event('crm_user_updated'));
    window.dispatchEvent(new CustomEvent('user-email-settings-updated', {
      detail: { email_configured: configured, smtp_username: username || '' }
    }));
    onUpdated?.(configured, username || undefined);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!smtpUsername.trim()) {
      setFeedback({ success: false, message: 'Please enter your email address.' });
      return;
    }
    if (!hasPassword && !smtpPassword.trim()) {
      setFeedback({ success: false, message: 'Please enter your email password or app password.' });
      return;
    }

    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetchApi('/my-email-settings', {
        method: 'POST',
        body: JSON.stringify({
          smtp_username: smtpUsername.trim(),
          smtp_password: smtpPassword.trim() || undefined,
          smtp_from_name: smtpFromName.trim(),
          smtp_host: smtpHost.trim() || null,
          smtp_port: smtpPort ? Number(smtpPort) : null,
          smtp_scheme: smtpScheme || null,
        }),
      });
      if (res?.success) {
        setEmailConfigured(true);
        setHasPassword(true);
        setSmtpPassword('');
        setFeedback({ success: true, message: res.message || 'Credentials saved successfully!' });
        syncUserStorage(true, res.smtp_username || smtpUsername.trim());
      } else {
        setFeedback({ success: false, message: res?.message || 'Failed to save credentials.' });
      }
    } catch (err: any) {
      setFeedback({ success: false, message: err?.message || 'Failed to save credentials.' });
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    const target = testRecipient.trim() || smtpUsername.trim();
    if (!target) {
      setFeedback({ success: false, message: 'Enter a recipient email address to send a test email.' });
      return;
    }
    setTesting(true);
    setFeedback(null);
    try {
      const res = await fetchApi('/my-email-settings/test', {
        method: 'POST',
        body: JSON.stringify({ recipient_email: target }),
      });
      setFeedback({
        success: !!res?.success,
        message: res?.message || (res?.success ? 'Test email sent!' : 'Test email failed.'),
      });
    } catch (err: any) {
      setFeedback({ success: false, message: err?.message || 'SMTP test failed.' });
    } finally {
      setTesting(false);
    }
  };

  const handleDisconnect = async () => {
    const confirm = await Swal.fire({
      title: 'Disconnect Your Email?',
      text: 'Opportunity email sending will be disabled for your account until you reconnect.',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#e11d48',
      cancelButtonColor: '#64748b',
      confirmButtonText: 'Yes, Disconnect',
    });
    if (!confirm.isConfirmed) return;

    setDisconnecting(true);
    setFeedback(null);
    try {
      const res = await fetchApi('/my-email-settings', { method: 'DELETE' });
      if (res?.success) {
        setEmailConfigured(false);
        setHasPassword(false);
        setSmtpPassword('');
        setFeedback({ success: true, message: res.message });
        syncUserStorage(false, null);
      }
    } catch (err: any) {
      setFeedback({ success: false, message: err?.message || 'Failed to disconnect.' });
    } finally {
      setDisconnecting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
      <div className="bg-white rounded-xl shadow-2xl border border-[#E8E2D9] w-full max-w-lg overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="bg-[#081428] px-5 py-4 flex items-center justify-between border-b border-[#C9A84C]/30">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#C9A84C]/15 border border-[#C9A84C]/40 flex items-center justify-center">
              <Mail className="w-4 h-4 text-[#C9A84C]" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                My Personal Email Settings
                {emailConfigured ? (
                  <span className="px-2 py-0.5 rounded-full text-[9px] font-bold uppercase bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                    Connected
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-full text-[9px] font-bold uppercase bg-amber-500/20 text-amber-300 border border-amber-500/40">
                    Not Setup
                  </span>
                )}
              </h3>
              <p className="text-[11px] text-[#B0C0D8]">
                Required to send client emails from Opportunities using your own email address
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1 rounded-md transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 max-h-[80vh] overflow-y-auto space-y-4 text-xs">
          {loading ? (
            <div className="py-10 flex flex-col items-center justify-center text-slate-500 gap-2">
              <Loader2 className="w-6 h-6 animate-spin text-[#C9A84C]" />
              <span>Loading your email configuration...</span>
            </div>
          ) : (
            <form onSubmit={handleSave} className="space-y-4">
              {feedback && (
                <div
                  className={`p-3 rounded-lg border flex items-start gap-2 text-xs ${
                    feedback.success
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-rose-50 border-rose-200 text-rose-800'
                  }`}
                >
                  {feedback.success ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  )}
                  <span>{feedback.message}</span>
                </div>
              )}

              <div>
                <label className="block font-bold text-[#081428] mb-1">
                  Your Work Email Address <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <Mail className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    value={smtpUsername}
                    onChange={(e) => setSmtpUsername(e.target.value)}
                    placeholder="you@fsadvisory.ae"
                    className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-[#081428] text-slate-800"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-[#081428] mb-1">
                  Email Password / App Password {!hasPassword && <span className="text-rose-500">*</span>}
                </label>
                <div className="relative">
                  <Lock className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={smtpPassword}
                    onChange={(e) => setSmtpPassword(e.target.value)}
                    placeholder={hasPassword ? '•••••••••••• (leave blank to keep existing)' : 'Enter your email or app password'}
                    className="w-full pl-9 pr-9 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-[#081428] text-slate-800"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
                <p className="text-[10px] text-slate-500 mt-1 flex items-center gap-1">
                  <ShieldCheck className="w-3 h-3 text-emerald-600" />
                  Stored encrypted. For Gmail/Microsoft 365, use an App Password if 2FA is enabled.
                </p>
              </div>

              <div>
                <label className="block font-bold text-[#081428] mb-1">Sender Display Name</label>
                <input
                  type="text"
                  value={smtpFromName}
                  onChange={(e) => setSmtpFromName(e.target.value)}
                  placeholder="Your Name — FS Advisory Dubai"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-[#081428] text-slate-800"
                />
              </div>

              {/* Advanced SMTP Server Settings */}
              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowAdvanced(!showAdvanced)}
                  className="w-full px-3.5 py-2.5 bg-slate-50 hover:bg-slate-100 flex items-center justify-between text-xs font-bold text-slate-700 cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Server className="w-3.5 h-3.5 text-[#C9A84C]" />
                    SMTP Server Settings (Pre-filled from Company Default)
                  </span>
                  {showAdvanced ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </button>
                {showAdvanced && (
                  <div className="p-3.5 grid grid-cols-3 gap-2.5 bg-white border-t border-slate-200">
                    <div className="col-span-3 sm:col-span-1">
                      <label className="block text-[10px] font-bold text-slate-600 mb-1">SMTP Host</label>
                      <input
                        type="text"
                        value={smtpHost}
                        onChange={(e) => setSmtpHost(e.target.value)}
                        placeholder="crm.fsadvisory.ae"
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-600 mb-1">Port</label>
                      <input
                        type="number"
                        value={smtpPort}
                        onChange={(e) => setSmtpPort(e.target.value)}
                        placeholder="465"
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-600 mb-1">Encryption</label>
                      <select
                        value={smtpScheme}
                        onChange={(e) => setSmtpScheme(e.target.value)}
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-xs bg-white"
                      >
                        <option value="smtps">SMTPS (SSL 465)</option>
                        <option value="tls">TLS (587)</option>
                        <option value="ssl">SSL</option>
                        <option value="">None</option>
                      </select>
                    </div>
                  </div>
                )}
              </div>

              {/* Action Buttons */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200">
                {emailConfigured ? (
                  <button
                    type="button"
                    onClick={handleDisconnect}
                    disabled={disconnecting}
                    className="px-3 py-2 text-rose-600 hover:bg-rose-50 border border-rose-200 rounded-lg font-bold text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    {disconnecting ? 'Disconnecting...' : 'Disconnect'}
                  </button>
                ) : (
                  <div />
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-3.5 py-2 border border-slate-300 text-slate-700 hover:bg-slate-50 rounded-lg font-bold text-xs cursor-pointer"
                  >
                    Close
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-4 py-2 bg-[#081428] hover:bg-[#122444] text-[#C9A84C] rounded-lg font-bold text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    {saving ? 'Saving...' : 'Save Credentials'}
                  </button>
                </div>
              </div>
            </form>
          )}

          {/* Test Connection Box */}
          {!loading && emailConfigured && (
            <div className="p-3.5 bg-[#FAF8F5] border border-[#E8E2D9] rounded-lg space-y-2">
              <div className="font-bold text-[#081428] text-[11px]">Verify Connection (Send Test Email)</div>
              <div className="flex items-center gap-2">
                <input
                  type="email"
                  value={testRecipient}
                  onChange={(e) => setTestRecipient(e.target.value)}
                  placeholder="Recipient email for test..."
                  className="flex-1 px-3 py-1.5 border border-slate-300 rounded-lg text-xs bg-white"
                />
                <button
                  type="button"
                  onClick={handleTest}
                  disabled={testing}
                  className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg font-bold text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
                >
                  {testing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                  {testing ? 'Sending...' : 'Test Email'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

'use client';

import React, { useState, useEffect, useRef, useMemo } from 'react';
import { 
  MessageSquare, 
  MessageSquarePlus,
  QrCode, 
  Smartphone, 
  BatteryCharging, 
  Wifi, 
  WifiOff, 
  Search, 
  Send, 
  Paperclip, 
  Smile, 
  Check, 
  CheckCheck, 
  Phone, 
  ExternalLink, 
  Plus, 
  RefreshCw, 
  Briefcase, 
  User, 
  Users, 
  Calendar, 
  MoreVertical, 
  SlidersHorizontal, 
  Sparkles, 
  ChevronRight, 
  X,
  FileText,
  Clock,
  Building,
  ShieldCheck,
  Zap,
  Edit3,
  Mic,
  Trash2,
  Play,
  Pause,
  Volume2,
  AlertTriangle,
  Download,
  Image as ImageIcon,
  LogOut
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import Swal from 'sweetalert2';
import Link from 'next/link';
import Navbar from '@/components/Navbar';
import Sidebar from '@/components/Sidebar';
import { hasPermission } from '@/lib/permissions';
import AccessDenied from '@/components/AccessDenied';
import { fetchApi, API_BASE_URL } from '@/lib/api';

const GATEWAY_URL = (process.env.NEXT_PUBLIC_WHATSAPP_GATEWAY_URL || 'http://127.0.0.1:5003').replace(/\/+$/, '');

// Emoji dataset for WhatsApp Real Estate & Chat
const emojiCategories = {
  smileys: {
    label: '😃 Smileys',
    emojis: ['😀','😃','😄','😁','😆','😅','😂','🤣','🥲','🥹','😊','😇','🙂','🙃','😉','😌','😍','🥰','😘','😗','😙','😚','😋','😛','😝','😜','🤪','🤨','🧐','🤓','😎','🥸','🤩','🥳','😏','😒','😞','😔','😟','😕','🙁','😣','😖','😫','😩','🥺','😢','😭','😤','😠','😡','🤬','🤯','😳','🥵','🥶','😱','😨','😰','😥','😓','🤗','🤔','🫣','🤭','🫡','🤫','🤥','😶','😐','😑','😬','🫨','🤤','😪','😴','😷','🤒','🤕','🤢','🤮','🤧','😵','🤠','🥳']
  },
  gestures: {
    label: '👍 Gestures',
    emojis: ['👋','🤚','🖐️','✋','🖖','👌','🤌','🤏','✌️','🤞','🫰','🤟','🤘','🤙','👈','👉','👆','👇','☝️','🫵','👍','👎','✊','👊','🤛','🤜','👏','🙌','🫶','👐','🤲','🤝','🙏','✍️','💅','🤳','💪','🦾','👂','👃','👀','👁️','👅','👄','🫦','🧠','👤','👥','🫂']
  },
  realestate: {
    label: '🏢 Properties & Deals',
    emojis: ['🏢','🏠','🏡','🏘️','🏙️','🏗️','🏛️','🏬','🏨','🏦','🏪','🏫','🏩','💒','🏰','🏯','💰','💵','💸','💳','🪙','💹','📈','📉','📊','📑','📋','📁','📂','📄','📜','📝','📞','📱','📲','📧','✉️','📩','📨','💼','🗂️','📅','📆','🗓️','🏷️','🔑','🗝️','🔒','🔓','📍','🗺️','🧭','🚗','🏎️','🚙','✈️','🛫','🛬','🚢','🛥️','💎','💍','🏆','🥇','⭐','🌟','✨']
  },
  symbols: {
    label: '✨ Badges & Hearts',
    emojis: ['✅','❌','⭕','🛑','⛔','⚠️','🚨','⚡','💡','🔔','🔕','🎯','📌','📍','🚩','🏁','💯','🔥','💥','💢','💦','💤','💬','💭','📢','📣','🟢','🔴','🟡','🔵','🟣','🟠','⚪','⚫','🟩','🟥','🟨','🟦','🟪','🟧','⬜','⬛','❤️','🧡','💛','💚','💙','💜','🖤','🤍','🤎','💔','❣️','💕','💞','💓','💗','💖','💘','💝']
  }
};

// WhatsApp Push-to-Talk Voice Note Player Component
function WhatsAppAudioPlayer({ audioUrl, isFromMe, durationText }: { audioUrl?: string; isFromMe: boolean; durationText?: string }) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const togglePlay = () => {
    if (!audioRef.current) return;
    if (isPlaying) {
      audioRef.current.pause();
      setIsPlaying(false);
    } else {
      audioRef.current.play().then(() => setIsPlaying(true)).catch(() => {});
    }
  };

  const handleTimeUpdate = () => {
    if (audioRef.current) {
      setCurrentTime(audioRef.current.currentTime);
    }
  };

  const handleLoadedMetadata = () => {
    if (audioRef.current) {
      setDuration(audioRef.current.duration || 0);
    }
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const time = Number(e.target.value);
    if (audioRef.current) {
      audioRef.current.currentTime = time;
      setCurrentTime(time);
    }
  };

  const toggleSpeed = () => {
    const nextRate = playbackRate === 1 ? 1.5 : playbackRate === 1.5 ? 2 : 1;
    setPlaybackRate(nextRate);
    if (audioRef.current) {
      audioRef.current.playbackRate = nextRate;
    }
  };

  const formatSecs = (sec: number) => {
    if (isNaN(sec) || sec < 0) return '0:00';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  return (
    <div className="flex items-center gap-3 py-1.5 min-w-[240px] sm:min-w-[270px]">
      {audioUrl && (
        <audio
          ref={audioRef}
          src={audioUrl}
          onTimeUpdate={handleTimeUpdate}
          onLoadedMetadata={handleLoadedMetadata}
          onEnded={() => {
            setIsPlaying(false);
            setCurrentTime(0);
          }}
        />
      )}

      {/* Play/Pause Button */}
      <button
        type="button"
        onClick={togglePlay}
        className={`w-9 h-9 rounded-full flex items-center justify-center transition-transform hover:scale-105 shrink-0 shadow-xs cursor-pointer ${
          isFromMe ? 'bg-[#25D366] text-[#081428]' : 'bg-[#081428] text-[#25D366]'
        }`}
      >
        {isPlaying ? (
          <Pause className="w-4 h-4 fill-current" />
        ) : (
          <Play className="w-4 h-4 fill-current ml-0.5" />
        )}
      </button>

      {/* Scrubber & Duration */}
      <div className="flex-1 flex flex-col justify-center space-y-1">
        <input
          type="range"
          min={0}
          max={duration || 100}
          value={currentTime}
          onChange={handleSeek}
          className="w-full h-1.5 bg-slate-300 rounded-lg appearance-none cursor-pointer accent-[#25D366]"
        />
        <div className="flex items-center justify-between text-[10px] text-slate-500 font-mono">
          <span>{formatSecs(currentTime)}</span>
          <span>{duration > 0 ? formatSecs(duration) : (durationText?.replace('🎤 ', '') || 'Voice Note')}</span>
        </div>
      </div>

      {/* Speed & Mic Badge */}
      <div className="flex flex-col items-center gap-1 shrink-0">
        <button
          type="button"
          onClick={toggleSpeed}
          className="px-1.5 py-0.5 rounded bg-black/10 hover:bg-black/20 text-[10px] font-bold font-mono text-[#081428] transition-colors"
          title="Playback Speed"
        >
          {playbackRate}x
        </button>
        <span className="text-[11px]" title="WhatsApp Voice Note">🎙️</span>
      </div>
    </div>
  );
}

export default function WhatsAppPage() {
  const [canViewWhatsApp, setCanViewWhatsApp] = useState<boolean | null>(null);

  useEffect(() => {
    const checkPerms = () => {
      setCanViewWhatsApp(hasPermission('whatsapp.view'));
    };
    checkPerms();
    window.addEventListener('crm_user_updated', checkPerms);
    window.addEventListener('storage', checkPerms);
    return () => {
      window.removeEventListener('crm_user_updated', checkPerms);
      window.removeEventListener('storage', checkPerms);
    };
  }, []);
  // State
  const [channels, setChannels] = useState<any[]>([]);
  const [selectedChannelId, setSelectedChannelId] = useState<string>('');
  const selectedChannelIdRef = useRef<string>('');
  const hasInitializedChannel = useRef(false);

  useEffect(() => {
    selectedChannelIdRef.current = selectedChannelId;
  }, [selectedChannelId]);

  const connectedChannelsCount = useMemo(() => {
    return channels.filter((c) => c.status === 'connected').length;
  }, [channels]);
  const [chats, setChats] = useState<any[]>([]);
  const [selectedChat, setSelectedChat] = useState<any>(null);
  const [messages, setMessages] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [messageText, setMessageText] = useState('');
  const [sending, setSending] = useState(false);

  const [currentUser, setCurrentUser] = useState<any>(null);
  const [isSuperAdmin, setIsSuperAdmin] = useState<boolean>(false);

  useEffect(() => {
    const syncUser = () => {
      try {
        const raw = localStorage.getItem('crm_user');
        if (raw) setCurrentUser(JSON.parse(raw));
      } catch (_) {}
    };
    syncUser();
    window.addEventListener('crm_user_updated', syncUser);
    window.addEventListener('storage', syncUser);

    fetchApi('/auth/me').then((res) => {
      if (res?.user) {
        setCurrentUser(res.user);
        try {
          localStorage.setItem('crm_user', JSON.stringify(res.user));
        } catch (_) {}
      }
    }).catch(() => {});

    return () => {
      window.removeEventListener('crm_user_updated', syncUser);
      window.removeEventListener('storage', syncUser);
    };
  }, []);

  const isSuperAdminUser = useMemo(() => {
    if (isSuperAdmin) return true;
    const role = (currentUser?.role || '').toLowerCase();
    return ['super admin', 'agency owner', 'owner', 'ceo', 'admin'].includes(role)
      || Boolean(currentUser?.effective_permissions?.includes('*'));
  }, [isSuperAdmin, currentUser]);

  const activeChannel = useMemo(() => {
    if (!isSuperAdminUser && channels.length > 0) {
      const myChan = channels.find((c) => c.user_id === currentUser?.id || c.agent_name?.toLowerCase() === currentUser?.name?.toLowerCase());
      if (myChan) return myChan;
      return channels[0];
    }
    if (selectedChannelId === 'all') return null;
    return channels.find((c) => String(c.id) === String(selectedChannelId));
  }, [channels, selectedChannelId, isSuperAdminUser, currentUser]);

  // New Chat Modal State (WhatsApp Web Style)
  const [isNewChatModalOpen, setIsNewChatModalOpen] = useState(false);
  const [newChatPhone, setNewChatPhone] = useState('');
  const [newChatName, setNewChatName] = useState('');
  const [newChatMessage, setNewChatMessage] = useState('');
  const [isSubmittingNewChat, setIsSubmittingNewChat] = useState(false);

  // QR Pairing Modal State
  const [isQrModalOpen, setIsQrModalOpen] = useState(false);
  const [qrChannelId, setQrChannelId] = useState<number | null>(null);
  const [qrCodeData, setQrCodeData] = useState<string>('');
  const [qrImageData, setQrImageData] = useState<string>(''); // base64 PNG from gateway
  const [qrTimer, setQrTimer] = useState<number>(25);
  const [pairingLoading, setPairingLoading] = useState<boolean>(false);
  const [isRealQr, setIsRealQr] = useState<boolean>(false);
  const [qrGatewayStatus, setQrGatewayStatus] = useState<string>('disconnected');
  const [qrConnectedUser, setQrConnectedUser] = useState<any>(null);
  const [isUnlinking, setIsUnlinking] = useState<boolean>(false);
  const wasConnectedOnOpenRef = useRef<boolean>(false);

  // Template Replies & Emojis
  const [showTemplates, setShowTemplates] = useState(false);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [emojiCategory, setEmojiCategory] = useState<string>('smileys');
  const [emojiSearch, setEmojiSearch] = useState<string>('');

  // Gateway & Connection State
  const [gatewayStatus, setGatewayStatus] = useState<'connected' | 'disconnected' | 'qr_ready'>('disconnected');

  // Voice Note Recording State
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordingTimerRef = useRef<any>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // File Attachment State
  const [selectedFile, setSelectedFile] = useState<{
    file: File;
    previewUrl: string;
    base64: string;
    mediaType: 'image' | 'document' | 'audio';
    name: string;
    sizeFormatted: string;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [previewImageModal, setPreviewImageModal] = useState<string | null>(null);

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const sizeInKb = Math.round(file.size / 1024);
    const sizeFormatted = sizeInKb > 1024 ? `${(sizeInKb / 1024).toFixed(1)} MB` : `${sizeInKb} KB`;

    let mediaType: 'image' | 'document' | 'audio' = 'document';
    if (file.type.startsWith('image/')) mediaType = 'image';
    else if (file.type.startsWith('audio/')) mediaType = 'audio';

    const reader = new FileReader();
    reader.onload = () => {
      const base64 = reader.result as string;
      setSelectedFile({
        file,
        previewUrl: mediaType === 'image' ? base64 : '',
        base64,
        mediaType,
        name: file.name,
        sizeFormatted,
      });
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const removeSelectedFile = () => {
    setSelectedFile(null);
  };

  const quickTemplates = [
    { label: '🏢 Dubai Hills Floor Plan', text: 'Hello! I have attached the latest floor plans and master layout brochure for the 3BR Townhouse in Dubai Hills Estate.' },
    { label: '💰 80/20 Payment Plan', text: 'Here is the payment plan: 20% on booking, 60% during construction, and 20% on handover in Q4 2026 with 100% DLD fee waiver.' },
    { label: '📍 Site Viewing Location', text: 'We have reserved your VIP private viewing slot. Here is the Google Maps location pin for the show villa entrance: https://maps.google.com/?q=Dubai+Hills+Sales+Pavilion' },
    { label: '✍️ Form F SPA Contract', text: 'Please review the attached Form F sales contract agreement draft and reply with your passport copy confirmation.' },
  ];

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const selectedChatIdRef = useRef<number | null>(null);

  // Load Channels on mount
  // Initial Load: fetch channels first (which sets the default channel), then chats load cleanly without 'all' flicker
  useEffect(() => {
    loadChannels(false);
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const phone = params.get('phone');
      const name = params.get('name');
      if (phone) {
        setSearchQuery(phone.replace(/[^0-9]/g, ''));
      } else if (name) {
        setSearchQuery(name);
      }
    }
  }, []);

  // Reload chats immediately when account channel is changed
  useEffect(() => {
    if (!selectedChannelId) return;
    loadChats(false, selectedChannelId);
  }, [selectedChannelId, unreadOnly]);

  // Poll chats & active messages in background without resetting UI
  useEffect(() => {
    if (!selectedChannelId) return;
    const interval = setInterval(() => {
      loadChats(false, selectedChannelIdRef.current);
      // Poll gateway status securely (direct on localhost, or via Laravel proxy on Vercel HTTPS)
      fetchGateway('/api/status')
        .then((st) => {
          if (st?.status) {
            setGatewayStatus((prev) => {
              if (prev !== st.status) {
                loadChannels(false);
              }
              return st.status;
            });
          }
        })
        .catch(() => {
          setGatewayStatus('disconnected');
        });

      // Also fetch new messages for current active chat silently
      if (selectedChatIdRef.current) {
        fetchApi(`/whatsapp/chats/${selectedChatIdRef.current}/messages`)
          .then((data) => {
            if (data.messages && data.chat?.id === selectedChatIdRef.current) {
              setMessages(data.messages);
            }
          })
          .catch(() => {});
      }
    }, 2000);
    return () => clearInterval(interval);
  }, [selectedChannelId, unreadOnly]);

  // Scroll to bottom when messages update
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  // Dedicated Smooth 25s QR Countdown Timer (Zero Jitter, No Mid-way Resets)
  useEffect(() => {
    if (!isQrModalOpen) return;

    setQrTimer(25);

    const timer = setInterval(() => {
      setQrTimer((prev) => {
        if (prev <= 1) {
          // Exactly 25s elapsed! Refresh QR with fresh keys & restart countdown at 25s
          handleRefreshQr(true);
          return 25;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [isQrModalOpen]);

  // Poll gateway every 4 seconds while QR modal is open so rotated QR refs update immediately
  useEffect(() => {
    if (!isQrModalOpen) return;

    const targetChanId = qrChannelId || (selectedChannelId !== 'all' ? selectedChannelId : '');
    const pollInterval = setInterval(async () => {
      try {
        const q = targetChanId ? `?channel_id=${encodeURIComponent(String(targetChanId))}` : '';
        const st = await fetchApi(`/whatsapp/gateway/qr${q}`).catch(() => null);
        if (!st) return;

        if (st.status) setQrGatewayStatus(st.status);
        if (st.user) setQrConnectedUser(st.user);

        if (st.status === 'connected') {
          setQrImageData('');
          setQrCodeData('');
          setIsRealQr(false);
          return;
        }

        if (st.qr_image) {
          setQrImageData((prev) => (prev !== st.qr_image ? st.qr_image : prev));
          setIsRealQr(true);
          if (st.expires_in) setQrTimer(st.expires_in);
        }
        if (st.qr_code) {
          setQrCodeData((prev) => (prev !== st.qr_code ? st.qr_code : prev));
          setIsRealQr(true);
        }
      } catch (_) {}
    }, 4000);

    return () => clearInterval(pollInterval);
  }, [isQrModalOpen, qrChannelId, selectedChannelId]);

  // Unified Gateway Caller: Always routes securely through Laravel API proxy (attaches X-Gateway-Secret & session)
  const fetchGateway = async (path: string, options: any = {}) => {
    try {
      const cleanSub = path.replace(/^\/api/, '');
      const activeChan = qrChannelId || (selectedChannelId !== 'all' ? selectedChannelId : '');
      const sep = cleanSub.includes('?') ? '&' : '?';
      const withChan = activeChan && !cleanSub.includes('channel_id=')
        ? `${cleanSub}${sep}channel_id=${encodeURIComponent(String(activeChan))}`
        : cleanSub;
      return await fetchApi(`/whatsapp/gateway${withChan}`, options);
    } catch (_) {
      return null;
    }
  };

  const loadChannels = async (checkAutoQr = false) => {
    try {
      const data = await fetchApi('/whatsapp/channels');
      const chList = data.channels || [];
      setChannels(chList);

      if (data.current_user) {
        setCurrentUser(data.current_user);
      }

      const activeUser = data.current_user || currentUser;
      const isSuper = data.is_super_admin !== undefined
        ? Boolean(data.is_super_admin)
        : ['super admin', 'agency owner', 'owner', 'ceo', 'admin'].includes((activeUser?.role || '').toLowerCase());
      setIsSuperAdmin(isSuper);

      // On initial load: lock non-super-admins to their own channel, and default Super Admin to their own channel too
      // (Super Admin can still switch to any agent or 'All Accounts' via the top dropdown)
      if (!isSuper && chList.length > 0) {
        const myChan = data.current_user_channel
          || chList.find((c: any) => c.user_id === activeUser?.id || c.agent_name?.toLowerCase() === activeUser?.name?.toLowerCase())
          || chList[0];
        if (myChan?.id) {
          setSelectedChannelId(String(myChan.id));
        }
        hasInitializedChannel.current = true;
      } else if (isSuper && !hasInitializedChannel.current && chList.length > 0) {
        const myChan = data.current_user_channel
          || chList.find((c: any) => c.user_id === activeUser?.id || c.agent_name?.toLowerCase() === activeUser?.name?.toLowerCase());
        if (myChan?.id) {
          selectedChannelIdRef.current = String(myChan.id);
          setSelectedChannelId(String(myChan.id));
        } else {
          selectedChannelIdRef.current = 'all';
          setSelectedChannelId('all');
        }
        hasInitializedChannel.current = true;
      }

      try {
        const gwData = await fetchGateway('/api/status');
        if (gwData?.status) {
          setGatewayStatus(gwData.status);
          const gwClean = (gwData.user?.phone || '').replace(/[^0-9]/g, '');
          const gwLast7 = gwClean ? gwClean.slice(-7) : null;

          if (gwData.status === 'connected' && gwLast7) {
            setChannels((prev) => prev.map((c) => {
              const cClean = (c.phone_number || '').replace(/[^0-9]/g, '');
              const matchesPhone = cClean && (cClean.includes(gwLast7) || gwClean.includes(cClean.slice(-7)));
              if (matchesPhone) {
                return {
                  ...c,
                  status: 'connected',
                  phone_number: gwData.user?.phone || c.phone_number,
                };
              }
              return c;
            }));
          }
          if (checkAutoQr && gwData.status !== 'connected') {
            handleOpenQrModal();
          }
        } else {
          setGatewayStatus(data.total_connected > 0 ? 'connected' : 'disconnected');
        }
      } catch (_) {
        setGatewayStatus(data.total_connected > 0 ? 'connected' : 'disconnected');
      }
    } catch (e) {
      console.error('Failed to load channels', e);
    }
  };

  const formatPhoneOrId = (phoneStr?: string) => {
    if (!phoneStr) return '';
    if (phoneStr === 'Group Chat' || phoneStr.includes('@g.us')) {
      return 'Group Chat';
    }
    const clean = phoneStr.replace(/[^0-9]/g, '');
    if (phoneStr.includes('@lid') || clean.length >= 14) {
      return 'WhatsApp Contact';
    }
    if (phoneStr.includes('@broadcast')) {
      return 'Broadcast Group';
    }
    return phoneStr;
  };

  const getChatDisplayName = (c: any) => {
    if (!c) return 'WhatsApp Contact';

    // 0. If this is a WhatsApp group, display group title directly!
    const isGroup = c.is_group || c.remote_jid?.includes('@g.us') || c.phone === 'Group Chat';
    if (isGroup) {
      return c.contact_name || c.name || c.formattedTitle || 'WhatsApp Group';
    }

    // 1. If CRM matched contact name exists, it takes highest precedence
    if (c.contact?.name) return c.contact.name;

    // 2. Identify channel phone & advisor names to avoid self-attribution
    const chan = c.channel || activeChannel;
    const chanPhones: string[] = [
      chan?.phone_number,
      ...channels.map((ch: any) => ch.phone_number)
    ].filter(Boolean).map((p: string) => p.replace(/[^0-9]/g, ''));

    const chanNames: string[] = [
      chan?.agent_name,
      ...channels.map((ch: any) => ch.agent_name)
    ].filter(Boolean).map((n: string) => n.toLowerCase().trim());

    const contactNameClean = c.contact_name ? c.contact_name.replace(/[^0-9]/g, '') : '';
    const contactNameLower = c.contact_name ? c.contact_name.toLowerCase().trim() : '';

    const isSelfPhone = contactNameClean && contactNameClean.length >= 7 &&
      chanPhones.some((cp) => cp && (contactNameClean.includes(cp.slice(-7)) || cp.includes(contactNameClean.slice(-7))));

    const isSelfName = contactNameLower &&
      (chanNames.includes(contactNameLower) || contactNameLower === 'you' || contactNameLower.includes('@lid'));

    const isFakeLid = contactNameClean && contactNameClean.length >= 14;

    // If contact_name is missing, reflects advisor self, or is a fake LID number:
    if (!c.contact_name || isSelfPhone || isSelfName || isFakeLid) {
      const formatted = formatPhoneOrId(c.phone);
      return formatted || 'WhatsApp Contact';
    }

    return c.contact_name;
  };

  const getMediaUrl = (url?: string | null, msgId?: number): string => {
    if (!url && msgId) {
      return `${API_BASE_URL}/whatsapp/messages/${msgId}/media`;
    }
    if (!url) return '';
    if (url.startsWith('data:') || url.startsWith('blob:')) return url;

    if (url.startsWith('/whatsapp/messages/')) {
      return `${API_BASE_URL}${url}`;
    }

    // If url contains whatsapp_media or /storage/, route through the CORS-enabled API streaming endpoint to bypass webserver 403 Forbidden
    if (url.includes('whatsapp_media') || url.includes('/storage/')) {
      const cleanUrl = url.split('?')[0];
      const parts = cleanUrl.split('/');
      const filename = parts[parts.length - 1];
      if (filename) {
        return `${API_BASE_URL}/whatsapp/media/${encodeURIComponent(filename)}`;
      }
    }

    if (url.startsWith('/whatsapp/media/')) {
      const filename = url.replace('/whatsapp/media/', '').split('?')[0];
      if (filename) {
        return `${API_BASE_URL}/whatsapp/media/${encodeURIComponent(filename)}`;
      }
    }

    if (url.startsWith('http://') || url.startsWith('https://')) {
      if (url.includes('/storage/whatsapp_media/')) {
        const parts = url.split('/storage/whatsapp_media/');
        const filename = parts[parts.length - 1].split('?')[0];
        if (filename) {
          return `${API_BASE_URL}/whatsapp/media/${encodeURIComponent(filename)}`;
        }
      }
      return url;
    }

    if (url.startsWith('/')) {
      return `${API_BASE_URL}${url}`;
    }

    return `${API_BASE_URL}/${url}`;
  };

  const handleDownloadMedia = (e: React.MouseEvent, url?: string | null, filename?: string, msgId?: number) => {
    e.stopPropagation();
    e.preventDefault();

    let downloadUrl = '';
    const cleanFilename = filename || (url ? url.split('/').pop()?.split('?')[0] : 'document') || 'download';

    if (url) {
      const resolved = getMediaUrl(url, msgId);
      if (resolved) {
        downloadUrl = resolved.includes('?') ? `${resolved}&download=1` : `${resolved}?download=1`;
      }
    }

    if (!downloadUrl && msgId) {
      downloadUrl = `${API_BASE_URL}/whatsapp/messages/${msgId}/media?download=1`;
    }

    if (!downloadUrl) {
      Swal.fire({
        toast: true,
        position: 'top-end',
        icon: 'warning',
        title: 'Document file not cached',
        text: 'This file might have been received before media mirroring was enabled.',
        timer: 4000,
        showConfirmButton: false,
      });
      return;
    }

    const a = document.createElement('a');
    a.href = downloadUrl;
    a.download = cleanFilename;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const loadChats = async (showSpinner = false, channelIdOverride?: string) => {
    const activeChId = channelIdOverride !== undefined ? channelIdOverride : selectedChannelIdRef.current;
    if (!activeChId) return;
    if (showSpinner) setLoading(true);
    try {
      let endpoint = `/whatsapp/chats?channel_id=${activeChId}`;
      if (unreadOnly) endpoint += '&unread_only=true';

      const data = await fetchApi(endpoint);
      // Discard stale response if user switched channels while request was in flight
      if (String(selectedChannelIdRef.current) !== String(activeChId)) return;

      const chatList = data.chats || [];
      setChats(chatList);

      if (chatList.length === 0) {
        setSelectedChat(null);
        setMessages([]);
        selectedChatIdRef.current = null;
      } else if (!selectedChatIdRef.current) {
        let selected = false;
        if (typeof window !== 'undefined') {
          const params = new URLSearchParams(window.location.search);
          const rawPhone = params.get('phone');
          const rawName = params.get('name');
          const searchPhone = rawPhone?.replace(/[^0-9]/g, '');
          const searchName = rawName?.toLowerCase();
          if (searchPhone || searchName) {
            const matched = chatList.find((c: any) => {
              const cPhone = c.phone?.replace(/[^0-9]/g, '') || '';
              const cName = (c.contact_name || c.contact?.name || '').toLowerCase();
              return (searchPhone && (cPhone.includes(searchPhone) || searchPhone.includes(cPhone))) ||
                     (searchName && cName.includes(searchName));
            });
            if (matched) {
              handleSelectChat(matched);
              selected = true;
            } else if (rawPhone) {
              // Auto-create & open chat for this lead
              try {
                const startRes = await fetchApi('/whatsapp/chats/start', {
                  method: 'POST',
                  body: JSON.stringify({
                    phone: rawPhone,
                    name: rawName || '',
                    channel_id: selectedChannelId !== 'all' ? selectedChannelId : (channels[0]?.id || 'active'),
                  }),
                });
                if (startRes?.success && startRes?.chat) {
                  const newChat = startRes.chat;
                  setChats((prev) => [newChat, ...prev.filter((c) => c.id !== newChat.id)]);
                  handleSelectChat(newChat);
                  selected = true;
                }
              } catch (err) {
                console.error('Failed to auto-start chat for lead', err);
              }
            }
          }
        }
        if (!selected && chatList.length > 0) {
          handleSelectChat(chatList[0]);
        }
      } else {
        const current = chatList.find((c: any) => c.id === selectedChatIdRef.current);
        if (current) {
          setSelectedChat(current);
        } else {
          setSelectedChat(null);
          setMessages([]);
          selectedChatIdRef.current = null;
        }
      }
    } catch (e) {
      console.error('Failed to load chats', e);
    } finally {
      setLoading(false);
    }
  };

  // Instant 100% Frontend In-Memory Filter
  const filteredChats = useMemo(() => {
    return chats.filter((c) => {
      if (unreadOnly && c.unread_count === 0) return false;
      if (!searchQuery.trim()) return true;

      const q = searchQuery.toLowerCase().trim();
      const displayName = getChatDisplayName(c).toLowerCase();
      const nameMatch = displayName.includes(q);
      const phoneMatch = (c.phone || '').toLowerCase().includes(q);
      const msgMatch = (c.last_message || '').toLowerCase().includes(q);
      const crmNameMatch = (c.contact?.name || '').toLowerCase().includes(q);
      const crmPhoneMatch = (c.contact?.phone || '').toLowerCase().includes(q);

      return nameMatch || phoneMatch || msgMatch || crmNameMatch || crmPhoneMatch;
    });
  }, [chats, searchQuery, unreadOnly]);

  const handleSelectChat = async (chat: any) => {
    selectedChatIdRef.current = chat.id;
    setSelectedChat(chat);
    setLoadingMessages(true);
    try {
      const data = await fetchApi(`/whatsapp/chats/${chat.id}/messages`);
      setMessages(data.messages || []);
        
        // If the backend fetched a new avatar, update it locally
        if (data.chat?.avatar_url) {
          setSelectedChat((prev: any) => ({ ...prev, avatar_url: data.chat.avatar_url }));
        }

        // Update unread count and avatar in local state
        setChats((prev) =>
          prev.map((c) => (c.id === chat.id ? { 
            ...c, 
            unread_count: 0,
            avatar_url: data.chat?.avatar_url || c.avatar_url 
          } : c))
        );
      } catch (e) {
      console.error('Failed to load messages', e);
    } finally {
      setLoadingMessages(false);
    }
  };

  const renderMessageStatus = (status?: string) => {
    switch (status) {
      case 'pending':
        return <span title="Sending..."><Clock className="w-3 h-3 text-slate-400 animate-pulse" /></span>;
      case 'sent':
        return <span title="Sent to WhatsApp server"><Check className="w-3.5 h-3.5 text-slate-400" /></span>;
      case 'delivered':
        return <span title="Delivered to recipient device"><CheckCheck className="w-3.5 h-3.5 text-slate-400" /></span>;
      case 'read':
      case 'played':
        return <span title="Read by recipient"><CheckCheck className="w-3.5 h-3.5 text-[#34B7F1]" /></span>;
      case 'failed':
        return <span title="Failed to send"><AlertTriangle className="w-3 h-3 text-rose-500" /></span>;
      default:
        return <span title="Sent"><Check className="w-3.5 h-3.5 text-slate-400" /></span>;
    }
  };

  const handleSendMessage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if ((!messageText.trim() && !selectedFile) || !selectedChat || sending) return;

    const outgoingText = messageText.trim();
    const filePayload = selectedFile;
    const targetChatId = selectedChat.id;

    // 1. Instant zero-latency UI clearing
    setMessageText('');
    setSelectedFile(null);

    // 2. Immediate Optimistic Message insertion into chat thread
    const tempId = 'temp-' + Date.now();
    const fallbackText = filePayload ? (filePayload.mediaType === 'image' ? '📷 Photo' : `📄 ${filePayload.name}`) : '';
    const displayText = outgoingText || fallbackText;

    const optimisticMsg: any = {
      id: tempId,
      message_id: tempId,
      chat_id: targetChatId,
      from_me: true,
      sender_name: 'You',
      text: displayText,
      media_url: filePayload ? (filePayload.mediaType === 'image' ? filePayload.base64 : filePayload.base64) : null,
      media_type: filePayload?.mediaType || 'text',
      status: 'pending', // Shows animated clock ⏱ instantly!
      timestamp: new Date().toISOString(),
      created_at: new Date().toISOString(),
    };

    setMessages((prev) => [...prev, optimisticMsg]);
    setChats((prev) =>
      prev.map((c) =>
        c.id === targetChatId
          ? { ...c, last_message: displayText, last_message_at: new Date().toISOString() }
          : c
      )
    );

    setSending(true);

    try {
      const payload: any = { text: outgoingText };
      if (filePayload) {
        payload.media_base64 = filePayload.base64;
        payload.media_type = filePayload.mediaType;
        payload.filename = filePayload.name;
        if (!outgoingText) {
          payload.text = fallbackText;
        }
      }

      const data = await fetchApi(`/whatsapp/chats/${targetChatId}/send`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      if (data.success && data.message) {
        // Smoothly replace the optimistic temp message with the persisted record
        setMessages((prev) =>
          prev.map((m) => (m.id === tempId || m.message_id === tempId ? data.message : m))
        );
        setChats((prev) =>
          prev.map((c) =>
            c.id === targetChatId
              ? { ...c, last_message: data.message.text || displayText, last_message_at: data.message.timestamp || new Date().toISOString() }
              : c
          )
        );
      } else {
        // Update temp message to failed
        setMessages((prev) =>
          prev.map((m) => (m.id === tempId ? { ...m, status: 'failed' } : m))
        );
      }
    } catch (e) {
      console.error('Failed to send message', e);
      setMessages((prev) =>
        prev.map((m) => (m.id === tempId ? { ...m, status: 'failed' } : m))
      );
    } finally {
      setSending(false);
    }
  };

  // Voice Recording Handlers
  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      mediaRecorder.start();
      setIsRecording(true);
      setRecordingSeconds(0);

      recordingTimerRef.current = setInterval(() => {
        setRecordingSeconds((prev) => prev + 1);
      }, 1000);
    } catch (err: any) {
      console.error('Microphone error:', err);
      Swal.fire({
        icon: 'error',
        title: 'Microphone Permission Needed',
        text: 'Please allow microphone access in your browser to record and send WhatsApp voice notes.',
        confirmButtonColor: '#081428',
      });
    }
  };

  const cancelRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.onstop = null;
      mediaRecorderRef.current.stop();
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (recordingTimerRef.current) {
      clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
    setIsRecording(false);
    setRecordingSeconds(0);
    audioChunksRef.current = [];
  };

  const stopAndSendRecording = () => {
    if (!mediaRecorderRef.current || !isRecording || !selectedChat || sending) return;

    setIsRecording(false);
    setSending(true);

    const recorder = mediaRecorderRef.current;
    const duration = recordingSeconds;

    recorder.onstop = async () => {
      const mimeType = recorder.mimeType || 'audio/webm';
      const audioBlob = new Blob(audioChunksRef.current, { type: mimeType });
      audioChunksRef.current = [];

      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }

      if (audioBlob.size === 0) {
        setSending(false);
        return;
      }

      // Convert to Base64
      const reader = new FileReader();
      reader.onerror = () => {
        setSending(false);
      };
      reader.readAsDataURL(audioBlob);
      reader.onloadend = async () => {
        const base64Audio = reader.result as string;
        const voiceText = `🎤 Voice Note (${duration}s)`;
        const tempVoiceId = 'temp-voice-' + Date.now();
        const targetChatId = selectedChat.id;

        // Instant optimistic voice note in chat thread
        const optimisticVoice: any = {
          id: tempVoiceId,
          message_id: tempVoiceId,
          chat_id: targetChatId,
          from_me: true,
          sender_name: 'You',
          text: voiceText,
          media_url: base64Audio,
          media_type: 'audio',
          status: 'pending',
          timestamp: new Date().toISOString(),
          created_at: new Date().toISOString(),
        };

        setMessages((prev) => [...prev, optimisticVoice]);
        setChats((prev) =>
          prev.map((c) =>
            c.id === targetChatId
              ? { ...c, last_message: voiceText, last_message_at: new Date().toISOString() }
              : c
          )
        );

        setSending(true);
        try {
          const data = await fetchApi(`/whatsapp/chats/${targetChatId}/send`, {
            method: 'POST',
            body: JSON.stringify({
              text: voiceText,
              media_type: 'audio',
              media_base64: base64Audio,
              media_url: base64Audio,
            }),
          });
          if (data?.success && data?.message) {
            setMessages((prev) =>
              prev.map((m) => (m.id === tempVoiceId || m.message_id === tempVoiceId ? data.message : m))
            );
            setChats((prev) =>
              prev.map((c) =>
                c.id === targetChatId
                  ? { ...c, last_message: data.message.text || voiceText, last_message_at: data.message.timestamp || new Date().toISOString() }
                  : c
              )
            );
          } else {
            setMessages((prev) =>
              prev.map((m) => (m.id === tempVoiceId ? { ...m, status: 'failed' } : m))
            );
          }
        } catch (e) {
          console.error('Failed to send voice note', e);
          setMessages((prev) =>
            prev.map((m) => (m.id === tempVoiceId ? { ...m, status: 'failed' } : m))
          );
        } finally {
          setSending(false);
        }
      };
    };

    recorder.stop();
    if (recordingTimerRef.current) {
      clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
    setIsRecording(false);
    setRecordingSeconds(0);
  };

  const formatRecordingTime = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m < 10 ? '0' : ''}${m}:${s < 10 ? '0' : ''}${s}`;
  };

  const [editingPhone, setEditingPhone] = useState<boolean>(false);
  const [phoneInput, setPhoneInput] = useState<string>('');

  const handleSavePhone = async () => {
    if (!selectedChat || !phoneInput.trim()) return;
    try {
      const data = await fetchApi(`/whatsapp/chats/${selectedChat.id}/update-contact-info`, {
        method: 'POST',
        body: JSON.stringify({ phone: phoneInput.trim() }),
      });
      if (data.success && data.chat) {
        setSelectedChat(data.chat);
        setChats((prev) =>
          prev.map((c) => (c.id === selectedChat.id ? { ...c, phone: phoneInput.trim() } : c))
        );
        setEditingPhone(false);
        Swal.fire({
          icon: 'success',
          title: 'Phone Number Saved!',
          text: `Contact number updated to ${phoneInput.trim()}`,
          timer: 1500,
          showConfirmButton: false,
        });
      }
    } catch (e) {
      console.error('Failed to update phone', e);
    }
  };

  // Live Gateway Status Polling when QR modal is open
  useEffect(() => {
    let interval: any = null;
    if (isQrModalOpen) {
      interval = setInterval(async () => {
        try {
          const data = await fetchGateway('/api/status');
          if (data?.status) {
            setQrGatewayStatus(data.status);
            if (data.user) setQrConnectedUser(data.user);
          }

          if (data?.status === 'connected') {
            setQrImageData('');
            setQrCodeData('');
            setIsRealQr(false);
            // ONLY auto-close if this connection occurred AFTER opening the modal (genuine new scan!)
            // If it was already connected before opening, do NOT false-close or show success popup
            if (!wasConnectedOnOpenRef.current) {
              setIsQrModalOpen(false);

              // 1. Explicitly confirm pairing to backend for active channel
              const resolvedTargetId = qrChannelId || (selectedChannelId !== 'all' ? selectedChannelId : (channels[0]?.id || 'active'));
              try {
                await fetchApi(`/whatsapp/channels/${resolvedTargetId}/pair-confirm`, {
                  method: 'POST',
                  body: JSON.stringify({
                    phone_number: data.user?.phone,
                    platform: 'Baileys Multi-Device',
                  }),
                });
              } catch (_) {}

              // 2. Trigger gateway sync immediately to dump contacts & chats into CRM
              try {
                await fetchGateway('/api/sync', { method: 'POST' });
              } catch (_) {}

              Swal.fire({
                icon: 'success',
                title: 'WhatsApp Mobile Linked!',
                text: `Official WhatsApp session connected for ${data.user?.phone || data.user?.name || 'Mobile Device'}! Syncing your chats & contacts...`,
                confirmButtonColor: '#081428',
              });

              // 3. Immediately refresh channels and chats
              await loadChannels();
              await loadChats(true);
            }
          } else {
            // If status is disconnected or qr_ready, a fresh scan is now possible
            wasConnectedOnOpenRef.current = false;
          }
        } catch (e) {
          // Gateway connecting
        }
      }, 1500);
    }
    return () => clearInterval(interval);
  }, [isQrModalOpen, qrChannelId, selectedChannelId, channels]);

  // Handle Start New WhatsApp Chat (WhatsApp Web Style)
  const handleStartNewChat = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleanPhone = newChatPhone.trim();
    if (!cleanPhone) {
      Swal.fire({
        icon: 'warning',
        title: 'Phone Number Required',
        text: 'Please enter a valid mobile number with country code (e.g. +971 50 123 4567).',
        confirmButtonColor: '#081428',
      });
      return;
    }

    setIsSubmittingNewChat(true);
    try {
      const res = await fetchApi('/whatsapp/chats/start', {
        method: 'POST',
        body: JSON.stringify({
          phone: cleanPhone,
          name: newChatName.trim(),
          initial_message: newChatMessage.trim(),
          channel_id: selectedChannelId !== 'all' ? selectedChannelId : (channels[0]?.id || 'active'),
        }),
      });

      if (res?.success && res?.chat) {
        const createdChat = res.chat;
        setChats((prev) => [createdChat, ...prev.filter((c) => c.id !== createdChat.id)]);
        handleSelectChat(createdChat);
        setIsNewChatModalOpen(false);
        setNewChatPhone('');
        setNewChatName('');
        setNewChatMessage('');
        Swal.fire({
          icon: 'success',
          title: 'WhatsApp Chat Ready!',
          text: `Opened conversation with ${getChatDisplayName(createdChat)}`,
          timer: 1500,
          showConfirmButton: false,
        });
      } else {
        Swal.fire({
          icon: 'error',
          title: 'Could Not Start Chat',
          text: res?.message || 'Please check the phone number and try again.',
          confirmButtonColor: '#081428',
        });
      }
    } catch (err: any) {
      console.error('Failed to start chat', err);
      Swal.fire({
        icon: 'error',
        title: 'Error',
        text: err?.message || 'Failed to start chat.',
        confirmButtonColor: '#081428',
      });
    } finally {
      setIsSubmittingNewChat(false);
    }
  };

  // QR Modal Handlers
  const handleOpenQrModal = async (channelId?: number) => {
    let targetId = channelId;
    if (!targetId) {
      if (currentUser?.name && channels.length > 0) {
        const match = channels.find((c) => c.agent_name?.toLowerCase() === currentUser.name?.toLowerCase());
        if (match) targetId = match.id;
        else targetId = channels[0].id;
      } else if (channels.length > 0) {
        targetId = channels[0].id;
      } else {
        targetId = 1;
      }
    }
    const finalTargetId = Number(targetId) || (channels[0]?.id ? Number(channels[0].id) : 1);
    setQrChannelId(finalTargetId);
    setQrTimer(25);
    setQrImageData('');
    setQrCodeData('');
    setIsRealQr(false);
    wasConnectedOnOpenRef.current = false;
    setIsQrModalOpen(true);

    // 1. Fetch live guaranteed-fresh gateway QR first (via Laravel proxy)
    try {
      let data = await fetchApi(`/whatsapp/gateway/qr${targetId ? `?channel_id=${encodeURIComponent(String(targetId))}` : ''}`).catch(() => null);
      if (data?.status === 'connected') {
        wasConnectedOnOpenRef.current = true;
        setQrGatewayStatus('connected');
        setGatewayStatus('connected');
        if (data.user) setQrConnectedUser(data.user);
        return;
      }
      if (data?.qr_image || data?.qr_code) {
        if (data.qr_image) setQrImageData(data.qr_image);
        if (data.qr_code) setQrCodeData(data.qr_code);
        setIsRealQr(true);
        setQrTimer(25);
        if (data?.status) setQrGatewayStatus(data.status);
        if (data?.user) setQrConnectedUser(data.user);
        return; // Valid active QR code received! Do not call generate-qr to avoid race conditions
      }
      if (data?.status) setQrGatewayStatus(data.status);
      if (data?.user) setQrConnectedUser(data.user);
    } catch (_) {}

    // 2. Fallback to CRM Backend API if gateway wasn't reached directly
    try {
      const backendRes = await fetchApi('/whatsapp/channels/generate-qr', {
        method: 'POST',
        body: JSON.stringify({ 
          channel_id: targetId,
          agent_name: currentUser?.name || 'Active Advisor',
        }),
      });
      if (backendRes?.qr_image || backendRes?.qr_code) {
        if (backendRes.qr_image) setQrImageData(backendRes.qr_image);
        if (backendRes.qr_code) setQrCodeData(backendRes.qr_code);
        setIsRealQr(true);
        setQrTimer(25);
      }
      if (backendRes?.gateway_status) {
        setQrGatewayStatus(backendRes.gateway_status);
        if (backendRes.gateway_status === 'connected') {
          wasConnectedOnOpenRef.current = true;
        }
      }
      if (backendRes?.connected_user) setQrConnectedUser(backendRes.connected_user);
    } catch (err) {
      console.warn('Backend QR fetch failed', err);
    }
  };

  const handleRefreshQr = async (forceLogout = false) => {
    setQrTimer(25);

    // 1. Fetch gateway QR (forced fresh reload if manual click or timer expiry)
    try {
      const cid = qrChannelId || (selectedChannelId !== 'all' ? selectedChannelId : '');
      const qs = new URLSearchParams();
      if (cid) qs.set('channel_id', String(cid));
      if (forceLogout) qs.set('force', '1');
      let data = await fetchApi(`/whatsapp/gateway/qr${qs.toString() ? `?${qs.toString()}` : ''}`).catch(() => null);
      if (data?.status === 'connected') {
        setQrGatewayStatus('connected');
        setGatewayStatus('connected');
        if (data.user) setQrConnectedUser(data.user);
        setIsQrModalOpen(false);
        loadChannels();
        return;
      }
      if (data?.qr_image || data?.qr_code) {
        if (data.qr_image) setQrImageData(data.qr_image);
        if (data.qr_code) setQrCodeData(data.qr_code);
        setIsRealQr(true);
        setQrTimer(25);
        if (data?.status) setQrGatewayStatus(data.status);
        if (data?.user) setQrConnectedUser(data.user);
        return;
      }
      if (data?.status) setQrGatewayStatus(data.status);
      if (data?.user) setQrConnectedUser(data.user);
    } catch (_) {}

    // 2. Fallback to backend API
    try {
      const backendRes = await fetchApi('/whatsapp/channels/generate-qr', {
        method: 'POST',
        body: JSON.stringify({ 
          channel_id: qrChannelId || 1,
          logout_first: forceLogout,
        }),
      });
      if (backendRes?.qr_image || backendRes?.qr_code) {
        if (backendRes.qr_image) setQrImageData(backendRes.qr_image);
        if (backendRes.qr_code) setQrCodeData(backendRes.qr_code);
        setIsRealQr(true);
        setQrTimer(25);
      }
      if (backendRes?.gateway_status) setQrGatewayStatus(backendRes.gateway_status);
      if (backendRes?.connected_user) setQrConnectedUser(backendRes.connected_user);
    } catch (err) {
      console.warn('Backend QR refresh failed', err);
    }
  };

  const handleUnlinkAndScanNew = async () => {
    setIsUnlinking(true);
    wasConnectedOnOpenRef.current = false;
    setQrCodeData('');
    setQrImageData('');
    setQrConnectedUser(null);
    setQrGatewayStatus('disconnected');
    setIsRealQr(false);
    try {
      await fetchApi('/whatsapp/gateway/logout', { method: 'POST' });
    } catch (_) {}
    try {
      await fetchGateway('/api/logout', { method: 'POST' });
    } catch (_) {}

    setTimeout(async () => {
      setIsUnlinking(false);
      await handleRefreshQr(true);
      await loadChannels();
    }, 2500);
  };

  const handleConfirmPairing = async () => {
    if (!qrChannelId) return;
    setPairingLoading(true);
    try {
      const data = await fetchApi(`/whatsapp/channels/${qrChannelId}/pair-confirm`, {
        method: 'POST',
        body: JSON.stringify({
          phone_number: '+971 50 ' + Math.floor(100 + Math.random() * 900) + ' ' + Math.floor(1000 + Math.random() * 9000),
          platform: 'iOS (iPhone 16 Pro Max)'
        }),
      });
      setPairingLoading(false);
      setIsQrModalOpen(false);

      Swal.fire({
        icon: 'success',
        title: 'WhatsApp Mirrored Successfully!',
        text: 'Your mobile WhatsApp is now connected and synced with FS Advisory CRM.',
        confirmButtonColor: '#081428',
      });

      loadChannels();
      loadChats();
    } catch (e) {
      setPairingLoading(false);
      Swal.fire('Pairing Failed', 'Could not complete pairing. Please try again.', 'error');
    }
  };

  const handleDisconnectChannel = async (channelId: number, e: React.MouseEvent) => {
    e.stopPropagation();
    const result = await Swal.fire({
      title: 'Disconnect WhatsApp Session?',
      text: 'This will log out the linked mobile device from CRM mirroring.',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#EF4444',
      cancelButtonColor: '#081428',
      confirmButtonText: 'Yes, Disconnect',
    });

    if (result.isConfirmed) {
      try {
        await fetchApi(`/whatsapp/channels/${channelId}/disconnect`, {
          method: 'POST',
        });
        Swal.fire('Disconnected', 'WhatsApp device has been unlinked.', 'success');
        loadChannels();
        loadChats();
      } catch (e) {
        Swal.fire('Error', 'Failed to disconnect channel.', 'error');
      }
    }
  };

  const formatMessageTime = (dateStr: string) => {
    if (!dateStr) return '';
    const date = new Date(dateStr);
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  const formatChatDate = (dateStr: string) => {
    if (!dateStr) return '';
    const date = new Date(dateStr);
    const now = new Date();
    const isToday = date.toDateString() === now.toDateString();
    if (isToday) return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
  };

  const currentChannel = channels.find((c) => String(c.id) === String(selectedChannelId));
  const activeContact = selectedChat?.contact;
  const activeOpportunity = activeContact?.opportunity;

  if (canViewWhatsApp === false) {
    return (
      <div className="min-h-screen bg-[#FAF8F5] text-[#1A1A1A] flex overflow-hidden">
        <Sidebar />
        <div className="flex-1 pl-56 flex flex-col h-screen overflow-hidden min-w-0">
          <Navbar />
          <AccessDenied moduleName="WhatsApp Web Gateway" requiredPermission="whatsapp.view" />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FAF8F5] text-[#1A1A1A] flex overflow-hidden">
      {/* 1. Left Sidebar Navigation */}
      <Sidebar />

      {/* 2. Main Page Area with Fixed Navbar and WhatsApp Frame */}
      <div className="flex-1 pl-56 flex flex-col h-screen overflow-hidden min-w-0">
        <Navbar />

        {/* 3. WhatsApp Command Frame */}
        <div className="flex-1 flex flex-col overflow-hidden bg-[#F8F9FA]">
          {/* TOP HEADER - 100% INLINE */}
          <header className="bg-[#081428] text-white border-b border-[#152744] px-5 py-2.5 shrink-0 flex items-center justify-between gap-3 overflow-x-auto scrollbar-none">
            {/* Left Brand Title */}
            <div className="flex items-center gap-2.5 shrink-0">
              <div className="w-8 h-8 rounded-md bg-[#25D366]/20 border border-[#25D366]/40 flex items-center justify-center text-[#25D366] shrink-0">
                <MessageSquare className="w-4 h-4" />
              </div>
              <div className="whitespace-nowrap">
                <div className="flex items-center gap-2">
                  <h1 className="font-heading font-bold text-sm text-white tracking-wide">
                    WhatsApp Web Mirroring
                  </h1>
                  {(selectedChannelId === 'all' && isSuperAdminUser) ? (
                    connectedChannelsCount > 0 ? (
                      <span className="px-2 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider bg-[#25D366]/20 text-[#25D366] border border-[#25D366]/30 flex items-center gap-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#25D366] animate-pulse"></span>
                        {connectedChannelsCount} / {channels.length} Online
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider bg-slate-500/20 text-slate-300 border border-slate-500/30 flex items-center gap-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-slate-400"></span>
                        All Disconnected
                      </span>
                    )
                  ) : (activeChannel?.status === 'connected' || (!isSuperAdminUser && channels[0]?.status === 'connected')) ? (
                    <span className="px-2 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider bg-[#25D366]/20 text-[#25D366] border border-[#25D366]/30 flex items-center gap-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#25D366] animate-pulse"></span>
                      {currentUser?.name || activeChannel?.agent_name || channels[0]?.agent_name} Online
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleOpenQrModal(activeChannel?.id || channels[0]?.id)}
                      className="px-2 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/40 flex items-center gap-1 cursor-pointer transition-colors"
                      title="Device disconnected. Click to scan QR code and link."
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-rose-500"></span>
                      {currentUser?.name || activeChannel?.agent_name || 'Account'} Disconnected · Click to Link
                    </button>
                  )}
                </div>
                <p className="text-[10px] text-[#B0C0D8]">
                  Direct sync for Advisors & Super Admin
                </p>
              </div>
            </div>

            {/* Right: Account Dropdown & Action Buttons (Strictly Inline) */}
            <div className="flex items-center gap-2 shrink-0 whitespace-nowrap">
              {/* Channel Selector: Only Super Admin gets multi-account dropdown */}
              {isSuperAdminUser ? (
                <div className="flex items-center gap-1.5 bg-[#0D1E38] border border-[#1E3A66] px-2.5 py-1.5 rounded-md">
                  <Smartphone className="w-3.5 h-3.5 text-[#C8A147] shrink-0" />
                  <span className="text-[11px] font-semibold text-[#B0C0D8]">Account:</span>
                  <select
                    value={selectedChannelId}
                    onChange={(e) => {
                      const val = e.target.value;
                      selectedChannelIdRef.current = val;
                      setSelectedChannelId(val);
                      setChats([]);
                      setSelectedChat(null);
                      selectedChatIdRef.current = null;
                      setMessages([]);
                      if (val !== 'all') {
                        const targetCh = channels.find((c) => String(c.id) === String(val));
                        if (targetCh && targetCh.status !== 'connected') {
                          handleOpenQrModal(targetCh.id);
                        }
                      }
                      loadChats(true, val);
                    }}
                    className="bg-transparent text-white text-[11px] font-bold focus:outline-none cursor-pointer pr-1"
                  >
                    {channels.map((ch) => {
                      const isMyAccount = currentUser?.name && ch.agent_name?.toLowerCase() === currentUser.name.toLowerCase();
                      return (
                        <option key={ch.id} value={ch.id} className="bg-[#081428]">
                          {ch.agent_name}{isMyAccount ? ' [My Account]' : ''} ({ch.status === 'connected' ? `🟢 ${ch.phone_number || 'Online'}` : '⚪ Disconnected - Click to Scan'})
                        </option>
                      );
                    })}
                    <option value="all" className="bg-[#081428]">All Team Accounts (Combined · {channels.length})</option>
                  </select>
                </div>
              ) : (
                /* Individual User: Fixed Account Badge (No Dropdown) */
                <div className="flex items-center gap-1.5 bg-[#0D1E38] border border-[#1E3A66] px-2.5 py-1.5 rounded-md">
                  <Smartphone className="w-3.5 h-3.5 text-[#25D366] shrink-0" />
                  <span className="text-[11px] font-semibold text-[#B0C0D8]">My Account:</span>
                  <span className="text-white text-[11px] font-bold">
                    {currentUser?.name || activeChannel?.agent_name || channels[0]?.agent_name || 'Personal Account'}
                  </span>
                  <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                    (activeChannel?.status === 'connected' || channels[0]?.status === 'connected')
                      ? 'bg-emerald-950 text-emerald-400 border border-emerald-800'
                      : 'bg-slate-800 text-slate-400 border border-slate-700'
                  }`}>
                    {(activeChannel?.status === 'connected' || channels[0]?.status === 'connected') ? '🟢 Online' : '⚪ Offline'}
                  </span>
                </div>
              )}

              {/* Link Device Button */}
              <button
                onClick={() => handleOpenQrModal()}
                className="px-3 py-1.5 bg-[#25D366] hover:bg-[#1EBE5D] text-[#081428] font-bold text-xs rounded-md shadow-xs transition-all flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <QrCode className="w-3.5 h-3.5" />
                <span>Link WhatsApp Device</span>
              </button>

              {/* Refresh Chats Button */}
              <button
                onClick={async () => {
                  try {
                    Swal.fire({
                      title: 'Syncing WhatsApp...',
                      text: 'Extracting chats and contacts from your connected phone...',
                      allowOutsideClick: false,
                      showConfirmButton: false,
                      didOpen: () => Swal.showLoading(),
                    });
                    await fetchGateway('/api/sync', { method: 'POST' });
                    // Give Laravel ingestion a brief moment to write batches
                    await new Promise(r => setTimeout(r, 2000));
                    await loadChannels();
                    await loadChats(true);
                    Swal.fire({
                      icon: 'success',
                      title: 'WhatsApp Chats Synced!',
                      text: 'Successfully refreshed and synced conversations.',
                      timer: 1500,
                      showConfirmButton: false,
                    });
                  } catch (_) {
                    await loadChannels();
                    await loadChats(true);
                    Swal.close();
                  }
                }}
                className="px-2.5 py-1.5 bg-[#0D1E38] border border-[#1E3A66] hover:bg-[#152B4D] text-[#B0C0D8] text-xs font-semibold rounded-md transition-colors flex items-center gap-1 cursor-pointer shrink-0"
                title="Refresh WhatsApp Messages"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span className="hidden xl:inline">Refresh Chats</span>
              </button>
            </div>
          </header>

      {/* 2. MAIN WAZZUP 3-COLUMN LIVE INBOX */}
      <div className="flex-1 flex overflow-hidden">
        
        {/* COLUMN 1: CHATS LIST */}
        <aside className="w-80 sm:w-96 bg-white border-r border-[#E8E4DC] flex flex-col shrink-0">
          {/* Search & Filter Header */}
          <div className="p-3 border-b border-[#E8E4DC] space-y-2 bg-[#FAF8F5]">
            <div className="flex items-center gap-1.5">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  placeholder="Search chats, phone or CRM contacts..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-9 pr-8 py-1.5 text-xs bg-white border border-[#E8E4DC] rounded-md focus:outline-none focus:border-[#C8A147] text-[#081428]"
                />
                {searchQuery && (
                  <button
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <button
                onClick={() => setIsNewChatModalOpen(true)}
                className="p-1.5 bg-[#25D366] hover:bg-[#1EBE5D] text-[#081428] rounded-md transition-colors cursor-pointer shrink-0 shadow-2xs flex items-center justify-center"
                title="Start New Chat / Create WhatsApp Contact"
              >
                <MessageSquarePlus className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center justify-between text-xs">
              <div className="flex items-center gap-1">
                <button
                  onClick={() => setUnreadOnly(false)}
                  className={`px-2.5 py-1 rounded text-xs font-semibold cursor-pointer transition-colors ${
                    !unreadOnly ? 'bg-[#081428] text-white' : 'text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  All ({chats.length})
                </button>
                <button
                  onClick={() => setUnreadOnly(true)}
                  className={`px-2.5 py-1 rounded text-xs font-semibold cursor-pointer transition-colors ${
                    unreadOnly ? 'bg-[#25D366] text-[#081428]' : 'text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  Unread ({chats.filter((c) => c.unread_count > 0).length})
                </button>
              </div>

              <button
                onClick={() => setIsNewChatModalOpen(true)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-bold text-[#081428] hover:text-[#25D366] bg-white border border-[#E8E4DC] hover:border-[#25D366] shadow-2xs transition-colors cursor-pointer"
                title="Start New Chat with any Phone Number"
              >
                <Plus className="w-3.5 h-3.5 text-[#25D366]" />
                <span>+ New Chat</span>
              </button>
            </div>
          </div>

          {/* Chats Scrollable List */}
          <div className="flex-1 overflow-y-auto divide-y divide-[#F0ECE1]">
            {loading ? (
              <div className="p-8 text-center text-slate-400 text-xs flex flex-col items-center gap-2">
                <RefreshCw className="w-5 h-5 animate-spin text-[#C8A147]" />
                <span>Loading WhatsApp Conversations...</span>
              </div>
            ) : filteredChats.length === 0 ? (
              <div className="p-8 text-center text-slate-400 text-xs">
                <MessageSquare className="w-8 h-8 mx-auto text-slate-300 mb-2" />
                <p className="font-semibold text-slate-600">
                  {searchQuery ? `No chats matching "${searchQuery}"` : 'No WhatsApp Chats Found'}
                </p>
                <p className="text-[11px] mt-1 text-slate-500">
                  {searchQuery 
                    ? 'Try searching with another name or phone number.' 
                    : activeChannel && activeChannel.status !== 'connected'
                    ? `${activeChannel.agent_name}'s WhatsApp is disconnected. Scan QR code to link mobile device and mirror conversations.`
                    : 'Link a WhatsApp device to mirror incoming client conversations.'}
                </p>
                {activeChannel && activeChannel.status !== 'connected' && !searchQuery && (
                  <button
                    type="button"
                    onClick={() => handleOpenQrModal(activeChannel.id)}
                    className="mt-3.5 inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#25D366] hover:bg-[#1EBE5D] text-[#081428] rounded-md font-bold text-xs transition-colors cursor-pointer shadow-sm"
                  >
                    <QrCode className="w-4 h-4" />
                    <span>Link {activeChannel.agent_name}'s WhatsApp</span>
                  </button>
                )}
                {selectedChannelId === 'all' && connectedChannelsCount === 0 && !searchQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      const targetCh = channels.find((c) => c.agent_name?.toLowerCase().includes('shafi') && !c.agent_name?.toLowerCase().includes('faraz')) || channels[0];
                      if (targetCh) handleOpenQrModal(targetCh.id);
                      else handleOpenQrModal();
                    }}
                    className="mt-3.5 inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#25D366] hover:bg-[#1EBE5D] text-[#081428] rounded-md font-bold text-xs transition-colors cursor-pointer shadow-sm"
                  >
                    <QrCode className="w-4 h-4" />
                    <span>Scan QR to Link WhatsApp</span>
                  </button>
                )}
              </div>
            ) : (
              filteredChats.map((chat) => {
                const isSelected = selectedChat?.id === chat.id;
                const contact = chat.contact;
                const opp = contact?.opportunity;

                return (
                  <div
                    key={chat.id}
                    onClick={() => handleSelectChat(chat)}
                    className={`p-3.5 flex items-start gap-3 cursor-pointer transition-colors relative ${
                      isSelected
                        ? 'bg-[#F2ECE1]/70 border-l-4 border-[#081428]'
                        : 'hover:bg-[#FAF8F5]'
                    }`}
                  >
                    {/* Avatar with Channel Badge */}
                    <div className="relative shrink-0">
                      <div className="w-10 h-10 rounded-full bg-gradient-to-br from-[#081428] to-[#1E3A66] text-white flex items-center justify-center font-bold text-xs shadow-xs border border-[#C8A147]/30 overflow-hidden">
                        {(chat.is_group || chat.remote_jid?.includes('@g.us') || chat.phone === 'Group Chat') ? (
                          <Users className="w-5 h-5 text-amber-300" />
                        ) : chat.avatar_url && chat.avatar_url !== 'none' ? (
                          <img src={chat.avatar_url} alt={getChatDisplayName(chat)} className="w-full h-full object-cover" />
                        ) : (
                          getChatDisplayName(chat) ? getChatDisplayName(chat).substring(0, 2).toUpperCase() : 'WA'
                        )}
                      </div>
                      <div className="w-3.5 h-3.5 rounded-full bg-[#25D366] border-2 border-white absolute -bottom-0.5 -right-0.5 flex items-center justify-center text-[7px] text-white">
                        ✓
                      </div>
                    </div>

                    {/* Chat Content */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-1 mb-0.5">
                        <h3 className="font-bold text-xs text-[#081428] truncate">
                          {getChatDisplayName(chat)}
                        </h3>
                        <span className="text-[10px] font-mono text-slate-400 shrink-0">
                          {formatChatDate(chat.last_message_at)}
                        </span>
                      </div>

                      {/* Phone & Channel Tag */}
                      <div className="flex items-center gap-1.5 text-[10px] text-slate-500 mb-1">
                        <span className="font-mono">{formatPhoneOrId(chat.phone)}</span>
                        {opp && (
                          <span className="px-1 rounded bg-amber-100 text-amber-800 font-semibold text-[9px]">
                            Deal #{opp.id}
                          </span>
                        )}
                      </div>

                      {/* Last Message Snippet */}
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-[11px] text-slate-600 truncate leading-tight">
                          {chat.last_message || 'Start conversation...'}
                        </p>
                        {chat.unread_count > 0 && (
                          <span className="px-1.5 py-0.5 rounded-full bg-[#25D366] text-[#081428] font-bold text-[10px] shrink-0">
                            {chat.unread_count}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </aside>

        {/* COLUMN 2: ACTIVE CONVERSATION THREAD */}
        <main className="flex-1 flex flex-col bg-[#EFEAE2] relative overflow-hidden">
          {selectedChat ? (
            <>
              {/* Chat Thread Header */}
              <div className="bg-[#FAF8F5] border-b border-[#E8E4DC] px-5 py-3 shrink-0 flex items-center justify-between gap-4 shadow-2xs z-10">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-full bg-[#081428] text-[#C8A147] flex items-center justify-center font-bold text-sm border border-[#C8A147]/40 shadow-xs shrink-0 overflow-hidden">
                    {(selectedChat.is_group || selectedChat.remote_jid?.includes('@g.us') || selectedChat.phone === 'Group Chat') ? (
                      <Users className="w-5 h-5 text-[#C8A147]" />
                    ) : selectedChat.avatar_url && selectedChat.avatar_url !== 'none' ? (
                      <img src={selectedChat.avatar_url} alt={getChatDisplayName(selectedChat)} className="w-full h-full object-cover" />
                    ) : (
                      getChatDisplayName(selectedChat) ? getChatDisplayName(selectedChat).substring(0, 2).toUpperCase() : 'WA'
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h2 className="font-bold text-sm text-[#081428] truncate">
                        {getChatDisplayName(selectedChat)}
                      </h2>
                      {gatewayStatus === 'connected' ? (
                        <span className="px-2 py-0.2 rounded-full text-[10px] font-bold bg-[#25D366]/20 text-emerald-800 border border-[#25D366]/30 flex items-center gap-1">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#25D366]"></span>
                          WhatsApp Connected
                        </span>
                      ) : (
                        <span className="px-2 py-0.2 rounded-full text-[10px] font-bold bg-rose-100 text-rose-700 border border-rose-200 flex items-center gap-1">
                          <span className="w-1.5 h-1.5 rounded-full bg-rose-500"></span>
                          Device Disconnected
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500 flex items-center gap-2 mt-0.5">
                      <span className="font-mono font-medium">{formatPhoneOrId(selectedChat.phone)}</span>
                      <span>•</span>
                      <span>Channel: <strong className="text-[#081428]">{(!isSuperAdminUser && currentUser?.name) ? currentUser.name : (selectedChat.channel?.agent_name || activeChannel?.agent_name || currentUser?.name || 'Advisor')}</strong></span>
                    </div>
                  </div>
                </div>

                {/* Right Actions */}
                <div className="flex items-center gap-2">
                  {activeContact?.id && (
                    <Link
                      href={`/contacts/${activeContact.id}`}
                      className="px-2.5 py-1 bg-[#081428] hover:bg-[#122444] text-[#C8A147] text-xs font-bold rounded shadow-2xs transition-colors flex items-center gap-1.5 cursor-pointer"
                    >
                      <User className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">CRM Profile</span>
                    </Link>
                  )}
                </div>
              </div>

              {/* Disconnected Device Alert Banner */}
              {gatewayStatus !== 'connected' && (
                <div className="bg-amber-50 border-b border-amber-200 px-5 py-2.5 flex items-center justify-between text-xs text-amber-900 shrink-0 z-10 shadow-xs">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>
                      <strong>WhatsApp Device Signed Out:</strong> Mobile phone was unlinked from WhatsApp Linked Devices. Scan QR code to reconnect and send live messages.
                    </span>
                  </div>
                  <button
                    onClick={() => handleOpenQrModal()}
                    className="px-3 py-1 bg-[#25D366] hover:bg-[#1EBE5D] text-[#081428] font-bold rounded-md text-xs transition-colors flex items-center gap-1.5 cursor-pointer shadow-xs shrink-0"
                  >
                    <QrCode className="w-3.5 h-3.5" />
                    <span>Scan QR Code</span>
                  </button>
                </div>
              )}

              {/* Messages Scroll Area */}
              <div 
                className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-3"
                style={{
                  backgroundImage: 'radial-gradient(#D5CEBE 1px, transparent 1px)',
                  backgroundSize: '20px 20px',
                }}
              >
                {loadingMessages ? (
                  <div className="flex justify-center items-center h-32">
                    <RefreshCw className="w-6 h-6 animate-spin text-[#C8A147]" />
                  </div>
                ) : (
                  <>
                    {/* Timestamp Badge */}
                    <div className="flex justify-center my-2">
                      <span className="px-3 py-1 bg-white/80 backdrop-blur-xs rounded-full text-[10px] font-bold text-slate-500 uppercase tracking-wider shadow-2xs border border-slate-200">
                        Today • Encrypted WhatsApp Session
                      </span>
                    </div>

                    {messages.map((msg, idx) => {
                      const isFromMe = msg.from_me;
                      return (
                        <div
                          key={msg.id || idx}
                          className={`flex ${isFromMe ? 'justify-end' : 'justify-start'}`}
                        >
                          <div
                            className={`max-w-md sm:max-w-lg rounded-2xl px-4 py-2.5 shadow-xs relative ${
                              isFromMe
                                ? 'bg-[#E7FFDB] text-[#081428] rounded-tr-xs border border-[#C8E6C9]'
                                : 'bg-white text-[#081428] rounded-tl-xs border border-[#E0DBCF]'
                            }`}
                          >
                            {/* Sender name only for group chats (matching official WhatsApp Web) */}
                            {!isFromMe && (selectedChat?.is_group || selectedChat?.phone === 'Group Chat' || selectedChat?.remote_jid?.includes('@g.us')) && (
                              <div className="text-[10px] font-bold text-[#C8A147] mb-0.5">
                                {msg.sender_name && !msg.sender_name.includes('@lid')
                                  ? msg.sender_name
                                  : getChatDisplayName(selectedChat)}
                              </div>
                            )}

                            {/* Message Content: Audio Voice Note OR Image OR Document OR Text */}
                            {msg.media_type === 'audio' || (msg.media_url && msg.media_url.startsWith('data:audio')) || (msg.text && msg.text.startsWith('🎤 Voice')) ? (
                              <WhatsAppAudioPlayer
                                audioUrl={getMediaUrl(msg.media_url, msg.id)}
                                isFromMe={isFromMe}
                                durationText={msg.text}
                              />
                            ) : msg.media_type === 'image' || (msg.media_url && (msg.media_url.match(/\.(jpg|jpeg|png|webp|gif)$/i) || msg.media_url.startsWith('data:image'))) || (msg.text && (msg.text === '📷 Photo' || msg.text.startsWith('📷 Photo'))) ? (
                              <div className="space-y-1.5">
                                {getMediaUrl(msg.media_url, msg.id) ? (
                                  <div 
                                    onClick={() => setPreviewImageModal(getMediaUrl(msg.media_url, msg.id))}
                                    className="cursor-pointer group relative overflow-hidden rounded-lg border border-black/10 bg-black/5"
                                  >
                                    <img
                                      src={getMediaUrl(msg.media_url, msg.id)}
                                      alt="WhatsApp Image"
                                      className="max-h-64 sm:max-h-72 w-auto object-cover rounded-lg group-hover:opacity-95 transition-opacity"
                                      loading="lazy"
                                      onError={(e) => {
                                        const imgEl = e.currentTarget;
                                        imgEl.style.display = 'none';
                                        const fb = imgEl.parentElement?.querySelector('.img-fallback') as HTMLElement;
                                        if (fb) fb.style.display = 'flex';
                                      }}
                                    />
                                    <div className="img-fallback hidden items-center gap-2 p-2.5 text-xs text-slate-600">
                                      <ImageIcon className="w-4 h-4 text-[#C8A147] shrink-0" />
                                      <span className="font-medium">Photo (Tap to view)</span>
                                    </div>
                                    <div className="absolute inset-0 bg-black/0 group-hover:bg-black/20 transition-colors flex items-center justify-center opacity-0 group-hover:opacity-100">
                                      <span className="px-2.5 py-1 bg-black/75 text-white text-[11px] font-semibold rounded-md shadow-xs flex items-center gap-1.5">
                                        <ExternalLink className="w-3.5 h-3.5" /> View Full
                                      </span>
                                    </div>
                                  </div>
                                ) : (
                                  <div className="flex items-center gap-2 p-2.5 bg-black/5 rounded-lg border border-black/10 text-xs text-slate-600">
                                    <ImageIcon className="w-4 h-4 text-[#C8A147] shrink-0" />
                                    <span className="font-medium">Photo</span>
                                  </div>
                                )}
                                {msg.text && !msg.text.startsWith('📷') && (
                                  <p className="text-xs sm:text-[13px] leading-relaxed whitespace-pre-wrap pt-0.5">
                                    {msg.text}
                                  </p>
                                )}
                              </div>
                            ) : (msg.media_type === 'document' || msg.media_type === 'pdf' || (msg.media_url && msg.media_url.match(/\.(pdf|docx?|xlsx?|txt|zip|csv)$/i)) || (msg.text && (msg.text.includes('.docx') || msg.text.includes('.pdf') || msg.text.includes('.xlsx') || msg.text.includes('.doc') || msg.text.includes('.zip')))) ? (
                              <div className="space-y-1.5">
                                <div
                                  onClick={(e) => handleDownloadMedia(e, msg.media_url, msg.text?.replace(/^📄\s*/, ''), msg.id)}
                                  className="cursor-pointer flex items-center gap-2.5 p-2.5 rounded-lg bg-black/5 hover:bg-black/10 border border-black/10 transition-colors group select-none"
                                  title="Click to view / download document"
                                >
                                  <div className="w-9 h-9 rounded bg-white shadow-2xs border border-slate-200 flex items-center justify-center text-[#C8A147] shrink-0">
                                    <FileText className="w-5 h-5" />
                                  </div>
                                  <div className="flex-1 min-w-0 pr-2">
                                    <p className="text-xs font-bold text-[#081428] truncate group-hover:underline">
                                      {msg.text?.replace(/^📄\s*/, '') || 'Document attachment'}
                                    </p>
                                    <p className="text-[10px] text-slate-500 flex items-center gap-1 mt-0.5">
                                      <span>Click to view / download</span>
                                      <Download className="w-3 h-3 text-slate-400 group-hover:text-[#081428]" />
                                    </p>
                                  </div>
                                </div>
                              </div>
                            ) : (
                              <p className="text-xs sm:text-[13px] leading-relaxed whitespace-pre-wrap">
                                {msg.text}
                              </p>
                            )}

                            {/* Time & Delivery Status */}
                            <div className="flex items-center justify-end gap-1 mt-1 text-[10px] text-slate-400">
                              <span className="font-mono">{formatMessageTime(msg.timestamp || msg.created_at)}</span>
                              {isFromMe && renderMessageStatus(msg.status)}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                    <div ref={messagesEndRef} />
                  </>
                )}
              </div>

              {/* Message Composer & Quick Templates */}
              <div className="bg-[#FAF8F5] border-t border-[#E8E4DC] p-3 shrink-0">
                {/* Quick Templates Toggle Bar */}
                {showTemplates && (
                  <div className="mb-2 p-2 bg-white rounded-lg border border-[#E8E4DC] shadow-sm space-y-1 animate-in fade-in slide-in-from-bottom-2 duration-150">
                    <div className="text-[11px] font-bold text-[#081428] px-1 flex items-center justify-between">
                      <span>⚡ Quick Real Estate Templates:</span>
                      <button onClick={() => setShowTemplates(false)} className="text-slate-400 hover:text-slate-600">
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
                      {quickTemplates.map((tpl, i) => (
                        <button
                          key={i}
                          onClick={() => {
                            setMessageText(tpl.text);
                            setShowTemplates(false);
                          }}
                          className="text-left p-2 rounded bg-slate-50 hover:bg-[#F2ECE1] border border-slate-200 transition-colors text-xs font-semibold text-[#081428] flex items-center justify-between"
                        >
                          <span className="truncate">{tpl.label}</span>
                          <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Emoji Picker Popover */}
                {showEmojiPicker && (
                  <div className="mb-2 p-3 bg-white rounded-xl border border-[#E8E4DC] shadow-lg space-y-2 animate-in fade-in slide-in-from-bottom-2 duration-150 flex flex-col">
                    {/* Emoji Header & Category Tabs */}
                    <div className="flex items-center justify-between border-b border-[#F0ECE1] pb-2">
                      <div className="flex items-center gap-1 overflow-x-auto scrollbar-none">
                        {Object.entries(emojiCategories).map(([key, cat]) => (
                          <button
                            key={key}
                            type="button"
                            onClick={() => setEmojiCategory(key)}
                            className={`px-2 py-1 rounded text-xs font-semibold whitespace-nowrap transition-colors ${
                              emojiCategory === key
                                ? 'bg-[#081428] text-white'
                                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                            }`}
                          >
                            {cat.label}
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowEmojiPicker(false)}
                        className="text-slate-400 hover:text-slate-600 p-1"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {/* Search Emojis */}
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
                      <input
                        type="text"
                        placeholder="Search emojis..."
                        value={emojiSearch}
                        onChange={(e) => setEmojiSearch(e.target.value)}
                        className="w-full pl-8 pr-3 py-1 text-xs bg-[#FAF8F5] border border-[#E8E4DC] rounded-md focus:outline-none focus:border-[#25D366]"
                      />
                    </div>

                    {/* Emoji Grid */}
                    <div className="overflow-y-auto grid grid-cols-8 sm:grid-cols-10 gap-1 p-1 max-h-40 text-lg">
                      {(emojiCategories[emojiCategory as keyof typeof emojiCategories]?.emojis || [])
                        .filter((em) => !emojiSearch || em.includes(emojiSearch))
                        .map((emoji, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => {
                              setMessageText((prev) => prev + emoji);
                            }}
                            className="w-8 h-8 flex items-center justify-center rounded hover:bg-[#FAF8F5] hover:scale-125 transition-transform cursor-pointer"
                          >
                            {emoji}
                          </button>
                        ))}
                    </div>
                  </div>
                )}

                {/* Composer Form Input or Voice Recording Bar */}
                {isRecording ? (
                  <div className="flex items-center gap-3 bg-rose-50 border border-rose-200 p-2 rounded-lg">
                    {/* Blinking Red Dot & Timer */}
                    <div className="flex items-center gap-2 pl-2">
                      <span className="w-3 h-3 rounded-full bg-rose-500 animate-ping" />
                      <span className="text-xs font-mono font-bold text-rose-600">
                        Recording {formatRecordingTime(recordingSeconds)}
                      </span>
                    </div>

                    {/* Sound Waves Animation */}
                    <div className="flex-1 flex items-center justify-center gap-1 h-6">
                      <span className="w-1 h-3 bg-rose-400 rounded-full animate-bounce [animation-delay:-0.3s]" />
                      <span className="w-1 h-5 bg-rose-500 rounded-full animate-bounce [animation-delay:-0.15s]" />
                      <span className="w-1 h-6 bg-rose-600 rounded-full animate-bounce" />
                      <span className="w-1 h-4 bg-rose-500 rounded-full animate-bounce [animation-delay:-0.2s]" />
                      <span className="w-1 h-5 bg-rose-400 rounded-full animate-bounce [animation-delay:-0.35s]" />
                      <span className="w-1 h-3 bg-rose-500 rounded-full animate-bounce [animation-delay:-0.1s]" />
                    </div>

                    {/* Discard / Cancel Button */}
                    <button
                      type="button"
                      onClick={cancelRecording}
                      className="p-2 bg-white hover:bg-rose-100 text-rose-500 rounded-md border border-rose-200 transition-colors cursor-pointer"
                      title="Discard Voice Note"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>

                    {/* Send Voice Note */}
                    <button
                      type="button"
                      onClick={stopAndSendRecording}
                      disabled={sending}
                      className="px-4 py-2 bg-[#25D366] hover:bg-[#1EBE5D] text-[#081428] font-bold text-xs rounded-md shadow-xs transition-all flex items-center gap-1.5 cursor-pointer shrink-0"
                      title="Send Voice Note via WhatsApp"
                    >
                      <Send className="w-4 h-4" />
                      <span>Send Voice Note</span>
                    </button>
                  </div>
                ) : (
                  <div>
                    {/* Selected File Attachment Preview Tray */}
                    {selectedFile && (
                      <div className="mb-2 p-2.5 bg-white rounded-lg border border-[#25D366]/50 shadow-xs flex items-center justify-between gap-3 animate-in fade-in slide-in-from-bottom-2 duration-150">
                        <div className="flex items-center gap-2.5 overflow-hidden">
                          {selectedFile.mediaType === 'image' ? (
                            <img
                              src={selectedFile.previewUrl}
                              alt="Attachment preview"
                              className="w-10 h-10 object-cover rounded border border-slate-200 shrink-0"
                            />
                          ) : (
                            <div className="w-10 h-10 rounded bg-[#FAF8F5] border border-slate-200 flex items-center justify-center text-[#C8A147] shrink-0">
                              <FileText className="w-5 h-5" />
                            </div>
                          )}
                          <div className="truncate">
                            <p className="text-xs font-bold text-[#081428] truncate">{selectedFile.name}</p>
                            <p className="text-[10px] text-slate-400 font-mono">{selectedFile.sizeFormatted} • Attached & ready to send</p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={removeSelectedFile}
                          className="p-1 hover:bg-slate-100 text-slate-400 hover:text-red-500 rounded-full transition-colors cursor-pointer shrink-0"
                          title="Remove attachment"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    )}

                    <form onSubmit={handleSendMessage} className="flex items-center gap-2">
                      {/* Hidden File Input */}
                      <input
                        type="file"
                        ref={fileInputRef}
                        onChange={handleFileSelect}
                        accept="image/*,application/pdf,.doc,.docx,.xls,.xlsx,.txt"
                        className="hidden"
                      />

                      {/* Attachment Button */}
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className={`p-2 bg-white border rounded-md transition-colors cursor-pointer shrink-0 ${
                          selectedFile ? 'border-[#25D366] text-[#25D366] bg-emerald-50' : 'border-[#E8E4DC] text-slate-500 hover:bg-slate-100'
                        }`}
                        title="Attach Document, PDF, Brochure or Photo"
                      >
                        <Paperclip className="w-4 h-4" />
                      </button>

                      {/* Quick Templates Toggle */}
                      <button
                        type="button"
                        onClick={() => {
                          setShowTemplates(!showTemplates);
                          setShowEmojiPicker(false);
                        }}
                        className="p-2 bg-white border border-[#E8E4DC] hover:bg-slate-100 text-[#C8A147] rounded-md transition-colors cursor-pointer shrink-0"
                        title="Real Estate Quick Templates"
                      >
                        <Zap className="w-4 h-4" />
                      </button>

                      {/* Emoji Picker Toggle */}
                      <button
                        type="button"
                        onClick={() => {
                          setShowEmojiPicker(!showEmojiPicker);
                          setShowTemplates(false);
                        }}
                        className={`p-2 bg-white border rounded-md transition-colors cursor-pointer shrink-0 ${
                          showEmojiPicker ? 'border-[#25D366] text-[#25D366] bg-emerald-50' : 'border-[#E8E4DC] text-slate-500 hover:bg-slate-100'
                        }`}
                        title="Insert Emojis"
                      >
                        <Smile className="w-4 h-4" />
                      </button>

                      {/* Text Composer Input */}
                      <input
                        type="text"
                        placeholder={selectedFile ? "Add an optional caption for this attachment..." : "Type a message to client via mirrored WhatsApp..."}
                        value={messageText}
                        onChange={(e) => setMessageText(e.target.value)}
                        className="flex-1 px-4 py-2 text-xs sm:text-[13px] bg-white border border-[#E8E4DC] rounded-md focus:outline-none focus:border-[#25D366] text-[#081428]"
                      />

                      {/* Dynamic Action: Send button OR Record Voice button */}
                      {messageText.trim().length > 0 || selectedFile ? (
                        <button
                          type="submit"
                          disabled={sending}
                          className="px-4 py-2 bg-[#25D366] hover:bg-[#1EBE5D] disabled:opacity-50 text-[#081428] font-bold text-xs rounded-md shadow-xs transition-all flex items-center gap-1.5 cursor-pointer shrink-0"
                        >
                          <Send className="w-4 h-4" />
                          <span>{sending ? 'Sending...' : 'Send'}</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={startRecording}
                          className="p-2 bg-[#081428] hover:bg-[#152B4D] text-[#25D366] rounded-md shadow-xs transition-all flex items-center gap-1 cursor-pointer shrink-0"
                          title="Record & Send WhatsApp Voice Note"
                        >
                          <Mic className="w-4 h-4" />
                        </button>
                      )}
                    </form>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-slate-400">
              <div className="w-16 h-16 rounded-full bg-white border border-[#E8E4DC] flex items-center justify-center text-[#25D366] mb-3 shadow-xs">
                <MessageSquare className="w-8 h-8" />
              </div>
              <h3 className="font-heading font-bold text-base text-[#081428]">
                FS Advisory WhatsApp Command Center
              </h3>
              <p className="text-xs text-slate-500 max-w-sm mt-1">
                Select a conversation from the left to read and send mirrored WhatsApp messages directly linked to CRM client profiles.
              </p>
            </div>
          )}
        </main>

        {/* COLUMN 3: CRM CONTEXT & OPPORTUNITY SIDEBAR */}
        {selectedChat && (
          <aside className="hidden lg:flex w-72 bg-white border-l border-[#E8E4DC] flex-col shrink-0 overflow-y-auto">
            {/* Header */}
            <div className="p-4 border-b border-[#E8E4DC] bg-[#FAF8F5]">
              <h3 className="font-bold text-xs text-[#081428] uppercase tracking-wider flex items-center gap-1.5">
                <User className="w-3.5 h-3.5 text-[#C8A147]" />
                <span>CRM Client Context</span>
              </h3>
            </div>

            <div className="p-4 space-y-4">
              {/* Contact Card */}
              <div className="p-3 bg-[#FAF8F5] border border-[#E8E4DC] rounded-lg space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="font-bold text-sm text-[#081428]">
                    {activeContact?.name || getChatDisplayName(selectedChat)}
                  </div>
                  <button
                    onClick={() => {
                      setPhoneInput(selectedChat.phone?.includes('@lid') ? '+92 ' : (selectedChat.phone || '+92 '));
                      setEditingPhone(!editingPhone);
                    }}
                    className="text-[11px] text-[#C8A147] hover:text-[#081428] font-semibold cursor-pointer underline flex items-center gap-1"
                  >
                    <Edit3 className="w-3 h-3" />
                    <span>{editingPhone ? 'Cancel' : 'Edit Number'}</span>
                  </button>
                </div>

                {editingPhone ? (
                  <div className="space-y-1.5 p-2 bg-white border border-[#C8A147]/50 rounded shadow-xs">
                    <label className="text-[10px] font-bold text-slate-500 uppercase block">Enter Mobile Number:</label>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={phoneInput}
                        onChange={(e) => setPhoneInput(e.target.value)}
                        placeholder="+92 300 1234567"
                        className="w-full px-2 py-1 text-xs border border-slate-300 rounded font-mono focus:outline-none focus:border-[#C8A147]"
                      />
                      <button
                        onClick={handleSavePhone}
                        className="px-2.5 py-1 bg-[#25D366] hover:bg-[#1EBE5D] text-[#081428] font-bold text-xs rounded cursor-pointer shrink-0"
                      >
                        Save
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="text-xs text-slate-600 space-y-1">
                    <div className="flex items-center gap-1.5 font-mono">
                      <Phone className="w-3 h-3 text-[#25D366]" />
                      <span className="font-bold text-[#081428]">{formatPhoneOrId(selectedChat.phone)}</span>
                    </div>
                    {activeContact?.nationality && (
                      <div className="text-[11px] text-slate-500">
                        Nationality: <strong className="text-[#081428]">{activeContact.nationality}</strong>
                      </div>
                    )}
                    {activeContact?.source && (
                      <div className="text-[11px] text-slate-500">
                        Lead Source: <span className="font-semibold text-emerald-700">{activeContact.source}</span>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Linked Deal Card */}
              {activeOpportunity ? (
                <div className="p-3 bg-amber-50/60 border border-amber-200/80 rounded-lg space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-amber-900 flex items-center gap-1">
                      <Briefcase className="w-3 h-3 text-amber-700" />
                      Deal #{activeOpportunity.id}
                    </span>
                    <span className="px-1.5 py-0.2 rounded text-[9px] font-bold uppercase bg-amber-200 text-amber-900">
                      {activeOpportunity.temperature || 'HOT'}
                    </span>
                  </div>

                  <div className="text-xs space-y-1">
                    <div className="font-semibold text-[#081428] capitalize">
                      Stage: {activeOpportunity.stage?.replace(/_/g, ' ')}
                    </div>
                    {activeOpportunity.budget_min && (
                      <div className="text-[11px] text-slate-600 font-mono">
                        Budget: AED {Number(activeOpportunity.budget_min).toLocaleString()} - {Number(activeOpportunity.budget_max).toLocaleString()}
                      </div>
                    )}
                    {activeOpportunity.key_requirement && (
                      <p className="text-[11px] text-slate-700 italic mt-1 bg-white p-2 rounded border border-amber-100">
                        "{activeOpportunity.key_requirement}"
                      </p>
                    )}
                  </div>
                </div>
              ) : (
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-center text-xs text-slate-500">
                  <p>No active Opportunity linked.</p>
                  <button className="mt-2 px-3 py-1 bg-[#081428] text-[#C8A147] font-bold text-[11px] rounded shadow-2xs cursor-pointer">
                    + Create Deal
                  </button>
                </div>
              )}

              {/* Quick Actions */}
              <div className="space-y-1.5 pt-2">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Quick Actions
                </div>
                
                {activeContact?.id && (
                  <Link
                    href={`/contacts/${activeContact.id}`}
                    className="w-full p-2 bg-white border border-[#E8E4DC] hover:bg-slate-50 text-[#081428] text-xs font-semibold rounded flex items-center justify-between transition-colors"
                  >
                    <span>View Complete CRM File</span>
                    <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
                  </Link>
                )}

                <Link
                  href={`/call-activity`}
                  className="w-full p-2 bg-white border border-[#E8E4DC] hover:bg-slate-50 text-[#081428] text-xs font-semibold rounded flex items-center justify-between transition-colors"
                >
                  <span>Log 3CX Call Note</span>
                  <Phone className="w-3.5 h-3.5 text-slate-400" />
                </Link>

                <Link
                  href={`/calendar`}
                  className="w-full p-2 bg-white border border-[#E8E4DC] hover:bg-slate-50 text-[#081428] text-xs font-semibold rounded flex items-center justify-between transition-colors"
                >
                  <span>Book Viewing Calendar</span>
                  <Calendar className="w-3.5 h-3.5 text-slate-400" />
                </Link>
              </div>
            </div>
          </aside>
        )}
      </div>
        </div>
      </div>

      {/* 4. MODAL: QR CODE PAIRING (WHATSAPP WEB STYLE) */}
      {isQrModalOpen && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-in fade-in duration-200">
          <div className="bg-white border border-[#E8E4DC] rounded-xl max-w-lg w-full p-6 shadow-2xl space-y-6">
            
            {/* Modal Header */}
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-md bg-[#25D366]/20 border border-[#25D366]/40 flex items-center justify-center text-[#25D366]">
                  <QrCode className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-heading font-bold text-base text-[#081428]">
                    Link WhatsApp Device
                  </h3>
                  <p className="text-xs text-slate-500">
                    Mirror your mobile phone WhatsApp into FS Advisory CRM
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsQrModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Auto-Linked Active Account / Advisor Profile Card */}
            <div className="p-3.5 bg-[#FAF8F5] border border-[#E8E4DC] rounded-xl flex items-center justify-between shadow-2xs">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-full bg-[#081428] text-[#C8A147] border border-[#C8A147]/40 flex items-center justify-center font-bold text-sm shrink-0 shadow-2xs">
                  {currentUser?.name ? currentUser.name.slice(0, 2).toUpperCase() : 'WA'}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h4 className="text-xs font-bold text-[#081428] truncate">
                      {currentUser?.name || 'Active Account'}
                    </h4>
                    <span className="px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase bg-[#081428]/10 text-[#081428] border border-[#081428]/20">
                      {currentUser?.role || 'Advisor'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 truncate">
                    Connecting personal mobile WhatsApp session into CRM
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-full shrink-0">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                <span>Active Profile</span>
              </div>
            </div>

            {/* Active Session Warning Banner (If gateway is already paired with another account) */}
            {qrGatewayStatus === 'connected' && (
              <div className="p-3.5 bg-amber-50 border border-amber-300 rounded-xl space-y-2 text-[#081428]">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-amber-900 flex items-center gap-1.5">
                    <Smartphone className="w-4 h-4 text-amber-600" />
                    <span>Already Paired: {qrConnectedUser?.name || 'Active Mobile Session'} ({qrConnectedUser?.phone || 'Connected'})</span>
                  </span>
                  <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 border border-emerald-300">
                    Online
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 leading-relaxed">
                  A WhatsApp account is currently paired. To link <strong>your personal phone</strong> or another account, click below to disconnect the existing session and generate a fresh QR code.
                </p>
                <button
                  type="button"
                  onClick={handleUnlinkAndScanNew}
                  disabled={isUnlinking}
                  className="px-3.5 py-1.5 bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer shadow-xs disabled:opacity-50"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>{isUnlinking ? 'Disconnecting & Generating New QR...' : 'Disconnect Current Session & Scan New WhatsApp'}</span>
                </button>
              </div>
            )}

            {/* QR Code Canvas & Instructions Box */}
            <div className="flex flex-col sm:flex-row items-center gap-6 bg-[#081428] p-6 rounded-xl text-white">
              
              {/* QR Container */}
              <div className="relative p-3 bg-white rounded-lg shadow-md shrink-0 flex flex-col items-center">
                {/* Real / Loading QR Badge */}
                <div className="mb-2">
                  {Boolean(qrImageData || qrCodeData) ? (
                    <span className="text-[10px] font-bold text-emerald-800 bg-emerald-100 border border-emerald-300 px-2.5 py-0.5 rounded-full flex items-center gap-1.5 shadow-2xs">
                      <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                      Authentic WhatsApp QR
                    </span>
                  ) : (
                    <span className="text-[10px] font-semibold text-amber-800 bg-amber-100 border border-amber-300 px-2.5 py-0.5 rounded-full flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-amber-500 animate-spin"></span>
                      {isUnlinking ? 'Resetting Session...' : 'Generating Authentic QR...'}
                    </span>
                  )}
                </div>

                {qrImageData ? (
                  <img
                    src={qrImageData}
                    alt="WhatsApp QR Code"
                    width={220}
                    height={220}
                    className="rounded shadow-xs"
                    style={{ imageRendering: 'pixelated' }}
                  />
                ) : qrCodeData ? (
                  <div className="p-2 bg-white rounded-md flex items-center justify-center shadow-xs">
                    <QRCodeSVG
                      value={qrCodeData}
                      size={210}
                      level="M"
                      includeMargin={false}
                    />
                  </div>
                ) : (
                  <div className="w-52 h-52 flex flex-col items-center justify-center gap-3 p-4 text-center">
                    <RefreshCw className="w-8 h-8 animate-spin text-[#25D366]" />
                    <span className="text-xs text-slate-800 font-bold">
                      {isUnlinking ? 'Resetting WhatsApp session...' : 'Fetching Live WhatsApp QR...'}
                    </span>
                    <span className="text-[11px] text-slate-500 leading-tight">
                      Waiting for official cryptographic pairing keys from WhatsApp Web...
                    </span>
                  </div>
                )}

                {/* Refresh Overlay / Timer */}
                <div className="mt-2.5 flex items-center justify-between w-full px-1 text-[11px] font-mono text-slate-600">
                  <div className="flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 text-[#25D366]" />
                    <span>Expires: <strong>{qrTimer}s</strong></span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRefreshQr(true)}
                    className="text-[10px] font-sans font-bold text-slate-600 hover:text-[#081428] underline cursor-pointer"
                  >
                    Refresh
                  </button>
                </div>
              </div>

              {/* Instructions List */}
              <div className="space-y-3 text-xs text-[#B0C0D8]">
                <h4 className="font-bold text-white uppercase tracking-wider text-[11px] text-[#C8A147]">
                  How to link on your phone:
                </h4>
                <ol className="space-y-2 text-[11px] leading-relaxed">
                  <li className="flex items-start gap-2">
                    <span className="w-4 h-4 rounded-full bg-[#1E3A66] text-white flex items-center justify-center text-[10px] font-bold shrink-0">1</span>
                    <span>Open <strong>WhatsApp</strong> on your mobile phone</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="w-4 h-4 rounded-full bg-[#1E3A66] text-white flex items-center justify-center text-[10px] font-bold shrink-0">2</span>
                    <span>Tap <strong>Settings</strong> &gt; <strong>Linked Devices</strong></span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="w-4 h-4 rounded-full bg-[#1E3A66] text-white flex items-center justify-center text-[10px] font-bold shrink-0">3</span>
                    <span>Tap <strong>"Link a Device"</strong></span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="w-4 h-4 rounded-full bg-[#1E3A66] text-white flex items-center justify-center text-[10px] font-bold shrink-0">4</span>
                    <span>Point phone camera at this QR code</span>
                  </li>
                </ol>
              </div>
            </div>

            {/* Modal Actions */}
            <div className="flex items-center justify-between gap-3 pt-2">
              <div>
                {qrGatewayStatus === 'connected' && (
                  <button
                    type="button"
                    onClick={handleUnlinkAndScanNew}
                    disabled={isUnlinking}
                    className="px-3.5 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-semibold rounded-md transition-colors flex items-center gap-1.5 cursor-pointer"
                    title="Disconnect and get new QR"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Unlink Session</span>
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => handleRefreshQr(true)}
                disabled={isUnlinking}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs rounded-md transition-colors flex items-center gap-1.5 cursor-pointer ml-auto"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isUnlinking ? 'animate-spin' : ''}`} />
                <span>Refresh QR</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 5. MODAL: START NEW CHAT / CREATE WHATSAPP CONTACT */}
      {isNewChatModalOpen && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-in fade-in duration-200">
          <div className="bg-white border border-[#E8E4DC] rounded-xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-md bg-[#25D366]/20 border border-[#25D366]/40 flex items-center justify-center text-[#25D366]">
                  <MessageSquarePlus className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-heading font-bold text-base text-[#081428]">
                    Start New WhatsApp Chat
                  </h3>
                  <p className="text-xs text-slate-500">
                    Message any client or enter a new contact number
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsNewChatModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleStartNewChat} className="space-y-3.5 pt-2">
              <div>
                <label className="block text-xs font-bold text-[#081428] mb-1">
                  Mobile / WhatsApp Number <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  placeholder="e.g. +971 50 123 4567 or 0501234567"
                  value={newChatPhone}
                  onChange={(e) => setNewChatPhone(e.target.value)}
                  className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#E8E4DC] rounded-lg text-xs font-medium text-[#081428] focus:outline-none focus:border-[#C8A147]"
                  required
                  autoFocus
                />
                <span className="text-[10px] text-slate-400 mt-0.5 block">
                  International format recommended (UAE: +971...)
                </span>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#081428] mb-1">
                  Contact / Client Name <span className="text-slate-400 font-normal">(Optional)</span>
                </label>
                <input
                  type="text"
                  placeholder="e.g. Ahmed Al Mansoor"
                  value={newChatName}
                  onChange={(e) => setNewChatName(e.target.value)}
                  className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#E8E4DC] rounded-lg text-xs font-medium text-[#081428] focus:outline-none focus:border-[#C8A147]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#081428] mb-1">
                  Initial Message <span className="text-slate-400 font-normal">(Optional)</span>
                </label>
                <textarea
                  rows={3}
                  placeholder="e.g. Hello Ahmed, this is FS Advisory regarding your property inquiry..."
                  value={newChatMessage}
                  onChange={(e) => setNewChatMessage(e.target.value)}
                  className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#E8E4DC] rounded-lg text-xs font-medium text-[#081428] focus:outline-none focus:border-[#C8A147] resize-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsNewChatModalOpen(false)}
                  className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingNewChat || !newChatPhone.trim()}
                  className="px-5 py-2 bg-[#25D366] hover:bg-[#1EBE5D] disabled:opacity-50 text-[#081428] font-bold text-xs rounded-lg shadow-xs transition-all flex items-center gap-1.5 cursor-pointer"
                >
                  {isSubmittingNewChat ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>Opening Chat...</span>
                    </>
                  ) : (
                    <>
                      <Send className="w-3.5 h-3.5" />
                      <span>Start Chat</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Lightbox Modal for Image Attachments */}
      {previewImageModal && (
        <div 
          onClick={() => setPreviewImageModal(null)}
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-xs flex items-center justify-center p-4 cursor-pointer animate-in fade-in duration-200"
        >
          <div className="relative max-w-4xl max-h-[90vh] flex flex-col items-center" onClick={(e) => e.stopPropagation()}>
            <div className="w-full flex justify-end pb-2">
              <button
                type="button"
                onClick={() => setPreviewImageModal(null)}
                className="p-1.5 bg-black/60 hover:bg-black/80 text-white rounded-full transition-colors cursor-pointer"
                title="Close preview"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <img
              src={getMediaUrl(previewImageModal)}
              alt="Full size attachment"
              className="max-h-[80vh] max-w-full rounded-lg shadow-2xl object-contain border border-white/10"
            />
          </div>
        </div>
      )}

    </div>
  );
}

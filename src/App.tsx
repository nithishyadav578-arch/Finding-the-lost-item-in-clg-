import { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  Box,
  Camera,
  CheckCircle2,
  Compass,
  FolderOpen,
  Globe,
  LayoutDashboard,
  Loader2,
  LogOut,
  Map as MapIcon,
  Menu,
  Plus,
  ScanSearch,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from './lib/firebase';
import {
  createMatchCase,
  ensureUserProfile,
  loadSampleCampusCases,
  markNotificationRead,
  sortByNewest,
  updateUserCampusRole,
} from './lib/firestoreService';
import { runDetectiveMatcherAgent } from './lib/apiClient';
import {
  ITEM_CATEGORIES,
  type CampusRole,
  type ItemCategory,
  type ItemReport,
  type ItemType,
  type MatchCase,
  type UserNotification,
  type UserProfile,
} from './types/detective';
import { ItemImage } from './components/ItemImage';
import { CampusZoneMap } from './components/CampusZoneMap';
import { CampusDigitalTwin3D } from './components/CampusDigitalTwin3D';
import { GoogleMapsLocationPicker } from './components/GoogleMapsLocationPicker';
import { CameraViewfinder } from './components/CameraViewfinder';
import { ReportItemModal } from './components/ReportItemModal';
import { MatchDetailDrawer } from './components/MatchDetailDrawer';
import { ItemDetailModal } from './components/ItemDetailModal';

type NavTab = 'overview' | '3d-twin' | 'ledger' | 'matches' | 'maps' | 'notifications';

function formatRelativeDate(iso?: string): string {
  if (!iso) return 'Recently';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Recently';
  const diffHours = Math.round((Date.now() - date.getTime()) / 3600000);
  if (diffHours < 1) return 'Under 1h ago';
  if (diffHours < 24) return `${diffHours}h ago`;
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function getMatchStatusLabel(status: MatchCase['status']): { text: string; tone: string } {
  switch (status) {
    case 'potential':
      return { text: 'Needs Verification', tone: 'text-amber-700' };
    case 'verifying':
      return { text: 'Follow-Up Needed', tone: 'text-amber-700' };
    case 'verified':
      return { text: 'Verified · Ready for Pickup', tone: 'text-emerald-700' };
    case 'recovered':
      return { text: 'Recovered', tone: 'text-emerald-800' };
    case 'rejected':
      return { text: 'Dismissed', tone: 'text-slate-500' };
  }
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState('');

  // Live Firestore state
  const [items, setItems] = useState<ItemReport[]>([]);
  const [matches, setMatches] = useState<MatchCase[]>([]);
  const [notifications, setNotifications] = useState<UserNotification[]>([]);
  const [loadingData, setLoadingData] = useState(false);

  // Navigation & UI state
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [reportInitialType, setReportInitialType] = useState<ItemType>('lost');
  const [selectedItem, setSelectedItem] = useState<ItemReport | null>(null);
  const [selectedMatchId, setSelectedMatchId] = useState<string | null>(null);

  // Live Camera quick-launcher state
  const [standaloneCameraOpen, setStandaloneCameraOpen] = useState(false);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'lost' | 'found' | 'recovered'>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | ItemCategory>('all');
  const [zoneFilter, setZoneFilter] = useState<string | null>(null);
  const [matchFilter, setMatchFilter] = useState<'all' | 'active' | 'verified' | 'recovered'>('all');

  // Agent & action states
  const [scanning, setScanning] = useState(false);
  const [seedingDemo, setSeedingDemo] = useState(false);
  const [bannerMessage, setBannerMessage] = useState<{
    tone: 'info' | 'success' | 'error';
    text: string;
  } | null>(null);

  // Google Maps Quota Defense state
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);

  useEffect(() => {
    const handleGmpQuota = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handleGmpQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', handleGmpQuota);
  }, []);

  // 1. Firebase Auth subscription
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (firebaseUser) {
        try {
          const loadedProfile = await ensureUserProfile(firebaseUser);
          setProfile(loadedProfile);
        } catch (err) {
          console.error('Profile initialization error:', err);
        }
      } else {
        setProfile(null);
        setItems([]);
        setMatches([]);
        setNotifications([]);
      }
    });
    return unsubscribe;
  }, []);

  // 2. Real-time Firestore listeners (strictly gated on authReady && uid)
  const uid = user?.uid;
  useEffect(() => {
    if (!authReady || !uid) return;
    setLoadingData(true);

    const itemsQuery = query(
      collection(db, 'items'),
      where('visibility', '==', 'campus'),
      limit(50),
    );
    const unsubItems = onSnapshot(
      itemsQuery,
      (snap) => {
        const rows = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as ItemReport);
        setItems(sortByNewest(rows));
        setLoadingData(false);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'items');
      },
    );

    const matchesQuery = query(
      collection(db, 'matches'),
      where('participantIds', 'array-contains', uid),
      limit(40),
    );
    const unsubMatches = onSnapshot(
      matchesQuery,
      (snap) => {
        const rows = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as MatchCase);
        setMatches(sortByNewest(rows));
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'matches');
      },
    );

    const notifQuery = query(
      collection(db, 'notifications'),
      where('recipientId', '==', uid),
      limit(40),
    );
    const unsubNotifs = onSnapshot(
      notifQuery,
      (snap) => {
        const rows = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as UserNotification);
        setNotifications(sortByNewest(rows));
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'notifications');
      },
    );

    return () => {
      unsubItems();
      unsubMatches();
      unsubNotifs();
    };
  }, [authReady, uid]);

  // Derived indexes & counts
  const itemsById = useMemo(() => new Map(items.map((item) => [item.id, item])), [items]);
  const selectedMatch = useMemo(
    () => matches.find((m) => m.id === selectedMatchId) ?? null,
    [matches, selectedMatchId],
  );

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications],
  );

  const metrics = useMemo(() => {
    const openLost = items.filter((i) => i.type === 'lost' && i.status !== 'recovered').length;
    const openFound = items.filter((i) => i.type === 'found' && i.status !== 'recovered').length;
    const activeMatches = matches.filter(
      (m) => m.status === 'potential' || m.status === 'verifying' || m.status === 'verified',
    ).length;
    const recoveredCount = matches.filter((m) => m.status === 'recovered').length;
    return { openLost, openFound, activeMatches, recoveredCount };
  }, [items, matches]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (typeFilter === 'lost' && (item.type !== 'lost' || item.status === 'recovered')) return false;
      if (typeFilter === 'found' && (item.type !== 'found' || item.status === 'recovered')) return false;
      if (typeFilter === 'recovered' && item.status !== 'recovered') return false;
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (zoneFilter && item.locationZone !== zoneFilter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.locationZone.toLowerCase().includes(q) ||
        item.primaryColor.toLowerCase().includes(q) ||
        item.brandOrModel.toLowerCase().includes(q)
      );
    });
  }, [items, searchQuery, typeFilter, categoryFilter, zoneFilter]);

  const filteredMatches = useMemo(() => {
    return matches.filter((m) => {
      if (matchFilter === 'active') return m.status === 'potential' || m.status === 'verifying';
      if (matchFilter === 'verified') return m.status === 'verified';
      if (matchFilter === 'recovered') return m.status === 'recovered';
      return true;
    });
  }, [matches, matchFilter]);

  // Actions
  async function handleGoogleSignIn() {
    setAuthError('');
    setSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Google sign-in was cancelled or failed.');
    } finally {
      setSigningIn(false);
    }
  }

  async function handleSignOut() {
    await signOut(auth);
    setSelectedMatchId(null);
    setSelectedItem(null);
  }

  async function handleRoleChange(role: CampusRole) {
    if (!user) return;
    await updateUserCampusRole(user.uid, role);
    setProfile((prev) => (prev ? { ...prev, campusRole: role } : prev));
  }

  async function handleLoadSampleCases() {
    if (!user || seedingDemo) return;
    setSeedingDemo(true);
    setBannerMessage({
      tone: 'info',
      text: 'Sealing private forensic clues and loading 8 campus Lost & Found reports with photos...',
    });
    try {
      await loadSampleCampusCases(user);
      setProfile((prev) => (prev ? { ...prev, demoSeeded: true } : prev));
      setBannerMessage({
        tone: 'success',
        text: 'Loaded 8 realistic campus reports. Click "Run Detective Scan" to match them automatically.',
      });
    } catch (err) {
      setBannerMessage({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Failed to load sample campus cases.',
      });
    } finally {
      setSeedingDemo(false);
    }
  }

  async function runDetectiveScan(focusItem?: ItemReport, poolOverride?: ItemReport[]) {
    if (!user || scanning) return;
    const pool = poolOverride ?? items;
    const openLost = pool.filter((i) => i.type === 'lost' && i.status !== 'recovered' && i.status !== 'archived');
    const openFound = pool.filter((i) => i.type === 'found' && i.status !== 'recovered' && i.status !== 'archived');

    const lostSubset = focusItem?.type === 'lost' ? [focusItem] : openLost;
    const foundSubset = focusItem?.type === 'found' ? [focusItem] : openFound;

    if (lostSubset.length === 0 || foundSubset.length === 0) {
      setBannerMessage({
        tone: 'info',
        text: 'Need at least one active Lost report and one active Found report to run a detective scan.',
      });
      return;
    }

    setScanning(true);
    setBannerMessage({
      tone: 'info',
      text: 'AI Detective analyzing 3D coordinates, multimodal imagery, building proximity, and synthesizing verification questions...',
    });

    try {
      const existingPairs = matches.map((m) => ({
        lostItemId: m.lostItemId,
        foundItemId: m.foundItemId,
      }));

      const candidateResults = await runDetectiveMatcherAgent({
        lostItems: lostSubset,
        foundItems: foundSubset,
        existingPairs,
      });

      if (candidateResults.length === 0) {
        setBannerMessage({
          tone: 'info',
          text: 'Detective scan completed. No new high-confidence matches were identified among unlinked items.',
        });
        return;
      }

      const poolById = new Map(pool.map((i) => [i.id, i]));
      const createdMatches: MatchCase[] = [];

      for (const candidate of candidateResults) {
        const lostItem = poolById.get(candidate.lostItemId);
        const foundItem = poolById.get(candidate.foundItemId);
        if (!lostItem || !foundItem) continue;
        const created = await createMatchCase(user, lostItem, foundItem, candidate);
        createdMatches.push(created);
      }

      setBannerMessage({
        tone: 'success',
        text: `Detective scan identified ${createdMatches.length} new match${createdMatches.length === 1 ? '' : 'es'} with ownership verification passes.`,
      });

      if (createdMatches.length > 0) {
        setActiveTab('matches');
        if (focusItem) {
          setSelectedMatchId(createdMatches[0].id);
        }
      }
    } catch (err) {
      setBannerMessage({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Detective scan encountered an error.',
      });
    } finally {
      setScanning(false);
    }
  }

  async function handleItemCreated(newItem: ItemReport) {
    const nextPool = [newItem, ...items.filter((i) => i.id !== newItem.id)];
    setBannerMessage({
      tone: 'success',
      text: `Filed "${newItem.title}". Running autonomous detective scan against campus reports...`,
    });
    await runDetectiveScan(newItem, nextPool);
  }

  // ==========================================================================
  // Loading Gate
  // ==========================================================================
  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center">
        <div className="flex items-center gap-3 text-sm text-slate-400">
          <Loader2 className="w-5 h-5 animate-spin text-blue-500" />
          <span>Loading TraceDesk 3D Campus Detective...</span>
        </div>
      </div>
    );
  }

  // ==========================================================================
  // Signed-Out Landing Screen
  // ==========================================================================
  if (!user) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex flex-col">
        {/* Strict 3-Zone Top Bar */}
        <header className="border-b border-slate-800 bg-slate-950/80 backdrop-blur sticky top-0 z-30">
          <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
            <a
              href="#top"
              className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0 flex items-center gap-2"
            >
              <Box className="w-5 h-5 text-blue-500" />
              <span>TraceDesk 3D</span>
            </a>

            <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-400">
              <a href="#twin" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
                3D Digital Twin
              </a>
              <a href="#camera" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
                Live Camera Intake
              </a>
              <a href="#maps" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
                Google Maps GPS
              </a>
              <a href="#agents" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
                AI Detective
              </a>
            </nav>

            <div className="shrink-0">
              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={signingIn}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 shadow-lg"
              >
                {signingIn && <Loader2 className="w-4 h-4 animate-spin" />}
                Sign in with Google
              </button>
            </div>
          </div>
        </header>

        <main id="top" className="flex-1">
          {/* Hero Section */}
          <section className="max-w-7xl mx-auto px-6 py-16 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
            <div className="lg:col-span-6 space-y-5">
              <p className="text-xs font-semibold text-blue-400 tracking-wider uppercase">
                3D Digital Twin · On-Site Camera · Google Maps GPS
              </p>
              <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-white leading-[1.1] [text-wrap:balance]">
                3D Lost &amp; Found Detective Platform
              </h1>
              <p className="text-base text-slate-400 leading-relaxed max-w-xl">
                Explore an interactive 3D digital-twin campus with realistic architectural PBR lighting,
                capture live camera evidence on-site with real-time video preview, pinpoint exact Google Maps GPS
                coordinates, and let multi-agent AI verify ownership before issuing pickup passes.
              </p>

              <div className="pt-2 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={handleGoogleSignIn}
                  disabled={signingIn}
                  className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-50 rounded-xl transition-all shadow-xl shadow-blue-600/20 whitespace-nowrap shrink-0"
                >
                  {signingIn && <Loader2 className="w-4 h-4 animate-spin" />}
                  Launch 3D Campus Experience
                </button>
              </div>

              {authError && (
                <p className="text-xs text-red-400 bg-red-950/60 border border-red-800 rounded-lg px-3.5 py-2.5 max-w-md">
                  {authError}
                </p>
              )}
            </div>

            {/* Visual Hero Showcase */}
            <div id="twin" className="lg:col-span-6 relative rounded-2xl overflow-hidden border border-slate-800 shadow-2xl aspect-[16/10] bg-slate-900">
              <img
                src="/src/assets/images/item_headphones_case_1796895737137.jpg"
                alt="Documentary found headphones in Alder Main Library"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/30 to-transparent p-6 flex flex-col justify-end">
                <span className="font-mono text-xs text-cyan-400">3D DIGITAL TWIN + REAL EVIDENCE</span>
                <span className="text-sm font-medium text-white mt-1">
                  Multimodal analysis cross-references live photographs with campus building spatial coordinates.
                </span>
              </div>
            </div>
          </section>
        </main>
      </div>
    );
  }

  // ==========================================================================
  // Signed-In Workspace
  // ==========================================================================
  const navItems: Array<{
    id: NavTab;
    label: string;
    icon: typeof LayoutDashboard;
    count?: number;
  }> = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: '3d-twin', label: '3D Campus Twin', icon: Box },
    { id: 'ledger', label: 'Item Ledger', icon: FolderOpen, count: items.length },
    { id: 'matches', label: 'Detective Matches', icon: ShieldCheck, count: metrics.activeMatches },
    { id: 'maps', label: 'Google Maps GPS', icon: Globe },
    { id: 'notifications', label: 'Notifications', icon: Bell, count: unreadCount },
  ];

  const activeTabLabel = navItems.find((n) => n.id === activeTab)?.label ?? 'Overview';

  return (
    <div className="min-h-screen bg-slate-900 text-slate-100 flex">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 bg-slate-950 border-r border-slate-800 fixed inset-y-0 left-0 z-20">
        <div className="h-16 px-6 flex items-center border-b border-slate-800">
          <button
            type="button"
            onClick={() => setActiveTab('overview')}
            className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0 flex items-center gap-2"
          >
            <Box className="w-5 h-5 text-blue-500" />
            <span>TraceDesk 3D</span>
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-blue-600/20 text-blue-400 border border-blue-500/30'
                    : 'text-slate-400 hover:bg-slate-900 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {typeof item.count === 'number' && item.count > 0 && (
                  <span
                    className={`font-mono-tabular text-xs ${
                      item.id === 'notifications' && unreadCount > 0
                        ? 'font-semibold text-blue-400'
                        : 'text-slate-500'
                    }`}
                  >
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* User Account Footer */}
        <div className="p-4 border-t border-slate-800 space-y-3">
          <div className="min-w-0">
            <div className="text-sm font-semibold text-white truncate">
              {profile?.displayName || user.displayName || 'Campus Member'}
            </div>
            <div className="text-xs text-slate-400 truncate">{user.email}</div>
          </div>

          <div className="flex items-center justify-between gap-2">
            <label htmlFor="role-select" className="text-xs text-slate-400">
              Role
            </label>
            <select
              id="role-select"
              value={profile?.campusRole ?? 'student'}
              onChange={(e) => handleRoleChange(e.target.value as CampusRole)}
              className="text-xs bg-slate-900 border border-slate-700 rounded-md px-2 py-1 text-slate-300 focus:outline-none focus:border-blue-500"
            >
              <option value="student">Student</option>
              <option value="staff">Staff</option>
              <option value="security">Campus Security</option>
            </select>
          </div>

          <button
            type="button"
            onClick={handleSignOut}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-400 hover:text-white hover:bg-slate-900 border border-slate-800 rounded-lg transition-colors whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden bg-slate-950/80 backdrop-blur-xs flex">
          <div className="w-64 bg-slate-950 h-full flex flex-col border-r border-slate-800">
            <div className="h-16 px-5 flex items-center justify-between border-b border-slate-800">
              <span className="font-display text-lg font-bold text-white">TraceDesk 3D</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-2 text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center justify-between px-3.5 py-2.5 text-sm font-medium rounded-lg ${
                      active ? 'bg-blue-600/20 text-blue-400' : 'text-slate-400 hover:bg-slate-900'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="w-4 h-4" />
                      {item.label}
                    </span>
                    {typeof item.count === 'number' && item.count > 0 && (
                      <span className="font-mono-tabular text-xs text-slate-500">{item.count}</span>
                    )}
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-800">
              <button
                type="button"
                onClick={handleSignOut}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-400 border border-slate-800 rounded-lg"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            </div>
          </div>
          <div className="flex-1" onClick={() => setMobileMenuOpen(false)} />
        </div>
      )}

      {/* Main Content Viewport */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Google Maps Quota Defense Banner (Case A) */}
        {gmpQuotaExceeded && (
          <div className="bg-amber-500/20 border-b border-amber-500/40 text-amber-200 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm backdrop-blur">
            <span>
              Google Maps Platform quota reached. If you are the app owner, visit{' '}
              <a
                href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
                target="_blank"
                rel="noopener noreferrer"
                className="underline font-semibold text-amber-300 hover:text-amber-100"
              >
                maps developer site
              </a>{' '}
              for instructions to update your account.
            </span>
          </div>
        )}

        {/* Top Header */}
        <header className="h-16 bg-slate-950/80 backdrop-blur border-b border-slate-800 px-4 sm:px-8 flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-400 hover:text-white rounded-lg"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0 truncate">
              <span className="text-slate-500 hidden sm:inline">3D Campus Intelligence</span>
              <span className="text-slate-600 hidden sm:inline">/</span>
              <h1 className="font-semibold text-white truncate">{activeTabLabel}</h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {/* Quick Live Camera Launcher */}
            <button
              type="button"
              onClick={() => setStandaloneCameraOpen(true)}
              className="inline-flex items-center gap-2 px-3 py-2 text-xs sm:text-sm font-medium text-slate-300 bg-slate-900 border border-slate-700 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
              title="Open working camera to snap on-site evidence"
            >
              <Camera className="w-4 h-4 text-cyan-400" />
              <span className="hidden sm:inline">Live Camera</span>
            </button>

            <button
              type="button"
              onClick={() => runDetectiveScan()}
              disabled={scanning || items.length < 2}
              className="inline-flex items-center gap-2 px-3 py-2 text-xs sm:text-sm font-medium text-slate-300 bg-slate-900 border border-slate-700 hover:bg-slate-800 disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              {scanning ? (
                <Loader2 className="w-4 h-4 animate-spin text-blue-400" />
              ) : (
                <ScanSearch className="w-4 h-4 text-blue-400" />
              )}
              <span className="hidden sm:inline">
                {scanning ? 'Scanning...' : 'Run Detective'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setReportInitialType('lost');
                setReportModalOpen(true);
              }}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs sm:text-sm font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap shrink-0 shadow"
            >
              <Plus className="w-4 h-4" />
              Report Item
            </button>
          </div>
        </header>

        {/* Main Content Area */}
        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-8 py-8 space-y-8">
          {bannerMessage && (
            <div
              className={`px-4 py-3 rounded-xl border text-xs sm:text-sm flex items-center justify-between gap-4 ${
                bannerMessage.tone === 'success'
                  ? 'bg-emerald-950/70 border-emerald-800 text-emerald-200'
                  : bannerMessage.tone === 'error'
                    ? 'bg-red-950/70 border-red-800 text-red-200'
                    : 'bg-blue-950/70 border-blue-800 text-blue-200'
              }`}
            >
              <div className="flex items-center gap-2.5">
                {scanning && <Loader2 className="w-4 h-4 animate-spin shrink-0" />}
                <span>{bannerMessage.text}</span>
              </div>
              <button
                type="button"
                onClick={() => setBannerMessage(null)}
                className="p-1 opacity-70 hover:opacity-100 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* ================================================================
              TAB 1: OVERVIEW & 3D SPOTLIGHT
              ================================================================ */}
          {activeTab === 'overview' && (
            <div className="space-y-8">
              {/* 4-Column Flat KPI Strip */}
              <section className="grid grid-cols-2 lg:grid-cols-4 bg-slate-950 border border-slate-800 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-800">
                <div className="p-5">
                  <div className="text-xs font-medium text-slate-400">Active Lost Reports</div>
                  <div className="font-mono-tabular text-3xl font-semibold text-red-400 mt-1">
                    {metrics.openLost}
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">Awaiting campus match</div>
                </div>
                <div className="p-5">
                  <div className="text-xs font-medium text-slate-400">Found Custody Items</div>
                  <div className="font-mono-tabular text-3xl font-semibold text-blue-400 mt-1">
                    {metrics.openFound}
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">Secured at campus desks</div>
                </div>
                <div className="p-5">
                  <div className="text-xs font-medium text-slate-400">AI Detective Matches</div>
                  <div className="font-mono-tabular text-3xl font-semibold text-cyan-400 mt-1">
                    {metrics.activeMatches}
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">Linked for verification</div>
                </div>
                <div className="p-5">
                  <div className="text-xs font-medium text-slate-400">Verified Recoveries</div>
                  <div className="font-mono-tabular text-3xl font-semibold text-emerald-400 mt-1">
                    {metrics.recoveredCount}
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">Returned to owners</div>
                </div>
              </section>

              {/* 3D Campus Digital Twin Centerpiece */}
              <section className="space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-lg font-semibold text-white flex items-center gap-2">
                      <Box className="w-5 h-5 text-blue-400" />
                      <span>Realistic 3D Campus Digital Twin</span>
                    </h2>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Interact in 3D: rotate, zoom, switch lighting modes, and click on buildings or pins.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {!profile?.demoSeeded && (
                      <button
                        type="button"
                        onClick={handleLoadSampleCases}
                        disabled={seedingDemo}
                        className="text-xs text-blue-400 hover:text-blue-300 font-medium underline underline-offset-2 whitespace-nowrap"
                      >
                        {seedingDemo ? 'Loading...' : 'Load Sample Campus Cases'}
                      </button>
                    )}
                  </div>
                </div>

                <CampusDigitalTwin3D
                  items={items}
                  selectedZone={zoneFilter}
                  onSelectZone={setZoneFilter}
                  onSelectItem={(item) => setSelectedItem(item)}
                />
              </section>

              {/* Active Matches Summary */}
              {matches.length > 0 && (
                <section className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-base font-semibold text-white">Active Detective Matches</h3>
                    <button
                      type="button"
                      onClick={() => setActiveTab('matches')}
                      className="text-xs text-blue-400 hover:text-blue-300 font-medium"
                    >
                      View all ({matches.length})
                    </button>
                  </div>

                  <div className="bg-slate-950 border border-slate-800 rounded-xl divide-y divide-slate-800">
                    {matches.slice(0, 3).map((m) => {
                      const st = getMatchStatusLabel(m.status);
                      return (
                        <div
                          key={m.id}
                          className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-slate-900/60 transition-colors"
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex items-center gap-2 text-xs">
                              <span className="font-mono-tabular font-semibold text-cyan-400">
                                {m.confidenceScore}% Match
                              </span>
                              <span className="text-slate-600">·</span>
                              <span className={`font-medium ${st.tone}`}>{st.text}</span>
                              {m.handoffCode && (
                                <>
                                  <span className="text-slate-600">·</span>
                                  <span className="font-mono text-emerald-400 font-bold">
                                    Code: {m.handoffCode}
                                  </span>
                                </>
                              )}
                            </div>
                            <h4 className="text-sm font-semibold text-white truncate">
                              {m.lostItemTitle}{' '}
                              <span className="text-slate-500 font-normal">matched with</span>{' '}
                              {m.foundItemTitle}
                            </h4>
                            <p className="text-xs text-slate-400 line-clamp-1">{m.reasoning}</p>
                          </div>

                          <button
                            type="button"
                            onClick={() => setSelectedMatchId(m.id)}
                            className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap shrink-0 shadow"
                          >
                            {m.status === 'verified'
                              ? 'View Pickup Pass'
                              : m.status === 'recovered'
                                ? 'View Closed Case'
                                : 'Verify Ownership'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}
            </div>
          )}

          {/* ================================================================
              TAB 2: FULL 3D CAMPUS TWIN
              ================================================================ */}
          {activeTab === '3d-twin' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-semibold text-white flex items-center gap-2">
                    <Box className="w-5 h-5 text-blue-400" />
                    <span>3D Campus Digital Twin &amp; Spatial Sonar</span>
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Full-viewport 3D campus twin. Use the bottom dock to toggle viewpoints, lighting, and sonar.
                  </p>
                </div>
              </div>

              <CampusDigitalTwin3D
                items={items}
                selectedZone={zoneFilter}
                onSelectZone={setZoneFilter}
                onSelectItem={(item) => setSelectedItem(item)}
              />
            </div>
          )}

          {/* ================================================================
              TAB 3: ITEM LEDGER
              ================================================================ */}
          {activeTab === 'ledger' && (
            <div className="space-y-6">
              {/* Filter Bar */}
              <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[240px]">
                  <div className="relative flex-1 min-w-[200px] max-w-sm">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search items, colors, or buildings..."
                      className="w-full pl-9 pr-3 py-2 text-sm bg-slate-900 border border-slate-700 rounded-lg text-white focus:outline-none focus:border-blue-500"
                    />
                  </div>

                  <div className="inline-flex p-1 bg-slate-900 rounded-lg border border-slate-800">
                    {(['all', 'lost', 'found', 'recovered'] as const).map((tab) => (
                      <button
                        key={tab}
                        type="button"
                        onClick={() => setTypeFilter(tab)}
                        className={`px-3 py-1 text-xs font-medium rounded-md capitalize transition-colors whitespace-nowrap shrink-0 ${
                          typeFilter === tab
                            ? 'bg-blue-600 text-white shadow-xs'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        {tab}
                      </button>
                    ))}
                  </div>

                  <select
                    aria-label="Filter by category"
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value as 'all' | ItemCategory)}
                    className="px-3 py-2 text-xs font-medium bg-slate-900 border border-slate-700 rounded-lg text-slate-300 focus:outline-none focus:border-blue-500"
                  >
                    <option value="all">All Categories</option>
                    {ITEM_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Items Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                {filteredItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedItem(item)}
                    className="text-left bg-slate-950 border border-slate-800 rounded-xl overflow-hidden hover:border-slate-700 transition-colors flex flex-col group shadow"
                  >
                    <ItemImage
                      src={item.imageUrl}
                      alt={item.title}
                      category={item.category}
                      className="aspect-[16/10]"
                    />
                    <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
                      <div>
                        <div className="flex items-center gap-2 text-xs">
                          <span
                            className={
                              item.type === 'lost'
                                ? 'font-semibold text-red-400'
                                : 'font-semibold text-blue-400'
                            }
                          >
                            {item.type === 'lost' ? 'Lost' : 'Found'}
                          </span>
                          <span className="text-slate-600">·</span>
                          <span className="truncate text-slate-400">{item.category}</span>
                          <span className="text-slate-600">·</span>
                          <span className="font-mono-tabular text-slate-500 shrink-0">
                            {formatRelativeDate(item.eventTimestamp)}
                          </span>
                        </div>
                        <h3 className="text-sm font-semibold text-white mt-1 line-clamp-1 group-hover:text-blue-400 transition-colors">
                          {item.title}
                        </h3>
                        <p className="text-xs text-slate-400 mt-1 line-clamp-2 leading-relaxed">
                          {item.description}
                        </p>
                      </div>

                      <div className="pt-2.5 border-t border-slate-800/80 flex items-center justify-between gap-2 text-xs text-slate-400 font-mono">
                        <span className="truncate">{item.locationZone}</span>
                        {item.lat && item.lng && (
                          <span className="text-[11px] text-cyan-400">
                            {item.lat.toFixed(4)}, {item.lng.toFixed(4)}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* ================================================================
              TAB 4: DETECTIVE MATCHES
              ================================================================ */}
          {activeTab === 'matches' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="inline-flex p-1 bg-slate-950 rounded-lg border border-slate-800">
                  {(
                    [
                      { id: 'all', label: 'All Cases' },
                      { id: 'active', label: 'Needs Verification' },
                      { id: 'verified', label: 'Verified & Ready' },
                      { id: 'recovered', label: 'Recovered' },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setMatchFilter(f.id)}
                      className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                        matchFilter === f.id
                          ? 'bg-blue-600 text-white shadow-xs'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => runDetectiveScan()}
                  disabled={scanning}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 shadow"
                >
                  {scanning ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <ScanSearch className="w-3.5 h-3.5" />
                  )}
                  Scan for Matches
                </button>
              </div>

              {filteredMatches.length === 0 ? (
                <div className="bg-slate-950 border border-slate-800 rounded-xl p-10 text-center text-slate-400">
                  <ShieldCheck className="w-8 h-8 text-slate-600 mx-auto mb-3 stroke-[1.5]" />
                  <p className="text-sm font-semibold text-white">No matches found in this filter</p>
                  <p className="text-xs text-slate-500 mt-1">Run an AI detective scan to analyze reports.</p>
                </div>
              ) : (
                <div className="space-y-4">
                  {filteredMatches.map((m) => {
                    const st = getMatchStatusLabel(m.status);
                    return (
                      <div
                        key={m.id}
                        className="bg-slate-950 border border-slate-800 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-6 shadow"
                      >
                        <div className="space-y-2 flex-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-mono text-cyan-400 font-semibold">
                              {m.confidenceScore}% Match
                            </span>
                            <span className="text-slate-600">·</span>
                            <span className={`font-medium ${st.tone}`}>{st.text}</span>
                            {m.handoffCode && (
                              <>
                                <span className="text-slate-600">·</span>
                                <span className="font-mono text-emerald-400 font-bold">
                                  Claim Code: {m.handoffCode}
                                </span>
                              </>
                            )}
                          </div>

                          <h3 className="text-base font-semibold text-white">
                            {m.lostItemTitle}{' '}
                            <span className="text-slate-500 font-normal">↔</span> {m.foundItemTitle}
                          </h3>

                          <p className="text-xs text-slate-400 leading-relaxed">{m.reasoning}</p>

                          <div className="flex flex-wrap items-center gap-3 text-xs font-mono text-slate-400 pt-1">
                            <span className="text-cyan-400 font-semibold">Visual: {m.visualScore}%</span>
                            <span className="text-blue-400">Logo: {m.logoMatchScore ?? m.visualScore}%</span>
                            <span className="text-indigo-400">Color: {m.colorMatchScore ?? m.visualScore}%</span>
                            <span>Text: {m.textScore}%</span>
                            <span>Location: {m.locationScore}%</span>
                            <span>Timeline: {m.timeScore}%</span>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => setSelectedMatchId(m.id)}
                          className="px-5 py-2.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap shrink-0 shadow"
                        >
                          {m.status === 'verified'
                            ? 'Open Recovery Pass'
                            : m.status === 'recovered'
                              ? 'Inspect Closed Case'
                              : 'Verify Ownership'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ================================================================
              TAB 5: GOOGLE MAPS GPS LOCATION PINPOINT
              ================================================================ */}
          {activeTab === 'maps' && (
            <div className="space-y-6">
              <div>
                <h2 className="text-lg font-semibold text-white flex items-center gap-2">
                  <Globe className="w-5 h-5 text-blue-400" />
                  <span>Google Maps GPS Location Navigator</span>
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Pinpoint exact real-world GPS coordinates on satellite or roadmap view.
                </p>
              </div>

              <div className="bg-slate-950 border border-slate-800 rounded-xl p-5 space-y-4">
                <GoogleMapsLocationPicker
                  selectedZoneName={zoneFilter || 'Alder Main Library'}
                  onSelectCoordinates={(lat, lng, zone) => {
                    setZoneFilter(zone.name);
                    setBannerMessage({
                      tone: 'info',
                      text: `Coordinates pinpointed: ${lat.toFixed(5)}, ${lng.toFixed(5)} near ${zone.name}`,
                    });
                  }}
                  className="h-96"
                />
              </div>

              {/* 2D Schematic Campus Map Backup */}
              <div className="bg-slate-950 border border-slate-800 rounded-xl p-5">
                <h3 className="text-sm font-semibold text-white mb-3">Campus Schematic Overview</h3>
                <CampusZoneMap
                  items={items}
                  matches={matches}
                  selectedZone={zoneFilter}
                  onSelectZone={setZoneFilter}
                />
              </div>
            </div>
          )}

          {/* ================================================================
              TAB 6: NOTIFICATIONS
              ================================================================ */}
          {activeTab === 'notifications' && (
            <div className="space-y-4">
              {notifications.length === 0 ? (
                <div className="bg-slate-950 border border-slate-800 rounded-xl p-10 text-center text-slate-400">
                  <Bell className="w-8 h-8 text-slate-600 mx-auto mb-3 stroke-[1.5]" />
                  <p className="text-sm font-semibold text-white">No notifications yet</p>
                  <p className="text-xs text-slate-500 mt-1">
                    When the AI Detective identifies matches or verifies ownership, alerts appear here.
                  </p>
                </div>
              ) : (
                <div className="bg-slate-950 border border-slate-800 rounded-xl divide-y divide-slate-800">
                  {notifications.map((n) => (
                    <div
                      key={n.id}
                      className={`p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                        n.read ? 'bg-slate-950' : 'bg-blue-950/30'
                      }`}
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 text-xs">
                          <span
                            className={
                              n.read ? 'text-slate-500 font-medium' : 'text-blue-400 font-semibold'
                            }
                          >
                            {n.read ? 'Read' : 'New Alert'}
                          </span>
                          <span className="text-slate-600">·</span>
                          <span className="text-slate-400 capitalize">{n.type.replace('_', ' ')}</span>
                        </div>
                        <h4 className="text-sm font-semibold text-white">{n.title}</h4>
                        <p className="text-xs text-slate-400 leading-relaxed">{n.message}</p>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        {n.matchId && (
                          <button
                            type="button"
                            onClick={async () => {
                              if (!n.read) await markNotificationRead(n.id);
                              setSelectedMatchId(n.matchId);
                            }}
                            className="px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors whitespace-nowrap shrink-0 shadow"
                          >
                            Open Case
                          </button>
                        )}
                        {!n.read && (
                          <button
                            type="button"
                            onClick={() => markNotificationRead(n.id)}
                            className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-slate-400 hover:text-white border border-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Mark Read
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </main>
      </div>

      {/* Slide-over Report Form Modal with working camera & Google Maps */}
      <ReportItemModal
        open={reportModalOpen}
        initialType={reportInitialType}
        user={user}
        onClose={() => setReportModalOpen(false)}
        onCreated={handleItemCreated}
      />

      {/* Standalone Live Camera Viewfinder */}
      {standaloneCameraOpen && (
        <CameraViewfinder
          onCapture={(dataUrl) => {
            setStandaloneCameraOpen(false);
            setReportInitialType('found');
            setReportModalOpen(true);
            setBannerMessage({
              tone: 'success',
              text: 'Photo captured! Vision Agent is ready to extract attributes for your report.',
            });
          }}
          onClose={() => setStandaloneCameraOpen(false)}
        />
      )}

      {/* Item Detail Modal */}
      <ItemDetailModal
        item={selectedItem}
        user={user}
        scanning={scanning}
        onClose={() => setSelectedItem(null)}
        onScanSingleItem={async (item) => {
          setSelectedItem(null);
          await runDetectiveScan(item);
        }}
        onDeleted={() => {
          setBannerMessage({ tone: 'info', text: 'Report removed from campus ledger.' });
        }}
      />

      {/* Ownership Verification & Recovery Desk Drawer */}
      <MatchDetailDrawer
        match={selectedMatch}
        lostItem={selectedMatch ? itemsById.get(selectedMatch.lostItemId) : undefined}
        foundItem={selectedMatch ? itemsById.get(selectedMatch.foundItemId) : undefined}
        user={user}
        onClose={() => setSelectedMatchId(null)}
        onUpdated={() => {
          setBannerMessage({
            tone: 'success',
            text: 'Case updated and synchronized with Campus Recovery records.',
          });
        }}
      />
    </div>
  );
}

export type ItemType = 'lost' | 'found';
export type ItemStatus = 'open' | 'matched' | 'recovered' | 'archived';
export type ItemVisibility = 'campus' | 'private';
export type CampusRole = 'student' | 'staff' | 'security';

export type ItemCategory =
  | 'Electronics'
  | 'Wallets & IDs'
  | 'Keys & Lanyards'
  | 'Bags & Sleeves'
  | 'Bottles & Gear'
  | 'Books & Notes'
  | 'Accessories'
  | 'Other';

export type MatchStatus = 'potential' | 'verifying' | 'verified' | 'rejected' | 'recovered';

export type NotificationType =
  | 'match_found'
  | 'verification_requested'
  | 'ownership_verified'
  | 'handoff_ready'
  | 'item_recovered';

export const ITEM_CATEGORIES: ItemCategory[] = [
  'Electronics',
  'Wallets & IDs',
  'Keys & Lanyards',
  'Bags & Sleeves',
  'Bottles & Gear',
  'Books & Notes',
  'Accessories',
  'Other',
];

export interface CampusZone {
  id: string;
  name: string;
  shortCode: string;
  buildingGroup: string;
  recoveryDesk: string;
  lat: number;
  lng: number;
  worldX: number; // 3D Three.js world space coordinates
  worldZ: number;
  buildingHeight: number;
  colorHex: string;
  accentColorHex: string;
  footprintWidth: number;
  footprintDepth: number;
  x: number; // percentage on 2D schematic (0-100)
  y: number; // percentage on 2D schematic (0-100)
}

// Center reference for campus: 37.4275, -122.1697
export const CAMPUS_ZONES: CampusZone[] = [
  {
    id: 'main-library',
    name: 'Alder Main Library',
    shortCode: 'LIB',
    buildingGroup: 'North Academic Quad',
    recoveryDesk: 'Alder Library Ground Circulation Desk',
    lat: 37.4276,
    lng: -122.1668,
    worldX: -36,
    worldZ: -34,
    buildingHeight: 14,
    colorHex: '#334155',
    accentColorHex: '#38bdf8',
    footprintWidth: 24,
    footprintDepth: 20,
    x: 24,
    y: 26,
  },
  {
    id: 'student-union',
    name: 'Westgate Student Union',
    shortCode: 'WGU',
    buildingGroup: 'Central Commons',
    recoveryDesk: 'Student Union Info & Recovery Desk (Room 104)',
    lat: 37.4248,
    lng: -122.1706,
    worldX: 6,
    worldZ: 4,
    buildingHeight: 11,
    colorHex: '#1e293b',
    accentColorHex: '#f59e0b',
    footprintWidth: 26,
    footprintDepth: 22,
    x: 52,
    y: 44,
  },
  {
    id: 'science-hall',
    name: 'Barton Science Hall',
    shortCode: 'SCI',
    buildingGroup: 'East STEM Wing',
    recoveryDesk: 'Barton Hall Atrium Security Kiosk',
    lat: 37.4294,
    lng: -122.1738,
    worldX: 42,
    worldZ: -28,
    buildingHeight: 18,
    colorHex: '#0f172a',
    accentColorHex: '#10b981',
    footprintWidth: 22,
    footprintDepth: 24,
    x: 78,
    y: 30,
  },
  {
    id: 'central-courtyard',
    name: 'Founders Stone Courtyard',
    shortCode: 'CTY',
    buildingGroup: 'Central Commons',
    recoveryDesk: 'Student Union Info & Recovery Desk (Room 104)',
    lat: 37.4292,
    lng: -122.1697,
    worldX: -12,
    worldZ: 28,
    buildingHeight: 4,
    colorHex: '#475569',
    accentColorHex: '#e2e8f0',
    footprintWidth: 28,
    footprintDepth: 28,
    x: 42,
    y: 62,
  },
  {
    id: 'engineering-center',
    name: 'Keller Engineering Center',
    shortCode: 'ENG',
    buildingGroup: 'East STEM Wing',
    recoveryDesk: 'Keller 1st Floor Dispatch Office',
    lat: 37.4278,
    lng: -122.1742,
    worldX: 40,
    worldZ: 36,
    buildingHeight: 16,
    colorHex: '#1e293b',
    accentColorHex: '#6366f1',
    footprintWidth: 24,
    footprintDepth: 20,
    x: 76,
    y: 68,
  },
  {
    id: 'lecture-complex',
    name: 'Meridian Lecture Hall',
    shortCode: 'MLH',
    buildingGroup: 'South Academic Walk',
    recoveryDesk: 'Campus Safety Central Office (Meridian West)',
    lat: 37.4285,
    lng: -122.1718,
    worldX: -40,
    worldZ: 42,
    buildingHeight: 13,
    colorHex: '#334155',
    accentColorHex: '#ec4899',
    footprintWidth: 22,
    footprintDepth: 20,
    x: 22,
    y: 72,
  },
  {
    id: 'athletic-pavilion',
    name: 'Northfield Rec Pavilion',
    shortCode: 'REC',
    buildingGroup: 'West Campus',
    recoveryDesk: 'Rec Pavilion Front Check-In Desk',
    lat: 37.4260,
    lng: -122.1620,
    worldX: -56,
    worldZ: -4,
    buildingHeight: 12,
    colorHex: '#1e293b',
    accentColorHex: '#14b8a6',
    footprintWidth: 26,
    footprintDepth: 26,
    x: 12,
    y: 48,
  },
];

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  campusRole: CampusRole;
  demoSeeded: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ItemReport {
  id: string;
  reporterId: string;
  reporterName: string;
  type: ItemType;
  status: ItemStatus;
  visibility: ItemVisibility;
  title: string;
  category: ItemCategory;
  description: string;
  primaryColor: string;
  brandOrModel: string;
  locationZone: string;
  locationDetail: string;
  lat?: number;
  lng?: number;
  eventTimestamp: string;
  imageUrl: string;
  aiTags: string[];
  sealedForensics: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ItemPrivateClues {
  reporterId: string;
  itemId: string;
  distinctiveMarks: string[];
  finderNotes: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MatchCase {
  id: string;
  lostItemId: string;
  foundItemId: string;
  lostReporterId: string;
  foundReporterId: string;
  createdByUid: string;
  participantIds: string[];
  lostItemTitle: string;
  foundItemTitle: string;
  status: MatchStatus;
  confidenceScore: number;
  visualScore: number;
  textScore: number;
  locationScore: number;
  timeScore: number;
  reasoning: string;
  matchingSignals: string[];
  agentTrace: string[];
  verificationQuestions: string[];
  claimantAnswers: string[];
  verificationScore: number;
  verificationFeedback: string;
  handoffCode: string;
  handoffLocation: string;
  handoffNotes: string;
  createdAt?: unknown;
  updatedAt?: unknown;
  logoMatchScore?: number;
  colorMatchScore?: number;
  materialScore?: number;
  visualDetails?: {
    logoAlignment?: string;
    colorAlignment?: string;
    materialAlignment?: string;
    distinctiveMarkOverlap?: string[];
  };
}

export interface UserNotification {
  id: string;
  recipientId: string;
  senderId: string;
  itemId: string;
  matchId: string;
  type: NotificationType;
  title: string;
  message: string;
  read: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ExtractedColor {
  name: string;
  hex: string;
  role: 'dominant' | 'secondary' | 'accent' | 'neutral';
  confidence: number;
}

export interface DetectedLogo {
  brand: string;
  confidence: number;
  location?: string;
  visualDescription?: string;
}

export interface VisualIntelligence {
  itemArchetype: string;
  primaryColor: string;
  colorPalette: ExtractedColor[];
  detectedLogos: DetectedLogo[];
  materials: string[];
  visualFeatures: string[];
  distinctiveMarks: string[];
  wearCondition?: 'mint' | 'lightly_used' | 'worn' | 'blemished';
  visualSummary: string;
}

export interface VerificationQuestionPlan {
  id: string;
  question: string;
  targetAspect:
    | 'hidden_mark'
    | 'internal_contents'
    | 'accessory_charm'
    | 'wear_imperfection'
    | 'brand_specification';
  rationale: string;
  difficulty: 'fair' | 'moderate' | 'strict';
}

export interface VerificationChallengeResponse {
  questions: VerificationQuestionPlan[];
  agentStrategy: string;
  sensitivityLevel: 'standard' | 'high_value' | 'sensitive';
  itemCategory: string;
  estimatedDifficulty: string;
  safeguardNotice: string;
}

// ============================================================================
// AI Agent API Request / Response Contracts
// ============================================================================

export interface VisionAnalysisResponse {
  title: string;
  category: ItemCategory;
  primaryColor: string;
  brandOrModel: string;
  publicSummary: string;
  aiTags: string[];
  distinctiveMarks: string[];
  sealedForensics: string;
  agentNotes: string;
  visualIntelligence?: VisualIntelligence;
}

export interface CandidateMatchResult {
  lostItemId: string;
  foundItemId: string;
  confidenceScore: number;
  visualScore: number;
  textScore: number;
  locationScore: number;
  timeScore: number;
  reasoning: string;
  matchingSignals: string[];
  agentTrace: string[];
  verificationQuestions: string[];
  recommendedHandoffLocation: string;
  logoMatchScore?: number;
  colorMatchScore?: number;
  materialScore?: number;
  visualDetails?: {
    logoAlignment?: string;
    colorAlignment?: string;
    materialAlignment?: string;
    distinctiveMarkOverlap?: string[];
  };
}

export interface QuestionEvaluation {
  question: string;
  answer: string;
  matched: boolean;
  note: string;
}

export interface OwnershipVerificationResponse {
  verdict: 'verified' | 'needs_followup' | 'rejected';
  score: number;
  feedback: string;
  questionEvaluations: QuestionEvaluation[];
  followUpQuestion?: string;
  handoffCode: string;
  handoffLocation: string;
  handoffNotes: string;
}

// ============================================================================
// Blueprint-Synchronized Sanitization Helpers
// ============================================================================

export const ID_PATTERN = /^[a-zA-Z0-9_-]{1,128}$/;

export function clampString(value: string | undefined | null, maxLen: number): string {
  const clean = (value ?? '').trim();
  return clean.length > maxLen ? clean.slice(0, maxLen) : clean;
}

export function clampScore(value: number | undefined | null): number {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num)) return 0;
  return Math.max(0, Math.min(100, Math.round(num)));
}

export function clampStringArray(
  arr: string[] | undefined | null,
  maxItems: number,
  maxItemLen: number,
): string[] {
  if (!Array.isArray(arr)) return [];
  return arr
    .map((entry) => clampString(String(entry ?? ''), maxItemLen))
    .filter((entry) => entry.length > 0)
    .slice(0, maxItems);
}

export function getCampusZoneByName(zoneName: string): CampusZone {
  return (
    CAMPUS_ZONES.find(
      (z) => z.name.toLowerCase() === zoneName.toLowerCase() || z.id === zoneName,
    ) ?? CAMPUS_ZONES[1]
  );
}

export function computeZoneDistanceMeters(zoneAName: string, zoneBName: string): number {
  const a = getCampusZoneByName(zoneAName);
  const b = getCampusZoneByName(zoneBName);
  const R = 6371000; // Earth radius in meters
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;

  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;
  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  return Math.round(R * c);
}

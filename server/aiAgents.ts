import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  CAMPUS_ZONES,
  ITEM_CATEGORIES,
  clampScore,
  clampString,
  clampStringArray,
  computeZoneDistanceMeters,
  getCampusZoneByName,
  type CandidateMatchResult,
  type DetectedLogo,
  type ExtractedColor,
  type ItemCategory,
  type OwnershipVerificationResponse,
  type VerificationChallengeResponse,
  type VerificationQuestionPlan,
  type VisionAnalysisResponse,
  type VisualIntelligence,
} from '../src/types/detective.ts';

const MODEL_ID = 'gemini-4-hydrogen';

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

// ============================================================================
// Server-Side Forensic Clue Sealing (AES-256-GCM)
// Keeps private verification answers opaque in Firestore so unverified claimants
// cannot inspect hidden clues in browser DevTools.
// ============================================================================

const SEAL_SECRET = crypto
  .createHash('sha256')
  .update(process.env.FORENSICS_SEAL_SECRET || process.env.GEMINI_API_KEY || 'tracedesk-campus-seal-v1')
  .digest();

export interface SealedForensicsPayload {
  distinctiveMarks: string[];
  finderNotes: string;
  brandOrModel: string;
  primaryColor: string;
  detectedLogos?: DetectedLogo[];
  colorPalette?: ExtractedColor[];
  materials?: string[];
  visualFeatures?: string[];
  itemArchetype?: string;
}

export function sealForensics(payload: SealedForensicsPayload): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', SEAL_SECRET, iv);
  const json = JSON.stringify({
    distinctiveMarks: clampStringArray(payload.distinctiveMarks, 10, 160),
    finderNotes: clampString(payload.finderNotes, 600),
    brandOrModel: clampString(payload.brandOrModel, 80),
    primaryColor: clampString(payload.primaryColor, 50),
    detectedLogos: Array.isArray(payload.detectedLogos) ? payload.detectedLogos.slice(0, 5) : [],
    colorPalette: Array.isArray(payload.colorPalette) ? payload.colorPalette.slice(0, 6) : [],
    materials: clampStringArray(payload.materials, 6, 60),
    visualFeatures: clampStringArray(payload.visualFeatures, 8, 160),
    itemArchetype: clampString(payload.itemArchetype, 180),
  });
  const encrypted = Buffer.concat([cipher.update(json, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `td1.${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

export function unsealForensics(token: string | undefined | null): SealedForensicsPayload | null {
  if (!token || !token.startsWith('td1.')) return null;
  try {
    const parts = token.split('.');
    if (parts.length !== 4) return null;
    const iv = Buffer.from(parts[1], 'base64url');
    const tag = Buffer.from(parts[2], 'base64url');
    const encrypted = Buffer.from(parts[3], 'base64url');
    const decipher = crypto.createDecipheriv('aes-256-gcm', SEAL_SECRET, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
    const parsed = JSON.parse(decrypted) as Partial<SealedForensicsPayload>;
    return {
      distinctiveMarks: Array.isArray(parsed.distinctiveMarks) ? parsed.distinctiveMarks : [],
      finderNotes: typeof parsed.finderNotes === 'string' ? parsed.finderNotes : '',
      brandOrModel: typeof parsed.brandOrModel === 'string' ? parsed.brandOrModel : '',
      primaryColor: typeof parsed.primaryColor === 'string' ? parsed.primaryColor : '',
      detectedLogos: Array.isArray(parsed.detectedLogos) ? parsed.detectedLogos : [],
      colorPalette: Array.isArray(parsed.colorPalette) ? parsed.colorPalette : [],
      materials: Array.isArray(parsed.materials) ? parsed.materials : [],
      visualFeatures: Array.isArray(parsed.visualFeatures) ? parsed.visualFeatures : [],
      itemArchetype: typeof parsed.itemArchetype === 'string' ? parsed.itemArchetype : '',
    };
  } catch {
    return null;
  }
}

// ============================================================================
// Safe Image Loader (supports data URLs and local /src/assets/images/*.jpg)
// ============================================================================

interface InlineImagePart {
  inlineData: {
    mimeType: string;
    data: string;
  };
}

function loadImagePart(imageUrl?: string | null): InlineImagePart | null {
  if (!imageUrl || typeof imageUrl !== 'string') return null;
  const trimmed = imageUrl.trim();

  if (trimmed.startsWith('data:image/')) {
    const match = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(trimmed);
    if (!match) return null;
    const mimeType = match[1] === 'image/jpg' ? 'image/jpeg' : match[1];
    return {
      inlineData: {
        mimeType,
        data: match[2],
      },
    };
  }

  if (trimmed.startsWith('/src/assets/images/')) {
    const safeName = path.basename(trimmed);
    if (!/^[a-zA-Z0-9_.-]+\.(jpg|jpeg|png|webp)$/.test(safeName)) return null;
    const candidatePaths = [
      path.resolve(process.cwd(), 'src/assets/images', safeName),
      path.resolve(process.cwd(), 'dist/src/assets/images', safeName),
    ];
    for (const filePath of candidatePaths) {
      if (fs.existsSync(filePath)) {
        const bytes = fs.readFileSync(filePath);
        const ext = path.extname(safeName).toLowerCase();
        const mimeType =
          ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
        return {
          inlineData: {
            mimeType,
            data: bytes.toString('base64'),
          },
        };
      }
    }
  }

  return null;
}

function normalizeCategory(raw: string | undefined): ItemCategory {
  if (!raw) return 'Other';
  const match = ITEM_CATEGORIES.find((cat) => cat.toLowerCase() === raw.toLowerCase());
  return match ?? 'Other';
}

function parseJsonSafely<T>(rawText: string | undefined, fallback: T): T {
  if (!rawText) return fallback;
  try {
    return JSON.parse(rawText.trim()) as T;
  } catch {
    const cleaned = rawText
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
    return JSON.parse(cleaned) as T;
  }
}

// ============================================================================
// ============================================================================
// AGENT 1: Image Intelligence & Forensic Intake Agent
// Extracts visual features, colors, and logos to improve matching accuracy
// ============================================================================

export async function extractVisualIntelligenceOnly(input: {
  imageUrl?: string;
  userNotes?: string;
}): Promise<VisualIntelligence> {
  const ai = getAiClient();
  const imagePart = loadImagePart(input.imageUrl);

  const prompt = [
    `You are the TraceDesk Image Intelligence Forensic Module.`,
    `Inspect the attached photograph and optional notes to perform deep visual feature extraction:`,
    `1. Color Palette: Identify 2-5 specific colors (dominant, secondary, accent) with descriptive names and hex codes.`,
    `2. Logos & Brand Marks: Detect any brand logos, printed typography, engraved crests, emblems, or model stamps with location and detection confidence (0-100).`,
    `3. Materials: Identify physical materials (e.g., brushed aluminum, matte polycarbonate, full-grain leather, wool felt, stainless steel, woven nylon).`,
    `4. Visual Features: List 3-6 distinct structural and aesthetic traits (e.g., zipper type, handle loop, finish texture, silhouette).`,
    `5. Distinctive Marks: Identify wear patterns, stickers, decals, scratches, charms, or dents.`,
    `6. Archetype & Condition: Determine item archetype (e.g., "Over-ear noise cancelling headphones in hard zippered travel case") and wear condition.`,
    input.userNotes ? `Contextual Notes: "${input.userNotes}"` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const parts: Array<InlineImagePart | { text: string }> = [];
  if (imagePart) parts.push(imagePart);
  parts.push({ text: prompt });

  const response = await ai.models.generateContent({
    model: MODEL_ID,
    contents: { parts },
    config: {
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          itemArchetype: { type: Type.STRING },
          primaryColor: { type: Type.STRING },
          colorPalette: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                name: { type: Type.STRING },
                hex: { type: Type.STRING },
                role: { type: Type.STRING },
                confidence: { type: Type.NUMBER },
              },
              required: ['name', 'hex', 'role', 'confidence'],
            },
          },
          detectedLogos: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                brand: { type: Type.STRING },
                confidence: { type: Type.NUMBER },
                location: { type: Type.STRING },
                visualDescription: { type: Type.STRING },
              },
              required: ['brand', 'confidence', 'location', 'visualDescription'],
            },
          },
          materials: { type: Type.ARRAY, items: { type: Type.STRING } },
          visualFeatures: { type: Type.ARRAY, items: { type: Type.STRING } },
          distinctiveMarks: { type: Type.ARRAY, items: { type: Type.STRING } },
          wearCondition: { type: Type.STRING },
          visualSummary: { type: Type.STRING },
        },
        required: [
          'itemArchetype',
          'primaryColor',
          'colorPalette',
          'detectedLogos',
          'materials',
          'visualFeatures',
          'distinctiveMarks',
          'visualSummary',
        ],
      },
    },
  });

  const parsed = parseJsonSafely<Partial<VisualIntelligence>>(response.text, {});
  const primaryColor = clampString(parsed.primaryColor || 'Unspecified', 50);

  return {
    itemArchetype: clampString(parsed.itemArchetype || 'Campus Object', 180),
    primaryColor,
    colorPalette: (parsed.colorPalette ?? []).slice(0, 6).map((c) => ({
      name: clampString(c.name || 'Color', 30),
      hex: /^#[0-9A-Fa-f]{6}$/.test(c.hex ?? '') ? c.hex : '#3B82F6',
      role: (['dominant', 'secondary', 'accent', 'neutral'].includes(c.role ?? '')
        ? c.role
        : 'dominant') as ExtractedColor['role'],
      confidence: clampScore(c.confidence ?? 90),
    })),
    detectedLogos: (parsed.detectedLogos ?? []).slice(0, 5).map((l) => ({
      brand: clampString(l.brand || 'Brand', 50),
      confidence: clampScore(l.confidence ?? 85),
      location: clampString(l.location, 80),
      visualDescription: clampString(l.visualDescription, 140),
    })),
    materials: clampStringArray(parsed.materials, 5, 40),
    visualFeatures: clampStringArray(parsed.visualFeatures, 6, 120),
    distinctiveMarks: clampStringArray(parsed.distinctiveMarks, 6, 140),
    wearCondition: (['mint', 'lightly_used', 'worn', 'blemished'].includes(parsed.wearCondition ?? '')
      ? parsed.wearCondition
      : 'lightly_used') as VisualIntelligence['wearCondition'],
    visualSummary: clampString(parsed.visualSummary || 'Visual intelligence extracted from photo.', 320),
  };
}

export async function analyzeItemImageAndNotes(input: {
  itemType: 'lost' | 'found';
  imageUrl?: string;
  userNotes?: string;
  locationZone?: string;
}): Promise<VisionAnalysisResponse> {
  const ai = getAiClient();
  const imagePart = loadImagePart(input.imageUrl);

  const prompt = [
    `You are the TraceDesk Image Intelligence & Forensic Intake Agent for a campus Lost & Found platform.`,
    `Report type: ${input.itemType.toUpperCase()} item.`,
    input.locationZone ? `Campus zone: ${input.locationZone}.` : '',
    input.userNotes ? `User notes: "${input.userNotes}".` : '',
    ``,
    `Analyze the provided photograph (if attached) and notes carefully:`,
    `1. Identify a clear concise item title, exact category from [${ITEM_CATEGORIES.join(', ')}], primary color, and visible brand or model.`,
    `2. Write a publicSummary (2-3 sentences). IMPORTANT: If this is a FOUND item, intentionally omit 2-3 specific micro-details (like exact sticker designs, embossed text, key brand stamps, USB capacities, or small scratches/dents) from publicSummary so only the rightful owner can verify them later.`,
    `3. Deep Image Intelligence extraction:`,
    `   - colorPalette: 2-5 extracted colors with hex codes and roles (dominant, secondary, accent).`,
    `   - detectedLogos: any brand marks, printed logos, emblems, or model stamps with detection confidence (0-100) and location.`,
    `   - materials: physical materials (leather, felt, polycarbonate, stainless steel, nylon).`,
    `   - visualFeatures: 3-6 distinct structural/visual traits (zipper tabs, textures, shapes).`,
    `   - distinctiveMarks: 3-6 micro-details (scratches, stickers, charms, dents).`,
    `4. Extract 4-8 concise lowercase aiTags for indexing (include brand and color tags).`,
    `5. Provide brief agentNotes explaining the forensic visual evidence detected.`,
  ]
    .filter(Boolean)
    .join('\n');

  const parts: Array<InlineImagePart | { text: string }> = [];
  if (imagePart) parts.push(imagePart);
  parts.push({ text: prompt });

  const response = await ai.models.generateContent({
    model: MODEL_ID,
    contents: { parts },
    config: {
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          category: { type: Type.STRING },
          primaryColor: { type: Type.STRING },
          brandOrModel: { type: Type.STRING },
          publicSummary: { type: Type.STRING },
          itemArchetype: { type: Type.STRING },
          colorPalette: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                name: { type: Type.STRING },
                hex: { type: Type.STRING },
                role: { type: Type.STRING },
                confidence: { type: Type.NUMBER },
              },
              required: ['name', 'hex', 'role', 'confidence'],
            },
          },
          detectedLogos: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                brand: { type: Type.STRING },
                confidence: { type: Type.NUMBER },
                location: { type: Type.STRING },
                visualDescription: { type: Type.STRING },
              },
              required: ['brand', 'confidence', 'location', 'visualDescription'],
            },
          },
          materials: { type: Type.ARRAY, items: { type: Type.STRING } },
          visualFeatures: { type: Type.ARRAY, items: { type: Type.STRING } },
          distinctiveMarks: { type: Type.ARRAY, items: { type: Type.STRING } },
          wearCondition: { type: Type.STRING },
          aiTags: { type: Type.ARRAY, items: { type: Type.STRING } },
          agentNotes: { type: Type.STRING },
        },
        required: [
          'title',
          'category',
          'primaryColor',
          'brandOrModel',
          'publicSummary',
          'itemArchetype',
          'colorPalette',
          'detectedLogos',
          'materials',
          'visualFeatures',
          'distinctiveMarks',
          'aiTags',
          'agentNotes',
        ],
      },
    },
  });

  const parsed = parseJsonSafely<{
    title?: string;
    category?: string;
    primaryColor?: string;
    brandOrModel?: string;
    publicSummary?: string;
    itemArchetype?: string;
    colorPalette?: Array<{ name: string; hex: string; role: string; confidence: number }>;
    detectedLogos?: Array<{ brand: string; confidence: number; location: string; visualDescription: string }>;
    materials?: string[];
    visualFeatures?: string[];
    distinctiveMarks?: string[];
    wearCondition?: string;
    aiTags?: string[];
    agentNotes?: string;
  }>(response.text, {});

  const distinctiveMarks = clampStringArray(parsed.distinctiveMarks, 8, 150);
  const brandOrModel = clampString(parsed.brandOrModel, 80);
  const primaryColor = clampString(parsed.primaryColor || 'Unknown', 50);

  const visualIntelligence: VisualIntelligence = {
    itemArchetype: clampString(parsed.itemArchetype || parsed.title || 'Campus Item', 180),
    primaryColor,
    colorPalette: (parsed.colorPalette ?? []).slice(0, 6).map((c) => ({
      name: clampString(c.name || 'Color', 30),
      hex: /^#[0-9A-Fa-f]{6}$/.test(c.hex ?? '') ? c.hex : '#3B82F6',
      role: (['dominant', 'secondary', 'accent', 'neutral'].includes(c.role ?? '')
        ? c.role
        : 'dominant') as ExtractedColor['role'],
      confidence: clampScore(c.confidence ?? 90),
    })),
    detectedLogos: (parsed.detectedLogos ?? []).slice(0, 5).map((l) => ({
      brand: clampString(l.brand || 'Brand', 50),
      confidence: clampScore(l.confidence ?? 85),
      location: clampString(l.location, 80),
      visualDescription: clampString(l.visualDescription, 140),
    })),
    materials: clampStringArray(parsed.materials, 5, 40),
    visualFeatures: clampStringArray(parsed.visualFeatures, 6, 120),
    distinctiveMarks,
    wearCondition: (['mint', 'lightly_used', 'worn', 'blemished'].includes(parsed.wearCondition ?? '')
      ? parsed.wearCondition
      : 'lightly_used') as VisualIntelligence['wearCondition'],
    visualSummary: clampString(parsed.agentNotes || 'Visual features and marks analyzed.', 320),
  };

  const sealedForensics =
    input.itemType === 'found'
      ? sealForensics({
          distinctiveMarks,
          finderNotes: clampString(input.userNotes, 600),
          brandOrModel,
          primaryColor,
          detectedLogos: visualIntelligence.detectedLogos,
          colorPalette: visualIntelligence.colorPalette,
          materials: visualIntelligence.materials,
          visualFeatures: visualIntelligence.visualFeatures,
          itemArchetype: visualIntelligence.itemArchetype,
        })
      : '';

  // Smart tags combining category, colors, and detected logos
  const combinedTags = new Set<string>();
  if (parsed.category) combinedTags.add(parsed.category.toLowerCase());
  if (primaryColor && primaryColor !== 'Unknown') combinedTags.add(primaryColor.toLowerCase());
  for (const logo of visualIntelligence.detectedLogos) {
    if (logo.brand) combinedTags.add(logo.brand.toLowerCase());
  }
  for (const tag of parsed.aiTags ?? []) {
    combinedTags.add(tag.toLowerCase().replace(/[^a-z0-9_-]/g, ''));
  }

  return {
    title: clampString(parsed.title || 'Unidentified Campus Item', 110),
    category: normalizeCategory(parsed.category),
    primaryColor,
    brandOrModel,
    publicSummary: clampString(parsed.publicSummary || input.userNotes || 'Campus item reported.', 900),
    aiTags: Array.from(combinedTags).filter(Boolean).slice(0, 8),
    distinctiveMarks,
    sealedForensics,
    agentNotes: clampString(parsed.agentNotes || 'Visual and logo attributes extracted.', 300),
    visualIntelligence,
  };
}

// ============================================================================
// AGENT 2: Spatial-Temporal Detective Matcher & Verification Strategist
// ============================================================================

export interface MatchableItemInput {
  id: string;
  type: 'lost' | 'found';
  title: string;
  category: string;
  description: string;
  primaryColor: string;
  brandOrModel: string;
  locationZone: string;
  locationDetail: string;
  eventTimestamp: string;
  imageUrl?: string;
  aiTags?: string[];
  sealedForensics?: string;
}

export async function findMatchesAcrossCampus(input: {
  lostItems: MatchableItemInput[];
  foundItems: MatchableItemInput[];
  existingPairs?: Array<{ lostItemId: string; foundItemId: string }>;
}): Promise<CandidateMatchResult[]> {
  const existingSet = new Set(
    (input.existingPairs ?? []).map((p) => `${p.lostItemId}::${p.foundItemId}`),
  );

  // Build candidate pairs filtering out already-linked pairs
  const candidatePairs: Array<{
    lost: MatchableItemInput;
    found: MatchableItemInput;
    distanceMeters: number;
    timeDeltaHours: number;
    chronologyValid: boolean;
  }> = [];

  for (const lost of input.lostItems) {
    for (const found of input.foundItems) {
      if (existingSet.has(`${lost.id}::${found.id}`)) continue;
      const distanceMeters = computeZoneDistanceMeters(lost.locationZone, found.locationZone);
      const lostMs = Date.parse(lost.eventTimestamp);
      const foundMs = Date.parse(found.eventTimestamp);
      const timeDeltaHours =
        Number.isFinite(lostMs) && Number.isFinite(foundMs)
          ? Math.round(((foundMs - lostMs) / 3600000) * 10) / 10
          : 0;
      // Allow a 2-hour grace window in case user estimated loss time slightly late
      const chronologyValid = timeDeltaHours >= -2;
      candidatePairs.push({ lost, found, distanceMeters, timeDeltaHours, chronologyValid });
    }
  }

  if (candidatePairs.length === 0) return [];

  // Pre-rank to keep prompt compact & fast (max 12 strongest candidate pairs sent to Gemini)
  const sortedPairs = candidatePairs
    .sort((a, b) => {
      const catA = a.lost.category === a.found.category ? 40 : 0;
      const catB = b.lost.category === b.found.category ? 40 : 0;
      const distScoreA = Math.max(0, 30 - a.distanceMeters / 25);
      const distScoreB = Math.max(0, 30 - b.distanceMeters / 25);
      return catB + distScoreB - (catA + distScoreA);
    })
    .slice(0, 10);

  const ai = getAiClient();
  const parts: Array<InlineImagePart | { text: string }> = [];

  // Attach images for referenced found & lost items (up to 6 images to stay fast)
  const attachedImageIds = new Set<string>();
  const imageManifest: string[] = [];

  for (const pair of sortedPairs) {
    for (const item of [pair.found, pair.lost]) {
      if (attachedImageIds.size >= 6) break;
      if (!attachedImageIds.has(item.id) && item.imageUrl) {
        const imgPart = loadImagePart(item.imageUrl);
        if (imgPart) {
          attachedImageIds.add(item.id);
          imageManifest.push(`Image #${attachedImageIds.size} corresponds to item ID "${item.id}" (${item.type.toUpperCase()}: ${item.title}).`);
          parts.push({ text: `[IMAGE FOR ITEM ID: ${item.id} (${item.type.toUpperCase()} - ${item.title})]` });
          parts.push(imgPart);
        }
      }
    }
  }

  const structuredPairs = sortedPairs.map((p, index) => {
    const unsealedFound = unsealForensics(p.found.sealedForensics);
    const unsealedLost = unsealForensics(p.lost.sealedForensics);
    const foundZone = getCampusZoneByName(p.found.locationZone);
    return {
      pairIndex: index,
      lostItemId: p.lost.id,
      foundItemId: p.found.id,
      lost: {
        title: p.lost.title,
        category: p.lost.category,
        color: p.lost.primaryColor,
        brandOrModel: p.lost.brandOrModel,
        description: p.lost.description,
        locationZone: p.lost.locationZone,
        locationDetail: p.lost.locationDetail,
        timestamp: p.lost.eventTimestamp,
        tags: p.lost.aiTags ?? [],
        visualIntelligence: unsealedLost
          ? {
              logos: unsealedLost.detectedLogos,
              colors: unsealedLost.colorPalette,
              materials: unsealedLost.materials,
              marks: unsealedLost.distinctiveMarks,
            }
          : null,
      },
      found: {
        title: p.found.title,
        category: p.found.category,
        color: p.found.primaryColor,
        brandOrModel: p.found.brandOrModel,
        description: p.found.description,
        locationZone: p.found.locationZone,
        locationDetail: p.found.locationDetail,
        recoveryDesk: foundZone.recoveryDesk,
        timestamp: p.found.eventTimestamp,
        tags: p.found.aiTags ?? [],
        visualIntelligence: unsealedFound
          ? {
              logos: unsealedFound.detectedLogos,
              colors: unsealedFound.colorPalette,
              materials: unsealedFound.materials,
              marks: unsealedFound.distinctiveMarks,
            }
          : null,
        hiddenForensicClues: unsealedFound
          ? {
              distinctiveMarks: unsealedFound.distinctiveMarks,
              finderNotes: unsealedFound.finderNotes,
            }
          : null,
      },
      spatialTemporalMetrics: {
        approxCampusDistanceMeters: p.distanceMeters,
        hoursFromLostToFound: p.timeDeltaHours,
        chronologyPlausible: p.chronologyValid,
      },
    };
  });

  const prompt = [
    `You are the TraceDesk Multi-Agent Lost & Found Detective Orchestrator.`,
    `Execute four specialized reasoning stages for each candidate Lost/Found pair below:`,
    `- Stage 1 (Image Intelligence & Visual Matching Agent): Deeply compare attached photographs, detected brand logos/emblems, color palettes (hex and shades), materials, and physical micro-features. Calculate dedicated logoMatchScore (0-100), colorMatchScore (0-100), and materialScore (0-100).`,
    `- Stage 2 (Spatial-Temporal Correlator): Evaluate walking distance between campus zones and whether the found timestamp plausibly follows the lost timestamp.`,
    `- Stage 3 (Autonomous Verification Strategist): For genuine matches (confidenceScore >= 58), craft exactly 3 sharp, fair ownership verification questions based on the FOUND item's hiddenForensicClues or specific visual details visible in the FOUND photo that are NOT already stated in the lost report's description. Never give away the answer inside the question!`,
    `- Stage 4 (Recovery Coordinator): Recommend the best campus recovery desk.`,
    ``,
    `Only return pairs with confidenceScore >= 58 (meaningful matches). Do NOT return unrelated items (e.g. a wallet vs headphones).`,
    `Available campus recovery desks: ${CAMPUS_ZONES.map((z) => `${z.name} -> ${z.recoveryDesk}`).join('; ')}.`,
    imageManifest.length > 0 ? `\nAttached images:\n${imageManifest.join('\n')}` : '',
    `\nCandidate pairs JSON:\n${JSON.stringify(structuredPairs, null, 2)}`,
  ].join('\n');

  parts.push({ text: prompt });

  const response = await ai.models.generateContent({
    model: MODEL_ID,
    contents: { parts },
    config: {
      thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          matches: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                lostItemId: { type: Type.STRING },
                foundItemId: { type: Type.STRING },
                confidenceScore: { type: Type.NUMBER },
                visualScore: { type: Type.NUMBER },
                logoMatchScore: { type: Type.NUMBER },
                colorMatchScore: { type: Type.NUMBER },
                materialScore: { type: Type.NUMBER },
                textScore: { type: Type.NUMBER },
                locationScore: { type: Type.NUMBER },
                timeScore: { type: Type.NUMBER },
                reasoning: { type: Type.STRING },
                matchingSignals: { type: Type.ARRAY, items: { type: Type.STRING } },
                agentTrace: { type: Type.ARRAY, items: { type: Type.STRING } },
                verificationQuestions: { type: Type.ARRAY, items: { type: Type.STRING } },
                recommendedHandoffLocation: { type: Type.STRING },
                visualDetails: {
                  type: Type.OBJECT,
                  properties: {
                    logoAlignment: { type: Type.STRING },
                    colorAlignment: { type: Type.STRING },
                    materialAlignment: { type: Type.STRING },
                    distinctiveMarkOverlap: { type: Type.ARRAY, items: { type: Type.STRING } },
                  },
                  required: ['logoAlignment', 'colorAlignment', 'materialAlignment', 'distinctiveMarkOverlap'],
                },
              },
              required: [
                'lostItemId',
                'foundItemId',
                'confidenceScore',
                'visualScore',
                'textScore',
                'locationScore',
                'timeScore',
                'reasoning',
                'matchingSignals',
                'agentTrace',
                'verificationQuestions',
                'recommendedHandoffLocation',
              ],
            },
          },
        },
        required: ['matches'],
      },
    },
  });

  const parsed = parseJsonSafely<{ matches?: CandidateMatchResult[] }>(response.text, { matches: [] });
  const validPairKeys = new Set(sortedPairs.map((p) => `${p.lost.id}::${p.found.id}`));

  return (parsed.matches ?? [])
    .filter((m) => validPairKeys.has(`${m.lostItemId}::${m.foundItemId}`) && clampScore(m.confidenceScore) >= 58)
    .map((m) => ({
      lostItemId: m.lostItemId,
      foundItemId: m.foundItemId,
      confidenceScore: clampScore(m.confidenceScore),
      visualScore: clampScore(m.visualScore),
      logoMatchScore: clampScore(m.logoMatchScore ?? m.visualScore),
      colorMatchScore: clampScore(m.colorMatchScore ?? m.visualScore),
      materialScore: clampScore(m.materialScore ?? m.visualScore),
      textScore: clampScore(m.textScore),
      locationScore: clampScore(m.locationScore),
      timeScore: clampScore(m.timeScore),
      reasoning: clampString(m.reasoning, 1100),
      matchingSignals: clampStringArray(m.matchingSignals, 8, 150),
      agentTrace: clampStringArray(m.agentTrace, 6, 200),
      verificationQuestions: clampStringArray(m.verificationQuestions, 5, 240),
      recommendedHandoffLocation: clampString(
        m.recommendedHandoffLocation || 'Student Union Info & Recovery Desk (Room 104)',
        150,
      ),
      visualDetails: m.visualDetails
        ? {
            logoAlignment: clampString(m.visualDetails.logoAlignment, 200),
            colorAlignment: clampString(m.visualDetails.colorAlignment, 200),
            materialAlignment: clampString(m.visualDetails.materialAlignment, 200),
            distinctiveMarkOverlap: clampStringArray(m.visualDetails.distinctiveMarkOverlap, 5, 150),
          }
        : undefined,
    }));
}

// ============================================================================
// AGENT 3: Autonomous Verification Agent (Contextual Question Generator)
// Generates targeted, contextual questions based on item descriptions to securely
// authenticate rightful owners before initiating recovery.
// ============================================================================

export async function generateAutonomousVerificationChallenge(input: {
  foundItem: {
    id?: string;
    title: string;
    category: string;
    description: string;
    primaryColor: string;
    brandOrModel: string;
    locationZone: string;
    locationDetail?: string;
    imageUrl?: string;
    sealedForensics?: string;
  };
  lostItem: {
    id?: string;
    title: string;
    category: string;
    description: string;
    primaryColor: string;
    brandOrModel: string;
    locationZone: string;
    locationDetail?: string;
    imageUrl?: string;
    sealedForensics?: string;
  };
  strictness?: 'fair' | 'standard' | 'strict';
}): Promise<VerificationChallengeResponse> {
  const ai = getAiClient();
  const unsealed = unsealForensics(input.foundItem.sealedForensics);
  const foundImagePart = loadImagePart(input.foundItem.imageUrl);

  const parts: Array<InlineImagePart | { text: string }> = [];
  if (foundImagePart) {
    parts.push({ text: '[GROUND TRUTH PHOTOGRAPH OF THE FOUND ITEM]' });
    parts.push(foundImagePart);
  }

  const prompt = [
    `You are the TraceDesk Autonomous Ownership Verification Agent.`,
    `Your goal: Design 3 targeted, contextual questions based on the items' descriptions and physical evidence to securely authenticate the rightful owner.`,
    ``,
    `Ground-Truth Found Item:`,
    `- Title: ${input.foundItem.title}`,
    `- Category: ${input.foundItem.category}`,
    `- Stated Primary Color: ${input.foundItem.primaryColor}`,
    `- Stated Brand/Model: ${input.foundItem.brandOrModel}`,
    `- Public Description: ${input.foundItem.description}`,
    `- Hidden Forensic Clues (Sealed): ${JSON.stringify(unsealed ?? { distinctiveMarks: [], finderNotes: '' })}`,
    ``,
    `Claimant's Lost Report:`,
    `- Title: ${input.lostItem.title}`,
    `- Description: "${input.lostItem.description}"`,
    `- Category: ${input.lostItem.category}`,
    `- Stated Color/Brand: ${input.lostItem.primaryColor} / ${input.lostItem.brandOrModel}`,
    ``,
    `Strictness Mode: ${input.strictness ?? 'standard'}.`,
    ``,
    `CRITICAL VERIFICATION AGENT RULES:`,
    `1. ZERO QUESTION LEAKAGE: Never disclose the secret answer within the question!`,
    `   - BAD: "Does your bottle have a white mountain sticker near the bottom?"`,
    `   - GOOD: "Describe any stickers, emblems, or decals on the bottle, including their color, shape, and placement."`,
    `   - BAD: "Is there a Kingston 16GB flash drive on the keys?"`,
    `   - GOOD: "What brand, model, or capacity is the USB flash drive attached to the lanyard ring?"`,
    `2. CONTEXTUAL RELEVANCE:`,
    `   - Target specific unstated marks from hiddenForensicClues or subtle visual details in the found photo.`,
    `   - Probe internal contents (for bags/wallets), distinctive charms/attachments (for keys/sleeves), or wear/dents (for bottles/devices).`,
    `   - Do NOT ask questions about facts the claimant already explicitly stated in their lost report.`,
    `3. TARGET 3 SPECIFIC ANGLES:`,
    `   - Angle 1: Hidden visual mark, sticker, or engraving.`,
    `   - Angle 2: Internal contents, compartment layout, or attached secondary accessory/charm.`,
    `   - Angle 3: Physical wear imperfection, closure clasp mechanism, or brand specification detail.`,
  ].join('\n');

  parts.push({ text: prompt });

  const response = await ai.models.generateContent({
    model: MODEL_ID,
    contents: { parts },
    config: {
      thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          questions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                question: { type: Type.STRING },
                targetAspect: { type: Type.STRING },
                rationale: { type: Type.STRING },
                difficulty: { type: Type.STRING },
              },
              required: ['id', 'question', 'targetAspect', 'rationale', 'difficulty'],
            },
          },
          agentStrategy: { type: Type.STRING },
          sensitivityLevel: { type: Type.STRING },
          estimatedDifficulty: { type: Type.STRING },
          safeguardNotice: { type: Type.STRING },
        },
        required: [
          'questions',
          'agentStrategy',
          'sensitivityLevel',
          'estimatedDifficulty',
          'safeguardNotice',
        ],
      },
    },
  });

  const parsed = parseJsonSafely<{
    questions?: VerificationQuestionPlan[];
    agentStrategy?: string;
    sensitivityLevel?: string;
    estimatedDifficulty?: string;
    safeguardNotice?: string;
  }>(response.text, {});

  const questions = (parsed.questions ?? []).slice(0, 4).map((q, idx) => ({
    id: q.id || `q-${idx + 1}`,
    question: clampString(q.question, 260),
    targetAspect: (['hidden_mark', 'internal_contents', 'accessory_charm', 'wear_imperfection', 'brand_specification'].includes(q.targetAspect)
      ? q.targetAspect
      : 'hidden_mark') as VerificationQuestionPlan['targetAspect'],
    rationale: clampString(q.rationale, 220),
    difficulty: (['fair', 'moderate', 'strict'].includes(q.difficulty) ? q.difficulty : 'moderate') as VerificationQuestionPlan['difficulty'],
  }));

  return {
    questions:
      questions.length > 0
        ? questions
        : [
            {
              id: 'q-1',
              question: 'Describe any specific stickers, decals, or emblems on this item.',
              targetAspect: 'hidden_mark',
              rationale: 'Validates unique exterior artwork without disclosing design.',
              difficulty: 'moderate',
            },
            {
              id: 'q-2',
              question: 'What distinctive attachments, charms, or internal items are present?',
              targetAspect: 'accessory_charm',
              rationale: 'Tests for attached accessories or contents.',
              difficulty: 'moderate',
            },
            {
              id: 'q-3',
              question: 'Describe any specific scratch marks, dents, or wear patterns.',
              targetAspect: 'wear_imperfection',
              rationale: 'Validates physical condition and wear history.',
              difficulty: 'fair',
            },
          ],
    agentStrategy: clampString(
      parsed.agentStrategy ||
        'Autonomous verification agent probes private forensic markings and internal contents with zero question leakage.',
      350,
    ),
    sensitivityLevel: (['standard', 'high_value', 'sensitive'].includes(parsed.sensitivityLevel ?? '')
      ? parsed.sensitivityLevel
      : 'standard') as VerificationChallengeResponse['sensitivityLevel'],
    itemCategory: input.foundItem.category,
    estimatedDifficulty: clampString(parsed.estimatedDifficulty || 'Moderate forensic hurdle', 80),
    safeguardNotice: clampString(
      parsed.safeguardNotice || 'Autonomous agent questions validated for zero truth leakage.',
      200,
    ),
  };
}

// ============================================================================
// AGENT 4: Ownership Verification & Recovery Coordinator Agent
// ============================================================================

export async function verifyOwnershipClaim(input: {
  foundItem: {
    title: string;
    category: string;
    description: string;
    primaryColor: string;
    brandOrModel: string;
    locationZone: string;
    imageUrl?: string;
    sealedForensics?: string;
  };
  lostItem: {
    title: string;
    description: string;
    locationZone: string;
  };
  questions: string[];
  answers: string[];
}): Promise<OwnershipVerificationResponse> {
  const ai = getAiClient();
  const unsealed = unsealForensics(input.foundItem.sealedForensics);
  const foundImagePart = loadImagePart(input.foundItem.imageUrl);
  const zoneInfo = getCampusZoneByName(input.foundItem.locationZone);

  const qaPairs = input.questions.map((q, idx) => ({
    question: q,
    claimantAnswer: input.answers[idx] ?? '',
  }));

  const parts: Array<InlineImagePart | { text: string }> = [];
  if (foundImagePart) {
    parts.push({ text: '[GROUND TRUTH FOUND ITEM PHOTOGRAPH — DO NOT REVEAL UNDISCLOSED DETAILS TO CLAIMANT]' });
    parts.push(foundImagePart);
  }

  const prompt = [
    `You are the TraceDesk Autonomous Ownership Verification & Recovery Coordinator Agent.`,
    `Evaluate whether the claimant is the rightful owner of the FOUND item by comparing their answers against the ground-truth photograph and sealed forensic clues.`,
    ``,
    `Found Item Context:`,
    `- Title: ${input.foundItem.title}`,
    `- Category: ${input.foundItem.category}`,
    `- Color: ${input.foundItem.primaryColor}`,
    `- Brand/Model: ${input.foundItem.brandOrModel}`,
    `- Found Zone: ${input.foundItem.locationZone} (Recovery Desk: ${zoneInfo.recoveryDesk})`,
    `- Sealed Forensic Clues: ${JSON.stringify(unsealed ?? { distinctiveMarks: [], finderNotes: '' })}`,
    ``,
    `Claimant's Lost Report: ${input.lostItem.title} — "${input.lostItem.description}"`,
    ``,
    `Ownership Verification Q&A:`,
    JSON.stringify(qaPairs, null, 2),
    ``,
    `Grading Policy:`,
    `- Be fair to human phrasing (synonyms, approximate descriptions like "blue geometric sticker", "mountain sticker", "compass", "Hearth & Home", "Kingston USB", "Yale keys", "brass snap" count as accurate matches).`,
    `- Score 0-100 overall.`,
    `- Verdict "verified" if score >= 70 (at least 2 of 3 core details match accurately with no major contradictions).`,
    `- Verdict "needs_followup" if score is between 45 and 69 (partial match, provide one concise followUpQuestion without giving away the answer).`,
    `- Verdict "rejected" if score < 45 or answers clearly contradict the actual item. NEVER reveal the true hidden details in feedback if verdict is not "verified"!`,
    `- If verdict is "verified", generate clear campus pickup instructions referencing ${zoneInfo.recoveryDesk} and what to bring (campus ID + claim code).`,
  ].join('\n');

  parts.push({ text: prompt });

  const response = await ai.models.generateContent({
    model: MODEL_ID,
    contents: { parts },
    config: {
      thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          verdict: { type: Type.STRING },
          score: { type: Type.NUMBER },
          feedback: { type: Type.STRING },
          questionEvaluations: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                question: { type: Type.STRING },
                answer: { type: Type.STRING },
                matched: { type: Type.BOOLEAN },
                note: { type: Type.STRING },
              },
              required: ['question', 'answer', 'matched', 'note'],
            },
          },
          followUpQuestion: { type: Type.STRING },
          handoffNotes: { type: Type.STRING },
        },
        required: ['verdict', 'score', 'feedback', 'questionEvaluations', 'handoffNotes'],
      },
    },
  });

  const parsed = parseJsonSafely<{
    verdict?: string;
    score?: number;
    feedback?: string;
    questionEvaluations?: Array<{
      question: string;
      answer: string;
      matched: boolean;
      note: string;
    }>;
    followUpQuestion?: string;
    handoffNotes?: string;
  }>(response.text, {});

  const score = clampScore(parsed.score);
  const verdict: 'verified' | 'needs_followup' | 'rejected' =
    parsed.verdict === 'verified' || score >= 70
      ? 'verified'
      : parsed.verdict === 'needs_followup' || score >= 45
        ? 'needs_followup'
        : 'rejected';

  const randomCode = `TD-${crypto.randomInt(1000, 9999)}`;

  return {
    verdict,
    score,
    feedback: clampString(parsed.feedback || 'Verification evaluation completed.', 1100),
    questionEvaluations: (parsed.questionEvaluations ?? []).slice(0, 5).map((ev, i) => ({
      question: clampString(ev.question || input.questions[i] || '', 240),
      answer: clampString(ev.answer || input.answers[i] || '', 380),
      matched: Boolean(ev.matched),
      note: clampString(ev.note || '', 240),
    })),
    followUpQuestion:
      verdict === 'needs_followup' ? clampString(parsed.followUpQuestion, 240) : undefined,
    handoffCode: verdict === 'verified' ? randomCode : '',
    handoffLocation: zoneInfo.recoveryDesk,
    handoffNotes:
      verdict === 'verified'
        ? clampString(
            parsed.handoffNotes ||
              `Present claim code ${randomCode} and your Campus ID at ${zoneInfo.recoveryDesk} during desk hours (8:00 AM – 8:00 PM) to collect your item.`,
            580,
          )
        : clampString(parsed.handoffNotes || 'Ownership verification did not reach the recovery threshold.', 580),
  };
}

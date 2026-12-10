import type {
  CandidateMatchResult,
  ItemReport,
  OwnershipVerificationResponse,
  VerificationChallengeResponse,
  VisionAnalysisResponse,
  VisualIntelligence,
} from '../types/detective';

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  const data = (await response.json().catch(() => ({}))) as { error?: string } & T;
  if (!response.ok) {
    throw new Error(data.error || `Request failed with status ${response.status}`);
  }
  return data;
}

export async function extractVisualIntelligence(payload: {
  imageUrl?: string;
  userNotes?: string;
}): Promise<VisualIntelligence> {
  return postJson<VisualIntelligence>('/api/agents/extract-visual-intelligence', payload);
}

export async function analyzeItemWithVisionAgent(payload: {
  itemType: 'lost' | 'found';
  imageUrl?: string;
  userNotes?: string;
  locationZone?: string;
}): Promise<VisionAnalysisResponse> {
  return postJson<VisionAnalysisResponse>('/api/agents/analyze-item', payload);
}

export async function sealForensicCluesBatch(
  items: Array<{
    distinctiveMarks: string[];
    finderNotes: string;
    brandOrModel: string;
    primaryColor: string;
  }>,
): Promise<string[]> {
  const res = await postJson<{ sealedTokens: string[] }>('/api/agents/seal-clues', { items });
  return res.sealedTokens;
}

export async function runDetectiveMatcherAgent(payload: {
  lostItems: ItemReport[];
  foundItems: ItemReport[];
  existingPairs: Array<{ lostItemId: string; foundItemId: string }>;
}): Promise<CandidateMatchResult[]> {
  const mapItem = (item: ItemReport) => ({
    id: item.id,
    type: item.type,
    title: item.title,
    category: item.category,
    description: item.description,
    primaryColor: item.primaryColor,
    brandOrModel: item.brandOrModel,
    locationZone: item.locationZone,
    locationDetail: item.locationDetail,
    eventTimestamp: item.eventTimestamp,
    imageUrl: item.imageUrl,
    aiTags: item.aiTags,
    sealedForensics: item.sealedForensics,
  });

  const res = await postJson<{ matches: CandidateMatchResult[] }>('/api/agents/find-matches', {
    lostItems: payload.lostItems.map(mapItem),
    foundItems: payload.foundItems.map(mapItem),
    existingPairs: payload.existingPairs,
  });
  return res.matches;
}

export async function generateVerificationQuestionsWithAgent(payload: {
  foundItem: ItemReport;
  lostItem: ItemReport;
  strictness?: 'fair' | 'standard' | 'strict';
}): Promise<VerificationChallengeResponse> {
  return postJson<VerificationChallengeResponse>('/api/agents/generate-verification-questions', {
    foundItem: {
      id: payload.foundItem.id,
      title: payload.foundItem.title,
      category: payload.foundItem.category,
      description: payload.foundItem.description,
      primaryColor: payload.foundItem.primaryColor,
      brandOrModel: payload.foundItem.brandOrModel,
      locationZone: payload.foundItem.locationZone,
      locationDetail: payload.foundItem.locationDetail,
      imageUrl: payload.foundItem.imageUrl,
      sealedForensics: payload.foundItem.sealedForensics,
    },
    lostItem: {
      id: payload.lostItem.id,
      title: payload.lostItem.title,
      category: payload.lostItem.category,
      description: payload.lostItem.description,
      primaryColor: payload.lostItem.primaryColor,
      brandOrModel: payload.lostItem.brandOrModel,
      locationZone: payload.lostItem.locationZone,
      locationDetail: payload.lostItem.locationDetail,
      imageUrl: payload.lostItem.imageUrl,
      sealedForensics: payload.lostItem.sealedForensics,
    },
    strictness: payload.strictness,
  });
}

export async function verifyOwnershipWithAgent(payload: {
  foundItem: ItemReport;
  lostItem: ItemReport;
  questions: string[];
  answers: string[];
}): Promise<OwnershipVerificationResponse> {
  return postJson<OwnershipVerificationResponse>('/api/agents/verify-ownership', {
    foundItem: {
      title: payload.foundItem.title,
      category: payload.foundItem.category,
      description: payload.foundItem.description,
      primaryColor: payload.foundItem.primaryColor,
      brandOrModel: payload.foundItem.brandOrModel,
      locationZone: payload.foundItem.locationZone,
      imageUrl: payload.foundItem.imageUrl,
      sealedForensics: payload.foundItem.sealedForensics,
    },
    lostItem: {
      title: payload.lostItem.title,
      description: payload.lostItem.description,
      locationZone: payload.lostItem.locationZone,
    },
    questions: payload.questions,
    answers: payload.answers,
  });
}

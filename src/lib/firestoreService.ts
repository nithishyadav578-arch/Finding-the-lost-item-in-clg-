import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type DocumentData,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from './firebase';
import { sealForensicCluesBatch } from './apiClient';
import { DEMO_SAMPLE_CASES } from './demoCases';
import {
  clampScore,
  clampString,
  clampStringArray,
  type CandidateMatchResult,
  type CampusRole,
  type ItemCategory,
  type ItemPrivateClues,
  type ItemReport,
  type ItemStatus,
  type ItemType,
  type MatchCase,
  type MatchStatus,
  type NotificationType,
  type UserNotification,
  type UserProfile,
} from '../types/detective';

function mapDocWithId<T>(id: string, data: DocumentData): T {
  return { id, ...data } as T;
}

export async function ensureUserProfile(user: User): Promise<UserProfile> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  let snap;
  try {
    snap = await getDoc(ref);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  if (snap && snap.exists()) {
    return snap.data() as UserProfile;
  }

  const profile: Omit<UserProfile, 'createdAt' | 'updatedAt'> & {
    createdAt: ReturnType<typeof serverTimestamp>;
    updatedAt: ReturnType<typeof serverTimestamp>;
  } = {
    uid: user.uid,
    displayName: clampString(user.displayName || user.email?.split('@')[0] || 'Campus Member', 100),
    email: clampString(user.email || 'unknown@campus.edu', 160),
    campusRole: 'student',
    demoSeeded: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(ref, profile);
    return {
      ...profile,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateUserCampusRole(uid: string, campusRole: CampusRole): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      campusRole,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createItemReport(
  user: User,
  input: {
    type: ItemType;
    title: string;
    category: ItemCategory;
    description: string;
    primaryColor: string;
    brandOrModel: string;
    locationZone: string;
    locationDetail: string;
    eventTimestamp: string;
    imageUrl: string;
    aiTags: string[];
    sealedForensics: string;
    privateClues?: {
      distinctiveMarks: string[];
      finderNotes: string;
    };
  },
): Promise<ItemReport> {
  const path = 'items';
  try {
    const firstName = clampString(
      (user.displayName || user.email?.split('@')[0] || 'Campus Member').split(' ')[0],
      80,
    );
    const payload = {
      reporterId: user.uid,
      reporterName: firstName,
      type: input.type,
      status: 'open' as ItemStatus,
      visibility: 'campus' as const,
      title: clampString(input.title, 120),
      category: input.category,
      description: clampString(input.description, 1000),
      primaryColor: clampString(input.primaryColor || 'Unspecified', 50),
      brandOrModel: clampString(input.brandOrModel, 80),
      locationZone: clampString(input.locationZone, 80),
      locationDetail: clampString(input.locationDetail, 160),
      eventTimestamp: clampString(input.eventTimestamp || new Date().toISOString(), 40),
      imageUrl: clampString(input.imageUrl, 65000),
      aiTags: clampStringArray(input.aiTags, 8, 50),
      sealedForensics: clampString(input.sealedForensics, 8000),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    const docRef = await addDoc(collection(db, path), payload);

    if (input.type === 'found' && input.privateClues) {
      const cluesPath = `items/${docRef.id}/private/clues`;
      try {
        await setDoc(doc(db, 'items', docRef.id, 'private', 'clues'), {
          reporterId: user.uid,
          itemId: docRef.id,
          distinctiveMarks: clampStringArray(input.privateClues.distinctiveMarks, 10, 160),
          finderNotes: clampString(input.privateClues.finderNotes, 600),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (clueErr) {
        handleFirestoreError(clueErr, OperationType.CREATE, cluesPath);
      }
    }

    return {
      ...payload,
      id: docRef.id,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function getPrivateCluesForItem(itemId: string): Promise<ItemPrivateClues | null> {
  const path = `items/${itemId}/private/clues`;
  try {
    const snap = await getDoc(doc(db, 'items', itemId, 'private', 'clues'));
    if (!snap.exists()) return null;
    return snap.data() as ItemPrivateClues;
  } catch {
    // Non-owners are denied by Master Gate rules; gracefully return null
    return null;
  }
}

export async function updateItemStatus(itemId: string, status: ItemStatus): Promise<void> {
  const path = `items/${itemId}`;
  try {
    await updateDoc(doc(db, 'items', itemId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteItemReport(itemId: string): Promise<void> {
  const path = `items/${itemId}`;
  try {
    await deleteDoc(doc(db, 'items', itemId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createMatchCase(
  user: User,
  lostItem: ItemReport,
  foundItem: ItemReport,
  match: CandidateMatchResult,
): Promise<MatchCase> {
  const path = 'matches';
  try {
    const participantIds = Array.from(
      new Set([lostItem.reporterId, foundItem.reporterId, user.uid]),
    ).slice(0, 3);

    const payload = {
      lostItemId: lostItem.id,
      foundItemId: foundItem.id,
      lostReporterId: lostItem.reporterId,
      foundReporterId: foundItem.reporterId,
      createdByUid: user.uid,
      participantIds,
      lostItemTitle: clampString(lostItem.title, 120),
      foundItemTitle: clampString(foundItem.title, 120),
      status: 'potential' as MatchStatus,
      confidenceScore: clampScore(match.confidenceScore),
      visualScore: clampScore(match.visualScore),
      textScore: clampScore(match.textScore),
      locationScore: clampScore(match.locationScore),
      timeScore: clampScore(match.timeScore),
      reasoning: clampString(match.reasoning, 1200),
      matchingSignals: clampStringArray(match.matchingSignals, 8, 160),
      agentTrace: clampStringArray(match.agentTrace, 8, 220),
      verificationQuestions: clampStringArray(match.verificationQuestions, 5, 260),
      claimantAnswers: [] as string[],
      verificationScore: 0,
      verificationFeedback: '',
      handoffCode: '',
      handoffLocation: clampString(match.recommendedHandoffLocation, 160),
      handoffNotes: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    const ref = await addDoc(collection(db, path), payload);

    // Flag both open items as matched
    if (lostItem.status === 'open') {
      await updateItemStatus(lostItem.id, 'matched').catch(() => undefined);
    }
    if (foundItem.status === 'open') {
      await updateItemStatus(foundItem.id, 'matched').catch(() => undefined);
    }

    // Dispatch autonomous notification to the lost item reporter
    await createNotification(user, {
      recipientId: lostItem.reporterId,
      itemId: lostItem.id,
      matchId: ref.id,
      type: 'match_found',
      title: `Potential Match (${payload.confidenceScore}%): ${clampString(lostItem.title, 80)}`,
      message: `TraceDesk Detective linked your lost report with "${clampString(foundItem.title, 70)}" found at ${foundItem.locationZone}. Complete ownership verification to unlock pickup details.`,
    });

    return {
      ...payload,
      id: ref.id,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function submitMatchVerification(
  user: User,
  match: MatchCase,
  update: {
    status: 'verifying' | 'verified' | 'rejected';
    claimantAnswers: string[];
    verificationScore: number;
    verificationFeedback: string;
    handoffCode: string;
    handoffLocation: string;
    handoffNotes: string;
  },
): Promise<void> {
  const path = `matches/${match.id}`;
  try {
    await updateDoc(doc(db, 'matches', match.id), {
      status: update.status,
      claimantAnswers: clampStringArray(update.claimantAnswers, 5, 400),
      verificationScore: clampScore(update.verificationScore),
      verificationFeedback: clampString(update.verificationFeedback, 1200),
      handoffCode: clampString(update.handoffCode, 32),
      handoffLocation: clampString(update.handoffLocation, 160),
      handoffNotes: clampString(update.handoffNotes, 600),
      updatedAt: serverTimestamp(),
    });

    if (update.status === 'verified') {
      await createNotification(user, {
        recipientId: match.lostReporterId,
        itemId: match.lostItemId,
        matchId: match.id,
        type: 'ownership_verified',
        title: `Ownership Verified — Claim Code ${update.handoffCode}`,
        message: `Your claim for "${clampString(match.foundItemTitle, 70)}" passed verification (${update.verificationScore}%). Collect your item at ${update.handoffLocation}.`,
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function completeMatchRecovery(
  user: User,
  match: MatchCase,
  handoffNotes: string,
): Promise<void> {
  const path = `matches/${match.id}`;
  try {
    await updateDoc(doc(db, 'matches', match.id), {
      status: 'recovered',
      handoffNotes: clampString(handoffNotes, 600),
      updatedAt: serverTimestamp(),
    });

    // Update reporter-owned items to recovered
    await updateItemStatus(match.lostItemId, 'recovered').catch(() => undefined);
    await updateItemStatus(match.foundItemId, 'recovered').catch(() => undefined);

    await createNotification(user, {
      recipientId: match.lostReporterId,
      itemId: match.lostItemId,
      matchId: match.id,
      type: 'item_recovered',
      title: `Item Recovered: ${clampString(match.lostItemTitle, 80)}`,
      message: `Case closed. Handoff confirmed at ${match.handoffLocation || 'Campus Recovery Desk'}.`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function dismissMatchCase(matchId: string): Promise<void> {
  const path = `matches/${matchId}`;
  try {
    await updateDoc(doc(db, 'matches', matchId), {
      status: 'rejected',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createNotification(
  user: User,
  input: {
    recipientId: string;
    itemId: string;
    matchId: string;
    type: NotificationType;
    title: string;
    message: string;
  },
): Promise<void> {
  const path = 'notifications';
  try {
    await addDoc(collection(db, path), {
      recipientId: input.recipientId,
      senderId: user.uid,
      itemId: input.itemId,
      matchId: clampString(input.matchId, 128),
      type: input.type,
      title: clampString(input.title, 140),
      message: clampString(input.message, 500),
      read: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function markNotificationRead(notificationId: string): Promise<void> {
  const path = `notifications/${notificationId}`;
  try {
    await updateDoc(doc(db, 'notifications', notificationId), {
      read: true,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function loadSampleCampusCases(user: User): Promise<ItemReport[]> {
  // Explicit user-triggered seeding only; seals private forensic clues server-side first
  const foundTemplates = DEMO_SAMPLE_CASES.filter((t) => t.type === 'found');
  const sealedTokens = await sealForensicCluesBatch(
    foundTemplates.map((t) => ({
      distinctiveMarks: t.privateClues?.distinctiveMarks ?? [],
      finderNotes: t.privateClues?.finderNotes ?? '',
      brandOrModel: t.brandOrModel,
      primaryColor: t.primaryColor,
    })),
  );

  let foundIdx = 0;
  const created: ItemReport[] = [];
  const now = Date.now();

  for (const template of DEMO_SAMPLE_CASES) {
    const sealed = template.type === 'found' ? sealedTokens[foundIdx++] ?? '' : '';
    const eventTimestamp = new Date(now - template.hoursAgo * 3600000).toISOString();
    const item = await createItemReport(user, {
      type: template.type,
      title: template.title,
      category: template.category,
      description: template.description,
      primaryColor: template.primaryColor,
      brandOrModel: template.brandOrModel,
      locationZone: template.locationZone,
      locationDetail: template.locationDetail,
      eventTimestamp,
      imageUrl: template.imageUrl,
      aiTags: template.aiTags,
      sealedForensics: sealed,
      privateClues: template.privateClues,
    });
    created.push(item);
  }

  try {
    await updateDoc(doc(db, 'users', user.uid), {
      demoSeeded: true,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking profile flag update
  }

  return created;
}

function toEpochMs(ts: unknown): number {
  if (!ts) return 0;
  if (typeof ts === 'string') return Date.parse(ts) || 0;
  if (typeof ts === 'object' && ts !== null && 'toMillis' in ts && typeof (ts as { toMillis: () => number }).toMillis === 'function') {
    return (ts as { toMillis: () => number }).toMillis();
  }
  return 0;
}

export function sortByNewest<T extends { createdAt?: unknown }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => toEpochMs(b.createdAt) - toEpochMs(a.createdAt));
}

export async function fetchCampusItemsOnce(): Promise<ItemReport[]> {
  const path = 'items';
  try {
    const q = query(
      collection(db, path),
      where('visibility', '==', 'campus'),
      limit(50),
    );
    const snap = await getDocs(q);
    return sortByNewest(snap.docs.map((d) => mapDocWithId<ItemReport>(d.id, d.data())));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchUserMatchesOnce(uid: string): Promise<MatchCase[]> {
  const path = 'matches';
  try {
    const q = query(
      collection(db, path),
      where('participantIds', 'array-contains', uid),
      limit(40),
    );
    const snap = await getDocs(q);
    return sortByNewest(snap.docs.map((d) => mapDocWithId<MatchCase>(d.id, d.data())));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchUserNotificationsOnce(uid: string): Promise<UserNotification[]> {
  const path = 'notifications';
  try {
    const q = query(
      collection(db, path),
      where('recipientId', '==', uid),
      limit(40),
    );
    const snap = await getDocs(q);
    return sortByNewest(snap.docs.map((d) => mapDocWithId<UserNotification>(d.id, d.data())));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  Eye,
  EyeOff,
  Layers,
  Loader2,
  Lock,
  MapPin,
  Palette,
  RefreshCw,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Tag,
  X,
  XCircle,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  computeZoneDistanceMeters,
  type ItemReport,
  type MatchCase,
  type QuestionEvaluation,
  type VerificationChallengeResponse,
  type VerificationQuestionPlan,
} from '../types/detective';
import {
  generateVerificationQuestionsWithAgent,
  verifyOwnershipWithAgent,
} from '../lib/apiClient';
import {
  completeMatchRecovery,
  dismissMatchCase,
  submitMatchVerification,
} from '../lib/firestoreService';
import { ItemImage } from './ItemImage';

interface MatchDetailDrawerProps {
  match: MatchCase | null;
  lostItem?: ItemReport;
  foundItem?: ItemReport;
  user: User;
  onClose: () => void;
  onUpdated: () => void;
}

function formatShortDate(iso?: string): string {
  if (!iso) return 'Unknown time';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function getStatusDisplay(status: MatchCase['status']): { label: string; colorClass: string } {
  switch (status) {
    case 'potential':
      return { label: 'Awaiting Ownership Verification', colorClass: 'text-amber-700' };
    case 'verifying':
      return { label: 'Follow-Up Verification Needed', colorClass: 'text-amber-700' };
    case 'verified':
      return { label: 'Ownership Verified · Ready for Pickup', colorClass: 'text-emerald-700' };
    case 'recovered':
      return { label: 'Recovered & Closed', colorClass: 'text-emerald-800' };
    case 'rejected':
      return { label: 'Dismissed / Unverified', colorClass: 'text-red-700' };
  }
}

export function MatchDetailDrawer({
  match,
  lostItem,
  foundItem,
  user,
  onClose,
  onUpdated,
}: MatchDetailDrawerProps) {
  const [activeQuestions, setActiveQuestions] = useState<string[]>([]);
  const [questionPlans, setQuestionPlans] = useState<VerificationQuestionPlan[]>([]);
  const [generatingChallenge, setGeneratingChallenge] = useState(false);
  const [challengeMeta, setChallengeMeta] = useState<VerificationChallengeResponse | null>(null);
  const [strictness, setStrictness] = useState<'fair' | 'standard' | 'strict'>('standard');

  const [answers, setAnswers] = useState<string[]>([]);
  const [evaluations, setEvaluations] = useState<QuestionEvaluation[]>([]);
  const [followUpQuestion, setFollowUpQuestion] = useState<string | null>(null);
  const [followUpAnswer, setFollowUpAnswer] = useState('');
  const [blindMode, setBlindMode] = useState(true);
  const [verifying, setVerifying] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [dismissing, setDismissing] = useState(false);
  const [handoffConfirmNote, setHandoffConfirmNote] = useState(
    'Verified Campus ID matched claim code at recovery desk.',
  );
  const [error, setError] = useState('');

  useEffect(() => {
    if (!match) return;
    const qs = match.verificationQuestions ?? [];
    setActiveQuestions(qs);
    setAnswers(qs.map((_, idx) => match.claimantAnswers?.[idx] ?? ''));
    setEvaluations([]);
    setFollowUpQuestion(null);
    setFollowUpAnswer('');
    setChallengeMeta(null);
    setQuestionPlans([]);
    setError('');
    // Show photo automatically if already verified or recovered
    setBlindMode(match.status === 'potential' || match.status === 'verifying');
  }, [match]);

  if (!match) return null;

  const statusMeta = getStatusDisplay(match.status);
  const distanceMeters =
    lostItem && foundItem
      ? computeZoneDistanceMeters(lostItem.locationZone, foundItem.locationZone)
      : null;

  const canVerify =
    (match.status === 'potential' || match.status === 'verifying') &&
    Boolean(foundItem && lostItem);

  async function handleGenerateAutonomousChallenge() {
    if (!foundItem || !lostItem) return;
    setGeneratingChallenge(true);
    setError('');
    try {
      const res = await generateVerificationQuestionsWithAgent({
        foundItem,
        lostItem,
        strictness,
      });
      setChallengeMeta(res);
      setQuestionPlans(res.questions);
      const newQs = res.questions.map((q) => q.question);
      setActiveQuestions(newQs);
      setAnswers(newQs.map(() => ''));
      setEvaluations([]);
      setFollowUpQuestion(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not generate autonomous verification challenge.',
      );
    } finally {
      setGeneratingChallenge(false);
    }
  }

  async function handleVerifySubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!match || !foundItem || !lostItem) return;

    const allQuestions = followUpQuestion
      ? [...activeQuestions, followUpQuestion]
      : activeQuestions;
    const allAnswers = followUpQuestion
      ? [...answers, followUpAnswer]
      : answers;

    if (allAnswers.some((a) => a.trim().length < 2)) {
      setError('Please answer every verification question with enough detail for the agent to evaluate.');
      return;
    }

    setError('');
    setVerifying(true);
    try {
      const result = await verifyOwnershipWithAgent({
        foundItem,
        lostItem,
        questions: allQuestions,
        answers: allAnswers,
      });

      setEvaluations(result.questionEvaluations);
      if (result.verdict === 'needs_followup' && result.followUpQuestion) {
        setFollowUpQuestion(result.followUpQuestion);
        setFollowUpAnswer('');
      } else {
        setFollowUpQuestion(null);
      }

      const nextStatus: 'verifying' | 'verified' | 'rejected' =
        result.verdict === 'verified'
          ? 'verified'
          : result.verdict === 'needs_followup'
            ? 'verifying'
            : 'rejected';

      await submitMatchVerification(user, match, {
        status: nextStatus,
        claimantAnswers: allAnswers.slice(0, 5),
        verificationScore: result.score,
        verificationFeedback: result.feedback,
        handoffCode: result.handoffCode,
        handoffLocation: result.handoffLocation,
        handoffNotes: result.handoffNotes,
      });

      if (nextStatus === 'verified') {
        setBlindMode(false);
      }
      onUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ownership verification failed.');
    } finally {
      setVerifying(false);
    }
  }

  async function handleCompleteRecovery() {
    if (!match) return;
    setError('');
    setCompleting(true);
    try {
      await completeMatchRecovery(user, match, handoffConfirmNote);
      onUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not complete recovery handoff.');
    } finally {
      setCompleting(false);
    }
  }

  async function handleDismiss() {
    if (!match) return;
    setError('');
    setDismissing(true);
    try {
      await dismissMatchCase(match.id);
      onUpdated();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not dismiss match.');
    } finally {
      setDismissing(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby="match-drawer-title"
    >
      <div className="bg-white w-full max-w-3xl h-full overflow-y-auto border-l border-slate-200 flex flex-col">
        {/* Top Bar */}
        <div className="px-6 py-5 border-b border-slate-200 flex items-start justify-between gap-4 sticky top-0 bg-white z-10">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs text-slate-500 font-mono-tabular">
              <span>CASE #{match.id.slice(0, 8).toUpperCase()}</span>
              <span aria-hidden="true">·</span>
              <span className={`font-sans font-medium ${statusMeta.colorClass}`}>
                {statusMeta.label}
              </span>
            </div>
            <h2 id="match-drawer-title" className="text-lg font-semibold text-slate-900 mt-1 truncate">
              {match.lostItemTitle}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close match case"
            className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-8 flex-1">
          {/* Quantitative Match Score Matrix */}
          <section className="space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-5 border border-slate-200 rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-slate-200 bg-slate-50/60">
              <div className="p-3.5">
                <div className="text-xs text-slate-500">Overall Match</div>
                <div className="font-mono-tabular text-xl font-semibold text-blue-700 mt-0.5">
                  {match.confidenceScore}%
                </div>
              </div>
              <div className="p-3.5">
                <div className="text-xs text-slate-500">Visual Similarity</div>
                <div className="font-mono-tabular text-base font-semibold text-slate-900 mt-1">
                  {match.visualScore}%
                </div>
              </div>
              <div className="p-3.5">
                <div className="text-xs text-slate-500">Description</div>
                <div className="font-mono-tabular text-base font-semibold text-slate-900 mt-1">
                  {match.textScore}%
                </div>
              </div>
              <div className="p-3.5">
                <div className="text-xs text-slate-500">Location</div>
                <div className="font-mono-tabular text-base font-semibold text-slate-900 mt-1">
                  {match.locationScore}%
                </div>
              </div>
              <div className="p-3.5">
                <div className="text-xs text-slate-500">Timeline</div>
                <div className="font-mono-tabular text-base font-semibold text-slate-900 mt-1">
                  {match.timeScore}%
                </div>
              </div>
            </div>

            {/* Sub-Metric Visual Intelligence Badges */}
            <div className="grid grid-cols-3 gap-2 text-xs">
              <div className="p-2.5 rounded-lg border border-blue-100 bg-blue-50/50 flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-blue-900">
                  <Tag className="w-3.5 h-3.5 text-blue-600" />
                  <span className="font-medium text-[11px]">Logo Match</span>
                </div>
                <span className="font-mono font-semibold text-blue-700">
                  {match.logoMatchScore ?? match.visualScore}%
                </span>
              </div>
              <div className="p-2.5 rounded-lg border border-indigo-100 bg-indigo-50/50 flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-indigo-900">
                  <Palette className="w-3.5 h-3.5 text-indigo-600" />
                  <span className="font-medium text-[11px]">Color Match</span>
                </div>
                <span className="font-mono font-semibold text-indigo-700">
                  {match.colorMatchScore ?? match.visualScore}%
                </span>
              </div>
              <div className="p-2.5 rounded-lg border border-slate-200 bg-slate-50 flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-slate-800">
                  <Layers className="w-3.5 h-3.5 text-slate-600" />
                  <span className="font-medium text-[11px]">Material Match</span>
                </div>
                <span className="font-mono font-semibold text-slate-700">
                  {match.materialScore ?? match.visualScore}%
                </span>
              </div>
            </div>

            {/* Deep Visual Alignment Breakdown */}
            {match.visualDetails && (
              <div className="bg-white border border-slate-200 rounded-lg p-3 text-xs space-y-2">
                <div className="flex items-center gap-1.5 font-semibold text-slate-800 text-[11px]">
                  <Sparkles className="w-3.5 h-3.5 text-blue-600" />
                  <span>Image Intelligence Cross-Match Breakdown</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] text-slate-600">
                  {match.visualDetails.logoAlignment && (
                    <div className="p-2 rounded bg-slate-50 border border-slate-100">
                      <strong className="text-slate-800 block text-[10px] uppercase font-semibold">
                        Logo / Brand Mark Alignment
                      </strong>
                      <span className="mt-0.5 block">{match.visualDetails.logoAlignment}</span>
                    </div>
                  )}
                  {match.visualDetails.colorAlignment && (
                    <div className="p-2 rounded bg-slate-50 border border-slate-100">
                      <strong className="text-slate-800 block text-[10px] uppercase font-semibold">
                        Color Palette Alignment
                      </strong>
                      <span className="mt-0.5 block">{match.visualDetails.colorAlignment}</span>
                    </div>
                  )}
                  {match.visualDetails.materialAlignment && (
                    <div className="p-2 rounded bg-slate-50 border border-slate-100 sm:col-span-2">
                      <strong className="text-slate-800 block text-[10px] uppercase font-semibold">
                        Material &amp; Structural Parity
                      </strong>
                      <span className="mt-0.5 block">{match.visualDetails.materialAlignment}</span>
                    </div>
                  )}
                </div>
              </div>
            )}
          </section>

          {/* Side-by-Side Lost vs Found Comparison */}
          <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Lost Item */}
            <div className="border border-slate-200 rounded-xl overflow-hidden bg-white flex flex-col">
              <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs">
                <span className="font-semibold text-red-700">Lost Report</span>
                <span className="font-mono-tabular text-slate-500">
                  {formatShortDate(lostItem?.eventTimestamp)}
                </span>
              </div>
              {lostItem ? (
                <div className="p-4 space-y-3 flex-1">
                  {lostItem.imageUrl && (
                    <ItemImage
                      src={lostItem.imageUrl}
                      alt={lostItem.title}
                      category={lostItem.category}
                      className="aspect-[16/10] rounded-lg"
                    />
                  )}
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">{lostItem.title}</h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {lostItem.category} · {lostItem.primaryColor}
                      {lostItem.brandOrModel ? ` · ${lostItem.brandOrModel}` : ''}
                    </p>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">{lostItem.description}</p>
                  <div className="text-xs text-slate-500 pt-2 border-t border-slate-100">
                    <strong className="font-medium text-slate-700">{lostItem.locationZone}</strong>
                    {lostItem.locationDetail ? ` — ${lostItem.locationDetail}` : ''}
                  </div>
                </div>
              ) : (
                <div className="p-4 text-xs text-slate-500">Lost report unavailable.</div>
              )}
            </div>

            {/* Found Item */}
            <div className="border border-slate-200 rounded-xl overflow-hidden bg-white flex flex-col">
              <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-blue-700">Found Submission</span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setBlindMode((prev) => !prev)}
                    className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900 font-medium whitespace-nowrap shrink-0"
                  >
                    {blindMode ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                    {blindMode ? 'Reveal Photo' : 'Hide Photo'}
                  </button>
                </div>
              </div>
              {foundItem ? (
                <div className="p-4 space-y-3 flex-1">
                  <div className="relative rounded-lg overflow-hidden">
                    <div className={blindMode ? 'blur-lg scale-105 transition-transform' : 'transition-transform'}>
                      <ItemImage
                        src={foundItem.imageUrl}
                        alt={foundItem.title}
                        category={foundItem.category}
                        className="aspect-[16/10]"
                      />
                    </div>
                    {blindMode && (
                      <div className="absolute inset-0 bg-slate-900/50 flex flex-col items-center justify-center text-center px-4">
                        <ShieldCheck className="w-6 h-6 text-white mb-1.5" />
                        <span className="text-xs font-medium text-white">
                          Blind Verification Mode Active
                        </span>
                        <span className="text-[11px] text-slate-200 mt-0.5">
                          Photo shielded so claimants verify marks from memory
                        </span>
                      </div>
                    )}
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">{foundItem.title}</h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {foundItem.category} · {foundItem.primaryColor} ·{' '}
                      <span className="font-mono-tabular">{formatShortDate(foundItem.eventTimestamp)}</span>
                    </p>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">{foundItem.description}</p>
                  <div className="text-xs text-slate-500 pt-2 border-t border-slate-100">
                    <strong className="font-medium text-slate-700">{foundItem.locationZone}</strong>
                    {distanceMeters !== null && (
                      <span className="font-mono-tabular text-slate-500">
                        {' '}
                        · ~{distanceMeters}m from lost spot
                      </span>
                    )}
                  </div>
                </div>
              ) : (
                <div className="p-4 text-xs text-slate-500">Found submission unavailable.</div>
              )}
            </div>
          </section>

          {/* Detective Forensic Summary & Multi-Agent Trace */}
          <section className="space-y-4 border-t border-slate-200 pt-6">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Detective Forensic Assessment</h3>
              <p className="text-sm text-slate-600 leading-relaxed mt-1.5">{match.reasoning}</p>
            </div>

            {match.matchingSignals.length > 0 && (
              <div>
                <h4 className="text-xs font-semibold text-slate-700 mb-2">Correlated Signals</h4>
                <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5 text-xs text-slate-600">
                  {match.matchingSignals.map((sig, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <span className="text-blue-700 font-mono-tabular mt-0.5">0{idx + 1}.</span>
                      <span>{sig}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {match.agentTrace.length > 0 && (
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-4">
                <h4 className="text-xs font-semibold text-slate-800 mb-2.5">
                  Multi-Agent Workflow Trace
                </h4>
                <ol className="space-y-2 text-xs text-slate-600">
                  {match.agentTrace.map((step, idx) => (
                    <li key={idx} className="flex items-start gap-2.5">
                      <span className="font-mono-tabular text-slate-400 shrink-0">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <span>{step}</span>
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </section>

          {/* Ownership Verification Questionnaire */}
          {canVerify && (
            <section className="border-t border-slate-200 pt-6 space-y-4">
              <div className="bg-gradient-to-r from-blue-900 via-indigo-900 to-slate-900 rounded-xl p-4 text-white shadow-md">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-blue-500/20 border border-blue-400/30 flex items-center justify-center text-blue-300">
                      <ShieldCheck className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-sm font-semibold text-white">
                          Autonomous Verification Agent
                        </h3>
                        <span className="text-[10px] bg-blue-500/30 text-blue-200 border border-blue-400/40 px-2 py-0.5 rounded-full font-mono font-medium">
                          Active Protocol
                        </span>
                      </div>
                      <p className="text-xs text-slate-300 mt-0.5">
                        Contextual questions generated from ground-truth evidence with zero answer leakage.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <select
                      value={strictness}
                      onChange={(e) =>
                        setStrictness(e.target.value as 'fair' | 'standard' | 'strict')
                      }
                      className="bg-slate-800/90 text-slate-200 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-blue-400"
                      title="Autonomous agent strictness protocol"
                    >
                      <option value="standard">Standard Protocol</option>
                      <option value="high_value">High-Value Strict</option>
                      <option value="fair">Accessible Baseline</option>
                    </select>

                    <button
                      type="button"
                      onClick={handleGenerateAutonomousChallenge}
                      disabled={generatingChallenge}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-50 rounded-lg transition-colors shadow-xs"
                      title="Ask the Autonomous Agent to generate fresh targeted questions"
                    >
                      {generatingChallenge ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <RefreshCw className="w-3.5 h-3.5" />
                      )}
                      <span>{generatingChallenge ? 'Generating...' : 'Regenerate Questions'}</span>
                    </button>
                  </div>
                </div>

                {/* Agent Strategy & Safeguards Notice */}
                {challengeMeta && (
                  <div className="mt-3 pt-3 border-t border-white/10 text-xs space-y-1.5 bg-black/20 rounded-lg p-3">
                    <div className="flex items-center justify-between text-[11px] text-blue-200 font-mono">
                      <span className="flex items-center gap-1.5">
                        <Shield className="w-3.5 h-3.5 text-blue-400" />
                        {challengeMeta.safeguardNotice}
                      </span>
                      <span className="capitalize text-slate-400">
                        {challengeMeta.estimatedDifficulty}
                      </span>
                    </div>
                    <p className="text-slate-200 text-xs leading-relaxed">
                      <strong className="text-blue-300 font-medium">Agent Strategy: </strong>
                      {challengeMeta.agentStrategy}
                    </p>
                  </div>
                )}
              </div>

              <form onSubmit={handleVerifySubmit} className="space-y-4">
                {activeQuestions.map((question, idx) => {
                  const plan = questionPlans[idx];
                  return (
                    <div
                      key={idx}
                      className="p-3.5 bg-white border border-slate-200 rounded-xl space-y-2 shadow-2xs hover:border-blue-300 transition-colors"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <label
                          htmlFor={`verify-q-${idx}`}
                          className="block text-sm font-medium text-slate-800 leading-snug"
                        >
                          <span className="font-mono text-blue-600 font-semibold mr-1.5">
                            Q{idx + 1}.
                          </span>
                          {question}
                        </label>
                        {plan && (
                          <div className="flex items-center gap-1 shrink-0">
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-mono capitalize bg-slate-100 text-slate-600 border border-slate-200">
                              {plan.targetAspect.replace('_', ' ')}
                            </span>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-mono capitalize border ${
                                plan.difficulty === 'strict'
                                  ? 'bg-red-50 text-red-700 border-red-200'
                                  : plan.difficulty === 'moderate'
                                    ? 'bg-amber-50 text-amber-700 border-amber-200'
                                    : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              }`}
                            >
                              {plan.difficulty}
                            </span>
                          </div>
                        )}
                      </div>

                      {plan?.rationale && (
                        <p className="text-[11px] text-slate-400 italic">
                          Targeting: {plan.rationale}
                        </p>
                      )}

                      <input
                        id={`verify-q-${idx}`}
                        type="text"
                        required
                        maxLength={380}
                        value={answers[idx] ?? ''}
                        onChange={(e) => {
                          const next = [...answers];
                          next[idx] = e.target.value;
                          setAnswers(next);
                        }}
                        placeholder="Provide the exact details from your possession of this item..."
                        className="w-full px-3.5 py-2 text-sm bg-slate-50/60 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 focus:bg-white transition-colors"
                      />
                    </div>
                  );
                })}

                {followUpQuestion && (
                  <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl space-y-2">
                    <div className="flex items-center gap-2 text-amber-900 font-semibold text-xs">
                      <ShieldAlert className="w-4 h-4 text-amber-600" />
                      <span>Adaptive Autonomous Follow-Up Required</span>
                    </div>
                    <label
                      htmlFor="verify-followup"
                      className="block text-sm font-medium text-amber-950"
                    >
                      {followUpQuestion}
                    </label>
                    <input
                      id="verify-followup"
                      type="text"
                      required
                      maxLength={380}
                      value={followUpAnswer}
                      onChange={(e) => setFollowUpAnswer(e.target.value)}
                      placeholder="Provide one more detail to confirm ownership..."
                      className="w-full px-3.5 py-2 text-sm bg-white border border-amber-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600/20 focus:border-amber-600"
                    />
                  </div>
                )}

                {evaluations.length > 0 && (
                  <div className="border border-slate-200 rounded-xl divide-y divide-slate-200 overflow-hidden bg-slate-50/50">
                    <div className="px-4 py-2 bg-slate-100/80 font-semibold text-xs text-slate-700 flex items-center justify-between">
                      <span>Autonomous Agent Evaluation Rubric</span>
                      <span className="font-mono text-blue-700 font-bold">
                        {match.verificationScore || evaluations.filter((e) => e.matched).length * 33}%
                      </span>
                    </div>
                    {evaluations.map((ev, idx) => (
                      <div key={idx} className="p-3.5 flex items-start gap-3 text-xs bg-white">
                        {ev.matched ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                        ) : (
                          <XCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="font-medium text-slate-900">{ev.question}</div>
                          <div className="text-slate-600 mt-0.5 leading-relaxed">{ev.note}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {match.verificationFeedback && (
                  <div className="p-3.5 text-xs text-slate-700 bg-blue-50/60 border border-blue-200 rounded-xl">
                    <span className="font-semibold text-slate-900">
                      Agent Evaluation Verdict ({match.verificationScore}%):{' '}
                    </span>
                    {match.verificationFeedback}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                  <button
                    type="button"
                    onClick={handleDismiss}
                    disabled={dismissing}
                    className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    {dismissing ? 'Dismissing...' : 'Not My Item (Dismiss)'}
                  </button>
                  <button
                    type="submit"
                    disabled={verifying}
                    className="inline-flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 shadow-sm"
                  >
                    {verifying && <Loader2 className="w-4 h-4 animate-spin" />}
                    {verifying ? 'Agent Evaluating Evidence...' : 'Authenticate & Verify Ownership'}
                  </button>
                </div>
              </form>
            </section>
          )}

          {/* Verified Recovery Pass & Handoff Completion */}
          {(match.status === 'verified' || match.status === 'recovered') && (
            <section className="border border-emerald-200 bg-emerald-50/60 rounded-xl p-6 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 text-emerald-800 text-sm font-semibold">
                    <ClipboardCheck className="w-5 h-5" />
                    {match.status === 'recovered'
                      ? 'Item Successfully Recovered'
                      : 'Ownership Verified — Recovery Pass Issued'}
                  </div>
                  <p className="text-xs text-emerald-900/80 mt-1">
                    Verification Confidence:{' '}
                    <span className="font-mono-tabular font-semibold">{match.verificationScore}%</span>
                    {' · '}
                    {match.verificationFeedback}
                  </p>
                </div>
                {match.handoffCode && (
                  <div className="bg-white border border-emerald-300 rounded-lg px-4 py-2 text-right">
                    <div className="text-[11px] text-slate-500">Pickup Claim Code</div>
                    <div className="font-mono-tabular text-xl font-bold text-slate-900 tracking-wider">
                      {match.handoffCode}
                    </div>
                  </div>
                )}
              </div>

              <div className="bg-white border border-emerald-200/80 rounded-lg p-4 space-y-2 text-xs text-slate-700">
                <div className="flex items-center gap-2 font-semibold text-slate-900">
                  <MapPin className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span>{match.handoffLocation || 'Student Union Info & Recovery Desk (Room 104)'}</span>
                </div>
                <p className="leading-relaxed">{match.handoffNotes}</p>
              </div>

              {match.status === 'verified' && (
                <div className="pt-2 space-y-3">
                  <div>
                    <label
                      htmlFor="handoff-confirm-note"
                      className="block text-xs font-medium text-emerald-950 mb-1"
                    >
                      Desk Handoff Confirmation Note
                    </label>
                    <input
                      id="handoff-confirm-note"
                      type="text"
                      maxLength={500}
                      value={handoffConfirmNote}
                      onChange={(e) => setHandoffConfirmNote(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-white border border-emerald-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleCompleteRecovery}
                    disabled={completing}
                    className="inline-flex items-center gap-2 px-5 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    {completing && <Loader2 className="w-4 h-4 animate-spin" />}
                    {completing ? 'Closing Case...' : 'Confirm Item Handed Back & Close Case'}
                  </button>
                </div>
              )}
            </section>
          )}

          {match.status === 'rejected' && (
            <section className="border border-red-200 bg-red-50/70 rounded-xl p-5 space-y-2 text-xs text-red-900">
              <div className="font-semibold text-sm">Match Dismissed or Unverified</div>
              <p className="leading-relaxed">
                {match.verificationFeedback ||
                  'This candidate match was dismissed. Both items remain available for future scans.'}
              </p>
            </section>
          )}

          {error && (
            <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg">
              {error}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import {
  analyzeItemImageAndNotes,
  extractVisualIntelligenceOnly,
  findMatchesAcrossCampus,
  generateAutonomousVerificationChallenge,
  sealForensics,
  verifyOwnershipClaim,
  type MatchableItemInput,
} from './server/aiAgents.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: '12mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'tracedesk-detective' });
  });

  // Image Intelligence Module: Deep extraction of visual features, colors, and logos
  app.post('/api/agents/extract-visual-intelligence', async (req, res) => {
    try {
      const { imageUrl, userNotes } = req.body ?? {};
      if (!imageUrl && (!userNotes || String(userNotes).trim().length < 3)) {
        res.status(400).json({ error: 'Provide an image URL/data or item notes to analyze.' });
        return;
      }
      const result = await extractVisualIntelligenceOnly({
        imageUrl: typeof imageUrl === 'string' ? imageUrl : undefined,
        userNotes: typeof userNotes === 'string' ? userNotes : undefined,
      });
      res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Visual intelligence extraction failed.';
      console.error('[API /agents/extract-visual-intelligence]', err);
      res.status(500).json({ error: message });
    }
  });

  // Autonomous Verification Agent: Generate targeted contextual questions
  app.post('/api/agents/generate-verification-questions', async (req, res) => {
    try {
      const { foundItem, lostItem, strictness } = req.body ?? {};
      if (!foundItem || !lostItem) {
        res.status(400).json({ error: 'foundItem and lostItem objects are required.' });
        return;
      }
      const challenge = await generateAutonomousVerificationChallenge({
        foundItem,
        lostItem,
        strictness: typeof strictness === 'string' ? (strictness as 'fair' | 'standard' | 'strict') : 'standard',
      });
      res.json(challenge);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to generate verification challenge.';
      console.error('[API /agents/generate-verification-questions]', err);
      res.status(500).json({ error: message });
    }
  });

  // Agent 1: Vision & Intake Forensic Analysis
  app.post('/api/agents/analyze-item', async (req, res) => {
    try {
      const { itemType, imageUrl, userNotes, locationZone } = req.body ?? {};
      if (itemType !== 'lost' && itemType !== 'found') {
        res.status(400).json({ error: 'itemType must be "lost" or "found".' });
        return;
      }
      if (!imageUrl && (!userNotes || String(userNotes).trim().length < 3)) {
        res.status(400).json({ error: 'Provide either an item photograph or brief notes to analyze.' });
        return;
      }

      const result = await analyzeItemImageAndNotes({
        itemType,
        imageUrl: typeof imageUrl === 'string' ? imageUrl : undefined,
        userNotes: typeof userNotes === 'string' ? userNotes : undefined,
        locationZone: typeof locationZone === 'string' ? locationZone : undefined,
      });
      res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Vision analysis failed.';
      console.error('[API /agents/analyze-item]', err);
      res.status(500).json({ error: message });
    }
  });

  // Seal private forensic clues for manual or demo found items
  app.post('/api/agents/seal-clues', (req, res) => {
    try {
      const { items } = req.body ?? {};
      if (!Array.isArray(items) || items.length > 15) {
        res.status(400).json({ error: 'Provide an array of up to 15 items to seal.' });
        return;
      }
      const sealedTokens = items.map(
        (entry: {
          distinctiveMarks?: string[];
          finderNotes?: string;
          brandOrModel?: string;
          primaryColor?: string;
        }) =>
          sealForensics({
            distinctiveMarks: Array.isArray(entry.distinctiveMarks) ? entry.distinctiveMarks : [],
            finderNotes: typeof entry.finderNotes === 'string' ? entry.finderNotes : '',
            brandOrModel: typeof entry.brandOrModel === 'string' ? entry.brandOrModel : '',
            primaryColor: typeof entry.primaryColor === 'string' ? entry.primaryColor : '',
          }),
      );
      res.json({ sealedTokens });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to seal forensic clues.';
      res.status(500).json({ error: message });
    }
  });

  // Agent 2: Spatial-Temporal Detective Matcher & Verification Strategist
  app.post('/api/agents/find-matches', async (req, res) => {
    try {
      const { lostItems, foundItems, existingPairs } = req.body ?? {};
      if (!Array.isArray(lostItems) || !Array.isArray(foundItems)) {
        res.status(400).json({ error: 'lostItems and foundItems arrays are required.' });
        return;
      }
      const matches = await findMatchesAcrossCampus({
        lostItems: lostItems as MatchableItemInput[],
        foundItems: foundItems as MatchableItemInput[],
        existingPairs: Array.isArray(existingPairs) ? existingPairs : [],
      });
      res.json({ matches });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Detective scan failed.';
      console.error('[API /agents/find-matches]', err);
      res.status(500).json({ error: message });
    }
  });

  // Agent 3 & 4: Ownership Verification & Recovery Coordinator
  app.post('/api/agents/verify-ownership', async (req, res) => {
    try {
      const { foundItem, lostItem, questions, answers } = req.body ?? {};
      if (!foundItem || !lostItem || !Array.isArray(questions) || !Array.isArray(answers)) {
        res.status(400).json({ error: 'foundItem, lostItem, questions, and answers are required.' });
        return;
      }
      const result = await verifyOwnershipClaim({
        foundItem,
        lostItem,
        questions,
        answers,
      });
      res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Ownership verification failed.';
      console.error('[API /agents/verify-ownership]', err);
      res.status(500).json({ error: message });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });

    // When HMR is disabled in middleware mode, serve a WebSocket-free /@vite/client
    // module implementing Vite's style and hot-context exports so browsers never
    // attempt a failing HMR WebSocket handshake.
    app.get('/@vite/client', (_req, res) => {
      res.type('application/javascript').send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function injectQuery(url) {
  return url;
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export class ErrorOverlay extends HTMLElement {}
`);
    });

    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`TraceDesk server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start TraceDesk server:', err);
  process.exit(1);
});

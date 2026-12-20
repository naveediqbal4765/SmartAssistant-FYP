const { setTimeout: delay } = require('node:timers/promises');

const GEMINI_INTERACTIONS_URL = 'https://generativelanguage.googleapis.com/v1beta/interactions';
const DEFAULT_GEMINI_MODEL = 'gemini-3.8-flash';
const REQUEST_TIMEOUT_MS = 60_000;
const FIRST_ATTEMPT_TIMEOUT_MS = 29_000;
const RETRY_DELAY_MS = 1_000;
let rateLimit;

const explainInteraction = async (engineResult) => {
  const apiKey = process.env.GEMINI_API_KEY?.trim();

  if (!apiKey || typeof fetch !== 'function') {
    return null;
  }

  const model = process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
  if (rateLimit?.model === model && rateLimit.retryAt > Date.now()) {
    return { rateLimited: true, retryAt: rateLimit.retryAt };
  }

  const signal = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  const findings = engineResult.conflicts.map(({ categories, severity, explanation }) => ({
    categories,
    severity,
    explanation
  }));

  try {
    const request = {
      method: 'POST',
      headers: {
        'x-goog-api-key': apiKey,
        'Api-Revision': '2026-05-20',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model,
        system_instruction: 'Write a short, plain-language explanation for a reader unfamiliar with medical terms. For each finding, explain what the risk means in everyday language and define any drug-class term needed to understand it. Use two or three short sentences per finding. Avoid repeating the original rule wording or merely restating the severity label. Base the explanation on the supplied findings, preserve their severity, and avoid guessing at mechanisms or adding interactions, treatment advice, or medication changes.',
        input: JSON.stringify(findings),
        generation_config: { thinking_level: 'low' },
        store: false
      }),
      signal
    };
    const firstAttemptSignal = AbortSignal.any([signal, AbortSignal.timeout(FIRST_ATTEMPT_TIMEOUT_MS)]);
    let response;
    let data;
    try {
      response = await fetch(GEMINI_INTERACTIONS_URL, { ...request, signal: firstAttemptSignal });
      if (response.ok) data = await response.json();
    } catch (error) {
      if (error.name !== 'TimeoutError' || signal.aborted) throw error;
      response = null;
    }

    if (!response || response.status === 503) {
      await response?.body?.cancel();
      await delay(RETRY_DELAY_MS, undefined, { signal });
      response = await fetch(GEMINI_INTERACTIONS_URL, request);
      if (response.ok) data = await response.json();
    }

    if (response.status === 429) {
      const retryAfter = response.headers.get('retry-after')?.trim();
      const requestedAt = Date.now();
      const retryDate = retryAfter && /^\d+$/.test(retryAfter)
        ? requestedAt + Number(retryAfter) * 1000
        : Date.parse(retryAfter || '');
      const retryAt = Number.isFinite(retryDate) && retryDate > requestedAt ? retryDate : null;
      if (retryAt) rateLimit = { model, retryAt };
      console.warn('Gemini interaction explanation rate limited (HTTP 429)');
      return { rateLimited: true, retryAt };
    }

    if (!response.ok) {
      console.warn(`Gemini interaction explanation failed (HTTP ${response.status})`);
      return null;
    }

    if (data?.status !== 'completed') return null;

    const explanation = data.steps
      ?.filter((step) => step.type === 'model_output')
      .flatMap((step) => step.content || [])
      .filter((part) => part.type === 'text' && typeof part.text === 'string')
      .map((part) => part.text)
      .join('')
      .trim();
    const ruleText = findings.map((finding) => finding.explanation).join(' ').trim();
    return explanation && explanation !== ruleText ? explanation : null;
  } catch {
    console.warn(signal.aborted
      ? `Gemini interaction explanation timed out after ${REQUEST_TIMEOUT_MS / 1000}s (${model})`
      : 'Gemini interaction explanation request failed');
    return null;
  }
};

module.exports = {
  explainInteraction
};

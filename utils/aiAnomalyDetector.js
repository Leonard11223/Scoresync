import { GoogleGenAI } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

/**
 * Analyze scores for anomalies using Gemini AI
 * @param {Array} judgeScores - Array of { judgeName, alias, scores: [{criteriaName, score, maxScore, weight}] }
 * @param {string} eventName
 * @param {string} contestantName
 * @returns {Object} { hasAnomaly, anomalies, summary, recommendation }
 */
export async function detectScoreAnomalies({ judgeScores, eventName, contestantName }) {
  try {
    if (!process.env.GEMINI_API_KEY) {
      return { hasAnomaly: false, anomalies: [], summary: 'AI not configured.', recommendation: '' };
    }

    if (!judgeScores || judgeScores.length < 2) {
      return { hasAnomaly: false, anomalies: [], summary: 'Not enough judges to detect anomalies.', recommendation: '' };
    }

    // Build score data for analysis
    const scoreData = judgeScores.map(j => ({
      judge: j.alias,
      scores: j.scores.map(s => ({
        criteria: s.criteriaName,
        score: s.score,
        maxScore: s.maxScore,
        weight: s.weight,
        percentage: ((s.score / s.maxScore) * 100).toFixed(1) + '%'
      }))
    }));

    const prompt = `You are an AI judge score analyzer for a competition scoring system called ScoreSync.

Event: "${eventName}"
Contestant: "${contestantName}"

Judge Scores:
${JSON.stringify(scoreData, null, 2)}

Analyze these scores and detect any anomalies. An anomaly is when a judge's score for a criteria deviates significantly (more than 20 points or 25%) from the average of other judges.

Respond ONLY in this exact JSON format, no markdown:
{
  "hasAnomaly": true or false,
  "anomalies": [
    {
      "judge": "Judge X alias",
      "criteria": "criteria name",
      "score": number,
      "average": number,
      "deviation": number,
      "severity": "high" or "medium",
      "note": "brief explanation"
    }
  ],
  "summary": "one sentence summary in English",
  "recommendation": "one actionable recommendation for the tabulator"
}`;

    const response = await ai.models.generateContent({
      model: 'gemini-2.0-flash',
      contents: prompt,
    });

    const text = response.text?.trim() || '';
    // Clean up response — remove markdown code blocks if present
    const clean = text.replace(/^```json\n?/,'').replace(/\n?```$/,'').trim();
    const result = JSON.parse(clean);
    return result;

  } catch (err) {
    console.error('[AI Anomaly Detector]', err.message);
    return { hasAnomaly: false, anomalies: [], summary: 'AI analysis unavailable.', recommendation: '' };
  }
}

// Rule-based "get ready for your next check-in", used when the AI is unavailable.
import { REVIEW_DIMENSIONS } from './reviewMetrics.js';
import { nextStepOf } from './followThrough.js';

const LABELS = { output_quality: 'Output Quality', attendance: 'Attendance', teamwork: 'Teamwork' };

export function rulePrep(reviews) {
  const ordered = [...reviews].sort((a, b) => a.period.localeCompare(b.period));
  const last = ordered[ordered.length - 1];
  if (!last) return { questions: [], reflection: [], bring: [], step: null };
  const step = nextStepOf(last);
  const prev = ordered[ordered.length - 2];
  const dims = REVIEW_DIMENSIONS.map((k) => ({ label: LABELS[k], score: Number(last[k]), change: prev ? Number(last[k]) - Number(prev[k]) : 0 }));
  const weakest = [...dims].sort((a, b) => a.score - b.score || a.change - b.change)[0];
  const strongest = [...dims].sort((a, b) => b.score - a.score)[0];
  const questions = [
    `What would a 4 or 5 in ${weakest.label} look like for my role next month?`,
    step ? `How will we judge whether I've met my next step ("${step.replace(/\.$/, '')}")?` : 'What one next step should I focus on before our next check-in?',
    `Is there anything I could take on that builds on my ${strongest.label}?`,
  ];
  const reflection = step
    ? ['How far did you get with your next step, and what helped or got in the way?', 'What support would make it easier next month?']
    : ['What went best this month, and what would you change?', 'Which one thing do you most want feedback on?'];
  const bring = [`One or two concrete examples of your ${weakest.label.toLowerCase()} this month.`];
  return { questions, reflection, bring, step };
}

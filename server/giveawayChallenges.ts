import crypto from 'node:crypto';
import type { AutoGiveawayQuestion, GiveawayChallengePayload } from '../src/types/game.ts';

export interface ServerGiveawayChallenge extends GiveawayChallengePayload {
  acceptedAnswers: string[];
  claimedBy?: string;
}

interface StaticEnglishPrompt {
  label: string;
  prompt: string;
  hint: string;
  answers: string[];
}

const ENGLISH_CHALLENGE_BANK: StaticEnglishPrompt[] = [
  {
    label: 'Word Scramble',
    prompt: 'Unscramble the word: T I C K S M A N',
    hint: 'The star runner of this game',
    answers: ['stickman'],
  },
  {
    label: 'Word Scramble',
    prompt: 'Unscramble the word: N O R C W',
    hint: 'Royal headwear',
    answers: ['crown'],
  },
  {
    label: 'Word Scramble',
    prompt: 'Unscramble the word: D A I M O N D',
    hint: 'A bright blue gem',
    answers: ['diamond'],
  },
  {
    label: 'Word Scramble',
    prompt: 'Unscramble the word: P T R H O Y',
    hint: 'Awarded to a champion',
    answers: ['trophy'],
  },
  {
    label: 'Word Scramble',
    prompt: 'Unscramble the word: C H A M I P O N',
    hint: 'First place winner',
    answers: ['champion'],
  },
  {
    label: 'Word Scramble',
    prompt: 'Unscramble the word: V I T C O R Y',
    hint: 'Winning a match',
    answers: ['victory'],
  },
  {
    label: 'Word Scramble',
    prompt: 'Unscramble the word: K M R A E T',
    hint: 'Place where players trade items',
    answers: ['market'],
  },
  {
    label: 'Word Scramble',
    prompt: 'Unscramble the word: R A C T I E P C',
    hint: 'Training before a big race',
    answers: ['practice'],
  },
  {
    label: 'English Riddle',
    prompt: 'What has keys that open no locks?',
    hint: 'Musical instrument or typing device',
    answers: ['piano', 'keyboard'],
  },
  {
    label: 'English Riddle',
    prompt: 'What gets wetter the more it dries?',
    hint: 'Found in a bathroom',
    answers: ['towel'],
  },
  {
    label: 'English Riddle',
    prompt: 'What has hands, a face, and numbers, but cannot clap?',
    hint: 'Tells you the time',
    answers: ['clock', 'watch'],
  },
  {
    label: 'English Riddle',
    prompt: 'What begins with T, ends with T, and has tea inside it?',
    hint: 'Used for serving hot drinks',
    answers: ['teapot'],
  },
  {
    label: 'English Riddle',
    prompt: 'What belongs to you, yet other people use it more than you do?',
    hint: 'What everyone calls you',
    answers: ['name', 'your name', 'my name'],
  },
  {
    label: 'English Riddle',
    prompt: 'Which 5-letter English word becomes shorter when you add two letters to it?',
    hint: 'Opposite of tall / long',
    answers: ['short'],
  },
  {
    label: 'English Riddle',
    prompt: 'I speak without a mouth and hear without ears. What am I?',
    hint: 'Sound bouncing off mountains',
    answers: ['echo'],
  },
  {
    label: 'English Vocabulary',
    prompt: 'What is the opposite of "ancient"?',
    hint: 'Starts with M or N',
    answers: ['modern', 'new'],
  },
  {
    label: 'English Vocabulary',
    prompt: 'What is the opposite of "generous"?',
    hint: 'Unwilling to share',
    answers: ['selfish', 'stingy', 'greedy', 'mean'],
  },
  {
    label: 'English Vocabulary',
    prompt: 'What do you call a word that means the SAME as another word (e.g., fast / quick)?',
    hint: 'Opposite of antonym',
    answers: ['synonym'],
  },
  {
    label: 'English Grammar',
    prompt: 'What is the plural form of the word "mouse"?',
    hint: 'Irregular plural (4 letters)',
    answers: ['mice'],
  },
  {
    label: 'English Grammar',
    prompt: 'What is the plural form of the word "child"?',
    hint: 'Irregular plural (8 letters)',
    answers: ['children'],
  },
  {
    label: 'English Grammar',
    prompt: 'What is the past tense of the verb "teach"?',
    hint: 'Starts with T (6 letters)',
    answers: ['taught'],
  },
  {
    label: 'English Grammar',
    prompt: 'What is the past tense of the verb "buy"?',
    hint: 'Starts with B (6 letters)',
    answers: ['bought'],
  },
  {
    label: 'English Idiom',
    prompt: 'Complete the idiom: "Actions speak louder than ___"',
    hint: 'What you say when talking',
    answers: ['words'],
  },
  {
    label: 'English Idiom',
    prompt: 'Complete the idiom: "A piece of ___" (meaning very easy)',
    hint: 'A sweet birthday dessert',
    answers: ['cake'],
  },
  {
    label: 'English Trivia',
    prompt: 'How many letters are in the standard English alphabet?',
    hint: 'Between 20 and 30',
    answers: ['26', 'twenty six', 'twenty-six'],
  },
  {
    label: 'English Trivia',
    prompt: 'Name the largest planet in our solar system.',
    hint: 'Starts with J',
    answers: ['jupiter'],
  },
  {
    label: 'English Trivia',
    prompt: 'Which month has 28 days in a regular non-leap year? (2nd month)',
    hint: 'Winter month starting with F',
    answers: ['february'],
  },
  {
    label: 'English Trivia',
    prompt: 'What color do you get when you mix blue and yellow?',
    hint: 'Color of grass',
    answers: ['green'],
  },
  {
    label: 'English Trivia',
    prompt: 'Which ocean is the largest on Earth?',
    hint: 'Starts with P',
    answers: ['pacific', 'pacific ocean'],
  },
  {
    label: 'English Trivia',
    prompt: 'How many continents are there on Earth? (Write a number)',
    hint: 'Between 5 and 9',
    answers: ['7', 'seven'],
  },
];

function randInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function buildMathChallenge(): {
  categoryLabel: string;
  prompt: string;
  hint: string;
  acceptedAnswers: string[];
} {
  const kind = randInt(0, 5);

  if (kind === 0) {
    const a = randInt(24, 89);
    const b = randInt(17, 68);
    const ans = a + b;
    return {
      categoryLabel: 'Math Sprint',
      prompt: `Calculate: ${a} + ${b} = ?`,
      hint: 'Enter the exact sum',
      acceptedAnswers: [String(ans)],
    };
  }
  if (kind === 1) {
    const a = randInt(65, 145);
    const b = randInt(18, 54);
    const ans = a - b;
    return {
      categoryLabel: 'Math Sprint',
      prompt: `Calculate: ${a} − ${b} = ?`,
      hint: 'Enter the exact difference',
      acceptedAnswers: [String(ans)],
    };
  }
  if (kind === 2) {
    const a = randInt(6, 14);
    const b = randInt(4, 12);
    const c = randInt(3, 19);
    const ans = a * b + c;
    return {
      categoryLabel: 'Order of Operations',
      prompt: `Solve: (${a} × ${b}) + ${c} = ?`,
      hint: 'Multiply first, then add',
      acceptedAnswers: [String(ans)],
    };
  }
  if (kind === 3) {
    const divisor = randInt(4, 9);
    const quotient = randInt(6, 14);
    const dividend = divisor * quotient;
    const bonus = randInt(5, 22);
    const ans = quotient + bonus;
    return {
      categoryLabel: 'Math Puzzle',
      prompt: `Solve: (${dividend} ÷ ${divisor}) + ${bonus} = ?`,
      hint: 'Divide first, then add',
      acceptedAnswers: [String(ans)],
    };
  }
  if (kind === 4) {
    const factor = randInt(5, 13);
    const missing = randInt(4, 12);
    const product = factor * missing;
    return {
      categoryLabel: 'Missing Number',
      prompt: `Find the missing number: ${factor} × ? = ${product}`,
      hint: 'Enter the value of ?',
      acceptedAnswers: [String(missing)],
    };
  }

  // Sequence challenge
  const start = randInt(2, 6);
  const step = randInt(4, 11);
  const s1 = start;
  const s2 = start + step;
  const s3 = start + step * 2;
  const s4 = start + step * 3;
  const ans = start + step * 4;
  return {
    categoryLabel: 'Number Sequence',
    prompt: `What comes next in the sequence: ${s1}, ${s2}, ${s3}, ${s4}, ?`,
    hint: 'Find the pattern step',
    acceptedAnswers: [String(ans)],
  };
}

export function normalizeChallengeAnswer(raw: string): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/^(a|an|the)\s+/i, '')
    .replace(/[!?.]+$/g, '')
    .replace(/,/g, '')
    .replace(/\s+/g, ' ');
}

export function createServerGiveawayChallenge(params: {
  roomKey: string;
  roomLabel: string;
  item: { kind: string; id: string; name: string };
  createdBy: string;
  durationMs?: number;
  customQuestions?: AutoGiveawayQuestion[];
  useBuiltInQuestions?: boolean;
}): ServerGiveawayChallenge {
  const now = Date.now();
  const duration = Math.max(20_000, params.durationMs || 90_000);
  const customPool = (params.customQuestions || []).filter(
    q => q && q.prompt?.trim() && Array.isArray(q.answers) && q.answers.some(a => String(a || '').trim()),
  );
  const allowBuiltIn = params.useBuiltInQuestions !== false || customPool.length === 0;

  if (customPool.length > 0 && (!allowBuiltIn || Math.random() < 0.6)) {
    const pick = customPool[Math.floor(Math.random() * customPool.length)];
    return {
      id: `gc_${crypto.randomBytes(5).toString('hex')}`,
      roomKey: params.roomKey,
      roomLabel: params.roomLabel,
      category: 'english',
      categoryLabel: pick.categoryLabel?.trim() || 'Trivia Challenge',
      prompt: pick.prompt.trim(),
      hint: pick.hint?.trim() || undefined,
      item: params.item,
      createdBy: params.createdBy,
      createdAt: now,
      expiresAt: now + duration,
      acceptedAnswers: pick.answers.map(normalizeChallengeAnswer).filter(Boolean),
    };
  }

  const useMath = Math.random() < 0.5;
  if (useMath) {
    const math = buildMathChallenge();
    return {
      id: `gc_${crypto.randomBytes(5).toString('hex')}`,
      roomKey: params.roomKey,
      roomLabel: params.roomLabel,
      category: 'math',
      categoryLabel: math.categoryLabel,
      prompt: math.prompt,
      hint: math.hint,
      item: params.item,
      createdBy: params.createdBy,
      createdAt: now,
      expiresAt: now + duration,
      acceptedAnswers: math.acceptedAnswers.map(normalizeChallengeAnswer),
    };
  }

  const pick = ENGLISH_CHALLENGE_BANK[Math.floor(Math.random() * ENGLISH_CHALLENGE_BANK.length)];
  return {
    id: `gc_${crypto.randomBytes(5).toString('hex')}`,
    roomKey: params.roomKey,
    roomLabel: params.roomLabel,
    category: 'english',
    categoryLabel: pick.label,
    prompt: pick.prompt,
    hint: pick.hint,
    item: params.item,
    createdBy: params.createdBy,
    createdAt: now,
    expiresAt: now + duration,
    acceptedAnswers: pick.answers.map(normalizeChallengeAnswer),
  };
}

export function isChallengeAnswerCorrect(challenge: ServerGiveawayChallenge, rawAnswer: string): boolean {
  const norm = normalizeChallengeAnswer(rawAnswer);
  if (!norm) return false;
  return challenge.acceptedAnswers.some(ans => ans === norm);
}

export function toPublicGiveawayChallenge(challenge: ServerGiveawayChallenge): GiveawayChallengePayload {
  return {
    id: challenge.id,
    roomKey: challenge.roomKey,
    roomLabel: challenge.roomLabel,
    category: challenge.category,
    categoryLabel: challenge.categoryLabel,
    prompt: challenge.prompt,
    hint: challenge.hint,
    item: challenge.item,
    createdBy: challenge.createdBy,
    createdAt: challenge.createdAt,
    expiresAt: challenge.expiresAt,
  };
}

"use strict";
/* Starter quizzes. They are normalised (and get fresh ids) when added to the library. */
const TEMPLATES = [
  {
    key: 'crypto', title: 'Crypto 101', desc: 'Seven questions on crypto basics, using every question type.',
    quiz: { title: 'Crypto 101', questions: [
      { type: 'quiz', text: 'What is the maximum supply of Bitcoin?', answers: ['21 million', '100 million', 'Unlimited', '18 million'], correct: 0, time: 20 },
      { type: 'truefalse', text: 'Ethereum moved from Proof of Work to Proof of Stake in 2022.', correct: 0, time: 15 },
      { type: 'multi', text: 'Which of these are stablecoins? Pick all that apply.', answers: ['USDC', 'Solana', 'DAI', 'Dogecoin'], corrects: [0, 2], time: 30 },
      { type: 'type', text: 'What is the smallest unit of Bitcoin called?', accepted: ['Satoshi', 'Satoshis', 'Sat', 'Sats'], time: 30 },
      { type: 'quiz', text: 'Where does "HODL" famously come from?', answers: ['A typo of "hold"', 'Hold On for Dear Life', 'A wallet brand', 'A Satoshi quote'], correct: 0, time: 20, points: 2 },
      { type: 'quiz', text: 'A stablecoin is usually pegged to…', answers: ['Gold only', 'Another crypto', 'A fiat currency like USD', 'Nothing'], correct: 2, time: 15 },
      { type: 'poll', text: 'How long have you been into crypto?', answers: ['Just curious', 'Under a year', '1–4 years', '5+ years'], time: 20 }
    ] }
  },
  {
    key: 'general', title: 'General knowledge', desc: 'A quick pub-quiz mix of capitals, science and nature.',
    quiz: { title: 'General knowledge', questions: [
      { type: 'quiz', text: 'What is the capital of Australia?', answers: ['Sydney', 'Canberra', 'Melbourne', 'Perth'], correct: 1, time: 20 },
      { type: 'type', text: 'What is the capital of Portugal?', accepted: ['Lisboa', 'Lisbon'], time: 20 },
      { type: 'truefalse', text: 'Lightning never strikes the same place twice.', correct: 1, time: 15 },
      { type: 'multi', text: 'Which of these are planets?', answers: ['Mars', 'Pluto', 'Venus', 'The Moon'], corrects: [0, 2], time: 25 },
      { type: 'quiz', text: 'How many hearts does an octopus have?', answers: ['1', '2', '3', '8'], correct: 2, time: 20 },
      { type: 'quiz', text: 'Which element has the chemical symbol "Au"?', answers: ['Silver', 'Gold', 'Argon', 'Aluminium'], correct: 1, time: 20, points: 2 },
      { type: 'truefalse', text: 'The Great Wall of China is visible from the Moon with the naked eye.', correct: 1, time: 15 }
    ] }
  },
  {
    key: 'icebreaker', title: 'Ice-breaker', desc: 'Mostly polls, to warm up a room. Almost no points at stake.',
    quiz: { title: 'Ice-breaker', questions: [
      { type: 'poll', text: 'Coffee or tea?', answers: ['Coffee', 'Tea', 'Both', 'Neither'], time: 15 },
      { type: 'poll', text: 'When do you do your best work?', answers: ['Early morning', 'Late morning', 'Afternoon', 'Night owl'], time: 15 },
      { type: 'poll', text: 'Pick a superpower.', answers: ['Flying', 'Invisibility', 'Teleporting', 'Time travel'], time: 20 },
      { type: 'quiz', text: 'Warm-up: how many minutes are in a day?', answers: ['1,440', '2,400', '1,200', '3,600'], correct: 0, time: 20, points: 0 },
      { type: 'poll', text: 'Pineapple on pizza?', answers: ['Yes, love it', 'Never', 'Only on Fridays'], time: 15 },
      { type: 'poll', text: 'How is your energy right now?', answers: ['🔋 Full', '🙂 Good', '😴 Low', '☕ Need coffee'], time: 15 }
    ] }
  }
];
function templateQuiz(key) { const t = TEMPLATES.find(x => x.key === key); return t ? normalizeQuiz(clone(t.quiz)) : null; }

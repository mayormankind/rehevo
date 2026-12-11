/**
 * Fictional sample data for the public demo.
 * No real user, no database, no AI call. Every screen that uses this
 * must be labelled sample only.
 */
export const DEMO_LABEL = "Demo data: sample only";

export const DEMO_SCENARIO = {
  title: "Final Interview",
  plainSummary:
    "You practise a job interview out loud. Rehevo asks one question at a time, listens to your answer, then asks a follow-up, like a real interviewer would.",
  howItWorks: [
    "Choose a moment, for example a final interview, a pitch, or a difficult conversation.",
    "Answer 5 questions. You can speak out loud, or type if you prefer.",
    "Afterwards, read a short report on what landed well and what to tighten next time.",
  ],
  sessionLength: "5 questions. Most people take about 10 to 15 minutes.",
};

export const DEMO_TURNS = [
  {
    role: "ai" as const,
    label: "Interviewer",
    text: "Walk me through a decision you made that did not work out.",
  },
  {
    role: "user" as const,
    label: "Sample answer",
    text: "In my last project I chose to rebuild a booking page from scratch instead of fixing the old one. It took three weeks longer than planned. What I learned was to test the risky part first, in one small piece, before committing the whole team.",
  },
  {
    role: "ai" as const,
    label: "Interviewer follow-up",
    text: "What would you do differently in the first week if you faced that choice again?",
  },
  {
    role: "user" as const,
    label: "Sample answer",
    text: "I would build the payment step first, show it to two real users, and only then decide. That would have told us in days, not weeks, whether the rebuild was worth it.",
  },
];

export const DEMO_REPORT = {
  summary:
    "You stayed clear when pressed. Your examples were specific, and your second answer was stronger than your first.",
  dimensions: [
    { label: "Composure", value: 78, note: "You held steady under pressure. Keep that pace." },
    { label: "Clarity", value: 74, note: "Your points landed. Tighter phrasing would sharpen them further." },
    { label: "Specificity", value: 82, note: "Concrete examples did the heavy lifting. Keep naming real moments." },
    { label: "Reasoning", value: 76, note: "Your logic held. Make the why explicit earlier in your answer." },
    { label: "Delivery", value: 71, note: "Steady delivery. Watch your pacing when the question turns." },
  ],
  momentToRevisit: {
    question: "Walk me through a decision you made that did not work out.",
    observation:
      "Strong, specific response with a clear example. Name the result sooner, then explain what changed.",
    score: 80,
  },
};

export const DEMO_PRICING_NOTE =
  "Rehevo is in early access. There is no paid plan live today, and no card is asked for to try the sample or create an account. If pricing is introduced later, it will be stated plainly here before anyone is charged.";

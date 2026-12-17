export interface StaticChip {
  id: string;
  label: string;
  nextNodeId: string;
}

export interface StaticTreeNode {
  id: string;
  message: string;
  typingDelayMs: number;
  chips: StaticChip[];
  /**
   * When true, this node represents a terminal high-intent prompt where the
   * visitor is encouraged to type their specific note/request in the input box.
   */
  isHighIntentPrompt?: boolean;
  intentTag?: string;
}

export const INITIAL_NODE_ID = "welcome";

export const STATIC_TREE: Record<string, StaticTreeNode> = {
  welcome: {
    id: "welcome",
    message:
      "Hey there — I'm Luke Willis's assistant. You can explore what Luke is up to below, or type a message anytime to start a conversation.",
    typingDelayMs: 0,
    chips: [
      {
        id: "chip-working-on",
        label: "What is Luke working on?",
        nextNodeId: "working_on",
      },
      {
        id: "chip-background",
        label: "Background & experience",
        nextNodeId: "background",
      },
      {
        id: "chip-projects",
        label: "Projects & ventures",
        nextNodeId: "projects",
      },
      {
        id: "chip-consulting",
        label: "Work with Luke / Consulting",
        nextNodeId: "work_with_luke",
      },
      {
        id: "chip-reach-out",
        label: "Reach out directly",
        nextNodeId: "reach_out",
      },
    ],
  },

  working_on: {
    id: "working_on",
    message:
      "Right now, Luke is focused on applied AI systems—specifically human-in-the-loop agent workflows, low-latency interfaces, and advising early-stage founders on 0-to-1 product engineering.",
    typingDelayMs: 420,
    chips: [
      {
        id: "chip-projects-from-work",
        label: "Projects & ventures",
        nextNodeId: "projects",
      },
      {
        id: "chip-consulting-from-work",
        label: "Work with Luke / Consulting",
        nextNodeId: "work_with_luke",
      },
      {
        id: "chip-back-home",
        label: "Back to main options",
        nextNodeId: "welcome",
      },
    ],
  },

  background: {
    id: "background",
    message:
      "Luke has 10+ years of experience building full-stack web products, distributed systems, and developer tools. He's led engineering and product teams at high-growth startups, working deeply across TypeScript, Next.js, GCP, Postgres, and LLM orchestration.",
    typingDelayMs: 450,
    chips: [
      {
        id: "chip-working-from-bg",
        label: "What is Luke working on?",
        nextNodeId: "working_on",
      },
      {
        id: "chip-consulting-from-bg",
        label: "Work with Luke / Consulting",
        nextNodeId: "work_with_luke",
      },
      {
        id: "chip-back-home-bg",
        label: "Back to main options",
        nextNodeId: "welcome",
      },
    ],
  },

  projects: {
    id: "projects",
    message:
      "A few highlights:\n• **lukewillis.com** — This chat-first hub with a zero-cost static tree, 2-tier AI gatekeeper, live Slack takeover, and email continuity.\n• **AI & Dev Tools** — Independent utilities for structured LLM outputs, evals, and real-time collaborative interfaces.\n• **Technical Advisory** — Helping product teams ship reliable AI features without over-engineering.",
    typingDelayMs: 480,
    chips: [
      {
        id: "chip-consulting-from-proj",
        label: "Work with Luke / Consulting",
        nextNodeId: "work_with_luke",
      },
      {
        id: "chip-reach-out-from-proj",
        label: "Reach out directly",
        nextNodeId: "reach_out",
      },
      {
        id: "chip-back-home-proj",
        label: "Back to main options",
        nextNodeId: "welcome",
      },
    ],
  },

  work_with_luke: {
    id: "work_with_luke",
    message:
      "Luke takes on a small number of consulting, advisory, and speaking engagements each quarter—mostly around 0-to-1 AI architecture and product engineering.\n\nDrop a quick note below with what you're building, your timeline, and how Luke can help, and I'll get it routed right away.",
    typingDelayMs: 400,
    isHighIntentPrompt: true,
    intentTag: "consulting_or_advisory",
    chips: [
      {
        id: "chip-back-home-consult",
        label: "Back to main options",
        nextNodeId: "welcome",
      },
    ],
  },

  reach_out: {
    id: "reach_out",
    message:
      "Happy to pass a note to Luke. Type your message below—let me know who you are and what you're reaching out about so I can route it properly.",
    typingDelayMs: 360,
    isHighIntentPrompt: true,
    intentTag: "direct_outreach",
    chips: [
      {
        id: "chip-back-home-reach",
        label: "Back to main options",
        nextNodeId: "welcome",
      },
    ],
  },
};

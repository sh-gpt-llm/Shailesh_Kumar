#!/usr/bin/env node
/**
 * Content Research Agent
 *
 * Picks one of four rotating themes and, within it, the next narrow sub-topic,
 * uses an AI model with live web search to research it and draft a full
 * article, then writes it into
 * src/content/writing/ as a DRAFT (draft: true) for human review in the CMS
 * before it ever appears on the live site.
 *
 * To avoid repeating itself it: passes every existing article title to the
 * model, rejects a title too close to an existing one (one retry), and skips
 * the run while MAX_PENDING_DRAFTS drafts are already waiting for review.
 *
 * Requires OPENAI_API_KEY as an environment variable (set as a GitHub repo
 * secret; see the workflow file that calls this script).
 */
import { writeFile, mkdir, readFile, readdir } from "node:fs/promises";
import path from "node:path";

const OPENAI_API_KEY = process.env.OPENAI_API_KEY;
// CONTENT_AGENT_DRY_RUN=1 prints what would be researched and exits without
// calling the model or writing anything. Useful for checking topic selection.
const DRY_RUN = process.env.CONTENT_AGENT_DRY_RUN === "1";
// Skip the run while this many drafts are already waiting for review.
const MAX_PENDING_DRAFTS = Number(process.env.CONTENT_AGENT_MAX_PENDING ?? 3);
// Word-overlap score (0-1) above which a new title counts as a repeat.
const SIMILARITY_THRESHOLD = 0.5;

if (!OPENAI_API_KEY && !DRY_RUN) {
  console.error("Missing OPENAI_API_KEY environment variable.");
  process.exit(1);
}

// Each theme has a list of narrow sub-topics. Every run of a theme takes the
// next sub-topic in turn, so an article goes deep on one idea instead of
// touring the whole theme (which is what produced near-identical drafts).
const THEMES = [
  {
    name: "Enterprise Architecture & Governance",
    category: "Architecture",
    subtopics: [
      "how to set up a design authority whose decision rights engineers actually respect",
      "writing architecture guardrails that are testable and automatable instead of PDF policy",
      "application portfolio rationalization: deciding what to retire when every app has a sponsor",
      "reference architectures that teams reuse versus ones that rot on a wiki",
      "architecture governance under GxP, SOX or similar regulatory regimes: what auditors actually ask for",
      "measuring whether an architecture review board adds value or just adds delay",
    ],
  },
  {
    name: "AI Strategy & Agentic AI",
    category: "Strategy",
    subtopics: [
      "evaluating LLM and agent quality in production, beyond the demo",
      "AI investment triage: killing AI use cases early and on purpose",
      "what the EU AI Act and similar regulation change for an enterprise AI operating model",
      "build, buy or partner decisions for enterprise AI platforms",
      "human-in-the-loop design patterns for agentic workflows in regulated processes",
      "identity, access and accountability for autonomous AI agents in the enterprise",
    ],
  },
  {
    name: "Digital Core & ERP Modernization",
    category: "Pattern",
    subtopics: [
      "multi-ERP harmonization: master data first, or process first?",
      "carve-out technology separation and surviving the Transition Services Agreement clock",
      "integration architecture for the digital core: events, APIs and the end of point-to-point",
      "data migration strategy for ERP programmes: what to bring across and what to leave behind",
      "running finance close on a modernized core: real-time reporting in practice",
      "keeping an SAP clean core: extension patterns and the governance that enforces them",
    ],
  },
  {
    name: "Management & Business Consulting",
    category: "Consulting",
    subtopics: [
      "turning a technology strategy into a funded roadmap executives will sign",
      "capability-based planning as a bridge between strategy and IT investment",
      "how architects should communicate trade-offs to a board or executive committee",
      "measuring the business value of enterprise architecture",
      "technology due diligence in M&A: what to look for in the first 30 days",
      "running enterprise architecture as an internal consulting practice",
    ],
  },
];

const STATE_FILE = path.join(process.cwd(), "scripts", ".content-agent-state.json");

async function loadState() {
  try {
    const state = JSON.parse(await readFile(STATE_FILE, "utf-8"));
    return { lastThemeIndex: state.lastThemeIndex ?? -1, subtopicIndex: state.subtopicIndex ?? {} };
  } catch {
    return { lastThemeIndex: -1, subtopicIndex: {} };
  }
}

async function saveState(state) {
  await writeFile(STATE_FILE, JSON.stringify(state, null, 2) + "\n");
}

const WRITING_DIR = path.join(process.cwd(), "src", "content", "writing");

function frontmatterValue(raw, key) {
  const line = raw.match(new RegExp(`^${key}:\\s*(.+)$`, "m"))?.[1]?.trim();
  if (!line) return undefined;
  try {
    return JSON.parse(line);
  } catch {
    return line.replace(/^["']|["']$/g, "");
  }
}

// Every article on the site, published or draft, so the model can be told
// what is already covered and new titles can be checked for repeats.
async function loadExistingArticles() {
  const files = (await readdir(WRITING_DIR)).filter((f) => f.endsWith(".md"));
  const articles = [];
  for (const file of files) {
    const raw = await readFile(path.join(WRITING_DIR, file), "utf-8");
    const title = frontmatterValue(raw, "title");
    if (!title) continue;
    const tags = frontmatterValue(raw, "tags");
    articles.push({
      file,
      title: String(title),
      tags: Array.isArray(tags) ? tags : [],
      draft: /^draft:\s*true\s*$/m.test(raw),
    });
  }
  return articles;
}

const STOPWORDS = new Set(
  "a an and the of in on for to from with by as at or vs versus into how why what when is are be your its it this that strategies strategy guide approach approaches enterprise enterprises large".split(" ")
);

function wordSet(text) {
  return new Set(
    text
      .toLowerCase()
      .replace(/\bgen ?ai\b/g, "generative ai")
      .replace(/\bs\/4 ?hana\b/g, "hana")
      .replace(/[^a-z0-9/ ]+/g, " ")
      .split(/\s+/)
      .filter((w) => w.length > 1 && !STOPWORDS.has(w))
  );
}

function similarity(a, b) {
  const A = wordSet(a);
  const B = wordSet(b);
  if (!A.size || !B.size) return 0;
  let shared = 0;
  for (const w of A) if (B.has(w)) shared++;
  return shared / (A.size + B.size - shared);
}

function closestExisting(title, existing) {
  let best = { score: 0, article: null };
  for (const article of existing) {
    const score = similarity(title, article.title);
    if (score > best.score) best = { score, article };
  }
  return best;
}

// The web search tool appends ?utm_source=openai to every link it cites.
function cleanLinks(markdown) {
  return markdown
    .replace(/\?utm_source=openai&/g, "?")
    .replace(/[?&]utm_source=openai/g, "");
}

function slugify(title) {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 60);
}

async function researchAndDraft(theme, subtopic, existingTitles, avoidNote = "") {
  const systemPrompt = `You are a ghostwriter for Shailesh Kumar, a Senior Principal Enterprise Architect at GSK with 18+ years across telecom, healthcare, and life sciences. You write sharp, evidence-based thought-leadership articles for his personal brand site. Voice: confident, precise, no fluff, grounded in real frameworks and real-world examples. Always research current, real information using web search before writing - cite concrete facts, recent developments, or named frameworks/companies where relevant.`;

  const userPrompt = [
    `Research and write one original, well-grounded article (800-1000 words) for the theme "${theme.name}".`,
    `Focus narrowly on this one sub-topic: ${subtopic}.`,
    `Make one clear, arguable point and defend it, rather than surveying the whole field. Write in the first person as a practitioner, with concrete examples, trade-offs and recent developments. Where relevant you may mention Shailesh's Practice tools on this site (Tech Radar, NEXA, EARB, AI Governance), but do not force it.`,
    `These articles already exist on the site. Do not repeat, rephrase or retitle any of them; choose a clearly different angle and title:`,
    ...existingTitles.map((t) => `- ${t}`),
    avoidNote,
    `The body must be Markdown with ## headings, no title heading (title is separate), and can include inline markdown links to real sources found via research.`,
  ]
    .filter(Boolean)
    .join("\n");

  const schema = {
    type: "object",
    properties: {
      title: { type: "string", description: "Punchy and specific, under 90 chars" },
      description: { type: "string", description: "1-2 sentences, under 200 chars" },
      tags: { type: "array", items: { type: "string" }, description: "3 to 5 relevant tags" },
      body: { type: "string", description: "Full article body in Markdown" },
    },
    required: ["title", "description", "tags", "body"],
    additionalProperties: false,
  };

  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${OPENAI_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: "gpt-4o",
      tools: [{ type: "web_search_preview" }],
      max_output_tokens: 4096,
      input: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
      text: {
        format: {
          type: "json_schema",
          name: "article",
          schema,
          strict: true,
        },
      },
    }),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`OpenAI API error ${response.status}: ${errText}`);
  }

  const data = await response.json();
  // Responses API: find the text output from the message item.
  const messageItem = data.output?.find((item) => item.type === "message");
  const textPart = messageItem?.content?.find((c) => c.type === "output_text");
  const rawText = textPart?.text ?? data.output_text;

  if (!rawText) {
    throw new Error(
      `No text output returned from OpenAI Responses API. Full response: ${JSON.stringify(data).slice(0, 2000)}`
    );
  }

  try {
    return JSON.parse(rawText);
  } catch (err) {
    throw new Error(
      `Failed to parse JSON from model output: ${err.message}\nRaw output (first 2000 chars): ${rawText.slice(0, 2000)}`
    );
  }
}

async function main() {
  const existing = await loadExistingArticles();
  const pending = existing.filter((a) => a.draft);
  if (pending.length >= MAX_PENDING_DRAFTS) {
    console.log(
      `${pending.length} drafts are already waiting for review (limit ${MAX_PENDING_DRAFTS}); skipping this run.\n` +
        pending.map((a) => `  - ${a.file}`).join("\n")
    );
    return;
  }

  const state = await loadState();
  const themeIndex = (state.lastThemeIndex + 1) % THEMES.length;
  const theme = THEMES[themeIndex];
  const subIndex = (state.subtopicIndex[theme.name] ?? -1) + 1;
  const subtopic = theme.subtopics[subIndex % theme.subtopics.length];
  const existingTitles = existing.map((a) => a.title);

  // Advance the rotation even if this run produces nothing, so a sub-topic
  // that keeps colliding with existing work does not block the queue.
  const nextState = {
    lastThemeIndex: themeIndex,
    subtopicIndex: { ...state.subtopicIndex, [theme.name]: subIndex % theme.subtopics.length },
  };

  console.log(`Researching theme: ${theme.name} (category: ${theme.category})`);
  console.log(`Sub-topic: ${subtopic}`);
  console.log(`Existing articles passed to the model: ${existingTitles.length}`);

  if (DRY_RUN) {
    console.log("Dry run: not calling the model or writing files.");
    return;
  }

  let article = await researchAndDraft(theme, subtopic, existingTitles);
  let clash = closestExisting(article.title, existing);
  if (clash.score >= SIMILARITY_THRESHOLD) {
    console.log(`Title "${article.title}" is too close to "${clash.article.title}" (${clash.score.toFixed(2)}); retrying once.`);
    article = await researchAndDraft(
      theme,
      subtopic,
      existingTitles,
      `Your previous attempt, "${article.title}", was too close to the existing article "${clash.article.title}". Pick a genuinely different angle.`
    );
    clash = closestExisting(article.title, existing);
    if (clash.score >= SIMILARITY_THRESHOLD) {
      console.log(`Second title "${article.title}" still too close to "${clash.article.title}"; skipping this run.`);
      await saveState(nextState);
      return;
    }
  }

  const slug = slugify(article.title);
  const today = new Date().toISOString().slice(0, 10);

  const frontmatter = [
    "---",
    `title: ${JSON.stringify(article.title)}`,
    `description: ${JSON.stringify(article.description)}`,
    `date: ${today}`,
    `category: ${JSON.stringify(theme.category)}`,
    `tags: ${JSON.stringify(article.tags ?? [])}`,
    "featured: false",
    "draft: true",
    "---",
    "",
  ].join("\n");

  const filePath = path.join(WRITING_DIR, `${today}-${slug}.md`);
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, frontmatter + cleanLinks(article.body) + "\n");

  await saveState(nextState);

  console.log(`Draft written to: ${filePath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

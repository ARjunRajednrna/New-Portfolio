/**
 * Everything editable about the portfolio lives here. The facts come from the
 * resume in public/resume.pdf and from the README files on GitHub.
 */
export const profile = {
  name: "Arjun Rajendran",
  role: "Full-stack developer",
  location: "Mumbai",
  timeZone: "Asia/Kolkata",
  email: "arjunrajendran62@gmail.com",
  resume: "/resume.pdf",
  resumeFileName: "Arjun-Rajendran-Resume.pdf",
} as const;

export const socials = [
  { id: "github", label: "GitHub", href: "https://github.com/ARjunRajednrna" },
  { id: "linkedin", label: "LinkedIn", href: "https://linkedin.com/in/arjunrajendran24" },
] as const;

/** The parts of the page on the way down, and how far under water each one is.
 *  The last of them is ashore again. */
export const depths = [
  { id: "surface", label: "Home", depth: 0 },
  { id: "depths", label: "Work", depth: 120 },
  { id: "tide", label: "About", depth: 300 },
  { id: "shore", label: "Contact", depth: 0 },
] as const;

export const formatDepth = (metres: number) => {
  const value = Math.round(metres);
  return value === 0 ? "0 m" : `−${value.toLocaleString("en-US")} m`;
};

export type Project = {
  slug: string;
  title: string;
  /** What it is, in two or three words. */
  type: string;
  /** How I came to it. */
  role: string;
  year?: string;
  summary: string;
  overview: string;
  /** What went into it. */
  parts: { label: string; detail: string }[];
  tags: string[];
  /** Results as published with the project. */
  results?: { value: string; label: string }[];
  image?: string;
  live?: string;
  repo?: string;
};

/** Three from the resume first, then the ones on GitHub. */
export const projects: Project[] = [
  {
    slug: "pranite-essentials",
    title: "Pranite Essentials",
    type: "Online store",
    role: "Freelance, solo",
    summary: "A headless Shopify storefront that took the place of the shop’s old theme.",
    overview:
      "Pranite Essentials sells through Shopify. I replaced its old theme with a storefront of its own on the Next.js App Router. Shopify still runs the checkout and the customer accounts. The shop in front of them is new.",
    parts: [
      { label: "Products", detail: "Products, variants and prices come from the Shopify Storefront API over GraphQL." },
      { label: "Cart", detail: "Server Actions and an httpOnly cookie keep the cart. Checkout is handed over to Shopify." },
      { label: "Speed", detail: "The hero is built to load first, images are AVIF and WebP, and there are reduced-motion and low-power modes." },
      { label: "Search", detail: "Permanent redirects keep the old links working. A sitemap, robots rules, and Product and FAQ data in JSON-LD help search engines." },
      { label: "Extras", detail: "Judge.me reviews with photo uploads, stored on Vercel Blob, and enquiries for bulk orders." },
    ],
    tags: ["Next.js 15", "React 19", "TypeScript", "Tailwind CSS 4", "Shopify Storefront API", "GraphQL", "GSAP", "Motion"],
    live: "https://www.praniteessentials.com/",
  },
  {
    slug: "attendance-platform",
    title: "Attendance Management Platform",
    type: "Biometric attendance",
    role: "Company project at Arka Infotech",
    summary: "Attendance from biometric and face readers, live on one dashboard.",
    overview:
      "An organisation signs up, registers its employees and its devices, and attendance then comes in by itself, from the APIs the devices talk to up to the dashboard.",
    parts: [
      { label: "Device sync", detail: "REST APIs take in the logs of biometric and face-authentication devices. A log that arrives twice is stored once, every sync leaves an audit trail, and each device has its own API key." },
      { label: "Live dashboard", detail: "Socket.io and Recharts show attendance as it comes in." },
      { label: "Reports", detail: "Registered users, who is present today, and the devices." },
      { label: "Access", detail: "Separate roles for Super Admins, Org Admins and Device Operators, secured with JWT, Helmet and CORS." },
    ],
    tags: ["React 19", "TypeScript", "Vite", "Tailwind CSS 4", "TanStack Query", "Recharts", "Express.js", "PostgreSQL", "Prisma", "Socket.io", "JWT", "Zod"],
  },
  {
    slug: "ai-legal-assistant",
    title: "AI Legal Assistant",
    type: "Indian law, in a chat",
    role: "Team project at Arka Infotech",
    summary: "Ask about Indian law and get an answer that stays with its sources.",
    overview:
      "A chat assistant that answers from more than 1,500 sections of Indian law: the Constitution, BNS, BNSS, BSA and selected Acts. A team at Arka Infotech built it, and these are the parts I worked on.",
    parts: [
      { label: "Finding the law", detail: "Article and section lookup, filters for jurisdiction, and a check of the citations, so that answers stay grounded in the text." },
      { label: "Hybrid search", detail: "pgvector searches by meaning and PostgreSQL by words. Reciprocal Rank Fusion merges the two, and a cross-encoder puts the best first." },
      { label: "Trusted fallback", detail: "When its own library is not enough it looks to Indian Kanoon, India Code, eGazette, RBI and the Supreme Court." },
      { label: "Streaming", detail: "Answers arrive over Server-Sent Events, with news of what is being looked up." },
      { label: "Papers and languages", detail: "It takes in PDF, DOCX and images with Indic OCR, and answers in Hindi, Marathi, Gujarati and Tamil through an IndicTrans2 service." },
    ],
    tags: ["TypeScript", "Express.js", "PostgreSQL", "pgvector", "Prisma", "FastAPI", "Claude / Gemini", "IndicTrans2"],
  },
  {
    slug: "resume-builder",
    title: "Resume Builder",
    type: "AI resume tailoring",
    role: "On GitHub",
    year: "2026",
    summary: "Upload a resume, paste a job description, and get a version written for that job.",
    overview:
      "Google Gemini reads the resume next to the job description, writes a version that fits the job, and says how well the two match.",
    parts: [
      { label: "In", detail: "A resume as a PDF, read with pdf-parse and pdf-lib, and the text of the job description." },
      { label: "Out", detail: "An optimised resume, with feedback on the match score." },
    ],
    tags: ["Next.js 16", "React 19", "TypeScript", "Tailwind CSS 4", "Google Gemini", "pdf-parse", "pdf-lib"],
    repo: "https://github.com/ARjunRajednrna/Resume-Builder",
  },
  {
    slug: "air-quality-prediction",
    title: "Air Quality Prediction",
    type: "Machine learning study",
    role: "Academic project, Thakur College of Science and Commerce",
    year: "2025",
    summary: "Predicting the air quality index from six pollutants.",
    overview:
      "The study predicts PM2.5, PM10, NO₂, SO₂, CO and O₃, sorts the air from Good to Severe by the Indian national standard, and forecasts how it will change. It was published as “Air Quality Forecasting Using AI/ML” in IJARESM in March 2025.",
    parts: [
      { label: "Hybrid model", detail: "A convolutional network, XGBoost and linear regression, stacked into one." },
      { label: "Classifiers", detail: "Logistic regression reached 97.00 % accuracy, a support vector machine 96.00 %." },
      { label: "Forecast", detail: "Holt’s linear exponential smoothing looks ahead, with a mean absolute error of 5.6." },
    ],
    results: [
      { value: "97.07 %", label: "Accuracy of the hybrid model" },
      { value: "5.2", label: "Mean absolute error" },
      { value: "7.1", label: "Root mean square error" },
    ],
    tags: ["Jupyter Notebook", "Logistic regression", "SVM", "CNN", "XGBoost", "Holt’s smoothing"],
    repo: "https://github.com/ARjunRajednrna/-AQI-Prediction-Using-Machine-Learning-",
  },
  {
    slug: "online-editor",
    title: "Online Editor",
    type: "Code in the browser",
    role: "On GitHub",
    year: "2025",
    summary: "Write and run code in many languages without leaving the browser.",
    overview:
      "The Monaco editor to write in, and the Judge0 API to compile and run what was written.",
    parts: [
      { label: "Languages", detail: "JavaScript, Python, C++, Java, C#, PHP and more." },
      { label: "Running", detail: "Ctrl + Enter runs the code with your own input, then shows the output, the time and the memory it took." },
      { label: "Themes", detail: "The editor can change its colours." },
    ],
    tags: ["React", "Monaco Editor", "Judge0 API", "Tailwind CSS", "Axios"],
    live: "https://online-editor-alpha.vercel.app",
    repo: "https://github.com/ARjunRajednrna/Online-Editor",
  },
  {
    slug: "cryptonow",
    title: "CryptoNow",
    type: "Live crypto prices",
    role: "On GitHub",
    year: "2025",
    summary: "A dashboard of live cryptocurrency prices.",
    overview:
      "Search for a coin, open it, and see its price, its volume and its history. The data comes from the CoinGecko API.",
    parts: [
      { label: "Prices", detail: "The top cryptocurrencies, up to date." },
      { label: "Coins", detail: "Every coin has a page of its own, through React Router." },
      { label: "Screens", detail: "It works on phones as well as on desktops." },
    ],
    tags: ["React", "React Router", "CoinGecko API", "CSS Modules"],
    repo: "https://github.com/ARjunRajednrna/CryptoNow",
  },
  {
    slug: "beneath-the-surface",
    title: "This Website",
    type: "The sea you are in",
    role: "On GitHub",
    year: "2026",
    summary: "One long dive, from the rock down to the seabed and back to the shore.",
    overview:
      "A portfolio told as a dive. A diver leaps off a rock and becomes your pointer, waves carry you from one part to the next, and every project waits in a bubble.",
    parts: [
      { label: "The water", detail: "Three.js draws the sea, and a simulation moves it wherever the diver swims." },
      { label: "Waves and whirlpool", detail: "Shaders drawn with OGL on the same canvas as the sea." },
      { label: "Without the show", detail: "If your system asks for less motion, the same words are on a plain, still page." },
    ],
    tags: ["Next.js", "React", "TypeScript", "Three.js", "OGL", "GSAP", "Lenis"],
    repo: "https://github.com/ARjunRajednrna/New-Portfolio",
  },
];

/** What lies on the seabed, newest first: the way one digs. */
export type Layer = {
  id: string;
  when: string;
  title: string;
  place: string;
  points?: string[];
  extra?: { text: string; href?: string }[];
};

export const layers: Layer[] = [
  {
    id: "arka",
    when: "Nov 2025 – now",
    title: "Software Developer",
    place: "Arka Infotech Software Solutions, Mumbai",
    points: [
      "Full-stack web apps, from the data model to the admin screens: admin platforms and game backends.",
      "REST APIs and dashboards for players, transactions, distributors and daily figures, across game and lucky-draw products.",
      "Access by role for Admins, Super Distributors, Distributors and Retailers, with JWT sign-in, hashed passwords, rate limits and checked input.",
      "MongoDB data models, indexes and faster queries.",
      "Backends for Godot game clients, for multiplayer and data-driven play.",
    ],
  },
  {
    id: "masters",
    when: "2026",
    title: "Master in Information Technology",
    place: "Thakur College of Science and Commerce, CGPA 7.64",
    extra: [{ text: "Introduction to Model Context Protocol, Anthropic Education", href: "https://verify.skilljar.com/c/5ss4ekvp4g77" }],
  },
  {
    id: "python",
    when: "2025",
    title: "Air Quality Forecasting Using AI/ML",
    place: "Paper published in IJARESM",
    extra: [{ text: "Python 101 for Data Science, IBM", href: "https://courses.cognitiveclass.ai/certificates/9f35474d0cb8465dae39fee879dac232" }],
  },
  {
    id: "bachelors",
    when: "2023",
    title: "Bachelor in Information Technology",
    place: "Lords Universal College, CGPA 8.90",
  },
  {
    id: "hsc",
    when: "2020",
    title: "Higher Secondary Certificate",
    place: "Nirmala Memorial Foundation College of Commerce & Science, GPA 7.37",
  },
];

export const skills = [
  { group: "Languages", names: ["TypeScript", "JavaScript", "Python", "SQL"] },
  { group: "Frontend", names: ["React", "Next.js", "Vite", "TanStack Query", "HTML", "CSS", "Tailwind CSS", "Recharts"] },
  { group: "Backend", names: ["Node.js", "Express.js", "FastAPI", "REST APIs", "GraphQL", "Socket.io", "Server-Sent Events", "Zod"] },
  { group: "Data", names: ["MongoDB", "PostgreSQL", "pgvector", "Prisma"] },
  { group: "Security", names: ["JWT", "RBAC", "API keys", "Password hashing", "Rate limiting", "Helmet", "CORS"] },
  { group: "AI", names: ["RAG", "Hybrid retrieval", "Vector search", "Reranking", "IndicTrans2", "Claude", "Gemini"] },
  { group: "Tools", names: ["Git", "GitHub", "Cursor", "MongoDB Compass", "Android Studio", "Godot", "Shopify"] },
] as const;

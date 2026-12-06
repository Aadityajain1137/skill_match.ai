const { generateStructuredJson } = require("./gemini.client");

const SOURCE_EXTENSIONS = new Set([
    ".js", ".jsx", ".ts", ".tsx", ".py", ".java", ".go", ".rs",
    ".cpp", ".c", ".cs", ".rb", ".php", ".kt", ".swift", ".sql", ".vue", ".svelte"
]);

const MANIFEST_FILES = new Set([
    "package.json", "requirements.txt", "pyproject.toml", "pom.xml",
    "build.gradle", "go.mod", "cargo.toml", "composer.json", "gemfile"
]);

const SKIP_SEGMENTS = [
    "node_modules/", ".git/", "dist/", "build/", ".next/", "coverage/",
    "__pycache__/", "venv/", ".venv/", "vendor/", "target/", "package-lock.json",
    "yarn.lock", "pnpm-lock.yaml", ".min.js", ".min.css"
];

function getGitHubHeaders() {
    const headers = {
        "Accept": "application/vnd.github+json",
        "User-Agent": "SkillMatch-AI-Project-Analyzer"
    };
    if (process.env.GITHUB_TOKEN) {
        headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
    }
    return headers;
}

async function githubFetchJson(url) {
    const res = await fetch(url, { headers: getGitHubHeaders() });
    if (res.status === 404) {
        throw new Error("GitHub user or repository not found (make sure it is public).");
    }
    if (res.status === 403) {
        throw new Error("GitHub API rate limit reached. Try again later or configure GITHUB_TOKEN.");
    }
    if (!res.ok) {
        throw new Error(`GitHub API error (${res.status})`);
    }
    return res.json();
}

async function fetchRawFile(owner, repo, branch, filePath, maxChars = 3200) {
    const encodedPath = filePath.split("/").map(encodeURIComponent).join("/");
    const url = `https://raw.githubusercontent.com/${owner}/${repo}/${encodeURIComponent(branch)}/${encodedPath}`;
    const res = await fetch(url, { headers: { "User-Agent": "SkillMatch-AI-Project-Analyzer" } });
    if (!res.ok) return "";
    const text = await res.text();
    if (text.length > maxChars) {
        return text.slice(0, maxChars) + "\n... [truncated]";
    }
    return text;
}

function parseGitHubInput(input) {
    const trimmed = String(input || "").trim().replace(/\/+$/, "").replace(/\.git$/, "");
    if (!trimmed) {
        throw new Error("Please enter a GitHub repository URL or username.");
    }

    const urlMatch = trimmed.match(/^https?:\/\/(?:www\.)?github\.com\/([^/\s]+)(?:\/([^/\s]+))?/i);
    if (urlMatch) {
        const owner = urlMatch[1];
        const repo = urlMatch[2];
        if (repo) return { type: "repo", owner, repo };
        return { type: "profile", username: owner };
    }

    const slashMatch = trimmed.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/);
    if (slashMatch) {
        return { type: "repo", owner: slashMatch[1], repo: slashMatch[2] };
    }

    const userMatch = trimmed.match(/^@?([A-Za-z0-9-]+)$/);
    if (userMatch) {
        return { type: "profile", username: userMatch[1] };
    }

    throw new Error("Invalid GitHub URL or username format.");
}

async function fetchGitHubProfile(username) {
    const [profile, repos] = await Promise.all([
        githubFetchJson(`https://api.github.com/users/${encodeURIComponent(username)}`),
        githubFetchJson(`https://api.github.com/users/${encodeURIComponent(username)}/repos?sort=updated&per_page=15`)
    ]);

    return {
        profile: {
            username: profile.login,
            name: profile.name || profile.login,
            avatarUrl: profile.avatar_url,
            bio: profile.bio || "",
            publicRepos: profile.public_repos,
            followers: profile.followers,
            htmlUrl: profile.html_url
        },
        repositories: (Array.isArray(repos) ? repos : []).map(r => ({
            name: r.name,
            fullName: r.full_name,
            htmlUrl: r.html_url,
            description: r.description || "",
            language: r.language || "Unknown",
            stars: r.stargazers_count || 0,
            forks: r.forks_count || 0,
            isFork: Boolean(r.fork),
            updatedAt: r.updated_at
        }))
    };
}

function scoreSourceFilePriority(filePath) {
    const lower = filePath.toLowerCase();
    let score = 0;
    if (lower.includes("controller") || lower.includes("service") || lower.includes("route")) score += 30;
    if (lower.includes("model") || lower.includes("schema")) score += 20;
    if (lower.includes("app.") || lower.includes("server.") || lower.includes("main.") || lower.includes("index.")) score += 25;
    if (lower.includes("src/")) score += 15;
    if (lower.includes("component") || lower.includes("page") || lower.includes("hook")) score += 12;
    // Prefer shallower depth slightly when scores tie
    score -= filePath.split("/").length * 2;
    return score;
}

async function fetchGitHubRepoSnapshot(owner, repo) {
    const repoMeta = await githubFetchJson(`https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`);
    const defaultBranch = repoMeta.default_branch || "main";

    const [languagesMap, treeData] = await Promise.all([
        githubFetchJson(`https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/languages`),
        githubFetchJson(`https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/trees/${encodeURIComponent(defaultBranch)}?recursive=1`)
    ]);

    const totalBytes = Object.values(languagesMap || {}).reduce((acc, b) => acc + b, 0);
    const languages = Object.entries(languagesMap || {}).map(([name, bytes]) => ({
        name,
        bytes,
        percentage: totalBytes > 0 ? Math.round((bytes / totalBytes) * 1000) / 10 : 0
    })).sort((a, b) => b.bytes - a.bytes);

    const allFiles = (treeData.tree || [])
        .filter(item => item.type === "blob" && !SKIP_SEGMENTS.some(seg => item.path.toLowerCase().includes(seg)))
        .map(item => item.path);

    const readmePath = allFiles.find(p => /^readme(\.md|\.txt)?$/i.test(p.split("/").pop())) || null;

    const testFiles = allFiles.filter(p => /(^|\/)(__tests__|tests?|spec)(\/|$)|\.(test|spec)\.[jt]sx?$|_test\.(py|go)$/i.test(p));

    const manifestPaths = allFiles.filter(p => MANIFEST_FILES.has(p.split("/").pop().toLowerCase())).slice(0, 4);

    const candidateSourceFiles = allFiles
        .filter(p => {
            const dotIdx = p.lastIndexOf(".");
            if (dotIdx === -1) return false;
            const ext = p.slice(dotIdx).toLowerCase();
            return SOURCE_EXTENSIONS.has(ext) && !testFiles.includes(p);
        })
        .sort((a, b) => scoreSourceFilePriority(b) - scoreSourceFilePriority(a))
        .slice(0, 7);

    const filesToFetch = [...new Set([
        ...(readmePath ? [readmePath] : []),
        ...manifestPaths,
        ...candidateSourceFiles
    ])];

    const fetchedEntries = await Promise.all(
        filesToFetch.map(async (filePath) => ({
            path: filePath,
            content: await fetchRawFile(owner, repo, defaultBranch, filePath, 3000)
        }))
    );

    const validFiles = fetchedEntries.filter(f => f.content && f.content.trim().length > 0);

    return {
        repoUrl: repoMeta.html_url,
        owner,
        repoName: repoMeta.name,
        description: repoMeta.description || "",
        stars: repoMeta.stargazers_count || 0,
        forks: repoMeta.forks_count || 0,
        defaultBranch,
        topics: repoMeta.topics || [],
        languages,
        totalFilesInRepo: allFiles.length,
        fileTreeSample: allFiles.slice(0, 120),
        hasReadme: Boolean(readmePath),
        testFiles,
        fetchedFiles: validFiles
    };
}

function validateProjectAnalysis(raw, snapshot) {
    if (!raw || typeof raw !== "object") {
        throw new Error("Invalid AI project analysis response");
    }

    const clampScore = (v, fallback = 65) =>
        typeof v === "number" ? Math.max(0, Math.min(100, Math.round(v))) : fallback;

    const interviewQuestions = Array.isArray(raw.interviewQuestions)
        ? raw.interviewQuestions.filter(q => q && q.question).map(q => ({
            question: String(q.question),
            fileReference: String(q.fileReference || "Repository"),
            codeContext: String(q.codeContext || ""),
            difficulty: ["Easy", "Medium", "Hard"].includes(q.difficulty) ? q.difficulty : "Medium",
            intention: String(q.intention || ""),
            sampleAnswer: String(q.sampleAnswer || "")
        }))
        : [];

    if (interviewQuestions.length === 0) {
        throw new Error("AI response missing interviewQuestions");
    }

    return {
        summary: String(raw.summary || ""),
        languages: snapshot.languages.length > 0
            ? snapshot.languages
            : (Array.isArray(raw.languages) ? raw.languages : []),
        frameworksAndLibraries: Array.isArray(raw.frameworksAndLibraries)
            ? raw.frameworksAndLibraries.filter(f => f && f.name).map(f => ({
                name: String(f.name),
                category: String(f.category || "Library"),
                usage: String(f.usage || "")
            }))
            : [],
        projectStructure: {
            architecturePattern: String(raw.projectStructure?.architecturePattern || "Modular"),
            summary: String(raw.projectStructure?.summary || ""),
            keyDirectories: Array.isArray(raw.projectStructure?.keyDirectories)
                ? raw.projectStructure.keyDirectories.map(String)
                : [],
            modularityScore: clampScore(raw.projectStructure?.modularityScore, 70)
        },
        codeQuality: {
            score: clampScore(raw.codeQuality?.score, 70),
            strengths: Array.isArray(raw.codeQuality?.strengths) ? raw.codeQuality.strengths.map(String) : [],
            issues: Array.isArray(raw.codeQuality?.issues)
                ? raw.codeQuality.issues.filter(i => i && i.issue).map(i => ({
                    file: String(i.file || "General"),
                    issue: String(i.issue),
                    severity: ["low", "medium", "high"].includes(String(i.severity || "").toLowerCase())
                        ? String(i.severity).toLowerCase()
                        : "medium",
                    suggestion: String(i.suggestion || "")
                }))
                : []
        },
        documentation: {
            score: clampScore(raw.documentation?.score, snapshot.hasReadme ? 65 : 25),
            hasReadme: snapshot.hasReadme,
            summary: String(raw.documentation?.summary || ""),
            improvements: Array.isArray(raw.documentation?.improvements)
                ? raw.documentation.improvements.map(String)
                : []
        },
        testingAnalysis: {
            hasTests: snapshot.testFiles.length > 0 || Boolean(raw.testingAnalysis?.hasTests),
            testFilesCount: snapshot.testFiles.length,
            coverageAssessment: String(raw.testingAnalysis?.coverageAssessment || ""),
            missingTests: Array.isArray(raw.testingAnalysis?.missingTests)
                ? raw.testingAnalysis.missingTests.map(String)
                : [],
            suggestedTestCases: Array.isArray(raw.testingAnalysis?.suggestedTestCases)
                ? raw.testingAnalysis.suggestedTestCases.map(String)
                : []
        },
        technicalComplexity: {
            level: String(raw.technicalComplexity?.level || "Intermediate"),
            score: clampScore(raw.technicalComplexity?.score, 65),
            reasoning: String(raw.technicalComplexity?.reasoning || ""),
            highlights: Array.isArray(raw.technicalComplexity?.highlights)
                ? raw.technicalComplexity.highlights.map(String)
                : []
        },
        interviewQuestions
    };
}

async function analyzeGitHubProject(snapshot) {
    const codeBundle = snapshot.fetchedFiles
        .map(f => `=== FILE: ${f.path} ===\n${f.content}`)
        .join("\n\n");

    const prompt = `You are a Principal Software Engineer & Technical Interviewer.
Analyze this real GitHub repository based on its actual file structure, dependencies, README, and source code.

Repository: ${snapshot.owner}/${snapshot.repoName}
Description: ${snapshot.description || "None"}
Languages (bytes): ${JSON.stringify(snapshot.languages)}
Total Files: ${snapshot.totalFilesInRepo}
Test Files Found (${snapshot.testFiles.length}): ${snapshot.testFiles.join(", ") || "None"}

File Tree (sample up to 120 files):
${snapshot.fileTreeSample.join("\n")}

Source Code & Manifests:
${codeBundle}

Generate JSON with this EXACT structure:
{
  "summary": "<3-sentence technical overview of what this project does and how it is engineered>",
  "frameworksAndLibraries": [
    {
      "name": "<framework or library>",
      "category": "<Frontend | Backend | Database | Testing | Tooling | AI/ML>",
      "usage": "<how it is used in this repo>"
    }
  ],
  "projectStructure": {
    "architecturePattern": "<e.g. MVC, Feature-based React + Express REST API, Monorepo, etc.>",
    "summary": "<evaluation of folder organization and separation of concerns>",
    "keyDirectories": ["<dir 1>", "<dir 2>"],
    "modularityScore": <0-100>
  },
  "codeQuality": {
    "score": <0-100>,
    "strengths": ["<specific strength referencing files/patterns>"],
    "issues": [
      {
        "file": "<exact file path>",
        "issue": "<concrete code quality, security, or error-handling issue>",
        "severity": "low" | "medium" | "high",
        "suggestion": "<actionable fix>"
      }
    ]
  },
  "documentation": {
    "score": <0-100>,
    "summary": "<evaluation of README, setup instructions, and inline comments>",
    "improvements": ["<improvement 1>", "<improvement 2>"]
  },
  "testingAnalysis": {
    "hasTests": <boolean>,
    "coverageAssessment": "<assessment of current tests or lack thereof>",
    "missingTests": ["<critical module or flow missing tests>"],
    "suggestedTestCases": ["<specific unit/integration test case to add>"]
  },
  "technicalComplexity": {
    "level": "Beginner" | "Intermediate" | "Advanced" | "Production-Grade",
    "score": <0-100>,
    "reasoning": "<why this complexity rating fits>",
    "highlights": ["<notable engineering highlight>"]
  },
  "interviewQuestions": [
    {
      "question": "<deep technical interview question referencing actual code, architecture, or choices in this repo>",
      "fileReference": "<specific file path from this repo>",
      "codeContext": "<brief snippet or symbol/function name from the file>",
      "difficulty": "Easy" | "Medium" | "Hard",
      "intention": "<what the interviewer wants to verify about the candidate's ownership & depth>",
      "sampleAnswer": "<strong candidate response referencing the repo implementation>"
    }
  ]
}

RULES:
- Provide 6 specific interviewQuestions grounded directly in the source code files above (never generic questions). Keep each answer concise (2-3 sentences).
- Reference actual file paths and library names observed in the snapshot.`;

    return generateStructuredJson({
        prompt,
        temperature: 0.3,
        maxOutputTokens: 16384,
        validate: (raw) => validateProjectAnalysis(raw, snapshot)
    });
}

module.exports = {
    parseGitHubInput,
    fetchGitHubProfile,
    fetchGitHubRepoSnapshot,
    analyzeGitHubProject
};

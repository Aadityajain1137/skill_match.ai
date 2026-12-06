const { z } = require("zod");
const { zodToJsonSchema } = require("zod-to-json-schema");
const html_to_pdf = require("html-pdf-node");
const { ai, sleep, generateStructuredJson } = require("./gemini.client");

const VALID_LEVELS = ["beginner", "intermediate", "advanced", "expert"];
const VALID_CURRENT_LEVELS = ["none", ...VALID_LEVELS];
const VALID_SEVERITIES = ["low", "medium", "high"];

function normalizeLevel(value, allowNone = false) {
    const normalized = String(value || "").toLowerCase().trim();
    const list = allowNone ? VALID_CURRENT_LEVELS : VALID_LEVELS;
    if (list.includes(normalized)) return normalized;
    return allowNone ? "none" : "intermediate";
}

function normalizeSeverity(value) {
    const normalized = String(value || "").toLowerCase().trim();
    return VALID_SEVERITIES.includes(normalized) ? normalized : "medium";
}

function levelToScore(level) {
    switch (level) {
        case "expert": return 95;
        case "advanced": return 80;
        case "intermediate": return 60;
        case "beginner": return 35;
        default: return 0;
    }
}

function normalizeSkillGapAnalysis(rawAnalysis, fallbackGaps = []) {
    const analysis = rawAnalysis && typeof rawAnalysis === "object" ? rawAnalysis : {};

    const requiredSkills = Array.isArray(analysis.requiredSkills)
        ? analysis.requiredSkills.filter(s => s && s.skill).map(s => ({
            skill: String(s.skill),
            category: String(s.category || "Technical"),
            requiredLevel: normalizeLevel(s.requiredLevel, false),
            importance: ["core", "important", "nice-to-have"].includes(String(s.importance || "").toLowerCase())
                ? String(s.importance).toLowerCase()
                : "important"
        }))
        : [];

    const existingSkills = Array.isArray(analysis.existingSkills)
        ? analysis.existingSkills.filter(s => s && s.skill).map(s => {
            const level = normalizeLevel(s.proficiencyLevel, true);
            const score = typeof s.proficiencyScore === "number"
                ? Math.max(0, Math.min(100, Math.round(s.proficiencyScore)))
                : levelToScore(level);
            return {
                skill: String(s.skill),
                category: String(s.category || "Technical"),
                proficiencyLevel: level,
                proficiencyScore: score,
                evidence: String(s.evidence || "")
            };
        })
        : [];

    const skillComparison = Array.isArray(analysis.skillComparison)
        ? analysis.skillComparison.filter(c => c && c.skill).map(c => {
            const reqLevel = normalizeLevel(c.requiredLevel, false);
            const curLevel = normalizeLevel(c.currentLevel, true);
            const status = ["matched", "partial", "missing"].includes(String(c.status || "").toLowerCase())
                ? String(c.status).toLowerCase()
                : (curLevel === "none" ? "missing" : "partial");
            return {
                skill: String(c.skill),
                category: String(c.category || "Technical"),
                requiredLevel: reqLevel,
                currentLevel: curLevel,
                currentScore: typeof c.currentScore === "number"
                    ? Math.max(0, Math.min(100, Math.round(c.currentScore)))
                    : levelToScore(curLevel),
                requiredScore: typeof c.requiredScore === "number"
                    ? Math.max(0, Math.min(100, Math.round(c.requiredScore)))
                    : levelToScore(reqLevel),
                status,
                gapSeverity: normalizeSeverity(c.gapSeverity),
                recommendation: String(c.recommendation || "")
            };
        })
        : [];

    let missingSkills = Array.isArray(analysis.missingSkills)
        ? analysis.missingSkills.filter(m => m && m.skill).map((m, idx) => ({
            skill: String(m.skill),
            severity: normalizeSeverity(m.severity),
            priority: typeof m.priority === "number" ? m.priority : idx + 1,
            estimatedHours: typeof m.estimatedHours === "number" ? Math.max(1, Math.round(m.estimatedHours)) : 12,
            learningPath: String(m.learningPath || "")
        }))
        : [];

    if (missingSkills.length === 0 && fallbackGaps.length > 0) {
        missingSkills = fallbackGaps.map((g, idx) => ({
            skill: g.skill,
            severity: normalizeSeverity(g.severity),
            priority: idx + 1,
            estimatedHours: g.severity === "high" ? 20 : g.severity === "medium" ? 12 : 6,
            learningPath: `Study core ${g.skill} concepts, build a mini-project, and complete practice exercises.`
        }));
    }

    const recommendedLearningPath = Array.isArray(analysis.recommendedLearningPath)
        ? analysis.recommendedLearningPath.filter(p => p && p.skill).map((p, idx) => ({
            step: typeof p.step === "number" ? p.step : idx + 1,
            skill: String(p.skill),
            milestone: String(p.milestone || `Build proficiency in ${p.skill}`),
            estimatedHours: typeof p.estimatedHours === "number" ? Math.max(1, Math.round(p.estimatedHours)) : 10,
            resources: Array.isArray(p.resources)
                ? p.resources.filter(r => r && r.title).map(r => ({
                    title: String(r.title),
                    type: String(r.type || "documentation"),
                    url: String(r.url || "")
                }))
                : []
        }))
        : [];

    return {
        requiredSkills,
        existingSkills,
        skillComparison,
        missingSkills,
        recommendedLearningPath,
        summary: String(analysis.summary || "")
    };
}

function validateAndTransformInterviewReport(rawResponse) {
    if (!rawResponse || typeof rawResponse !== "object") {
        throw new Error("Invalid AI response object");
    }

    const transformQuestions = (arr) => {
        if (!Array.isArray(arr)) return [];
        if (arr.length > 0 && typeof arr[0] === "object") {
            return arr.filter(q => q && q.question && q.intention && q.answer);
        }
        const result = [];
        for (let i = 0; i + 2 < arr.length; i += 3) {
            result.push({
                question: String(arr[i] || ""),
                intention: String(arr[i + 1] || ""),
                answer: String(arr[i + 2] || "")
            });
        }
        return result;
    };

    const transformSkillGaps = (arr) => {
        if (!Array.isArray(arr)) return [];
        if (arr.length > 0 && typeof arr[0] === "object") {
            return arr.filter(g => g && g.skill).map(g => ({
                skill: String(g.skill),
                severity: normalizeSeverity(g.severity)
            }));
        }
        const result = [];
        for (let i = 0; i + 1 < arr.length; i += 2) {
            result.push({
                skill: String(arr[i] || ""),
                severity: normalizeSeverity(arr[i + 1])
            });
        }
        return result;
    };

    const transformPlan = (arr) => {
        if (!Array.isArray(arr)) return [];
        return arr.map((item, index) => {
            if (typeof item === "string") {
                return {
                    day: index + 1,
                    focus: item.split(":")[0] || `Day ${index + 1}`,
                    tasks: [item]
                };
            }
            return {
                day: typeof item.day === "number" ? item.day : index + 1,
                focus: String(item.focus || `Day ${index + 1}`),
                tasks: Array.isArray(item.tasks) && item.tasks.length > 0
                    ? item.tasks.map(String)
                    : ["Review core concepts and practice problems"]
            };
        });
    };

    const technicalQuestions = transformQuestions(rawResponse.technicalQuestions);
    const behavioralQuestions = transformQuestions(rawResponse.behavioralQuestions);
    let skillGaps = transformSkillGaps(rawResponse.skillGaps);
    const preparationPlan = transformPlan(rawResponse.preparationPlan);
    const skillGapAnalysis = normalizeSkillGapAnalysis(rawResponse.skillGapAnalysis, skillGaps);

    if (skillGaps.length === 0 && skillGapAnalysis.missingSkills.length > 0) {
        skillGaps = skillGapAnalysis.missingSkills.map(m => ({
            skill: m.skill,
            severity: m.severity
        }));
    }

    if (typeof rawResponse.matchScore !== "number") {
        throw new Error("Invalid matchScore in AI response");
    }
    if (technicalQuestions.length === 0) {
        throw new Error("Empty technicalQuestions in AI response");
    }
    if (behavioralQuestions.length === 0) {
        throw new Error("Empty behavioralQuestions in AI response");
    }
    if (preparationPlan.length === 0) {
        throw new Error("Empty preparationPlan in AI response");
    }

    return {
        matchScore: Math.max(0, Math.min(100, Math.round(rawResponse.matchScore))),
        title: String(rawResponse.title || ""),
        technicalQuestions,
        behavioralQuestions,
        skillGaps,
        skillGapAnalysis,
        preparationPlan
    };
}

async function generateInterviewReport({ resume, selfDescription, jobDescription }) {
    console.log("AI Service: Generating enhanced interview & skill-gap report...");

    const prompt = `You are an expert technical recruiter and career coach. Analyze the candidate's resume and self-description against the job description, and generate a comprehensive interview preparation and personalized skill-gap analysis report.

---
CANDIDATE RESUME:
${resume || "Not provided"}

CANDIDATE SELF-DESCRIPTION:
${selfDescription || "Not provided"}

JOB DESCRIPTION:
${jobDescription}
---

STEP 1 — MATCH SCORE CALCULATION (strict and realistic):
- Technical skill overlap (40%)
- Relevance of past experience (30%)
- Seniority/level match (20%)
- Domain/industry match (10%)

STEP 2 — INTELLIGENT SKILL GAP ANALYSIS:
1. Extract all required skills from the job description with category, requiredLevel ("beginner" | "intermediate" | "advanced" | "expert"), and importance ("core" | "important" | "nice-to-have").
2. Extract existing skills from the candidate's resume/self-description with proficiencyLevel ("none" | "beginner" | "intermediate" | "advanced" | "expert"), proficiencyScore (0-100), and short evidence from the resume.
3. Compare required skills vs. existing skills in skillComparison with status ("matched" | "partial" | "missing"), currentScore (0-100), requiredScore (0-100), gapSeverity ("low" | "medium" | "high"), and an actionable recommendation.
4. Identify missingSkills (including partial gaps that need upskilling) with severity, priority (1 = highest), estimatedHours, and a concise learningPath.
5. Build a step-by-step recommendedLearningPath ordered by priority with concrete milestones and reputable free/official resources (official docs, MDN, freeCodeCamp, roadmap.sh, YouTube search topics/channels).

STEP 3 — Output JSON with this EXACT schema:
{
  "matchScore": <integer 0-100>,
  "title": "<exact job title extracted from the job description>",
  "technicalQuestions": [
    {
      "question": "<specific technical question tailored to this JD and resume>",
      "intention": "<what the interviewer wants to assess>",
      "answer": "<detailed model answer guidance>"
    }
  ],
  "behavioralQuestions": [
    {
      "question": "<behavioral question relevant to this role>",
      "intention": "<what the interviewer wants to assess>",
      "answer": "<STAR-method guidance>"
    }
  ],
  "skillGaps": [
    {
      "skill": "<specific missing or weak skill>",
      "severity": "low" | "medium" | "high"
    }
  ],
  "skillGapAnalysis": {
    "summary": "<2-3 sentence executive summary of the candidate's skill readiness and primary gaps>",
    "requiredSkills": [
      {
        "skill": "<skill name>",
        "category": "<Frontend | Backend | Database | DevOps | CS Fundamentals | Soft Skills | Cloud | AI/ML>",
        "requiredLevel": "beginner" | "intermediate" | "advanced" | "expert",
        "importance": "core" | "important" | "nice-to-have"
      }
    ],
    "existingSkills": [
      {
        "skill": "<skill name>",
        "category": "<category>",
        "proficiencyLevel": "beginner" | "intermediate" | "advanced" | "expert",
        "proficiencyScore": <0-100>,
        "evidence": "<brief evidence from resume or self-description>"
      }
    ],
    "skillComparison": [
      {
        "skill": "<required skill>",
        "category": "<category>",
        "requiredLevel": "beginner" | "intermediate" | "advanced" | "expert",
        "currentLevel": "none" | "beginner" | "intermediate" | "advanced" | "expert",
        "currentScore": <0-100>,
        "requiredScore": <0-100>,
        "status": "matched" | "partial" | "missing",
        "gapSeverity": "low" | "medium" | "high",
        "recommendation": "<specific next step to close gap or highlight strength>"
      }
    ],
    "missingSkills": [
      {
        "skill": "<missing or weak skill>",
        "severity": "low" | "medium" | "high",
        "priority": <integer starting at 1>,
        "estimatedHours": <integer>,
        "learningPath": "<step-by-step path to learn this skill>"
      }
    ],
    "recommendedLearningPath": [
      {
        "step": <integer starting at 1>,
        "skill": "<target skill>",
        "milestone": "<concrete build or study milestone>",
        "estimatedHours": <integer>,
        "resources": [
          {
            "title": "<resource title>",
            "type": "documentation" | "video" | "course",
            "url": "<valid official URL or search URL>"
          }
        ]
      }
    ]
  },
  "preparationPlan": [
    {
      "day": <integer starting at 1>,
      "focus": "<main focus for this day>",
      "tasks": ["<actionable task 1>", "<actionable task 2>"]
    }
  ]
}

RULES:
- Provide 5 technicalQuestions and 5 behavioralQuestions. Keep each intention and answer crisp and practical (2-3 sentences).
- Provide 5-8 items in skillComparison covering the key JD skills, and concise 1-2 sentence recommendations.
- Provide a 7-day preparationPlan (2-3 concise tasks per day).
- Never use 75 as a default matchScore.
- Ensure all URLs in resources are real well-known documentation/platform URLs (e.g. https://react.dev, https://developer.mozilla.org, https://www.postgresql.org/docs/, https://roadmap.sh).`;

    return generateStructuredJson({
        prompt,
        temperature: 0.35,
        maxOutputTokens: 16384,
        validate: validateAndTransformInterviewReport
    });
}

async function generatePdfFromHtml(htmlContent) {
    const options = {
        format: "A4",
        printBackground: true,
    };

    const file = {
        content: htmlContent,
    };

    return html_to_pdf.generatePdf(file, options);
}

async function generateResumePdf({ resume, selfDescription, jobDescription }) {
    const resumePdfSchema = z.object({
        html: z.string().describe("The HTML content of the resume which can be converted to PDF"),
    });

    const prompt = `Generate resume for a candidate with the following details:
Resume: ${resume}
Self Description: ${selfDescription}
Job Description: ${jobDescription}

The response should be a JSON object with a single field "html" which contains the HTML content of the resume.
The resume should be tailored for the given job description and highlight the candidate's strengths and relevant experience.
The HTML content should be well-formatted, structured, and visually appealing.
The content should not sound AI-generated and should read like a real human-written resume.
You can use colors or different font styles but the overall design should be simple and professional.
The content should be ATS friendly and easily parsable without losing important information.
The resume should ideally be 1-2 pages when converted to PDF. Focus on quality over quantity.`;

    const RETRIES = 3;
    let lastError = null;

    for (let attempt = 1; attempt <= RETRIES; attempt++) {
        try {
            console.log(`[Resume PDF] Attempt ${attempt}/${RETRIES}...`);
            const response = await ai.models.generateContent({
                model: "gemini-2.5-flash",
                contents: prompt,
                config: {
                    responseMimeType: "application/json",
                    responseSchema: zodToJsonSchema(resumePdfSchema),
                    temperature: 0.7,
                    maxOutputTokens: 8192,
                },
            });

            const jsonContent = JSON.parse(response.text);
            if (!jsonContent.html) throw new Error("AI response missing html field");

            const pdfBuffer = await generatePdfFromHtml(jsonContent.html);
            console.log(`[Resume PDF] Success on attempt ${attempt}`);
            return pdfBuffer;
        } catch (error) {
            lastError = error;
            console.warn(`[Resume PDF] Attempt ${attempt} failed: ${error.message}`);
            if (attempt < RETRIES) await sleep(2000 * attempt);
        }
    }

    throw new Error(`Failed to generate resume PDF after ${RETRIES} attempts. Last error: ${lastError?.message}`);
}

module.exports = { generateInterviewReport, generateResumePdf };

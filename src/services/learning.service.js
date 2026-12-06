const html_to_pdf = require("html-pdf-node");
const { generateStructuredJson } = require("./gemini.client");

const VALID_RESOURCE_TYPES = ["documentation", "video", "course", "practice"];

function normalizeResourceType(type) {
    const t = String(type || "").toLowerCase().trim();
    return VALID_RESOURCE_TYPES.includes(t) ? t : "documentation";
}

function normalizeModules(rawModules, startDay) {
    if (!Array.isArray(rawModules)) return [];
    return rawModules.filter(d => d && d.topic).map((d, idx) => {
        const dayNum = typeof d.day === "number" ? d.day : startDay + idx;
        const weekNum = typeof d.week === "number" ? d.week : Math.ceil(dayNum / 7);
        const tasks = Array.isArray(d.tasks) && d.tasks.length > 0
            ? d.tasks.map(t => ({
                title: typeof t === "string" ? t : String(t?.title || "Study topic"),
                completed: false
            }))
            : [{ title: `Study and practice ${d.topic}`, completed: false }];

        const resources = Array.isArray(d.resources)
            ? d.resources.filter(r => r && r.title).map(r => ({
                title: String(r.title),
                type: normalizeResourceType(r.type),
                url: String(r.url || ""),
                provider: String(r.provider || "Web")
            }))
            : [];

        return {
            day: dayNum,
            week: weekNum,
            topic: String(d.topic),
            dailyGoal: String(d.dailyGoal || `Master key concepts of ${d.topic}`),
            estimatedMinutes: typeof d.estimatedMinutes === "number" ? d.estimatedMinutes : 60,
            tasks,
            resources,
            quiz: [],
            quizAttempt: {
                completed: false,
                score: 0,
                total: 0,
                selectedAnswers: []
            },
            completed: false
        };
    });
}

function normalizeWeeklyGoals(rawGoals) {
    if (!Array.isArray(rawGoals)) return [];
    return rawGoals.filter(w => w && w.title).map((w, idx) => ({
        week: typeof w.week === "number" ? w.week : idx + 1,
        title: String(w.title),
        goals: Array.isArray(w.goals)
            ? w.goals.map(g => ({
                text: typeof g === "string" ? g : String(g?.text || "Complete weekly milestone"),
                completed: false
            }))
            : [{ text: "Complete all daily tasks for this week", completed: false }]
    }));
}

async function generatePlanRange({ targetRole, skillsText, currentLevel, startDay, endDay, totalDays }) {
    const startWeek = Math.ceil(startDay / 7);
    const endWeek = Math.ceil(endDay / 7);

    const prompt = `You are an expert technical mentor and curriculum designer.
Create days ${startDay} through ${endDay} of a ${totalDays}-day personalized learning roadmap for "${targetRole}" (current level: ${currentLevel}).
Target skills to master: ${skillsText}.

Output JSON with this EXACT structure:
{
  "title": "<concise roadmap title>",
  "weeklyGoals": [
    {
      "week": <${startWeek}..${endWeek}>,
      "title": "<week theme>",
      "goals": ["<measurable weekly goal 1>", "<measurable weekly goal 2>"]
    }
  ],
  "dailyModules": [
    {
      "day": <${startDay}..${endDay}>,
      "week": <${startWeek}..${endWeek}>,
      "topic": "<focused topic for this day>",
      "dailyGoal": "<concise 1-sentence daily outcome>",
      "estimatedMinutes": <45-90>,
      "tasks": ["<actionable task 1>", "<actionable task 2>"],
      "resources": [
        {
          "title": "<resource title>",
          "type": "documentation" | "video" | "course" | "practice",
          "provider": "<e.g. MDN, freeCodeCamp, LeetCode, Official Docs>",
          "url": "<real official URL>"
        }
      ]
    }
  ]
}

RULES:
- Include all days from ${startDay} to ${endDay} in dailyModules.
- Keep 2-3 concise actionable tasks and 2 real resources per day.`;

    return generateStructuredJson({
        prompt,
        temperature: 0.4,
        maxOutputTokens: 16384,
        validate: (raw) => {
            const dailyModules = normalizeModules(raw?.dailyModules, startDay);
            if (dailyModules.length === 0) {
                throw new Error("AI generated empty dailyModules");
            }
            return {
                title: String(raw?.title || `Personalized ${totalDays}-Day Learning Roadmap`),
                weeklyGoals: normalizeWeeklyGoals(raw?.weeklyGoals),
                dailyModules
            };
        }
    });
}

async function generatePersonalizedLearningPlan({ targetRole, targetSkills, durationDays = 14, currentLevel = "intermediate" }) {
    const safeDuration = Math.min(30, Math.max(7, Number(durationDays) || 14));
    const skillsText = Array.isArray(targetSkills) && targetSkills.length > 0
        ? targetSkills.join(", ")
        : targetRole;

    if (safeDuration <= 15) {
        return generatePlanRange({
            targetRole,
            skillsText,
            currentLevel,
            startDay: 1,
            endDay: safeDuration,
            totalDays: safeDuration
        });
    }

    // Generate 16-30 day plans in two clean halves so output never truncates
    const firstHalf = await generatePlanRange({
        targetRole,
        skillsText,
        currentLevel,
        startDay: 1,
        endDay: 15,
        totalDays: safeDuration
    });

    const secondHalf = await generatePlanRange({
        targetRole,
        skillsText,
        currentLevel,
        startDay: 16,
        endDay: safeDuration,
        totalDays: safeDuration
    });

    const mergedWeeksMap = new Map();
    for (const wg of [...firstHalf.weeklyGoals, ...secondHalf.weeklyGoals]) {
        if (!mergedWeeksMap.has(wg.week)) {
            mergedWeeksMap.set(wg.week, wg);
        }
    }

    return {
        title: firstHalf.title,
        weeklyGoals: Array.from(mergedWeeksMap.values()).sort((a, b) => a.week - b.week),
        dailyModules: [...firstHalf.dailyModules, ...secondHalf.dailyModules].sort((a, b) => a.day - b.day)
    };
}

function validateQuiz(raw) {
    if (!raw || !Array.isArray(raw.questions) || raw.questions.length === 0) {
        throw new Error("Invalid quiz AI response");
    }
    const questions = raw.questions
        .filter(q => q && q.question && Array.isArray(q.options) && q.options.length >= 2)
        .map(q => ({
            question: String(q.question),
            options: q.options.slice(0, 4).map(String),
            correctIndex: typeof q.correctIndex === "number" && q.correctIndex >= 0 && q.correctIndex < q.options.length
                ? q.correctIndex
                : 0,
            explanation: String(q.explanation || "")
        }));

    if (questions.length === 0) {
        throw new Error("Quiz contains no valid questions");
    }
    return questions;
}

async function generateDailyQuiz({ targetRole, topic, dailyGoal, tasks }) {
    const taskList = (tasks || []).map(t => t.title || t).join("; ");
    const prompt = `Create a 4-question multiple-choice daily quiz to test understanding of Day's topic.
Target Role: ${targetRole}
Topic: ${topic}
Daily Goal: ${dailyGoal}
Tasks covered: ${taskList}

Output JSON with this EXACT structure:
{
  "questions": [
    {
      "question": "<clear conceptual or practical question>",
      "options": ["<option A>", "<option B>", "<option C>", "<option D>"],
      "correctIndex": <0 | 1 | 2 | 3>,
      "explanation": "<1-2 sentence explanation of why the correct option is right>"
    }
  ]
}

RULES:
- Exactly 4 questions.
- Exactly 4 options per question.
- Mix conceptual understanding and applied problem-solving.`;

    return generateStructuredJson({
        prompt,
        temperature: 0.4,
        maxOutputTokens: 4096,
        validate: validateQuiz
    });
}

async function generateCertificatePdf({ recipientName, title, targetRole, targetSkills, certificateId, issuedAt, completionPct }) {
    const formattedDate = new Date(issuedAt || Date.now()).toLocaleDateString("en-US", {
        year: "numeric",
        month: "long",
        day: "numeric"
    });
    const skillsHtml = (targetSkills || []).slice(0, 8).map(s => `<span class="skill-pill">${s}</span>`).join("");

    const htmlContent = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<style>
  body { margin: 0; padding: 32px; font-family: 'Segoe UI', Arial, sans-serif; background: #07090f; color: #f8fafc; }
  .cert { border: 3px solid #6366f1; border-radius: 18px; padding: 48px; background: linear-gradient(135deg, #0b1020 0%, #111827 100%); text-align: center; }
  .brand { font-size: 14px; letter-spacing: 3px; text-transform: uppercase; color: #22d3ee; font-weight: 700; margin-bottom: 12px; }
  h1 { font-size: 34px; margin: 0 0 8px; color: #ffffff; }
  .subtitle { color: #94a3b8; font-size: 15px; margin-bottom: 24px; }
  .recipient { font-size: 32px; font-weight: 800; color: #22d3ee; margin: 12px 0; }
  .desc { font-size: 15px; color: #cbd5e1; max-width: 600px; margin: 0 auto 24px; line-height: 1.6; }
  .skills { margin: 20px auto 28px; max-width: 620px; }
  .skill-pill { display: inline-block; padding: 5px 12px; margin: 4px; border-radius: 20px; background: rgba(16, 185, 129, 0.14); border: 1px solid rgba(16, 185, 129, 0.35); color: #34d399; font-size: 12px; font-weight: 600; }
  .footer { display: flex; justify-content: space-between; margin-top: 36px; padding-top: 20px; border-top: 1px solid #1e293b; font-size: 12px; color: #94a3b8; }
</style>
</head>
<body>
  <div class="cert">
    <div class="brand">SkillMatch.AI Verified Credential</div>
    <h1>Certificate of Skill Completion</h1>
    <div class="subtitle">This certifies that</div>
    <div class="recipient">${recipientName}</div>
    <div class="desc">
      has successfully completed <strong>${completionPct}%</strong> of the personalized roadmap
      <strong>"${title}"</strong> for the target role of <strong>${targetRole}</strong>.
    </div>
    <div class="skills">${skillsHtml}</div>
    <div class="footer">
      <div>Certificate ID: ${certificateId}</div>
      <div>Issued on: ${formattedDate}</div>
    </div>
  </div>
</body>
</html>`;

    return html_to_pdf.generatePdf({ content: htmlContent }, { format: "A4", landscape: true, printBackground: true });
}

module.exports = {
    generatePersonalizedLearningPlan,
    generateDailyQuiz,
    generateCertificatePdf
};

const crypto = require("crypto");
const LearningPlan = require("../models/learningPlan.model");
const InterviewReport = require("../models/interviewReport.model");
const User = require("../models/user.model");
const {
    generatePersonalizedLearningPlan,
    generateDailyQuiz,
    generateCertificatePdf
} = require("../services/learning.service");

function calculatePlanStats(plan) {
    let totalTasks = 0;
    let completedTasks = 0;
    let completedDays = 0;
    let quizzesPassed = 0;

    for (const mod of plan.dailyModules) {
        const modTasks = mod.tasks || [];
        totalTasks += modTasks.length;
        const doneInDay = modTasks.filter(t => t.completed).length;
        completedTasks += doneInDay;
        mod.completed = modTasks.length > 0 && doneInDay === modTasks.length;
        if (mod.completed) completedDays += 1;
        if (mod.quizAttempt?.completed && mod.quizAttempt.total > 0 && (mod.quizAttempt.score / mod.quizAttempt.total) >= 0.75) {
            quizzesPassed += 1;
        }
    }

    const progressPct = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;
    return { totalTasks, completedTasks, completedDays, quizzesPassed, progressPct };
}

function awardEarnedBadges(plan, stats, username) {
    const existingIds = new Set((plan.badges || []).map(b => b.id));
    const addBadge = (id, title, description, icon) => {
        if (!existingIds.has(id)) {
            plan.badges.push({ id, title, description, icon, earnedAt: new Date() });
            existingIds.add(id);
        }
    };

    if (stats.completedTasks >= 1) {
        addBadge("first-step", "First Step", "Completed your first learning task", "rocket");
    }
    if (stats.completedDays >= 3) {
        addBadge("momentum-3", "3-Day Momentum", "Completed 3 full days of your roadmap", "flame");
    }
    if (stats.completedDays >= 7) {
        addBadge("week-warrior", "Week Warrior", "Completed 7 full learning days", "shield");
    }
    if (stats.quizzesPassed >= 1) {
        addBadge("quiz-ace", "Quiz Ace", "Scored 75%+ on a daily knowledge check", "zap");
    }
    if (stats.progressPct >= 50) {
        addBadge("halfway-hero", "Halfway Hero", "Reached 50% roadmap completion", "star");
    }
    if (stats.progressPct >= 80) {
        addBadge("skill-master", "Skill Master", "Completed 80%+ of your personalized learning plan", "award");
        if (!plan.certificate?.issued) {
            plan.certificate = {
                issued: true,
                issuedAt: new Date(),
                certificateId: `SM-${crypto.randomBytes(4).toString("hex").toUpperCase()}`,
                recipientName: username || "Learner",
                completionPct: stats.progressPct
            };
        } else {
            plan.certificate.completionPct = stats.progressPct;
        }
    }
}

async function generateLearningPlanController(req, res) {
    try {
        const { interviewReportId, targetRole, targetSkills, durationDays = 14, currentLevel = "intermediate" } = req.body;

        let resolvedRole = targetRole;
        let resolvedSkills = Array.isArray(targetSkills)
            ? targetSkills.map(s => String(s).trim()).filter(Boolean)
            : typeof targetSkills === "string"
                ? targetSkills.split(",").map(s => s.trim()).filter(Boolean)
                : [];
        let reportRef = null;

        if (interviewReportId) {
            const report = await InterviewReport.findOne({ _id: interviewReportId, user: req.user.id });
            if (!report) {
                return res.status(404).json({ message: "Interview report not found" });
            }
            reportRef = report._id;
            resolvedRole = resolvedRole || report.title;
            if (resolvedSkills.length === 0) {
                const fromAnalysis = (report.skillGapAnalysis?.missingSkills || []).map(m => m.skill);
                const fromGaps = (report.skillGaps || []).map(g => g.skill);
                resolvedSkills = fromAnalysis.length > 0 ? fromAnalysis : fromGaps;
            }
        }

        if (!resolvedRole || resolvedRole.trim().length === 0) {
            return res.status(400).json({ message: "Target role is required" });
        }

        const aiPlan = await generatePersonalizedLearningPlan({
            targetRole: resolvedRole.trim(),
            targetSkills: resolvedSkills,
            durationDays,
            currentLevel
        });

        const plan = await LearningPlan.create({
            user: req.user.id,
            interviewReport: reportRef,
            title: aiPlan.title,
            targetRole: resolvedRole.trim(),
            targetSkills: resolvedSkills,
            durationDays: aiPlan.dailyModules.length,
            currentLevel,
            weeklyGoals: aiPlan.weeklyGoals,
            dailyModules: aiPlan.dailyModules,
            badges: []
        });

        res.status(201).json({
            message: "Personalized learning plan generated successfully.",
            learningPlan: plan
        });
    } catch (error) {
        console.error("generateLearningPlanController error:", error);
        res.status(500).json({ message: "Failed to generate learning plan", error: error.message });
    }
}

async function getAllLearningPlansController(req, res) {
    try {
        const plans = await LearningPlan.find({ user: req.user.id }).sort({ createdAt: -1 });
        res.status(200).json({ learningPlans: plans });
    } catch (error) {
        res.status(500).json({ message: "Failed to fetch learning plans", error: error.message });
    }
}

async function getLearningPlanByIdController(req, res) {
    try {
        const plan = await LearningPlan.findOne({ _id: req.params.planId, user: req.user.id });
        if (!plan) {
            return res.status(404).json({ message: "Learning plan not found" });
        }
        res.status(200).json({ learningPlan: plan });
    } catch (error) {
        res.status(500).json({ message: "Failed to fetch learning plan", error: error.message });
    }
}

async function toggleLearningProgressController(req, res) {
    try {
        const { planId } = req.params;
        const { type, day, taskIndex, week, goalIndex, completed } = req.body;

        const plan = await LearningPlan.findOne({ _id: planId, user: req.user.id });
        if (!plan) {
            return res.status(404).json({ message: "Learning plan not found" });
        }

        if (type === "weekly") {
            const weekObj = plan.weeklyGoals.find(w => w.week === Number(week));
            if (!weekObj || !weekObj.goals[goalIndex]) {
                return res.status(400).json({ message: "Invalid weekly goal target" });
            }
            weekObj.goals[goalIndex].completed = typeof completed === "boolean"
                ? completed
                : !weekObj.goals[goalIndex].completed;
        } else {
            const mod = plan.dailyModules.find(m => m.day === Number(day));
            if (!mod || !mod.tasks[taskIndex]) {
                return res.status(400).json({ message: "Invalid daily task target" });
            }
            mod.tasks[taskIndex].completed = typeof completed === "boolean"
                ? completed
                : !mod.tasks[taskIndex].completed;
        }

        const stats = calculatePlanStats(plan);
        const user = await User.findById(req.user.id).select("username");
        awardEarnedBadges(plan, stats, user?.username);

        await plan.save();

        res.status(200).json({
            message: "Progress updated",
            learningPlan: plan,
            stats
        });
    } catch (error) {
        console.error("toggleLearningProgressController error:", error);
        res.status(500).json({ message: "Failed to update progress", error: error.message });
    }
}

async function getOrCreateDailyQuizController(req, res) {
    try {
        const { planId, day } = req.params;
        const plan = await LearningPlan.findOne({ _id: planId, user: req.user.id });
        if (!plan) {
            return res.status(404).json({ message: "Learning plan not found" });
        }

        const mod = plan.dailyModules.find(m => m.day === Number(day));
        if (!mod) {
            return res.status(404).json({ message: "Day module not found" });
        }

        if (!mod.quiz || mod.quiz.length === 0) {
            mod.quiz = await generateDailyQuiz({
                targetRole: plan.targetRole,
                topic: mod.topic,
                dailyGoal: mod.dailyGoal,
                tasks: mod.tasks
            });
            await plan.save();
        }

        res.status(200).json({
            day: mod.day,
            topic: mod.topic,
            quiz: mod.quiz,
            quizAttempt: mod.quizAttempt
        });
    } catch (error) {
        console.error("getOrCreateDailyQuizController error:", error);
        res.status(500).json({ message: "Failed to generate daily quiz", error: error.message });
    }
}

async function submitDailyQuizController(req, res) {
    try {
        const { planId, day } = req.params;
        const { selectedAnswers } = req.body;

        const plan = await LearningPlan.findOne({ _id: planId, user: req.user.id });
        if (!plan) {
            return res.status(404).json({ message: "Learning plan not found" });
        }

        const mod = plan.dailyModules.find(m => m.day === Number(day));
        if (!mod || !mod.quiz || mod.quiz.length === 0) {
            return res.status(400).json({ message: "Quiz not generated for this day" });
        }

        if (!Array.isArray(selectedAnswers) || selectedAnswers.length !== mod.quiz.length) {
            return res.status(400).json({ message: "Please answer all quiz questions" });
        }

        let score = 0;
        mod.quiz.forEach((q, idx) => {
            if (Number(selectedAnswers[idx]) === q.correctIndex) {
                score += 1;
            }
        });

        mod.quizAttempt = {
            completed: true,
            score,
            total: mod.quiz.length,
            selectedAnswers: selectedAnswers.map(Number),
            completedAt: new Date()
        };

        const stats = calculatePlanStats(plan);
        const user = await User.findById(req.user.id).select("username");
        awardEarnedBadges(plan, stats, user?.username);
        await plan.save();

        res.status(200).json({
            message: "Quiz submitted",
            learningPlan: plan,
            quizAttempt: mod.quizAttempt,
            stats
        });
    } catch (error) {
        res.status(500).json({ message: "Failed to submit quiz", error: error.message });
    }
}

async function downloadCertificatePdfController(req, res) {
    try {
        const plan = await LearningPlan.findOne({ _id: req.params.planId, user: req.user.id });
        if (!plan) {
            return res.status(404).json({ message: "Learning plan not found" });
        }

        const stats = calculatePlanStats(plan);
        if (!plan.certificate?.issued && stats.progressPct < 80) {
            return res.status(400).json({
                message: `Complete at least 80% of the roadmap to unlock your certificate (current: ${stats.progressPct}%).`
            });
        }

        const user = await User.findById(req.user.id).select("username");
        if (!plan.certificate?.issued) {
            awardEarnedBadges(plan, stats, user?.username);
            await plan.save();
        }

        const pdfBuffer = await generateCertificatePdf({
            recipientName: plan.certificate.recipientName || user?.username || "Learner",
            title: plan.title,
            targetRole: plan.targetRole,
            targetSkills: plan.targetSkills,
            certificateId: plan.certificate.certificateId,
            issuedAt: plan.certificate.issuedAt,
            completionPct: plan.certificate.completionPct || stats.progressPct
        });

        res.set({
            "Content-Type": "application/pdf",
            "Content-Disposition": `attachment; filename=skillmatch_certificate_${plan._id}.pdf`
        });
        res.send(pdfBuffer);
    } catch (error) {
        res.status(500).json({ message: "Failed to generate certificate PDF", error: error.message });
    }
}

async function deleteLearningPlanController(req, res) {
    try {
        const deleted = await LearningPlan.findOneAndDelete({ _id: req.params.planId, user: req.user.id });
        if (!deleted) {
            return res.status(404).json({ message: "Learning plan not found" });
        }
        res.status(200).json({ message: "Learning plan deleted" });
    } catch (error) {
        res.status(500).json({ message: "Failed to delete learning plan", error: error.message });
    }
}

module.exports = {
    generateLearningPlanController,
    getAllLearningPlansController,
    getLearningPlanByIdController,
    toggleLearningProgressController,
    getOrCreateDailyQuizController,
    submitDailyQuizController,
    downloadCertificatePdfController,
    deleteLearningPlanController
};

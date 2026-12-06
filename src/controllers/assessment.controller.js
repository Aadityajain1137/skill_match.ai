const Assessment = require("../models/assessment.model");
const {
    generateAdaptiveQuestion,
    evaluateAdaptiveAnswer,
    generateAssessmentFinalReport
} = require("../services/assessment.service");

async function startAssessmentController(req, res) {
    try {
        const { jobRole, focusSkills, maxQuestions = 6 } = req.body;
        if (!jobRole || jobRole.trim().length === 0) {
            return res.status(400).json({ message: "Job role is required" });
        }

        const parsedSkills = Array.isArray(focusSkills)
            ? focusSkills.map(s => String(s).trim()).filter(Boolean)
            : typeof focusSkills === "string"
                ? focusSkills.split(",").map(s => s.trim()).filter(Boolean)
                : [];

        const safeMax = Math.min(12, Math.max(3, Number(maxQuestions) || 6));
        const initialDifficulty = 2;

        const firstQuestion = await generateAdaptiveQuestion({
            jobRole: jobRole.trim(),
            focusSkills: parsedSkills,
            difficulty: initialDifficulty,
            history: []
        });

        const assessment = await Assessment.create({
            user: req.user.id,
            jobRole: jobRole.trim(),
            focusSkills: parsedSkills,
            status: "in_progress",
            maxQuestions: safeMax,
            currentDifficulty: initialDifficulty,
            questions: [{
                index: 1,
                ...firstQuestion,
                correctness: "pending"
            }]
        });

        res.status(201).json({
            message: "Adaptive assessment started",
            assessment
        });
    } catch (error) {
        console.error("startAssessmentController error:", error);
        res.status(500).json({ message: "Failed to start assessment", error: error.message });
    }
}

async function submitAnswerController(req, res) {
    try {
        const { assessmentId } = req.params;
        const { answer } = req.body;

        if (!answer || answer.trim().length === 0) {
            return res.status(400).json({ message: "Answer cannot be empty" });
        }

        const assessment = await Assessment.findOne({ _id: assessmentId, user: req.user.id });
        if (!assessment) {
            return res.status(404).json({ message: "Assessment not found" });
        }

        if (assessment.status === "completed") {
            return res.status(400).json({ message: "Assessment is already completed" });
        }

        const currentQ = assessment.questions[assessment.questions.length - 1];
        if (!currentQ || currentQ.correctness !== "pending") {
            return res.status(400).json({ message: "No pending question to answer" });
        }

        const evaluation = await evaluateAdaptiveAnswer({
            jobRole: assessment.jobRole,
            questionObj: currentQ,
            userAnswer: answer.trim()
        });

        currentQ.userAnswer = answer.trim();
        currentQ.score = evaluation.score;
        currentQ.correctness = evaluation.correctness;
        currentQ.isCorrect = evaluation.isCorrect;
        currentQ.aiFeedback = evaluation.aiFeedback;
        currentQ.answeredAt = new Date();

        // Adapt difficulty based on evaluation
        let nextDifficulty = assessment.currentDifficulty;
        if (evaluation.correctness === "correct") {
            nextDifficulty = Math.min(5, assessment.currentDifficulty + 1);
        } else if (evaluation.correctness === "incorrect") {
            nextDifficulty = Math.max(1, assessment.currentDifficulty - 1);
        }
        assessment.currentDifficulty = nextDifficulty;

        // Check if assessment should finish or generate next adaptive question
        if (assessment.questions.length >= assessment.maxQuestions) {
            assessment.status = "completed";
            assessment.finalReport = await generateAssessmentFinalReport({
                jobRole: assessment.jobRole,
                questions: assessment.questions
            });
        } else {
            const nextQuestion = await generateAdaptiveQuestion({
                jobRole: assessment.jobRole,
                focusSkills: assessment.focusSkills,
                difficulty: nextDifficulty,
                history: assessment.questions
            });
            assessment.questions.push({
                index: assessment.questions.length + 1,
                ...nextQuestion,
                correctness: "pending"
            });
        }

        await assessment.save();

        res.status(200).json({
            message: assessment.status === "completed" ? "Assessment completed" : "Answer evaluated and next question generated",
            lastEvaluation: evaluation,
            assessment
        });
    } catch (error) {
        console.error("submitAnswerController error:", error);
        res.status(500).json({ message: "Failed to process answer", error: error.message });
    }
}

async function finishAssessmentController(req, res) {
    try {
        const assessment = await Assessment.findOne({ _id: req.params.assessmentId, user: req.user.id });
        if (!assessment) {
            return res.status(404).json({ message: "Assessment not found" });
        }

        const answeredCount = assessment.questions.filter(q => q.correctness !== "pending").length;
        if (answeredCount === 0) {
            return res.status(400).json({ message: "Answer at least one question before finishing" });
        }

        // Drop unanswered trailing pending question
        assessment.questions = assessment.questions.filter(q => q.correctness !== "pending");
        assessment.status = "completed";
        assessment.finalReport = await generateAssessmentFinalReport({
            jobRole: assessment.jobRole,
            questions: assessment.questions
        });

        await assessment.save();
        res.status(200).json({ message: "Assessment finished", assessment });
    } catch (error) {
        res.status(500).json({ message: "Failed to finish assessment", error: error.message });
    }
}

async function getAllAssessmentsController(req, res) {
    try {
        const assessments = await Assessment.find({ user: req.user.id })
            .sort({ createdAt: -1 })
            .select("jobRole focusSkills status maxQuestions currentDifficulty finalReport.overallScore finalReport.readinessLevel createdAt");
        res.status(200).json({ assessments });
    } catch (error) {
        res.status(500).json({ message: "Failed to fetch assessments", error: error.message });
    }
}

async function getAssessmentByIdController(req, res) {
    try {
        const assessment = await Assessment.findOne({ _id: req.params.assessmentId, user: req.user.id });
        if (!assessment) {
            return res.status(404).json({ message: "Assessment not found" });
        }
        res.status(200).json({ assessment });
    } catch (error) {
        res.status(500).json({ message: "Failed to fetch assessment", error: error.message });
    }
}

async function deleteAssessmentController(req, res) {
    try {
        const deleted = await Assessment.findOneAndDelete({ _id: req.params.assessmentId, user: req.user.id });
        if (!deleted) {
            return res.status(404).json({ message: "Assessment not found" });
        }
        res.status(200).json({ message: "Assessment deleted" });
    } catch (error) {
        res.status(500).json({ message: "Failed to delete assessment", error: error.message });
    }
}

module.exports = {
    startAssessmentController,
    submitAnswerController,
    finishAssessmentController,
    getAllAssessmentsController,
    getAssessmentByIdController,
    deleteAssessmentController
};

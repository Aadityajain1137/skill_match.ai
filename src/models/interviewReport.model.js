const mongoose = require('mongoose');

const technicalQuestionSchema = new mongoose.Schema({
    question: {
        type: String,
        required: [true, "Technical question is required"]
    },
    intention: {
        type: String,
        required: [true, "Intention is required"]
    },
    answer: {
        type: String,
        required: [true, "Answer is required"]
    }
}, { _id: false });

const behavioralQuestionSchema = new mongoose.Schema({
    question: {
        type: String,
        required: [true, "Behavioral question is required"]
    },
    intention: {
        type: String,
        required: [true, "Intention is required"]
    },
    answer: {
        type: String,
        required: [true, "Answer is required"]
    }
}, { _id: false });

const skillGapSchema = new mongoose.Schema({
    skill: {
        type: String,
        required: [true, "Skill is required"]
    },
    severity: {
        type: String,
        enum: ["low", "medium", "high"],
        required: [true, "Severity is required"]
    }
}, { _id: false });

const requiredSkillSchema = new mongoose.Schema({
    skill: { type: String, required: true },
    category: { type: String, default: "Technical" },
    requiredLevel: {
        type: String,
        enum: ["beginner", "intermediate", "advanced", "expert"],
        default: "intermediate"
    },
    importance: {
        type: String,
        enum: ["core", "important", "nice-to-have"],
        default: "important"
    }
}, { _id: false });

const existingSkillSchema = new mongoose.Schema({
    skill: { type: String, required: true },
    category: { type: String, default: "Technical" },
    proficiencyLevel: {
        type: String,
        enum: ["none", "beginner", "intermediate", "advanced", "expert"],
        default: "intermediate"
    },
    proficiencyScore: { type: Number, min: 0, max: 100, default: 50 },
    evidence: { type: String, default: "" }
}, { _id: false });

const skillComparisonSchema = new mongoose.Schema({
    skill: { type: String, required: true },
    category: { type: String, default: "Technical" },
    requiredLevel: {
        type: String,
        enum: ["beginner", "intermediate", "advanced", "expert"],
        default: "intermediate"
    },
    currentLevel: {
        type: String,
        enum: ["none", "beginner", "intermediate", "advanced", "expert"],
        default: "none"
    },
    currentScore: { type: Number, min: 0, max: 100, default: 0 },
    requiredScore: { type: Number, min: 0, max: 100, default: 70 },
    status: {
        type: String,
        enum: ["matched", "partial", "missing"],
        default: "partial"
    },
    gapSeverity: {
        type: String,
        enum: ["low", "medium", "high"],
        default: "medium"
    },
    recommendation: { type: String, default: "" }
}, { _id: false });

const missingSkillSchema = new mongoose.Schema({
    skill: { type: String, required: true },
    severity: {
        type: String,
        enum: ["low", "medium", "high"],
        default: "medium"
    },
    priority: { type: Number, default: 1 },
    estimatedHours: { type: Number, default: 10 },
    learningPath: { type: String, default: "" }
}, { _id: false });

const learningPathStepSchema = new mongoose.Schema({
    step: { type: Number, required: true },
    skill: { type: String, required: true },
    milestone: { type: String, required: true },
    estimatedHours: { type: Number, default: 8 },
    resources: [{
        title: { type: String, required: true },
        type: { type: String, default: "documentation" },
        url: { type: String, default: "" }
    }]
}, { _id: false });

const preparationPlanSchema = new mongoose.Schema({
    day: {
        type: Number,
        required: [true, "Day is required"]
    },
    focus: {
        type: String,
        required: [true, "Focus is required"]
    },
    tasks: [{
        type: String,
        required: [true, "Task is required"]
    }]
});

const interviewReportSchema = new mongoose.Schema({
    jobDescription: {
        type: String,
        required: [true, "Job description is required"]
    },
    resume: {
        type: String,
    },
    selfDescription: {
        type: String,
    },
    matchScore: {
        type: Number,
        min: 0,
        max: 100,
    },
    technicalQuestions: [technicalQuestionSchema],
    behavioralQuestions: [behavioralQuestionSchema],
    skillGaps: [skillGapSchema],
    skillGapAnalysis: {
        requiredSkills: [requiredSkillSchema],
        existingSkills: [existingSkillSchema],
        skillComparison: [skillComparisonSchema],
        missingSkills: [missingSkillSchema],
        recommendedLearningPath: [learningPathStepSchema],
        summary: { type: String, default: "" }
    },
    preparationPlan: [preparationPlanSchema],
    user: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "users"
    },
    title: {
        type: String,
        required: [true, "Job title is required"]
    }
}, {
    timestamps: true
});

const interviewReportModel = mongoose.model("InterviewReport", interviewReportSchema);

module.exports = interviewReportModel;

const mongoose = require("mongoose");

const assessmentQuestionSchema = new mongoose.Schema({
    index: { type: Number, required: true },
    difficulty: { type: Number, min: 1, max: 5, required: true },
    difficultyLabel: { type: String, required: true },
    topic: { type: String, required: true },
    questionType: {
        type: String,
        enum: ["conceptual", "applied", "deep-dive", "coding"],
        default: "conceptual"
    },
    question: { type: String, required: true },
    hint: { type: String, default: "" },
    expectedKeyPoints: [{ type: String }],
    userAnswer: { type: String, default: "" },
    isCorrect: { type: Boolean, default: null },
    correctness: {
        type: String,
        enum: ["pending", "correct", "partial", "incorrect"],
        default: "pending"
    },
    score: { type: Number, min: 0, max: 100, default: null },
    aiFeedback: { type: String, default: "" },
    answeredAt: { type: Date }
}, { _id: false });

const weakAreaSchema = new mongoose.Schema({
    topic: { type: String, required: true },
    severity: { type: String, enum: ["low", "medium", "high"], default: "medium" },
    observation: { type: String, default: "" },
    recommendation: { type: String, default: "" }
}, { _id: false });

const assessmentSchema = new mongoose.Schema({
    user: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "users",
        required: true
    },
    jobRole: { type: String, required: true },
    focusSkills: [{ type: String }],
    status: {
        type: String,
        enum: ["in_progress", "completed"],
        default: "in_progress"
    },
    maxQuestions: { type: Number, default: 6, min: 3, max: 12 },
    currentDifficulty: { type: Number, default: 2, min: 1, max: 5 },
    questions: [assessmentQuestionSchema],
    finalReport: {
        overallScore: { type: Number, min: 0, max: 100 },
        readinessLevel: { type: String },
        peakDifficultyReached: { type: Number },
        strongAreas: [{ type: String }],
        weakAreas: [weakAreaSchema],
        difficultyTrajectory: [{
            questionIndex: Number,
            topic: String,
            difficulty: Number,
            score: Number,
            correctness: String
        }],
        summary: { type: String },
        nextSteps: [{ type: String }]
    }
}, { timestamps: true });

module.exports = mongoose.model("Assessment", assessmentSchema);

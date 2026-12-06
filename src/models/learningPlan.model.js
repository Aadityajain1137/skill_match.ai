const mongoose = require("mongoose");

const learningTaskSchema = new mongoose.Schema({
    title: { type: String, required: true },
    completed: { type: Boolean, default: false }
}, { _id: false });

const learningResourceSchema = new mongoose.Schema({
    title: { type: String, required: true },
    type: {
        type: String,
        enum: ["documentation", "video", "course", "practice"],
        default: "documentation"
    },
    url: { type: String, default: "" },
    provider: { type: String, default: "" }
}, { _id: false });

const quizQuestionSchema = new mongoose.Schema({
    question: { type: String, required: true },
    options: [{ type: String, required: true }],
    correctIndex: { type: Number, required: true },
    explanation: { type: String, default: "" }
}, { _id: false });

const dailyModuleSchema = new mongoose.Schema({
    day: { type: Number, required: true },
    week: { type: Number, required: true },
    topic: { type: String, required: true },
    dailyGoal: { type: String, required: true },
    estimatedMinutes: { type: Number, default: 60 },
    tasks: [learningTaskSchema],
    resources: [learningResourceSchema],
    quiz: [quizQuestionSchema],
    quizAttempt: {
        completed: { type: Boolean, default: false },
        score: { type: Number, default: 0 },
        total: { type: Number, default: 0 },
        selectedAnswers: [{ type: Number }],
        completedAt: { type: Date }
    },
    completed: { type: Boolean, default: false }
}, { _id: false });

const weeklyGoalItemSchema = new mongoose.Schema({
    text: { type: String, required: true },
    completed: { type: Boolean, default: false }
}, { _id: false });

const weeklyGoalSchema = new mongoose.Schema({
    week: { type: Number, required: true },
    title: { type: String, required: true },
    goals: [weeklyGoalItemSchema]
}, { _id: false });

const badgeSchema = new mongoose.Schema({
    id: { type: String, required: true },
    title: { type: String, required: true },
    description: { type: String, required: true },
    icon: { type: String, default: "award" },
    earnedAt: { type: Date, default: Date.now }
}, { _id: false });

const learningPlanSchema = new mongoose.Schema({
    user: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "users",
        required: true
    },
    interviewReport: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "InterviewReport",
        default: null
    },
    title: { type: String, required: true },
    targetRole: { type: String, required: true },
    targetSkills: [{ type: String }],
    durationDays: { type: Number, default: 14 },
    currentLevel: { type: String, default: "intermediate" },
    weeklyGoals: [weeklyGoalSchema],
    dailyModules: [dailyModuleSchema],
    badges: [badgeSchema],
    certificate: {
        issued: { type: Boolean, default: false },
        issuedAt: { type: Date },
        certificateId: { type: String, default: "" },
        recipientName: { type: String, default: "" },
        completionPct: { type: Number, default: 0 }
    }
}, { timestamps: true });

module.exports = mongoose.model("LearningPlan", learningPlanSchema);

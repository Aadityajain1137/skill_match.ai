const mongoose = require("mongoose");

const projectAnalysisSchema = new mongoose.Schema({
    user: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "users",
        required: true
    },
    repoUrl: { type: String, required: true },
    owner: { type: String, required: true },
    repoName: { type: String, required: true },
    description: { type: String, default: "" },
    stars: { type: Number, default: 0 },
    forks: { type: Number, default: 0 },
    defaultBranch: { type: String, default: "main" },
    analyzedFiles: [{ type: String }],
    totalFilesInRepo: { type: Number, default: 0 },
    summary: { type: String, default: "" },
    languages: [{
        name: String,
        percentage: Number,
        bytes: Number
    }],
    frameworksAndLibraries: [{
        name: String,
        category: String,
        usage: String
    }],
    projectStructure: {
        architecturePattern: { type: String, default: "" },
        summary: { type: String, default: "" },
        keyDirectories: [{ type: String }],
        modularityScore: { type: Number, min: 0, max: 100, default: 70 }
    },
    codeQuality: {
        score: { type: Number, min: 0, max: 100, default: 70 },
        strengths: [{ type: String }],
        issues: [{
            file: String,
            issue: String,
            severity: { type: String, enum: ["low", "medium", "high"], default: "medium" },
            suggestion: String
        }]
    },
    documentation: {
        score: { type: Number, min: 0, max: 100, default: 50 },
        hasReadme: { type: Boolean, default: false },
        summary: { type: String, default: "" },
        improvements: [{ type: String }]
    },
    testingAnalysis: {
        hasTests: { type: Boolean, default: false },
        testFilesCount: { type: Number, default: 0 },
        coverageAssessment: { type: String, default: "" },
        missingTests: [{ type: String }],
        suggestedTestCases: [{ type: String }]
    },
    technicalComplexity: {
        level: { type: String, default: "Intermediate" },
        score: { type: Number, min: 0, max: 100, default: 65 },
        reasoning: { type: String, default: "" },
        highlights: [{ type: String }]
    },
    interviewQuestions: [{
        question: String,
        fileReference: String,
        codeContext: String,
        difficulty: { type: String, enum: ["Easy", "Medium", "Hard"], default: "Medium" },
        intention: String,
        sampleAnswer: String
    }]
}, { timestamps: true });

module.exports = mongoose.model("ProjectAnalysis", projectAnalysisSchema);

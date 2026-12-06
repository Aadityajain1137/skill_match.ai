const ProjectAnalysis = require("../models/projectAnalysis.model");
const {
    parseGitHubInput,
    fetchGitHubProfile,
    fetchGitHubRepoSnapshot,
    analyzeGitHubProject
} = require("../services/projectAnalyzer.service");

async function getGitHubProfileController(req, res) {
    try {
        const { input } = req.body;
        const parsed = parseGitHubInput(input);
        const username = parsed.type === "profile" ? parsed.username : parsed.owner;

        const profileData = await fetchGitHubProfile(username);
        res.status(200).json({
            parsedType: parsed.type,
            ...profileData
        });
    } catch (error) {
        console.error("getGitHubProfileController error:", error);
        res.status(400).json({ message: error.message || "Failed to fetch GitHub profile" });
    }
}

async function analyzeProjectController(req, res) {
    try {
        const { input } = req.body;
        const parsed = parseGitHubInput(input);

        let owner = parsed.owner;
        let repo = parsed.repo;

        if (parsed.type === "profile") {
            const profileData = await fetchGitHubProfile(parsed.username);
            const candidate =
                profileData.repositories.find(r => !r.isFork) ||
                profileData.repositories[0];

            if (!candidate) {
                return res.status(404).json({
                    message: `No public repositories found for GitHub user "${parsed.username}".`
                });
            }
            owner = parsed.username;
            repo = candidate.name;
        }

        const snapshot = await fetchGitHubRepoSnapshot(owner, repo);
        if (snapshot.fetchedFiles.length === 0) {
            return res.status(400).json({
                message: "Could not read source files from this repository."
            });
        }

        const aiResult = await analyzeGitHubProject(snapshot);

        const analysis = await ProjectAnalysis.create({
            user: req.user.id,
            repoUrl: snapshot.repoUrl,
            owner: snapshot.owner,
            repoName: snapshot.repoName,
            description: snapshot.description,
            stars: snapshot.stars,
            forks: snapshot.forks,
            defaultBranch: snapshot.defaultBranch,
            analyzedFiles: snapshot.fetchedFiles.map(f => f.path),
            totalFilesInRepo: snapshot.totalFilesInRepo,
            ...aiResult
        });

        res.status(201).json({
            message: "Project analyzed successfully",
            projectAnalysis: analysis
        });
    } catch (error) {
        console.error("analyzeProjectController error:", error);
        res.status(500).json({ message: error.message || "Failed to analyze project" });
    }
}

async function getAllProjectAnalysesController(req, res) {
    try {
        const analyses = await ProjectAnalysis.find({ user: req.user.id })
            .sort({ createdAt: -1 })
            .select("repoUrl owner repoName description stars languages technicalComplexity codeQuality.score documentation.score createdAt");
        res.status(200).json({ projectAnalyses: analyses });
    } catch (error) {
        res.status(500).json({ message: "Failed to fetch project analyses", error: error.message });
    }
}

async function getProjectAnalysisByIdController(req, res) {
    try {
        const analysis = await ProjectAnalysis.findOne({ _id: req.params.analysisId, user: req.user.id });
        if (!analysis) {
            return res.status(404).json({ message: "Project analysis not found" });
        }
        res.status(200).json({ projectAnalysis: analysis });
    } catch (error) {
        res.status(500).json({ message: "Failed to fetch project analysis", error: error.message });
    }
}

async function deleteProjectAnalysisController(req, res) {
    try {
        const deleted = await ProjectAnalysis.findOneAndDelete({ _id: req.params.analysisId, user: req.user.id });
        if (!deleted) {
            return res.status(404).json({ message: "Project analysis not found" });
        }
        res.status(200).json({ message: "Project analysis deleted" });
    } catch (error) {
        res.status(500).json({ message: "Failed to delete project analysis", error: error.message });
    }
}

module.exports = {
    getGitHubProfileController,
    analyzeProjectController,
    getAllProjectAnalysesController,
    getProjectAnalysisByIdController,
    deleteProjectAnalysisController
};

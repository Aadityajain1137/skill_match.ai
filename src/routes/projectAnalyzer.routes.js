const express = require("express");
const authMiddleware = require("../middlewares/auth.middleware");
const projectController = require("../controllers/projectAnalyzer.controller");

const projectRouter = express.Router();

projectRouter.post("/github-profile", authMiddleware.authUser, projectController.getGitHubProfileController);
projectRouter.post("/analyze", authMiddleware.authUser, projectController.analyzeProjectController);
projectRouter.get("/", authMiddleware.authUser, projectController.getAllProjectAnalysesController);
projectRouter.get("/:analysisId", authMiddleware.authUser, projectController.getProjectAnalysisByIdController);
projectRouter.delete("/:analysisId", authMiddleware.authUser, projectController.deleteProjectAnalysisController);

module.exports = projectRouter;

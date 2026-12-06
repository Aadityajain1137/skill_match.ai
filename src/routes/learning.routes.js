const express = require("express");
const authMiddleware = require("../middlewares/auth.middleware");
const learningController = require("../controllers/learning.controller");

const learningRouter = express.Router();

learningRouter.post("/generate", authMiddleware.authUser, learningController.generateLearningPlanController);
learningRouter.get("/", authMiddleware.authUser, learningController.getAllLearningPlansController);
learningRouter.get("/:planId", authMiddleware.authUser, learningController.getLearningPlanByIdController);
learningRouter.patch("/:planId/task", authMiddleware.authUser, learningController.toggleLearningProgressController);
learningRouter.post("/:planId/day/:day/quiz", authMiddleware.authUser, learningController.getOrCreateDailyQuizController);
learningRouter.post("/:planId/day/:day/quiz/submit", authMiddleware.authUser, learningController.submitDailyQuizController);
learningRouter.get("/:planId/certificate/pdf", authMiddleware.authUser, learningController.downloadCertificatePdfController);
learningRouter.delete("/:planId", authMiddleware.authUser, learningController.deleteLearningPlanController);

module.exports = learningRouter;

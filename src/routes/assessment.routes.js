const express = require("express");
const authMiddleware = require("../middlewares/auth.middleware");
const assessmentController = require("../controllers/assessment.controller");

const assessmentRouter = express.Router();

assessmentRouter.post("/start", authMiddleware.authUser, assessmentController.startAssessmentController);
assessmentRouter.post("/:assessmentId/answer", authMiddleware.authUser, assessmentController.submitAnswerController);
assessmentRouter.post("/:assessmentId/finish", authMiddleware.authUser, assessmentController.finishAssessmentController);
assessmentRouter.get("/", authMiddleware.authUser, assessmentController.getAllAssessmentsController);
assessmentRouter.get("/:assessmentId", authMiddleware.authUser, assessmentController.getAssessmentByIdController);
assessmentRouter.delete("/:assessmentId", authMiddleware.authUser, assessmentController.deleteAssessmentController);

module.exports = assessmentRouter;

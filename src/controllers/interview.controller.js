const pdfParse = require("pdf-parse");
const mammoth = require("mammoth");
const { generateInterviewReport, generateResumePdf } = require("../services/ai.service");
const interviewReportModel = require("../models/interviewReport.model");

async function extractResumeText(file) {
    if (!file) return "";
    const fileName = file.originalname.toLowerCase();
    const isWordDoc =
        fileName.endsWith(".docx") ||
        fileName.endsWith(".doc") ||
        file.mimetype.includes("word");

    if (isWordDoc) {
        const result = await mammoth.extractRawText({ buffer: file.buffer });
        return result.value;
    }

    const resumeData = await pdfParse(file.buffer);
    return resumeData.text;
}

async function generateInterViewReportController(req, res) {
    try {
        const { selfDescription, jobDescription } = req.body;

        if (!jobDescription || jobDescription.trim().length === 0) {
            return res.status(400).json({
                message: "Job description is required"
            });
        }

        if (!req.file && (!selfDescription || selfDescription.trim().length === 0)) {
            return res.status(400).json({
                message: "Either a resume file or a self description is required"
            });
        }

        let resumeContent = "";
        if (req.file) {
            try {
                resumeContent = await extractResumeText(req.file);
                if (!resumeContent || resumeContent.trim().length === 0) {
                    return res.status(400).json({
                        message: "Could not extract any text from the uploaded file."
                    });
                }
            } catch (parseError) {
                console.error("FILE PARSING ERROR:", parseError.message);
                return res.status(400).json({
                    message: "Failed to parse file: " + parseError.message
                });
            }
        }

        let interViewReportByAi;
        try {
            interViewReportByAi = await generateInterviewReport({
                resume: resumeContent,
                selfDescription: selfDescription || "",
                jobDescription
            });
        } catch (aiError) {
            console.error("AI service error:", aiError);
            return res.status(500).json({
                message: "Failed to generate AI report",
                error: aiError.message
            });
        }

        let title = interViewReportByAi.title;
        if (!title || title.trim() === "") {
            const lines = jobDescription.split("\n");
            const firstLine = lines[0].trim();
            const titleMatch = jobDescription.match(/^(?:Job Title|Position|Role):?\s*(.+)$/im);
            title = titleMatch ? titleMatch[1].trim() : firstLine || "Interview Preparation Report";
        }

        const interviewReportData = {
            user: req.user.id,
            resume: resumeContent,
            selfDescription: selfDescription || "",
            jobDescription,
            title,
            matchScore: interViewReportByAi.matchScore || 0,
            technicalQuestions: interViewReportByAi.technicalQuestions || [],
            behavioralQuestions: interViewReportByAi.behavioralQuestions || [],
            skillGaps: interViewReportByAi.skillGaps || [],
            skillGapAnalysis: interViewReportByAi.skillGapAnalysis || {},
            preparationPlan: interViewReportByAi.preparationPlan || []
        };

        const interviewReport = await interviewReportModel.create(interviewReportData);

        res.status(201).json({
            message: "Interview report generated successfully.",
            interviewReport
        });
    } catch (error) {
        console.error("Unhandled error in generateInterViewReportController:", error);
        res.status(500).json({
            message: "Failed to generate interview report",
            error: error.message
        });
    }
}

async function getInterviewReportByIdController(req, res) {
    try {
        const { interviewId } = req.params;
        const interviewReport = await interviewReportModel.findOne({
            _id: interviewId,
            user: req.user.id
        });

        if (!interviewReport) {
            return res.status(404).json({ message: "Interview report not found." });
        }

        res.status(200).json({
            message: "Interview report fetched successfully.",
            interviewReport
        });
    } catch (error) {
        res.status(500).json({ message: "Failed to fetch report", error: error.message });
    }
}

async function getAllInterviewReportsController(req, res) {
    try {
        const interviewReports = await interviewReportModel
            .find({ user: req.user.id })
            .sort({ createdAt: -1 })
            .select("-resume -selfDescription -jobDescription -__v -technicalQuestions -behavioralQuestions -skillGaps -skillGapAnalysis -preparationPlan");

        res.status(200).json({
            message: "Interview reports fetched successfully.",
            interviewReports
        });
    } catch (error) {
        res.status(500).json({ message: "Failed to fetch reports", error: error.message });
    }
}

async function generateResumePdfController(req, res) {
    try {
        const { interviewReportId } = req.params;
        const interviewReport = await interviewReportModel.findOne({
            _id: interviewReportId,
            user: req.user.id
        });

        if (!interviewReport) {
            return res.status(404).json({ message: "Interview report not found." });
        }

        const { resume, jobDescription, selfDescription } = interviewReport;
        const pdfBuffer = await generateResumePdf({ resume, jobDescription, selfDescription });

        res.set({
            "Content-Type": "application/pdf",
            "Content-Disposition": `attachment; filename=resume_${interviewReportId}.pdf`
        });

        res.send(pdfBuffer);
    } catch (error) {
        res.status(500).json({ message: "Failed to generate resume PDF", error: error.message });
    }
}

module.exports = {
    generateInterViewReportController,
    getInterviewReportByIdController,
    getAllInterviewReportsController,
    generateResumePdfController
};

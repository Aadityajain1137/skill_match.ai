const express = require("express");
const cookieParser = require("cookie-parser");
const cors = require("cors");

const app = express();

app.use(express.json());
app.use(cookieParser());
app.use(cors({
   origin: [
      "http://localhost:5173",
      "https://skill-match-ai-frontend.vercel.app/"
   ],
   credentials: true
}));

/* require all the routes here */
const authRouter = require("./routes/auth.route");
const interviewRouter = require("./routes/interview.routes");
const learningRouter = require("./routes/learning.routes");
const assessmentRouter = require("./routes/assessment.routes");
const projectRouter = require("./routes/projectAnalyzer.routes");

app.get("/", (req, res) => {
   res.send("Backend is running successfully");
});

/* using all the routes here */
app.use("/api/auth", authRouter);
app.use("/api/interview", interviewRouter);
app.use("/api/learning", learningRouter);
app.use("/api/assessment", assessmentRouter);
app.use("/api/projects", projectRouter);

module.exports = app;

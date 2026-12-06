const { GoogleGenAI } = require("@google/genai");

const ai = new GoogleGenAI({
    apiKey: process.env.GOOGLE_GENAI_API_KEY
});

const DEFAULT_MODELS = [
    "gemini-2.5-flash",
    "gemini-2.5-flash-lite"
];

function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

function cleanAndParseJson(text) {
    if (!text || typeof text !== "string") {
        throw new Error("Empty AI response");
    }
    let cleaned = text.trim();
    if (cleaned.startsWith("```")) {
        cleaned = cleaned.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
    }
    return JSON.parse(cleaned);
}

/**
 * Calls Gemini with model fallback and exponential backoff retries,
 * returning validated parsed JSON.
 */
async function generateStructuredJson({
    prompt,
    temperature = 0.4,
    maxOutputTokens = 16384,
    responseSchema,
    validate,
    models = DEFAULT_MODELS,
    retriesPerModel = 2,
    retryDelayMs = 1200
}) {
    let lastError = null;

    for (const model of models) {
        for (let attempt = 1; attempt <= retriesPerModel; attempt++) {
            try {
                const config = {
                    responseMimeType: "application/json",
                    temperature,
                    maxOutputTokens
                };
                if (responseSchema) {
                    config.responseSchema = responseSchema;
                }

                const response = await ai.models.generateContent({
                    model,
                    contents: prompt,
                    config
                });

                const parsed = cleanAndParseJson(response.text);
                return validate ? validate(parsed) : parsed;
            } catch (error) {
                lastError = error;
                const msg = error?.message || "";
                console.warn(`[${model}] Attempt ${attempt}/${retriesPerModel} failed: ${msg}`);

                // Immediately move to next model if model is unavailable (404) or daily quota exhausted (429)
                if (msg.includes("404") || msg.includes("NOT_FOUND") || msg.includes("GenerateRequestsPerDay")) {
                    break;
                }
                if (attempt < retriesPerModel) {
                    await sleep(retryDelayMs * attempt);
                }
            }
        }
    }

    throw new Error(`All AI models failed. Last error: ${lastError?.message || "Unknown error"}`);
}

module.exports = {
    ai,
    sleep,
    generateStructuredJson
};

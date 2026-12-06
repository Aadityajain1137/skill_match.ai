require('dotenv').config();
const app = require('./src/app');
const connectToDB = require('./src/config/database');

// Render requires 0.0.0.0 and the provided PORT
const PORT = process.env.PORT || 3000;

// Catch database errors so the app doesn't silently crash
connectToDB().catch(err => {
    console.error("Database connection failed!", err);
});

app.set("trust proxy", 1);

app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server is listening on port ${PORT}`);
});
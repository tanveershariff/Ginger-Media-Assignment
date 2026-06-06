// Gemini Vision API analysis — sends vehicle images to Gemini for AI-powered quality inspection
import { GoogleGenerativeAI } from '@google/generative-ai';
import fs from 'fs/promises';
import path from 'path';
import dotenv from 'dotenv';

dotenv.config();

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

// Retry configuration
const MAX_RETRIES = 5;
const INITIAL_DELAY_MS = 2000; // 2 seconds

// The exact prompt we send to Gemini for vehicle image analysis
const ANALYSIS_PROMPT = `You are a vehicle image quality inspector. Analyze this image and respond ONLY with a valid JSON object. No markdown, no explanation, just JSON.

{
  "isScreenshot": boolean,
  "isPhotoOfPhoto": boolean,
  "isTampered": boolean,
  "numberPlate": {
    "detected": boolean,
    "text": string or null,
    "isValidIndianFormat": boolean
  },
  "overallQuality": "good" | "acceptable" | "poor",
  "issues": [array of string descriptions of problems found],
  "confidence": number between 0 and 1
}

Indian number plate format is: 2 letters + 2 digits + 1-2 letters + 4 digits (e.g. MH12AB1234)`;

/**
 * Sleep helper for retry delays.
 */
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Try to parse Gemini's response text into a valid JSON object.
 * Handles raw JSON, markdown-wrapped JSON, and brace-extraction as fallbacks.
 *
 * @param {string} responseText - Raw text from Gemini
 * @returns {Object|null} Parsed JSON or null if parsing failed
 */
function parseGeminiResponse(responseText) {
  // Attempt 1: direct JSON parse
  try {
    return JSON.parse(responseText);
  } catch { /* continue */ }

  // Attempt 2: strip markdown code blocks
  const jsonMatch = responseText.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (jsonMatch) {
    try {
      return JSON.parse(jsonMatch[1].trim());
    } catch { /* continue */ }
  }

  // Attempt 3: extract first JSON object from the text
  const braceMatch = responseText.match(/\{[\s\S]*\}/);
  if (braceMatch) {
    try {
      return JSON.parse(braceMatch[0]);
    } catch { /* continue */ }
  }

  return null;
}

/**
 * Make a single Gemini API call and parse the result.
 *
 * @param {string} base64Image - Base64-encoded image data
 * @param {string} mimeType    - MIME type of the image
 * @returns {Promise<Object>} Parsed result or object with error key
 */
async function callGemini(base64Image, mimeType) {
  const model = genAI.getGenerativeModel({ model: 'gemini-2.5-flash' });

  const result = await model.generateContent([
    ANALYSIS_PROMPT,
    {
      inlineData: {
        data: base64Image,
        mimeType,
      },
    },
  ]);

  const response = result.response;
  const responseText = response.text();

  const parsed = parseGeminiResponse(responseText);
  if (parsed) {
    return parsed;
  }

  // Parsing failed — return error so retry logic can decide what to do
  return { error: 'AI analysis parse failed', raw: responseText };
}

/**
 * Analyze a vehicle image using Google Gemini Vision with automatic retries.
 *
 * Retries up to MAX_RETRIES times with exponential backoff when:
 *  - The API call fails (network error, rate limit, etc.)
 *  - The response can't be parsed as valid JSON
 *
 * @param {string} imagePath - Absolute path to the image file
 * @returns {Promise<Object>} Parsed analysis result or error object
 */
export async function analyzeWithGemini(imagePath) {
  const imageBuffer = await fs.readFile(imagePath);
  const base64Image = imageBuffer.toString('base64');

  // Determine MIME type from file extension
  const ext = path.extname(imagePath).toLowerCase();
  const mimeMap = {
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.webp': 'image/webp',
  };
  const mimeType = mimeMap[ext] || 'image/jpeg';

  let lastError = null;

  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      console.log(`[Gemini] Attempt ${attempt}/${MAX_RETRIES}...`);

      const result = await callGemini(base64Image, mimeType);

      // If we got a valid result (no error key), return it immediately
      if (!result.error) {
        console.log(`[Gemini] Success on attempt ${attempt}`);
        return result;
      }

      // Got a response but parsing failed — retry
      console.warn(`[Gemini] Attempt ${attempt} returned unparseable response, retrying...`);
      lastError = result;
    } catch (error) {
      console.warn(`[Gemini] Attempt ${attempt} failed: ${error.message}`);
      lastError = { error: 'AI analysis failed', raw: error.message };
    }

    // Wait before retrying (exponential backoff: 2s, 4s, 8s, 16s, 32s)
    if (attempt < MAX_RETRIES) {
      const delay = INITIAL_DELAY_MS * Math.pow(2, attempt - 1);
      console.log(`[Gemini] Waiting ${delay / 1000}s before retry...`);
      await sleep(delay);
    }
  }

  // All retries exhausted
  console.error(`[Gemini] All ${MAX_RETRIES} attempts failed`);
  return lastError || { error: 'AI analysis failed', raw: 'All retry attempts exhausted' };
}

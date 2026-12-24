import {
  genAI,
  API_KEY,
  SYSTEM_PROMPT,
  INITIAL_AI_RESPONSE,
  MODELS_TO_TRY,
  GENERATION_CONFIG,
  DEFAULT_MODEL,
  ERROR_MESSAGES,
} from "../config/ai.config.js";

/**
 * Chat with AI - Main endpoint
 */
import {
  detectRecipeRequest,
  extractUserPreferences,
  extractSearchCriteria,
  searchRecipesForAI,
  formatRecipeListForAI,
  buildContextSummary,
} from "../utils/recipeAI.js";

export const chatWithAI = async (req, res) => {
  try {
    const {
      message,
      conversationHistory = [],
      conversationId: clientConversationId,
    } = req.body;

    const userId = req.user?._id?.toString();
    const conversationId =
      clientConversationId ||
      (userId ? `${userId}-${Date.now()}` : `guest-${Date.now()}`);

    if (!message || !message.trim()) {
      return res.status(400).json({
        success: false,
        error: "Message is required",
      });
    }

    // List of models to try - Using actual available models from API
    const modelsToTry = MODELS_TO_TRY;

    let lastError = null;
    let aiResponse = null;

    // Chat history is not stored on the server: the client sends it with each message.
    const fullConversationHistory = conversationHistory;

    // === RECIPE INTELLIGENCE ===
    // Extract user preferences from full conversation history
    const userPreferences = extractUserPreferences([
      // Only what the user said: the AI's own words must not become preferences.
      ...fullConversationHistory.filter((m) => m.type !== "ai" && m.role !== "ai" && m.role !== "model"),
      { type: "user", content: message },
    ]);
    console.log("👤 User preferences extracted:", userPreferences);

    // Detect if user is requesting recipe suggestions
    const isRecipeRequest = detectRecipeRequest(message);
    console.log("🍳 Recipe request detected:", isRecipeRequest);

    // Search for relevant recipes if needed
    let recipes = [];
    let recipeContext = "";
    let userContextSummary = "";

    if (isRecipeRequest) {
      // Extract search criteria from current message + historical preferences
      const searchCriteria = extractSearchCriteria(message, userPreferences);
      console.log("🔍 Search criteria:", searchCriteria);

      // Query database for matching recipes
      recipes = await searchRecipesForAI({ ...searchCriteria, limit: 15 });
      if (recipes.length === 0) {
        // Keyword filters are rough: widen the search but keep what the user wants to avoid.
        recipes = await searchRecipesForAI({
          excludeIngredients: userPreferences.excludeIngredients,
          maxCalories: searchCriteria.maxCalories,
          limit: 15,
        });
      }
      console.log(`✅ Found ${recipes.length} matching recipes`);

      // Format recipes for AI context
      if (recipes.length > 0) {
        recipeContext = formatRecipeListForAI(recipes);
      }

      // Build user context summary
      userContextSummary = buildContextSummary(userPreferences);
    }

    // Try each model until one works
    for (const modelName of modelsToTry) {
      try {
        console.log(`🤖 Trying model: ${modelName}`);

        // Get model
        const model = genAI.getGenerativeModel({
          model: modelName,
        });

        // Build chat history
        const history = [
          {
            role: "user",
            parts: [{ text: SYSTEM_PROMPT }],
          },
          {
            role: "model",
            parts: [
              {
                text: INITIAL_AI_RESPONSE,
              },
            ],
          },
        ];

        // Add conversation history
        if (fullConversationHistory && fullConversationHistory.length > 0) {
          fullConversationHistory.forEach((msg) => {
            history.push({
              role: msg.type === "user" || msg.role === "user" ? "user" : "model",
              parts: [{ text: msg.content }],
            });
          });
        }

        // Create chat
        const chat = model.startChat({
          history: history,
          generationConfig: GENERATION_CONFIG,
        });

        // Build enriched message with context and recipes
        let enrichedMessage = message;
        
        // Add user context summary if available
        if (userContextSummary) {
          enrichedMessage = userContextSummary + enrichedMessage;
        }
        
        // Add recipe context if available
        if (recipeContext) {
          enrichedMessage = enrichedMessage + recipeContext;
        }

        // Send enriched message
        console.log("📤 Sending enriched message with context...");
        console.log(`📏 Message length: ${enrichedMessage.length} characters`);
        
        const result = await chat.sendMessage(enrichedMessage);
        const response = await result.response;
        const responseText = response.text();
        
        if (!responseText || responseText.trim() === "") {
          console.warn(`⚠️ Model ${modelName} returned empty response`);
          throw new Error("Empty response from AI");
        }
        
        aiResponse = responseText;
        console.log(`✅ Got valid response: ${aiResponse.substring(0, 100)}...`);

        console.log(`✅ Success with model: ${modelName}`);
        break; // Success, exit loop
      } catch (error) {
        console.error(`❌ Failed with model ${modelName}:`, error.message);
        lastError = error;
        continue; // Try next model
      }
    }

    // Check if we got a response
    if (aiResponse) {
      return res.status(200).json({
        success: true,
        data: {
          message: aiResponse,
          timestamp: new Date().toISOString(),
          conversationId,
        },
      });
    }

    // All models failed
    console.error("All models failed. Last error:", lastError);

    // Handle specific errors
    let errorMessage = ERROR_MESSAGES.default;

    if (
      lastError?.message?.includes("API key") ||
      lastError?.message?.includes("403")
    ) {
      errorMessage = ERROR_MESSAGES.apiKey;
      errorMessage = ERROR_MESSAGES.apiKey;
    } else if (
      lastError?.message?.includes("quota") ||
      lastError?.message?.includes("429")
    ) {
      errorMessage = ERROR_MESSAGES.quota;
      errorMessage = ERROR_MESSAGES.quota;
    } else if (
      lastError?.message?.includes("404") ||
      lastError?.message?.includes("not found")
    ) {
      errorMessage = ERROR_MESSAGES.modelNotFound;
      errorMessage = ERROR_MESSAGES.modelNotFound;
    }

    return res.status(500).json({
      success: false,
      error: errorMessage,
      details:
        process.env.NODE_ENV === "development" ? lastError?.message : undefined,
    });
  } catch (error) {
    console.error("Chat with AI error:", error);
    return res.status(500).json({
      success: false,
      error: ERROR_MESSAGES.serverError,
      error: ERROR_MESSAGES.serverError,
    });
  }
};

/**
 * Get available models (for debugging)
 */
export const getAvailableModels = async (req, res) => {
  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1/models?key=${API_KEY}`
    );

    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }

    const data = await response.json();
    const models = data.models?.map((m) => ({
      name: m.name,
      displayName: m.displayName,
      supportedGenerationMethods: m.supportedGenerationMethods,
    }));

    return res.status(200).json({
      success: true,
      data: models,
    });
  } catch (error) {
    console.error("Get available models error:", error);
    return res.status(500).json({
      success: false,
      error: error.message,
    });
  }
};

/**
 * Chat history is not stored on the server, so both endpoints return an empty list.
 * They stay so the current front-end keeps working.
 */
export const getMyConversations = async (req, res) => {
  return res.status(200).json({ success: true, data: [] });
};

export const getConversationHistory = async (req, res) => {
  return res.status(200).json({ success: true, data: [] });
};

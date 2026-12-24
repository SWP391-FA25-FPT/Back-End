import Recipe from "../models/Recipe.js";

// Food groups a user may name as one allergen.
const ALLERGEN_GROUPS = {
  "hải sản": ["hải sản", "tôm", "tép", "cua", "ghẹ", "mực", "bạch tuộc", "nghêu", "ngao", "sò", "ốc", "hàu", "cá"],
  "đậu phộng": ["đậu phộng", "lạc"],
  "lạc": ["đậu phộng", "lạc"],
  "sữa": ["sữa", "phô mai", "bơ sữa", "kem tươi", "yaourt"],
};

/** Every ingredient named after "dị ứng" / "không ăn được" in one message. */
export function extractAllergens(message = "") {
  const found = new Set();
  const content = message.normalize("NFC").toLowerCase();
  const trigger = /(?:dị ứng|không ăn được|allergic to|allergy to)\s+(?:với\s+)?([^.!?;\n]+)/g;
  for (const [, rest] of content.matchAll(trigger)) {
    const list = rest.split(/(?<!\p{L})(?:gợi|cho|hãy|muốn|tìm|nên|thì|nhưng|món|bạn)(?!\p{L})/u)[0];
    for (const piece of list.split(/,|\/|(?<!\p{L})(?:và|hoặc|với)(?!\p{L})/u)) {
      const name = piece.replace(/[^\p{L}\s]/gu, "").replace(/(?<!\p{L})(?:nhé|nha|ạ|đó|lắm|nữa)(?!\p{L})/gu, "").trim().replace(/\s+/g, " ");
      if (!name || name.split(" ").length > 3) continue;
      (ALLERGEN_GROUPS[name] || [name]).forEach((item) => found.add(item));
    }
  }
  return [...found];
}

/**
 * Extract user preferences from conversation history
 * Analyzes messages to identify dietary patterns, restrictions, and goals
 */
export function extractUserPreferences(conversationHistory = []) {
  const preferences = {
    tags: new Set(),
    includeIngredients: new Set(),
    excludeIngredients: new Set(),
    maxCalories: null,
    minProtein: null,
    dietaryRestrictions: new Set(),
  };

  // Keywords mapping for Vietnamese and English
  const tagKeywords = {
    healthy: ["healthy", "lành mạnh", "bổ dưỡng", "dinh dưỡng"],
    "Giảm cân": ["giảm cân", "weight loss", "lose weight", "ăn kiêng", "diet", "low calorie", "ít calo"],
    "Tăng cơ": ["tăng cơ", "muscle gain", "muscle", "cơ bắp", "protein cao", "high protein"],
    Chay: ["chay", "vegetarian", "không thịt", "no meat", "vegan", "thuần chay"],
    Keto: ["keto", "low carb", "ít carb", "ketogenic"],
    "Ăn sạch": ["ăn sạch", "clean eating", "organic", "hữu cơ"],
    "Tăng cường miễn dịch": ["miễn dịch", "immunity", "immune", "sức khỏe"],
  };

  const ingredientKeywords = {
    include: ["có", "với", "thêm", "include", "with", "add"],
    exclude: ["không", "không có", "bỏ", "without", "no", "exclude", "dị ứng", "allergy", "allergic"],
  };

  // Analyze each message
  conversationHistory.forEach((msg) => {
    const content = (msg.content || "").toLowerCase();

    // Extract tags from keywords
    Object.entries(tagKeywords).forEach(([tag, keywords]) => {
      if (keywords.some((keyword) => content.includes(keyword))) {
        preferences.tags.add(tag);
      }
    });

    // Extract calorie goals
    const calorieMatch = content.match(/(?:dưới|under|below|<|max|tối đa)\s*(\d+)\s*(?:calories|calo|kcal)/i);
    if (calorieMatch) {
      const calories = parseInt(calorieMatch[1]);
      if (!preferences.maxCalories || calories < preferences.maxCalories) {
        preferences.maxCalories = calories;
      }
    }

    // Extract protein goals
    const proteinMatch = content.match(/(?:trên|over|above|>|min|tối thiểu)\s*(\d+)\s*(?:g|gram)?\s*protein/i);
    if (proteinMatch) {
      const protein = parseInt(proteinMatch[1]);
      if (!preferences.minProtein || protein > preferences.minProtein) {
        preferences.minProtein = protein;
      }
    }

    // Extract ingredient preferences (simple pattern matching)
    // Look for phrases like "có gà", "không có sữa", "with chicken", "without milk"
    // Vietnamese stopwords to filter out
    const stopwords = [
      'thể', 'một', 'bất', 'món', 'nhiều', 'những', 'chia', 'muốn', 'hỏi',
      'hãy', 'thích', 'với', 'được', 'cần', 'phải', 'nên', 'đang', 'sẽ',
      'này', 'đó', 'các', 'của', 'cho', 'từ', 'trong', 'ngoài', 'trên',
      'dưới', 'về', 'đến', 'và', 'hoặc', 'nhưng', 'mà', 'nếu', 'vì'
    ];

    const ingredientPatterns = [
      /(?:có|with|add|thêm)\s+([a-zàáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]{3,})/gi,
      /(?:không có|không|without|no|exclude|bỏ)\s+([a-zàáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]{3,})/gi,
    ];

    let match;
    // Include ingredients
    while ((match = ingredientPatterns[0].exec(content)) !== null) {
      const ingredient = match[1].trim().toLowerCase();
      if (ingredient.length >= 3 && ingredient.length < 20 && !stopwords.includes(ingredient)) {
        preferences.includeIngredients.add(ingredient);
      }
    }

    // Exclude ingredients
    while ((match = ingredientPatterns[1].exec(content)) !== null) {
      const ingredient = match[1].trim().toLowerCase();
      if (ingredient.length >= 3 && ingredient.length < 20 && !stopwords.includes(ingredient)) {
        preferences.excludeIngredients.add(ingredient);
      }
    }

    // Dietary restrictions / allergies
    extractAllergens(content).forEach((item) => {
      preferences.dietaryRestrictions.add(item);
      preferences.excludeIngredients.add(item);
    });
  });

  // Convert Sets to Arrays for easier use
  return {
    tags: Array.from(preferences.tags),
    includeIngredients: Array.from(preferences.includeIngredients),
    excludeIngredients: Array.from(preferences.excludeIngredients),
    maxCalories: preferences.maxCalories,
    minProtein: preferences.minProtein,
    dietaryRestrictions: Array.from(preferences.dietaryRestrictions),
  };
}

/**
 * Check if user message is requesting recipe suggestions
 */
export function detectRecipeRequest(message = "") {
  const content = message.toLowerCase();
  
  const recipeKeywords = [
    // Direct recipe requests
    "công thức", "recipe", "món", "bữa", "nấu", "ăn gì", "làm gì",
    "gợi ý món", "suggest", "recommend", "đề xuất",
    
    // Food-related queries
    "muốn ăn", "want to eat", "làm món", "nấu món",
    "món healthy", "món giảm cân", "món chay",
    
    // Meal planning
    "thực đơn", "meal plan", "menu", "bữa ăn",
    
    // Specific searches
    "có món nào", "any dish", "any recipe", "món nào",
    "tìm món", "search", "find recipe",
  ];

  return recipeKeywords.some((keyword) => content.includes(keyword));
}

/**
 * Extract search criteria from current message
 */
export function extractSearchCriteria(message = "", historicalPreferences = {}) {
  const content = message.toLowerCase();
  const criteria = {
    tags: new Set(historicalPreferences.tags || []),
    includeIngredients: [],
    excludeIngredients: historicalPreferences.excludeIngredients || [],
    maxCalories: historicalPreferences.maxCalories || null,
    minProtein: historicalPreferences.minProtein || null,
    sortBy: "trustScore", // Default to trusted recipes
    limit: 5, // Limit to 5 to avoid long messages
  };

  // Tag keywords
  const tagKeywords = {
    healthy: ["healthy", "lành mạnh", "bổ dưỡng"],
    "Giảm cân": ["giảm cân", "weight loss", "lose weight", "ăn kiêng", "diet"],
    "Tăng cơ": ["tăng cơ", "muscle", "cơ bắp", "protein"],
    Chay: ["chay", "vegetarian", "vegan", "không thịt"],
    Keto: ["keto", "low carb", "ít carb"],
    "Ăn sạch": ["ăn sạch", "clean eating", "organic"],
  };

  Object.entries(tagKeywords).forEach(([tag, keywords]) => {
    if (keywords.some((keyword) => content.includes(keyword))) {
      criteria.tags.add(tag);
    }
  });

  // Calorie extraction from current message
  const calorieMatch = content.match(/(?:dưới|under|below|<|max)\s*(\d+)\s*(?:calories|calo|kcal)/i);
  if (calorieMatch) {
    criteria.maxCalories = parseInt(calorieMatch[1]);
  }

  // Convert tags Set to Array
  criteria.tags = Array.from(criteria.tags);

  // If no specific tags, make it more general
  if (criteria.tags.length === 0) {
    criteria.tags = null;
  }

  return criteria;
}

/**
 * Search recipes from MongoDB based on AI criteria
 */
export async function searchRecipesForAI(criteria = {}) {
  try {
    const {
      tags = null,
      includeIngredients = [],
      excludeIngredients = [],
      maxCalories = null,
      minProtein = null,
      sortBy = "trustScore",
      limit = 5,
    } = criteria;

    // Build MongoDB query
    const query = { status: "published" };

    // Filter by tags (if specified)
    if (tags && tags.length > 0) {
      query.tags = { $in: tags };
    }

    // Filter by ingredients - include
    if (includeIngredients && includeIngredients.length > 0) {
      query["ingredients.name"] = {
        $regex: new RegExp(includeIngredients.join("|"), "i"),
      };
    }

    // Filter by ingredients - exclude
    if (excludeIngredients && excludeIngredients.length > 0) {
      // Whole words only, so "ốc" does not match "gốc".
      const avoid = new RegExp(`(?<!\\p{L})(?:${excludeIngredients.join("|")})(?!\\p{L})`, "iu");
      query["ingredients.name"] = { ...(query["ingredients.name"] || {}), $not: avoid };
      query.name = { $not: avoid };
    }

    // Filter by nutrition - max calories
    if (maxCalories) {
      query["nutrition.calories"] = { $lte: maxCalories };
    }

    // Filter by nutrition - min protein
    if (minProtein) {
      query["nutrition.protein"] = { $gte: minProtein };
    }

    // Sort options
    const sortOptions = {
      trustScore: { trustScore: -1, views: -1 },
      views: { views: -1 },
      newest: { createdAt: -1 },
    };
    const sort = sortOptions[sortBy] || sortOptions.trustScore;

    // Execute query
    const recipes = await Recipe.find(query)
      .sort(sort)
      .limit(limit)
      .select("name description tags totalTime servings nutrition trustScore ingredients.name")
      .lean();

    return recipes;
  } catch (error) {
    console.error("Search recipes for AI error:", error);
    return [];
  }
}

/**
 * Format recipe summary for AI to present to user
 */
export function formatRecipeSummary(recipe) {
  if (!recipe) return "";

  const {
    name,
    description,
    tags = [],
    totalTime,
    servings,
    nutrition = {},
    trustScore,
    ingredients = [],
  } = recipe;

  const calories = nutrition.calories || "N/A";
  const protein = nutrition.protein || "N/A";
  const tagsStr = tags.slice(0, 3).join(", ");
  const time = totalTime || "N/A";

  // Create a concise summary
  let summary = `**${name}**\n`;
  if (ingredients.length) {
    summary += `   - Nguyên liệu: ${ingredients.map((i) => i.name).join(", ")}\n`;
  }
  summary += `   - ⏱️ ${time} | 🔥 ${calories} calo | 💪 ${protein}g protein | 👥 ${servings} phần\n`;
  if (tagsStr) {
    summary += `   - 🏷️ ${tagsStr}\n`;
  }
  if (trustScore >= 70) {
    summary += `   - ✅ Công thức đã được xác minh (Trust Score: ${trustScore})\n`;
  }
  if (description) {
    const shortDesc = description.length > 100 
      ? description.substring(0, 97) + "..." 
      : description;
    summary += `   - 📝 ${shortDesc}\n`;
  }

  return summary;
}

/**
 * Format multiple recipes into a formatted list for AI context
 */
export function formatRecipeListForAI(recipes = []) {
  if (!recipes || recipes.length === 0) {
    return null;
  }

  // Limit to top 5 recipes to avoid message being too long
  const topRecipes = recipes.slice(0, 15);

  let formatted = "\n\n=== CÔNG THỨC KHẢ DỤNG TRONG DATABASE ===\n";
  formatted += "Dưới đây là các công thức nấu ăn phù hợp từ database. Hãy giới thiệu những món này cho người dùng một cách thân thiện và hữu ích:\n\n";

  topRecipes.forEach((recipe, index) => {
    formatted += `${index + 1}. ${formatRecipeSummary(recipe)}\n`;
  });

  formatted += "\n=== HƯỚNG DẪN ===\n";
  formatted += "- Chỉ chọn những món thật sự phù hợp với yêu cầu (tối đa 5); nếu không món nào phù hợp thì nói thẳng\n";
  formatted += "- Giải thích tại sao món đó phù hợp (calories, tags, thời gian...)\n";
  formatted += "- Nói với người dùng họ có thể tìm món theo đúng tên để xem chi tiết\n";
  formatted += "- Sử dụng emoji và trình bày thân thiện, dễ đọc\n";
  formatted += "===========================================\n\n";

  return formatted;
}

/**
 * Build enriched context summary for AI
 */
export function buildContextSummary(preferences = {}) {
  if (!preferences || Object.keys(preferences).length === 0) {
    return "";
  }

  let summary = "\n\n=== THÔNG TIN NGỮ CẢNH VỀ NGƯỜI DÙNG ===\n";

  if (preferences.tags && preferences.tags.length > 0) {
    summary += `- Sở thích dinh dưỡng: ${preferences.tags.join(", ")}\n`;
  }

  if (preferences.maxCalories) {
    summary += `- Mục tiêu calories: Tối đa ${preferences.maxCalories} calo/bữa\n`;
  }

  if (preferences.minProtein) {
    summary += `- Mục tiêu protein: Tối thiểu ${preferences.minProtein}g/bữa\n`;
  }

  if (preferences.dietaryRestrictions && preferences.dietaryRestrictions.length > 0) {
    summary += `- Hạn chế/Dị ứng: ${preferences.dietaryRestrictions.join(", ")}\n`;
  }

  if (preferences.excludeIngredients && preferences.excludeIngredients.length > 0) {
    summary += `- Không thích/Tránh: ${preferences.excludeIngredients.join(", ")}\n`;
  }

  if (preferences.includeIngredients && preferences.includeIngredients.length > 0) {
    summary += `- Thích sử dụng: ${preferences.includeIngredients.join(", ")}\n`;
  }

  summary += "\nHãy sử dụng thông tin này để đưa ra gợi ý phù hợp và cá nhân hóa!\n";
  summary += "=========================================\n\n";

  return summary;
}


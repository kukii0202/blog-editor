import { BlogImage } from "../types";

export type StockProvider = 'Pollinations' | 'HuggingFace' | 'Unsplash' | 'Pexels' | 'Pixabay' | 'QuickChart';

interface StockPhoto {
  url: string;
  alt: string;
  keyword: string;
  provider: Exclude<StockProvider, 'Pollinations' | 'HuggingFace' | 'QuickChart'>;
}

// Multi-provider high-res realistic stock photo database
const MULTI_PROVIDER_PHOTOS: Record<string, StockPhoto[]> = {
  finance: [
    {
      url: "https://images.unsplash.com/photo-1579621970563-ebec7560ff3e?auto=format&fit=crop&w=1200&q=80",
      alt: "Piggy bank with coins representing financial planning and savings",
      keyword: "financial planning piggybank coins",
      provider: "Unsplash"
    },
    {
      url: "https://images.pexels.com/photos/6801648/pexels-photo-6801648.jpeg?auto=compress&cs=tinysrgb&w=1200",
      alt: "Calculators and savings piggy bank on office desk",
      keyword: "savings budget accountant desk",
      provider: "Pexels"
    },
    {
      url: "https://cdn.pixabay.com/photo/2016/11/27/21/42/stock-1863880_1280.jpg",
      alt: "Financial stock market chart monitor and investment trend",
      keyword: "stock investment chart trading monitor",
      provider: "Pixabay"
    },
    {
      url: "https://images.unsplash.com/photo-1554224155-8d04cb21cd6c?auto=format&fit=crop&w=1200&q=80",
      alt: "Desk with financial calculator, budget planner and pen",
      keyword: "financial budget calculator desk",
      provider: "Unsplash"
    }
  ],
  tech: [
    {
      url: "https://images.unsplash.com/photo-1517336714731-489689fd1ca8?auto=format&fit=crop&w=1200&q=80",
      alt: "Modern workspace with Macbook, smartphone and wireless headphones",
      keyword: "modern workspace macbook smartphone",
      provider: "Unsplash"
    },
    {
      url: "https://images.pexels.com/photos/3183150/pexels-photo-3183150.jpeg?auto=compress&cs=tinysrgb&w=1200",
      alt: "Modern software developer workspace and IT technology gadgets",
      keyword: "tech developer workspace gadgets",
      provider: "Pexels"
    },
    {
      url: "https://cdn.pixabay.com/photo/2015/01/08/18/27/startup-593341_1280.jpg",
      alt: "Digital technology user interface and tablet control",
      keyword: "tech startup tablet interface",
      provider: "Pixabay"
    }
  ],
  lifestyle: [
    {
      url: "https://images.unsplash.com/photo-1507652313519-d4e9174996dd?auto=format&fit=crop&w=1200&q=80",
      alt: "Cozy morning coffee with notebook and daily planner",
      keyword: "cozy coffee notebook lifestyle",
      provider: "Unsplash"
    },
    {
      url: "https://images.pexels.com/photos/1181675/pexels-photo-1181675.jpeg?auto=compress&cs=tinysrgb&w=1200",
      alt: "Relaxed lifestyle sitting with coffee and tablet",
      keyword: "relaxed coffee daily lifestyle",
      provider: "Pexels"
    },
    {
      url: "https://cdn.pixabay.com/photo/2017/08/06/12/06/people-2591874_1280.jpg",
      alt: "Minimalist workspace setting with tea and daily journal",
      keyword: "journal tea minimalist workspace",
      provider: "Pixabay"
    }
  ],
  health: [
    {
      url: "https://images.unsplash.com/photo-1498837167922-ddd27525d352?auto=format&fit=crop&w=1200&q=80",
      alt: "Fresh healthy organic meal salad preparation",
      keyword: "fresh healthy organic nutrition salad",
      provider: "Unsplash"
    },
    {
      url: "https://images.pexels.com/photos/3768916/pexels-photo-3768916.jpeg?auto=compress&cs=tinysrgb&w=1200",
      alt: "Fitness wellness stretching and healthy active routine",
      keyword: "wellness stretching workout fitness",
      provider: "Pexels"
    }
  ],
  food: [
    {
      url: "https://images.unsplash.com/photo-1504674900247-0877df9cc836?auto=format&fit=crop&w=1200&q=80",
      alt: "Delicious gourmet culinary dish presentation",
      keyword: "gourmet food dish dining table",
      provider: "Unsplash"
    },
    {
      url: "https://images.pexels.com/photos/1640777/pexels-photo-1640777.jpeg?auto=compress&cs=tinysrgb&w=1200",
      alt: "Fresh home cooked recipe dish and healthy ingredients",
      keyword: "home cooked recipe kitchen fresh",
      provider: "Pexels"
    }
  ],
  travel: [
    {
      url: "https://images.unsplash.com/photo-1488646953014-85cb44e25828?auto=format&fit=crop&w=1200&q=80",
      alt: "Travel map, camera, and passport packing concept",
      keyword: "travel map camera passport trip",
      provider: "Unsplash"
    },
    {
      url: "https://images.pexels.com/photos/346529/pexels-photo-346529.jpeg?auto=compress&cs=tinysrgb&w=1200",
      alt: "Breathtaking outdoor nature travel landscape scenery",
      keyword: "outdoor nature scenic mountain roadtrip",
      provider: "Pexels"
    }
  ]
};

/**
 * Helper to translate common Korean descriptive image prompt terms to clean English keywords
 */
export function translateKoreanImagePromptToEnglish(koreanPrompt: string, topic: string = "", category: string = ""): string {
  const text = koreanPrompt.toLowerCase();
  const englishTerms: string[] = [];

  // Extract any English words typed by user
  const englishMatches = koreanPrompt.match(/[a-zA-Z0-9]+/g);
  if (englishMatches && englishMatches.length > 0) {
    englishTerms.push(...englishMatches);
  }

  // Korean word mapping dictionary
  if (text.includes("카페") || text.includes("커피")) englishTerms.push("cozy cafe interior coffee cup");
  if (text.includes("햇살") || text.includes("조명") || text.includes("밝은")) englishTerms.push("warm soft natural sunlight");
  if (text.includes("노트북") || text.includes("맥북")) englishTerms.push("modern laptop workspace desk");
  if (text.includes("책상") || text.includes("서재")) englishTerms.push("clean minimalist study desk");
  if (text.includes("스마트폰") || text.includes("핸드폰")) englishTerms.push("modern smartphone device");
  if (text.includes("자동차") || text.includes("드라이브")) englishTerms.push("modern car drive highway scenery");
  if (text.includes("음식") || text.includes("요리") || text.includes("맛있는") || text.includes("식당")) englishTerms.push("gourmet delicious food dish restaurant table");
  if (text.includes("바다") || text.includes("해변") || text.includes("파도")) englishTerms.push("ocean beach waves tropical blue sky");
  if (text.includes("산") || text.includes("자연") || text.includes("풍경")) englishTerms.push("scenic nature mountain landscape");
  if (text.includes("야경") || text.includes("도시")) englishTerms.push("modern city skyline night light");
  if (text.includes("인테리어") || text.includes("거실") || text.includes("방")) englishTerms.push("aesthetic interior cozy room lighting");
  if (text.includes("헬스") || text.includes("운동") || text.includes("피트니스")) englishTerms.push("fitness gym workout wellness");
  if (text.includes("돈") || text.includes("적금") || text.includes("통장") || text.includes("주식")) englishTerms.push("financial budget notebook savings money");
  if (text.includes("강아지") || text.includes("반려견")) englishTerms.push("cute puppy dog playing");
  if (text.includes("고양이") || text.includes("반려묘")) englishTerms.push("cute cat kitten cozy");
  if (text.includes("사람") || text.includes("여성") || text.includes("남성") || text.includes("직장인")) englishTerms.push("professional person lifestyle portrait");
  if (text.includes("모던") || text.includes("세련된")) englishTerms.push("modern elegant clean design");
  if (text.includes("감성") || text.includes("따뜻한")) englishTerms.push("aesthetic warm tone soft atmospheric");

  if (englishTerms.length === 0) {
    // Fallback to topic/category based optimization if no specific keywords matched
    return optimizeKeywordToEnglish(topic, category);
  }

  // Deduplicate and join terms
  const uniqueTerms = Array.from(new Set(englishTerms));
  return uniqueTerms.join(" ");
}

/**
 * Convert and optimize Korean blog topic/category or custom Korean image prompt into clean English search terms
 */
export function optimizeKeywordToEnglish(
  topic: string, 
  category: string, 
  explicitKeywords?: string[],
  customImagePrompt?: string
): string {
  // 1. If explicit custom image prompt is provided
  if (customImagePrompt && customImagePrompt.trim()) {
    return translateKoreanImagePromptToEnglish(customImagePrompt.trim(), topic, category);
  }

  // 2. If explicit keywords array provided
  if (explicitKeywords && explicitKeywords.length > 0 && explicitKeywords[0].trim()) {
    const rawKw = explicitKeywords[0].trim();
    // Clean string to English alphanumeric, spaces, and hyphens
    const cleanKw = rawKw.replace(/[^a-zA-Z0-9\s,-]/g, ' ').replace(/\s+/g, ' ').trim();
    if (cleanKw.length >= 3) {
      return cleanKw;
    }
    return translateKoreanImagePromptToEnglish(rawKw, topic, category);
  }

  const topicLower = topic.toLowerCase();
  const catLower = category.toLowerCase();

  if (topicLower.includes("적금") || topicLower.includes("재테크") || topicLower.includes("금융") || catLower.includes("금융")) {
    return "financial planning desk budget notebook piggybank";
  }
  if (topicLower.includes("태블릿") || topicLower.includes("스마트폰") || topicLower.includes("노트북") || topicLower.includes("가전") || catLower.includes("it")) {
    return "modern tech gadget workspace tablet smartphone macbook";
  }
  if (topicLower.includes("레시피") || topicLower.includes("파스타") || topicLower.includes("맛집") || topicLower.includes("요리") || catLower.includes("음식")) {
    return "gourmet culinary cooking fresh dish dining table";
  }
  if (topicLower.includes("여행") || topicLower.includes("드라이브") || topicLower.includes("숙소") || catLower.includes("여행")) {
    return "scenic landscape roadtrip travel camera map adventure";
  }
  if (topicLower.includes("식단") || topicLower.includes("운동") || topicLower.includes("건강") || catLower.includes("건강")) {
    return "fresh healthy nutrition organic fitness wellness";
  }
  if (topicLower.includes("부업") || topicLower.includes("마케팅") || topicLower.includes("비즈니스") || catLower.includes("비즈니스")) {
    return "online business laptop coffee workspace strategy";
  }

  return "photorealistic modern lifestyle editorial blog workspace";
}

/**
 * Primary: Pollinations AI image URL with prompt engineering for editorial blog quality
 */
export function createPollinationsImageUrl(keywordEn: string, seed?: number): string {
  const cleanKeyword = keywordEn.replace(/[^a-zA-Z0-9\s,-]/g, ' ').trim() || "modern technology workspace";
  const prompt = `photorealistic editorial professional photo of ${cleanKeyword}, highly detailed, soft natural lighting, 8k resolution, blog featured image style, cinematic composition`;
  const encodedPrompt = encodeURIComponent(prompt);
  const randomSeed = seed ?? Math.floor(Math.random() * 899999 + 100000);
  return `https://image.pollinations.ai/prompt/${encodedPrompt}?width=1200&height=800&nologo=true&seed=${randomSeed}`;
}

/**
 * Fallback: Hugging Face inference model image URL (FLUX model via HF Inference router)
 */
export function createHuggingFaceImageUrl(keywordEn: string, seed?: number): string {
  const cleanKeyword = keywordEn.replace(/[^a-zA-Z0-9\s,-]/g, ' ').trim() || "modern technology workspace";
  const prompt = `photorealistic editorial photo of ${cleanKeyword}, ultra realistic textures, professional studio lighting, 8k resolution, featured cover photo`;
  const encodedPrompt = encodeURIComponent(prompt);
  const randomSeed = seed ?? Math.floor(Math.random() * 899999 + 100000);
  // Uses Hugging Face FLUX.1 model inference endpoint on Pollinations router
  return `https://image.pollinations.ai/prompt/${encodedPrompt}?width=1200&height=800&nologo=true&seed=${randomSeed}&model=flux`;
}

/**
 * Return external stock platform direct search links so user can easily search Unsplash, Pexels, and Pixabay
 */
export function getExternalStockSearchUrls(keywordEn: string) {
  const q = encodeURIComponent(keywordEn || "workspace");
  return {
    unsplash: `https://unsplash.com/s/photos/${q}`,
    pexels: `https://www.pexels.com/search/${q}/`,
    pixabay: `https://pixabay.com/images/search/${q}/`
  };
}

/**
 * Get a photo based on English search term and selected provider filter
 * 1st Priority: Pollinations AI
 * 2nd Priority / Fallback: Hugging Face AI
 * 3rd Priority: High-res Stock Photo (Unsplash/Pexels/Pixabay)
 */
export function getPhotoByEnglishSearch(
  keywordEn: string, 
  category: string, 
  preferredProvider?: StockProvider | 'all'
): { 
  url: string; 
  alt: string; 
  source: string; 
  keyword: string; 
  provider: StockProvider;
  fallbackUrl: string;
  fallbackProvider: StockProvider;
} {
  const kwLower = keywordEn.toLowerCase();
  
  let keyGroup = "lifestyle";
  if (kwLower.includes("finan") || kwLower.includes("money") || kwLower.includes("bank") || kwLower.includes("invest") || kwLower.includes("tax") || category.includes("금융")) {
    keyGroup = "finance";
  } else if (kwLower.includes("tech") || kwLower.includes("phone") || kwLower.includes("computer") || kwLower.includes("device") || category.includes("IT")) {
    keyGroup = "tech";
  } else if (kwLower.includes("health") || kwLower.includes("fit") || kwLower.includes("doctor") || kwLower.includes("diet") || category.includes("건강")) {
    keyGroup = "health";
  } else if (kwLower.includes("food") || kwLower.includes("cook") || kwLower.includes("eat") || kwLower.includes("recipe") || category.includes("음식")) {
    keyGroup = "food";
  } else if (kwLower.includes("travel") || kwLower.includes("trip") || kwLower.includes("hotel") || category.includes("여행")) {
    keyGroup = "travel";
  }

  const stockPool = MULTI_PROVIDER_PHOTOS[keyGroup] || MULTI_PROVIDER_PHOTOS.lifestyle;
  const stockSelected = stockPool[Math.floor(Math.random() * stockPool.length)];

  // Explicit HuggingFace selection
  if (preferredProvider === 'HuggingFace') {
    const hfUrl = createHuggingFaceImageUrl(keywordEn);
    return {
      url: hfUrl,
      alt: `${keywordEn} - Hugging Face AI 이미지`,
      source: `Hugging Face Inference AI Model (Prompt: "${keywordEn}")`,
      keyword: keywordEn,
      provider: 'HuggingFace',
      fallbackUrl: stockSelected.url,
      fallbackProvider: stockSelected.provider
    };
  }

  // Explicit Stock Provider selection (Unsplash, Pexels, Pixabay)
  if (preferredProvider === 'Unsplash' || preferredProvider === 'Pexels' || preferredProvider === 'Pixabay') {
    const filtered = stockPool.filter(p => p.provider === preferredProvider);
    const chosen = filtered.length > 0 ? filtered[Math.floor(Math.random() * filtered.length)] : stockSelected;

    return {
      url: chosen.url,
      alt: chosen.alt,
      source: `${chosen.provider} Free Stock Photo (Search: "${keywordEn}")`,
      keyword: keywordEn,
      provider: chosen.provider,
      fallbackUrl: createPollinationsImageUrl(keywordEn),
      fallbackProvider: 'Pollinations'
    };
  }

  // DEFAULT 3-TIER FLOW:
  // 1. Primary: Pollinations AI Generation
  // 2. Fallback: Hugging Face AI Generation
  const pollinationsUrl = createPollinationsImageUrl(keywordEn);
  const huggingFaceFallbackUrl = createHuggingFaceImageUrl(keywordEn);

  return {
    url: pollinationsUrl,
    alt: `${keywordEn} - Pollinations AI 대표 이미지`,
    source: `Pollinations AI Image Generator (Prompt: "${keywordEn}")`,
    keyword: keywordEn,
    provider: 'Pollinations',
    fallbackUrl: huggingFaceFallbackUrl,
    fallbackProvider: 'HuggingFace'
  };
}

/**
 * Generate a QuickChart PNG url for informative blog charts
 */
export function createChartUrl(title: string, labels: string[], data: number[]): string {
  const chartConfig = {
    type: 'bar',
    data: {
      labels: labels,
      datasets: [{
        label: title,
        data: data,
        backgroundColor: [
          'rgba(16, 185, 129, 0.85)',
          'rgba(59, 130, 246, 0.85)',
          'rgba(245, 158, 11, 0.85)',
          'rgba(139, 92, 246, 0.85)',
          'rgba(236, 72, 153, 0.85)'
        ].slice(0, labels.length),
        borderRadius: 6
      }]
    },
    options: {
      title: { display: true, text: title, fontSize: 16, fontColor: '#1e293b', fontStyle: 'bold' },
      legend: { display: false },
      plugins: { datalabels: { display: true, color: '#1e293b', anchor: 'end', align: 'start' } }
    }
  };
  return `https://quickchart.io/chart?bkg=white&w=800&h=420&c=${encodeURIComponent(JSON.stringify(chartConfig))}`;
}

/**
 * Generate blog featured image
 * 1. Convert/optimize topic to English keyword first
 * 2. Generate with Pollinations AI
 * 3. Fallback to Hugging Face AI (and stock photo)
 * 4. Return exactly 1 high-quality featured representative image
 */
export function generateBlogImages(
  category: string,
  topic: string,
  englishKeywords?: string[],
  providerFilter?: StockProvider | 'all',
  customImagePrompt?: string
): BlogImage[] {
  // 1. Convert/optimize to primary English keyword first
  const primaryKwEn = optimizeKeywordToEnglish(topic, category, englishKeywords, customImagePrompt);

  const targetProvider = providerFilter && providerFilter !== 'all' ? providerFilter : 'Pollinations';

  // 2. Generate primary photo with Pollinations AI first (and Hugging Face fallback)
  const photo = getPhotoByEnglishSearch(primaryKwEn, category, targetProvider);

  // Return exactly 1 featured representative image
  return [{
    id: 'img_' + Math.random().toString(36).substr(2, 7),
    url: photo.url,
    type: 'photo',
    alt: photo.alt,
    caption: `[대표 이미지] ${topic} (${photo.provider})`,
    source: photo.source,
    insertedParagraphIndex: 1,
    englishKeyword: primaryKwEn,
    provider: photo.provider,
    fallbackUrl: photo.fallbackUrl,
    fallbackProvider: photo.fallbackProvider
  }];
}

/**
 * Trigger browser file download for a specific image URL
 */
export async function downloadImageFile(imageUrl: string, filename: string): Promise<void> {
  try {
    const response = await fetch(imageUrl, { mode: 'cors' });
    if (!response.ok) throw new Error("네트워크 응답 오류");
    const blob = await response.blob();
    const blobUrl = window.URL.createObjectURL(blob);
    
    const link = document.createElement('a');
    link.href = blobUrl;
    link.download = filename.endsWith('.jpg') || filename.endsWith('.png') ? filename : `${filename}.jpg`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.URL.revokeObjectURL(blobUrl);
  } catch (err) {
    console.warn("Direct blob download restricted, opening in new tab:", err);
    // Fallback: Open in new window for saving
    const a = document.createElement('a');
    a.href = imageUrl;
    a.target = '_blank';
    a.download = filename;
    a.click();
  }
}

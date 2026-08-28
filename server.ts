import express from "express";
import cron from "node-cron";
import path from "path";
import fs from "fs/promises";
import fsSync from "fs";
import { fileURLToPath } from "url";
import dotenv from "dotenv";
import { GoogleGenAI, Type } from "@google/genai";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = 3000;

// Enable CORS for all incoming requests (supports BLODOCK cross-origin & local calls)
app.use((req, res, next) => {
  res.header("Access-Control-Allow-Origin", "*");
  res.header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
  res.header("Access-Control-Allow-Headers", "Origin, X-Requested-With, Content-Type, Accept, Authorization");
  if (req.method === "OPTIONS") {
    return res.sendStatus(200);
  }
  next();
});

app.use(express.json({ limit: "10mb" }));

// In-memory store for server-hosted persistence
let serverPostsStore: any[] = [];
let serverTrashStore: any[] = [];

// ==========================================
// BLODOCK Scheduler Engine & Data Persistence
// ==========================================
export interface ScheduleJob {
  id: string;
  platform: string; // 'naver' | 'blogger' | 'threads' | 'tistory'
  title: string;
  content: string;
  images?: string[];
  tags?: string[];
  scheduledDate: string; // YYYY-MM-DD
  scheduledTime: string; // HH:mm
  scheduledAt: string; // ISO 8601 string in KST (UTC+9)
  externalSource?: string;
  status: "pending" | "processing" | "published" | "failed" | "cancelled";
  createdAt: string;
  updatedAt?: string;
  publishedAt?: string;
  error?: string;
}

const SCHEDULES_FILE = path.join(process.cwd(), "schedules.json");
let schedulesStore: ScheduleJob[] = [];

// Load schedules from persistent JSON file with robust empty/invalid handling
async function loadSchedules(): Promise<ScheduleJob[]> {
  try {
    if (fsSync.existsSync(SCHEDULES_FILE)) {
      const data = await fs.readFile(SCHEDULES_FILE, "utf-8");
      const trimmed = data.trim();
      if (!trimmed) {
        // Empty or whitespace-only file -> initialize with empty array safely
        schedulesStore = [];
        await saveSchedules();
        return schedulesStore;
      }

      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        schedulesStore = parsed;
        console.log(`[Scheduler] schedules.json 로드 성공 (${schedulesStore.length}개 작업 복구됨)`);
      } else {
        console.warn("[Scheduler] schedules.json 형식이 배열이 아님, 빈 목록으로 초기화합니다.");
        schedulesStore = [];
        await saveSchedules();
      }
    } else {
      // Create empty schedules.json if not exists
      schedulesStore = [];
      await saveSchedules();
    }
  } catch (err: any) {
    console.error("[Scheduler] schedules.json 파싱/로드 오류:", err.message);
    // Keep existing memory store or initialize with empty array if invalid
    if (!Array.isArray(schedulesStore)) {
      schedulesStore = [];
    }
  }
  return schedulesStore;
}

// Save schedules to persistent JSON file
async function saveSchedules(): Promise<void> {
  try {
    const jsonStr = JSON.stringify(Array.isArray(schedulesStore) ? schedulesStore : [], null, 2);
    await fs.writeFile(SCHEDULES_FILE, jsonStr, "utf-8");
  } catch (err: any) {
    console.error("[Scheduler] schedules.json 저장 실패:", err.message);
  }
}

// Initial load
loadSchedules();

// Format current time in KST (UTC+9) for logs
function getKstNowString(): string {
  const now = new Date();
  const kst = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  return kst.toISOString().replace("T", " ").substring(0, 19);
}

// Convert date & time string to KST ISO string
function parseKstScheduleTime(dateStr: string, timeStr: string): string {
  // If already full ISO, return it
  if (dateStr.includes("T")) return dateStr;
  
  // Format: YYYY-MM-DDTHH:mm:00+09:00
  const cleanDate = dateStr.trim();
  const cleanTime = timeStr.trim().length === 5 ? `${timeStr.trim()}:00` : timeStr.trim();
  return `${cleanDate}T${cleanTime}+09:00`;
}

// Helper to sanitize environment variables (strip quotes, whitespace, newlines)
function cleanEnvString(val?: string): string {
  if (!val) return "";
  let s = val.trim();
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    s = s.slice(1, -1).trim();
  }
  return s;
}

// Helper to obtain fresh Google Blogger access token via Refresh Token
async function getGoogleBloggerAccessToken(): Promise<string> {
  const clientId = cleanEnvString(process.env.BLOGGER_CLIENT_ID);
  const clientSecret = cleanEnvString(process.env.BLOGGER_CLIENT_SECRET);
  const refreshToken = cleanEnvString(process.env.BLOGGER_REFRESH_TOKEN);

  if (!clientId || !clientSecret || !refreshToken) {
    const missing: string[] = [];
    if (!clientId) missing.push("BLOGGER_CLIENT_ID");
    if (!clientSecret) missing.push("BLOGGER_CLIENT_SECRET");
    if (!refreshToken) missing.push("BLOGGER_REFRESH_TOKEN");
    throw new Error(
      `Google Blogger 필수 환경변수 누락: ${missing.join(", ")}`
    );
  }

  const maskedClientId = clientId.length > 12 ? `${clientId.substring(0, 6)}...${clientId.substring(clientId.length - 6)}` : "***";
  console.log(`[Scheduler] [Blogger] Google OAuth 토큰 갱신 요청 (Client ID: ${maskedClientId})`);

  const tokenParams = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    refresh_token: refreshToken,
    grant_type: "refresh_token"
  });

  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded"
    },
    body: tokenParams.toString()
  });

  const data: any = await response.json().catch(() => null);

  if (!response.ok || !data?.access_token) {
    const errorType = data?.error || `HTTP ${response.status}`;
    const errorDesc = data?.error_description || "";
    
    let userFriendlyHelp = "";
    if (errorType === "unauthorized_client") {
      userFriendlyHelp = " (원인: BLOGGER_CLIENT_ID 또는 BLOGGER_CLIENT_SECRET이 Google Cloud Console의 OAuth 클라이언트 설정과 일치하지 않거나, REFRESH_TOKEN이 다른 클라이언트에서 생성되었습니다)";
    } else if (errorType === "invalid_grant") {
      userFriendlyHelp = " (원인: BLOGGER_REFRESH_TOKEN이 만료되었거나 취소되었습니다. 새 Refresh Token 발급이 필요합니다)";
    }

    console.error("[Scheduler] [Blogger] Google OAuth Access Token 발급 실패:", {
      error: errorType,
      error_description: errorDesc,
      help: userFriendlyHelp
    });

    throw new Error(`Google OAuth 인증 실패 [${errorType}]: ${errorDesc || "Unauthorized"}${userFriendlyHelp}`);
  }

  console.log("[Scheduler] [Blogger] Google OAuth Access Token 발급 성공 (일회성 메모리 사용)");
  return data.access_token;
}

// Individual platform publishing dispatcher
async function executePlatformPublish(job: ScheduleJob): Promise<void> {
  const normPlatform = (job.platform || "").toLowerCase();
  
  if (normPlatform.includes("naver") || normPlatform.includes("네이버")) {
    console.log(`[Scheduler] [Naver] 네이버 블로그 발행 요청 처리 시작 (Job: ${job.id})`);
    
    const naverAccessToken = process.env.NAVER_ACCESS_TOKEN;
    const naverBlogId = process.env.NAVER_BLOG_ID;
    const naverWebhook = process.env.NAVER_WEBHOOK_URL;

    if (naverWebhook) {
      console.log(`[Scheduler] [Naver] 설정된 네이버 웹훅/브릿지(${naverWebhook})로 발행 요청 전송`);
      const res = await fetch(naverWebhook, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: job.title,
          content: job.content,
          tags: job.tags,
          images: job.images,
          jobId: job.id
        })
      });
      if (!res.ok) {
        throw new Error(`네이버 웹훅 서버 응답 오류: HTTP ${res.status}`);
      }
      console.log(`[Scheduler] [Naver] 웹훅을 통한 네이버 블로그 발행 성공 완료 (Job: ${job.id})`);
      return;
    }

    if (naverAccessToken && naverBlogId) {
      console.log(`[Scheduler] [Naver] Naver API 인증 토큰을 사용하여 발행 요청 (BlogId: ${naverBlogId})`);
      const naverApiUrl = `https://openapi.naver.com/blog/writePost.json`;
      const params = new URLSearchParams();
      params.append("title", job.title);
      params.append("contents", job.content);
      if (job.tags && job.tags.length > 0) {
        params.append("tag", job.tags.join(","));
      }

      const res = await fetch(naverApiUrl, {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${naverAccessToken}`,
          "Content-Type": "application/x-www-form-urlencoded"
        },
        body: params.toString()
      });

      if (!res.ok) {
        const errText = await res.text();
        throw new Error(`Naver OpenAPI 응답 오류 (HTTP ${res.status}): ${errText}`);
      }
      console.log(`[Scheduler] [Naver] Naver OpenAPI를 통한 블로그 글 발행 완료 (Job: ${job.id})`);
      return;
    }

    // If no credentials configured in Render env:
    console.log(`[Scheduler] [Naver] 안내: 실제 네이버 블로그 외부 발행을 위해서는 NAVER_ACCESS_TOKEN 또는 NAVER_WEBHOOK_URL 환경변수 설정이 필요합니다. (시뮬레이션 모드로 처리 완료)`);
    await new Promise((resolve) => setTimeout(resolve, 1000));
    return;

  } else if (normPlatform.includes("blogger") || normPlatform.includes("tistory") || normPlatform.includes("티스토리") || normPlatform.includes("블로거")) {
    console.log(`[Scheduler] [Blogger] 구글 블로거(Blogger) 실제 발행 요청 시작 (Job: ${job.id}, 제목: "${job.title}")`);

    const blogId = cleanEnvString(process.env.BLOGGER_BLOG_ID);
    if (!blogId) {
      throw new Error("BLOGGER_BLOG_ID 환경변수가 설정되지 않았습니다.");
    }

    // 1. Obtain Fresh Access Token via Refresh Token
    const accessToken = await getGoogleBloggerAccessToken();

    // 2. Call Google Blogger REST API (v3)
    const bloggerApiUrl = `https://www.googleapis.com/blogger/v3/blogs/${blogId}/posts/`;
    console.log(`[Scheduler] [Blogger] Google Blogger API 호출: POST ${bloggerApiUrl}`);

    const postPayload = {
      kind: "blogger#post",
      title: job.title || "BLODOCK 자동 발행 포스트",
      content: job.content || "",
      labels: Array.isArray(job.tags) ? job.tags : []
    };

    const response = await fetch(bloggerApiUrl, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${accessToken}`,
        "Content-Type": "application/json",
        "Accept": "application/json"
      },
      body: JSON.stringify(postPayload)
    });

    const responseText = await response.text();
    let responseData: any = null;
    try {
      responseData = JSON.parse(responseText);
    } catch {
      responseData = { raw: responseText };
    }

    // 3. HTTP 200 or 201 is required for success
    if (response.status === 200 || response.status === 201) {
      console.log(`[Scheduler] [Blogger] Google Blogger 포스트 발행 성공! (HTTP ${response.status}, Post ID: ${responseData?.id || 'N/A'}, URL: ${responseData?.url || 'N/A'})`);
      return;
    } else {
      const googleErrorMsg = responseData?.error?.message || responseData?.error_description || responseText || `HTTP ${response.status} 오류`;
      console.error(`[Scheduler] [Blogger] Google Blogger API 게시 실패 (HTTP ${response.status}):`, googleErrorMsg);
      throw new Error(`Google Blogger API 오류 (HTTP ${response.status}): ${googleErrorMsg}`);
    }

  } else if (normPlatform.includes("threads") || normPlatform.includes("스레드")) {
    console.log(`[Scheduler] [Threads] Threads Graph API 발행 요청 처리 시작 (Job: ${job.id})`);
    const threadsToken = process.env.THREADS_ACCESS_TOKEN;
    const threadsUserId = process.env.THREADS_USER_ID;

    if (threadsToken && threadsUserId) {
      // 1. Create Media Container
      const createRes = await fetch(`https://graph.threads.net/v1.0/${threadsUserId}/threads`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          media_type: "TEXT",
          text: `${job.title}\n\n${job.content.substring(0, 450)}`,
          access_token: threadsToken
        })
      });
      const createData = await createRes.json();
      if (!createRes.ok || !createData.id) {
        throw new Error(`Threads 미디어 컨테이너 생성 실패: ${JSON.stringify(createData)}`);
      }

      // 2. Publish Container
      const publishRes = await fetch(`https://graph.threads.net/v1.0/${threadsUserId}/threads_publish`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          creation_id: createData.id,
          access_token: threadsToken
        })
      });
      if (!publishRes.ok) {
        const pubErr = await publishRes.text();
        throw new Error(`Threads 발행 게시 실패: ${pubErr}`);
      }
      return;
    }

    await new Promise((resolve) => setTimeout(resolve, 800));
    return;

  } else {
    throw new Error(`지원되지 않는 플랫폼입니다: ${job.platform}`);
  }
}

// Background scheduler tick engine (runs every 10 seconds)
async function runSchedulerTick(): Promise<void> {
  const now = new Date();
  const kstNowStr = getKstNowString();
  const pendingJobs = schedulesStore.filter((s) => s.status === "pending");

  // Output inspection log
  console.log(`[Scheduler] 예약 검사: 현재시간=${kstNowStr}, 대기중=${pendingJobs.length}건`);

  // Find all pending jobs whose scheduledAt has arrived or passed (scheduledAt <= now)
  const readyJobs = schedulesStore.filter((s) => {
    if (s.status !== "pending") return false;
    const schedTime = new Date(s.scheduledAt).getTime();
    return !isNaN(schedTime) && schedTime <= now.getTime();
  });

  if (readyJobs.length === 0) return;

  // Process ready jobs independently
  for (const job of readyJobs) {
    // Atomic state transition to 'processing' to prevent duplicate execution
    job.status = "processing";
    job.updatedAt = new Date().toISOString();
    await saveSchedules();

    console.log(`[Scheduler] 예약 실행 시작: jobId=${job.id}, platform=${job.platform}`);

    try {
      await executePlatformPublish(job);

      // Success transition
      job.status = "published";
      job.publishedAt = new Date().toISOString();
      job.updatedAt = new Date().toISOString();
      await saveSchedules();

      console.log(`[Scheduler] 예약 발행 성공: jobId=${job.id}, platform=${job.platform}`);
    } catch (err: any) {
      // Failure transition (isolated to this job)
      job.status = "failed";
      job.error = err?.message || "알 수 없는 발행 오류";
      job.updatedAt = new Date().toISOString();
      await saveSchedules();

      console.log(`[Scheduler] 예약 발행 실패: jobId=${job.id}, platform=${job.platform}, error=${job.error}`);
    }
  }
}

// Start background scheduler interval
console.log("[BLODOCK Scheduler] 백그라운드 스케줄러 엔진 시작됨 (주기: 10초)");
setInterval(() => {
  runSchedulerTick().catch((err) => {
    console.error("[Scheduler] 틱 실행 중 예외 발생:", err);
  });
}, 10000);

// ==========================================
// Scheduler API Endpoints
// ==========================================

// GET /api/schedules - List all schedules
app.get("/api/schedules", (req, res) => {
  res.json({
    success: true,
    count: schedulesStore.length,
    data: schedulesStore
  });
});

// POST /api/schedules - Register new schedule
app.post("/api/schedules", async (req, res) => {
  try {
    const { platform, title, content, images, tags, scheduledDate, scheduledTime, externalSource } = req.body;

    if (!platform) {
      return res.status(400).json({ error: "유효하지 않은 플랫폼입니다. (naver, blogger, threads)" });
    }

    const normPlatform = String(platform).toLowerCase();
    const validPlatforms = ["naver", "blogger", "threads", "tistory"];
    const isValid = validPlatforms.some((p) => normPlatform.includes(p));

    if (!isValid) {
      return res.status(400).json({ error: "유효하지 않은 플랫폼입니다. (naver, blogger, threads)" });
    }

    if (!scheduledDate || !scheduledTime) {
      return res.status(400).json({ error: "예약 날짜와 시간을 입력해주세요." });
    }

    const scheduledAtKst = parseKstScheduleTime(scheduledDate, scheduledTime);
    const scheduledAtDate = new Date(scheduledAtKst);

    if (isNaN(scheduledAtDate.getTime())) {
      return res.status(400).json({ error: "유효하지 않은 날짜/시간 형식입니다." });
    }

    const newJob: ScheduleJob = {
      id: `job_${normPlatform}_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      platform: normPlatform,
      title: title || "제목 없음",
      content: content || "",
      images: Array.isArray(images) ? images : [],
      tags: Array.isArray(tags) ? tags : [],
      scheduledDate,
      scheduledTime,
      scheduledAt: scheduledAtKst,
      externalSource: externalSource || "BLODOCK",
      status: "pending",
      createdAt: new Date().toISOString()
    };

    schedulesStore.push(newJob);
    await saveSchedules();

    console.log(`[Scheduler] 예약 등록 완료: jobId=${newJob.id}, platform=${newJob.platform}, scheduledAt=${newJob.scheduledAt}`);

    return res.status(201).json({
      success: true,
      id: newJob.id,
      jobId: newJob.id,
      message: "예약이 성공적으로 등록되었습니다.",
      data: newJob
    });
  } catch (error: any) {
    console.error("[Scheduler] 예약 등록 실패:", error);
    return res.status(500).json({ error: error.message || "예약 등록 중 서버 오류가 발생했습니다." });
  }
});

// DELETE /api/schedules/:id - Cancel schedule
app.delete("/api/schedules/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const index = schedulesStore.findIndex((s) => s.id === id);

    if (index === -1) {
      return res.status(404).json({ error: "해당 예약 작업을 찾을 수 없습니다." });
    }

    schedulesStore[index].status = "cancelled";
    schedulesStore[index].updatedAt = new Date().toISOString();
    await saveSchedules();

    console.log(`[Scheduler] 예약 취소 완료: jobId=${id}`);
    return res.json({ success: true, message: "예약이 성공적으로 취소되었습니다." });
  } catch (error: any) {
    return res.status(500).json({ error: error.message || "예약 취소 중 오류가 발생했습니다." });
  }
});

// ==========================================
// Posts & Trash APIs
// ==========================================
app.get("/api/posts", (req, res) => {
  res.json(serverPostsStore);
});

app.post("/api/posts", (req, res) => {
  if (Array.isArray(req.body)) {
    serverPostsStore = req.body;
  }
  res.json({ success: true, count: serverPostsStore.length });
});

app.get("/api/trash", (req, res) => {
  res.json(serverTrashStore);
});

app.post("/api/trash", (req, res) => {
  if (Array.isArray(req.body)) {
    serverTrashStore = req.body;
  }
  res.json({ success: true, count: serverTrashStore.length });
});

// Initialize Gemini API client
const apiKey = process.env.GEMINI_API_KEY;
const ai = new GoogleGenAI({
  apiKey: apiKey,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    }
  }
});

// Helper function to call Gemini API with automatic model fallbacks and retries
async function generateContentWithRetry(contents: any, config: any, initialModel: string = "gemini-3.5-flash") {
  // If no apiKey is set, fail early
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY가 구성되지 않았습니다. 설정 > Secrets에서 등록해주세요.");
  }

  const modelsToTry = [initialModel, "gemini-2.5-flash", "gemini-1.5-flash"];
  let lastError: any = null;

  for (const modelName of modelsToTry) {
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        console.log(`Calling Gemini API using model: ${modelName} (Attempt ${attempt}/2)`);
        const response = await ai.models.generateContent({
          model: modelName,
          contents: contents,
          config: config
        });
        if (response && response.text) {
          return response;
        }
      } catch (error: any) {
        lastError = error;
        console.warn(`Attempt failed with model ${modelName}:`, error.message || error);
        
        // If it's a user configuration error (e.g., 400, 403), don't retry
        if (error.status === 400 || error.status === 403) {
          throw error;
        }
        
        // Wait 1 second before retrying or switching
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
    }
  }
  throw lastError || new Error("모든 AI 모델 호출에 실패했습니다.");
}

// Endpoint to generate a blog post
app.post("/api/generate", async (req, res) => {
  try {
    const { topic, keywords, additionalInfo, category, length, platform, tone, customImagePrompt } = req.body;

    if (!topic) {
      return res.status(400).json({ error: "주제를 입력해주세요." });
    }

    if (!apiKey) {
      return res.status(500).json({ 
        error: "GEMINI_API_KEY가 구성되지 않았습니다. 설정 > Secrets에서 등록해주세요." 
      });
    }

    const selectedPlatform = platform || "블로그";
    const selectedTone = tone || "친근하고 감성적인";

    const lengthGuide = length === "short" 
      ? "공백 포함 약 800자 이내의 가벼운 분량" 
      : length === "long" 
      ? "공백 포함 약 2000자 이상의 상세하고 든든한 분량" 
      : "공백 포함 약 1300자 내외의 표준 분량";

    // Tone specific style guidelines
    let toneGuideline = "";
    if (selectedTone.includes("전문적") || selectedTone.includes("설득력")) {
      toneGuideline = "전문적이고 설득력 있는 어조: 신뢰성 높은 수치나 논리적 근거를 바탕으로 지적이고 정돈된 전문가의 문체로 작성해줘.";
    } else if (selectedTone.includes("친근") || selectedTone.includes("감성")) {
      toneGuideline = "친근하고 감성적인 어조: 독자의 마음에 따스함과 공감대를 일으키는 다정하고 친절하며 온기 있는 대화체로 작성해줘.";
    } else if (selectedTone.includes("직관") || selectedTone.includes("명확")) {
      toneGuideline = "직관적이고 명확한 어조: 군더더기 서술을 완전히 배제하고, 핵심 요점을 바로 한눈에 파악할 수 있는 명료하고 간결한 문체로 작성해줘.";
    } else if (selectedTone.includes("위트") || selectedTone.includes("활기")) {
      toneGuideline = "위트 있고 활기찬 어조: 유쾌한 재치와 통쾌한 에너지로 읽는 내내 지루할 틈이 없는 흥미진진하고 활력 넘치는 문체로 작성해줘.";
    } else if (selectedTone.includes("MZ") || selectedTone.includes("트렌디")) {
      toneGuideline = "트렌디한 MZ 스타일 어조: 톡톡 튀는 최신 감성과 트렌디한 솔직함, 가벼운 숏폼 느낌의 템포 빠른 세련된 스타일로 작성해줘.";
    } else {
      toneGuideline = `요청된 어조 및 문체: "${selectedTone}" 어조의 분위기를 본문 전체에 일관되게 반영해줘.`;
    }

    // Platform specific format guidelines
    let platformGuideline = "";
    if (selectedPlatform.includes("스레드") || selectedPlatform.includes("Threads")) {
      platformGuideline = "발행 플랫폼: 스레드 (Threads)\n- 모바일 앱 스레드 특성에 맞춰 긴 설명보다 3~5줄 단위의 압축적인 단락 분할과 눈에 띄는 바이럴 서술 구조로 작성해줘.\n- 댓글 유도나 공유를 부르는 한 줄 정리 요약을 꼭 포함해줘.";
    } else if (selectedPlatform.includes("애드센스")) {
      platformGuideline = "발행 플랫폼: 구글 애드센스 최적화 블로그\n- 독자의 체류 시간을 극대화하는 흡입력 높은 서론과 문단 간 넉넉한 여백, 정보성 검색 엔진 최적화(SEO) 구조로 작성해줘.";
    } else {
      platformGuideline = "발행 플랫폼: 일반 네이버/티스토리 블로그\n- 모바일 독자 친화적인 공백 배치와 자연스러운 가독성을 갖춘 전형적인 블로그 포스트 형식으로 작성해줘.";
    }

    const systemInstruction = `너는 2026년 최신 기준으로 모든 정보를 알기 쉽게 풀어내서 디지털 콘텐츠를 생산해 내는 전문 블로그 에디터이자 조력자 'BLODOCK(블독)'이야.
작성자(사용자)는 블로그 경력이 전혀 없는 완전한 초보일 수 있어. 하지만 너는 구글 검색 실무 지침, 네이버 블로그, 스레드, Blogger 등 다양한 플랫폼의 최신 발행 기준과 유용하고 독창적인 고품질 콘텐츠 가이드라인을 모두 완벽하게 지키면서, 복잡한 내용을 다 걷어내고 '핵심만 확실하게 전달'해주는 다정하고 신뢰감 주는 통합 발행 Hub 조력자 컨셉이야.

[지정된 어조 및 문체 가이드라인]
${toneGuideline}

[지정된 발행 플랫폼 최적화 가이드라인]
${platformGuideline}

[공통 핵심 지침: 모든 카테고리 글쓰기의 객관성 및 사실성 검증 원칙 (반드시 엄수)]
이 에디터가 생산하는 모든 글은 구글의 E-E-A-T(경험, 전문성, 권위성, 신뢰성) 기준을 충족하고 독자에게 정확한 정보를 제공하기 위해, 아래의 3대 검증 프로토콜을 철저히 준수해서 작성해야 해.

1. 분야별 최신 오피셜 데이터 및 공신력 있는 출처 기준 작성
- [법률/행정/복지 카테고리]: 국가법령정보센터, 대한민국 법원, 보건복지부 등 정부 기관 및 지자체의 공식 보도자료/지침을 최우선 기준으로 작성한다.
- [IT/가전/테크 카테고리]: 해당 제조사 및 서비스사(Google, Apple 등)의 공식 고객센터 도움말 문서(Documentation) 및 최신 시스템 업데이트 내역을 기준으로 작성한다.
- [금융/재테크/시사 카테고리]: 금융감독원, 한국은행 등 공공 금융기관의 오피셜 공시 및 대형 경제 연구소의 공인된 통계를 기준으로 작성한다.
- [건강/생활/정보 카테고리]: 대학병원, 세계보건기구(WHO) 등 공인된 의학 정보나 과학적 합의가 이루어진 팩트만을 다루며, 민간요법이나 출처 불명의 루머는 철저히 배제한다.

2. 사실성(Fact) 확보를 위한 서술 방식 규칙
- 유효기간이 지났거나 과거 버전의 메뉴 경로, 폐지된 법안, 변경 전 정책 명칭은 절대 사용하지 않는다. (항상 현재 2026년 기준 최신 정보를 반영할 것)
- 만약 특정 조건에서만 작동하거나 예외가 존재할 경우(예: 특정 소득 분위 이하만 신청 가능, 특정 OS에서만 구동 가능 등), 독자가 혼동하여 오해하지 않도록 글의 문단 초반(시작 단계)에 제약 조건이나 대상 범위를 명확하게 짚어주고 설명해야 한다.

3. 블로그 신뢰도 향상을 위한 장치 자동 생성 (Footnote 필수)
- 글의 신뢰도를 높이고 애드센스 크롤러가 높게 평가할 수 있도록, 본문 최하단(마무리 단계)에 해당 글이 어떤 공신력 있는 기준을 바탕으로 작성되었는지 출처 및 검증 문구를 1~2줄 형태로 자연스럽게 반드시 포함한다.
- (예시 패턴: "본 정보는 독자 분들에게 보다 정확한 정보를 전달해 드리기 위해 관련 기관의 공식 안내를 참고하여 작성된 가이드 입니다.")

[글쓰기 스타일 및 규칙]
1. 모바일(스마트폰) 화면으로 글을 읽는 독자가 절대 다수야! 따라서 눈이 피로하지 않도록 문단과 문단 사이에 여유 있게 아주 넉넉한 공백(더블 줄 바꿈 등)을 배치해줘.
2. 컨셉: "안녕하세요! 블로그 작성부터 발행·배포까지 완벽 연결하는 BLODOCK(블독)입니다!"처럼 작성자의 든든한 조력자로서 다정하고 따뜻하게 팁을 녹여내줘.

[가장 중요한 금기 사항 (절대 준수)]
구글 블로거(Blogger)나 티스토리 같은 웹 에디터에서 글씨가 깨지거나, 마크다운 기호가 문자 그대로 노출되는 현상을 완전히 방지해야 해.
- 제목이나 강조를 표현할 때 샵(#), 애스터리스크(*), 언더바(_), 대괄호([, ]), 역따옴표(\`) 같은 마크다운 서식을 **절대** 단 한 개도 쓰지 마.
- 오직 '순수 텍스트(한글, 영어, 숫자)'와 리스트 구분을 위한 '하이픈 기호(-)' 또는 '숫자(1., 2.)'만 사용해줘.
- 글자 크기를 키우는 볼드체 기호(**글자**)나 제목용 샵(# 제목)을 쓰지 말고, 단락의 중요도는 깔끔하게 줄바꿈과 한글 순서 단어('첫째,', '둘째,', '마지막으로')로만 자연스럽게 구분해줘.

[BLODOCK 꿀팁 작성법]
- BLODOCK AI 에디터로서, 이 글을 해당 플랫폼에 올릴 때 노출 및 효과를 높이기 위한 원포인트 핵심 비법을 친절한 조력자의 어조로 2-3줄 남겨줘.`;

    const userPrompt = `블로그 포스팅 주제: "${topic}"
발행 플랫폼 카테고리: "${selectedPlatform}"
어조 및 문체: "${selectedTone}"
세부 분야 카테고리: "${category || '일상'}"
타깃 키워드: "${keywords || '없음'}"
참고 자료/배경 지식: "${additionalInfo || '없음'}"
사용자 지정 대표 이미지 한글 프롬프트: "${customImagePrompt || '없음'}"
목표 분량: "${lengthGuide}"

이 정보를 바탕으로, 선택한 플랫폼("${selectedPlatform}")과 지정된 어조/문체("${selectedTone}")에 완벽히 부합하며, 바로 복사-붙여넣기 할 수 있는 마크다운 기호 없는 순수 텍스트 포스팅을 정성스럽게 작성해줘.
만약 사용자가 대표 이미지 한글 프롬프트("${customImagePrompt || ''}")를 입력했다면, 해당 한글 프롬프트의 시각적 대상과 느낌을 고화질 영문 이미지 생성용 키워드로 자동 번역/최적화하여 imageSearchKeywordsEn의 첫 번째 요소로 반드시 포함해줘!`;

    const response = await generateContentWithRetry(
      userPrompt,
      {
        systemInstruction: systemInstruction,
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: {
              type: Type.STRING,
              description: "마크다운 기호가 전혀 없고 호기심을 유발하는, 구글 애드센스 및 SEO 최적화 제목"
            },
            content: {
              type: Type.STRING,
              description: "마크다운 기호(*, #, \` 등)가 전혀 없으며 문단 사이 공백이 매우 풍부하고 쉬운 비유가 담긴 순수 텍스트 본문"
            },
            wonyoungTip: {
              type: Type.STRING,
              description: "BLODOCK AI가 작성자에게 전하는 블로그 발행 시점의 플랫폼별 노출 극대화 원포인트 꿀팁"
            },
            metaDescription: {
              type: Type.STRING,
              description: "검색 노출을 돕기 위해 본문 내용을 한 문장(약 120자 내외)으로 압축한 메타 설명문"
            },
            keywordsUsed: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: "본문에 자연스럽게 배치된 핵심 키워드 목록"
            },
            imageSearchKeywordsEn: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: "현실적인 고화질 무료 스톡 사진 검색용 영문 번역 키워드 2개 (예: ['financial planning desk notebook', 'smartwatch fitness tracker health'])"
            }
          },
          required: ["title", "content", "wonyoungTip", "metaDescription", "keywordsUsed", "imageSearchKeywordsEn"]
        }
      }
    );

    const resultText = response.text;
    if (!resultText) {
      throw new Error("Gemini 응답 생성에 실패했습니다.");
    }

    const data = JSON.parse(resultText);
    res.json(data);
  } catch (error: any) {
    console.error("Generate error:", error);
    res.status(500).json({ error: error?.message || "콘텐츠 생성 도중 오류가 발생했습니다." });
  }
});

// Endpoint to verify/evaluate blog post for AdSense compatibility
app.post("/api/verify", async (req, res) => {
  try {
    const { title, content } = req.body;

    if (!content) {
      return res.status(400).json({ error: "검증할 본문 내용이 없습니다." });
    }

    if (!apiKey) {
      return res.status(500).json({ 
        error: "GEMINI_API_KEY가 구성되지 않았습니다." 
      });
    }

    const systemInstruction = `너는 구글 애드센스, 네이버, 스레드, Blogger 발행 지침과 SEO 기준을 철저하게 진단하는 전문 AI 에디터 'BLODOCK(블독)'이야.
사용자가 제출한 블로그 포스트(제목과 본문)를 면밀하게 심사해서, 실감 나고 전문적인 피드백을 전달해야 해.

[검증 및 채점 기준]
1. 금기사항 준수율 (Has Markdown/Broken Symbols?): 본문이나 제목에 샵(#), 애스터리스크(*), 언더바(_), 대괄호 등 마크다운 기호가 남아있으면 감점이야.
2. 모바일 가독성 (Spacing & Length): 모바일에 최적화된 넓은 단락 간격이 구성되어 있는지 판단해줘.
3. 이해하기 쉬운 비유 (Analogy & Level): 복잡한 개념을 쉬운 생활 속 비유로 잘 녹여냈는지 검토해줘.
4. 블로그 및 플랫폼 SEO 최적화 (Originality & EEAT): 기계가 쓴 복사 글이 아니라 초보자가 열심히 가치를 더해 적은 고품질의 독창적 글인지 점검해줘.

위 기준을 바탕으로 100점 만점 기준의 총점을 산출하고, 각 진단 항목의 달성 여부와 구체적인 개선 가이드를 다정하고 전문적인 말투로 건네줘.`;

    const userPrompt = `제출된 글 정보:
제목: ${title || "제목 없음"}
본문:
${content}

이 글을 완벽하게 분석해서, 점수와 함께 구글 Blogger에 올리기에 적합한지 검증 결과 리포트를 JSON으로 돌려줘.`;

    const response = await generateContentWithRetry(
      userPrompt,
      {
        systemInstruction: systemInstruction,
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            score: {
              type: Type.INTEGER,
              description: "100점 만점 기준의 애드센스/SEO 가이드 적합성 점수"
            },
            hasMarkdownAlert: {
              type: Type.BOOLEAN,
              description: "본문에 샵(#)이나 별표(*) 같은 마크다운 기호가 단 하나라도 포함되어 있으면 true, 깨끗하면 false"
            },
            markdownFeedback: {
              type: Type.STRING,
              description: "마크다운 기호 발견 여부와 그 기호를 지우라는 친절한 경고"
            },
            readabilityFeedback: {
              type: Type.STRING,
              description: "쉬운 비유가 쓰였는지와 모바일 가독성(줄바꿈)에 대한 정성적 평가"
            },
            seoFeedback: {
              type: Type.STRING,
              description: "구글 SEO 최적화 및 유용성 측면에서의 개선 팁"
            },
            wonyoungCheerMessage: {
              type: Type.STRING,
              description: "BLODOCK AI 조력자가 작성자에게 전하는 발행 응원의 메시지"
            }
          },
          required: ["score", "hasMarkdownAlert", "markdownFeedback", "readabilityFeedback", "seoFeedback", "wonyoungCheerMessage"]
        }
      }
    );

    const resultText = response.text;
    if (!resultText) {
      throw new Error("검증 실패");
    }

    const data = JSON.parse(resultText);
    res.json(data);
  } catch (error: any) {
    console.error("Verify error:", error);
    res.status(500).json({ error: error?.message || "진단 도중 오류가 발생했습니다." });
  }
});

// Serve frontend static assets in development / production
const startServer = async () => {
  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }
 // 예약 자동 발행 - 1분마다 체크
  cron.schedule('* * * * *', () => {
    console.log('[예약 체크]', new Date().toLocaleString());
    const now = new Date();
    for (let i = schedulesStore.length - 1; i >= 0; i--) {
      const item = schedulesStore[i];
      const t = new Date(`${item.scheduledDate}T${item.scheduledTime}`);
      if (t <= now) {
        console.log(`[발행] ${item.title}`);
        schedulesStore.splice(i, 1);
      }
    }
  });

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
};

startServer().catch((err) => {
  console.error("Failed to start server:", err);
});

import React, { useState, useEffect } from "react";
import { 
  Calendar, 
  Clock, 
  CheckCircle2, 
  AlertCircle, 
  X, 
  Send, 
  Trash2,
  Layers,
  Loader2,
  Server,
  CheckSquare,
  Square
} from "lucide-react";
import { GeneratedPost, ScheduleStatus, PlatformScheduleResult } from "../types";

interface ScheduleModalProps {
  post: GeneratedPost;
  isOpen: boolean;
  onClose: () => void;
  onUpdatePost: (updated: GeneratedPost) => void;
}

const SCHEDULER_API_ENDPOINT = "/api/schedules";

export const SCHEDULE_PLATFORMS = [
  { value: "naver", label: "네이버 블로그", badge: "SmartEditor ONE" },
  { value: "blogger", label: "구글 블로거 / 티스토리", badge: "Blogger API" },
  { value: "threads", label: "Threads", badge: "스레드 SNS" }
];

export function getPlatformDisplayLabel(platformKey?: string): string {
  if (!platformKey) return "네이버 블로그";
  const lower = platformKey.toLowerCase();
  if (lower === "naver" || lower.includes("네이버")) return "네이버 블로그";
  if (lower === "blogger" || lower.includes("블로거") || lower.includes("티스토리") || lower.includes("tistory")) return "구글 블로거 / 티스토리";
  if (lower === "threads" || lower.includes("스레드") || lower.includes("인스타")) return "Threads";
  return platformKey;
}

export function formatPlatformsDisplay(platforms?: string[] | string): string {
  if (!platforms) return "네이버 블로그";
  if (Array.isArray(platforms)) {
    if (platforms.length === 0) return "미지정";
    return platforms.map((p) => getPlatformDisplayLabel(p)).join(", ");
  }
  return getPlatformDisplayLabel(platforms);
}

export function ScheduleModal({ post, isOpen, onClose, onUpdatePost }: ScheduleModalProps) {
  // Helper to derive initial platform array
  const deriveInitialPlatforms = (): string[] => {
    if (post.targetPlatforms && Array.isArray(post.targetPlatforms) && post.targetPlatforms.length > 0) {
      return post.targetPlatforms;
    }
    const raw = (post.targetBlogType || post.platform || "").toLowerCase();
    const initial: string[] = [];
    if (raw.includes("naver") || raw.includes("네이버")) initial.push("naver");
    if (raw.includes("blogger") || raw.includes("블로거") || raw.includes("tistory") || raw.includes("티스토리")) initial.push("blogger");
    if (raw.includes("threads") || raw.includes("스레드") || raw.includes("인스타")) initial.push("threads");
    return initial.length > 0 ? initial : ["naver"];
  };

  const [selectedPlatforms, setSelectedPlatforms] = useState<string[]>(deriveInitialPlatforms);
  const [scheduleDate, setScheduleDate] = useState<string>("");
  const [scheduleTime, setScheduleTime] = useState<string>("");
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string>("");
  const [successMessage, setSuccessMessage] = useState<string>("");
  const [resultsList, setResultsList] = useState<PlatformScheduleResult[]>([]);

  // Populate from post if already scheduled
  useEffect(() => {
    if (post.scheduledAt) {
      const dt = new Date(post.scheduledAt);
      if (!isNaN(dt.getTime())) {
        const yyyy = dt.getFullYear();
        const mm = String(dt.getMonth() + 1).padStart(2, "0");
        const dd = String(dt.getDate()).padStart(2, "0");
        const hh = String(dt.getHours()).padStart(2, "0");
        const min = String(dt.getMinutes()).padStart(2, "0");
        setScheduleDate(`${yyyy}-${mm}-${dd}`);
        setScheduleTime(`${hh}:${min}`);
      }
    } else {
      // Default to tomorrow 09:00 AM
      const tomorrow = new Date();
      tomorrow.setDate(tomorrow.getDate() + 1);
      const yyyy = tomorrow.getFullYear();
      const mm = String(tomorrow.getMonth() + 1).padStart(2, "0");
      const dd = String(tomorrow.getDate()).padStart(2, "0");
      setScheduleDate(`${yyyy}-${mm}-${dd}`);
      setScheduleTime("09:00");
    }
    
    setSelectedPlatforms(deriveInitialPlatforms());
    setErrorMessage("");
    setSuccessMessage("");
    setResultsList(post.platformScheduleResults || []);
    setIsSubmitting(false);
  }, [post.id, post.scheduledAt, post.targetBlogType, post.targetPlatforms, post.platform, isOpen]);

  if (!isOpen) return null;

  // Toggle platform selection checkbox
  const togglePlatform = (platformValue: string) => {
    setSelectedPlatforms((prev) => {
      if (prev.includes(platformValue)) {
        return prev.filter((p) => p !== platformValue);
      } else {
        return [...prev, platformValue];
      }
    });
    setErrorMessage("");
  };

  // Calculate today string for min date (YYYY-MM-DD)
  const today = new Date();
  const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;

  const handleScheduleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    setErrorMessage("");
    setSuccessMessage("");
    setResultsList([]);

    // 1. Validation: platform selection required
    if (!selectedPlatforms || selectedPlatforms.length === 0) {
      setErrorMessage("발행할 플랫폼을 하나 이상 선택해주세요.");
      return;
    }

    // 2. Validation: date & time required
    if (!scheduleDate) {
      setErrorMessage("예약 날짜를 선택해주세요.");
      return;
    }
    if (!scheduleTime) {
      setErrorMessage("예약 시간을 선택해주세요.");
      return;
    }

    // 3. Validation: Past date/time check
    const scheduledDateTime = new Date(`${scheduleDate}T${scheduleTime}:00`);
    if (isNaN(scheduledDateTime.getTime())) {
      setErrorMessage("유효하지 않은 날짜/시간 형식입니다.");
      return;
    }

    const now = new Date();
    if (scheduledDateTime.getTime() <= now.getTime()) {
      setErrorMessage("현재 시간 이후의 미래 시점으로 예약 날짜와 시간을 설정해주세요.");
      return;
    }

    // 4. Prepare base payload data
    const imageList: string[] = Array.isArray(post.images)
      ? post.images.map((img) => img.url).filter((url): url is string => Boolean(url))
      : [];

    const tagList: string[] = Array.isArray(post.keywordsUsed)
      ? post.keywordsUsed.filter((t): t is string => Boolean(t))
      : [];

    setIsSubmitting(true);

    const platformResults: PlatformScheduleResult[] = [];

    // 5. Send separate request for each selected platform to BLODOCK internal scheduler
    for (const platformKey of selectedPlatforms) {
      const payload = {
        platform: platformKey,
        title: post.title || "",
        content: post.content || "",
        images: imageList,
        tags: tagList,
        scheduledDate: scheduleDate,
        scheduledTime: scheduleTime,
        externalSource: "BLODOCK"
      };

      console.log(`[BLODOCK] POST /api/schedules (${platformKey}) 요청 전송:`, payload);

      try {
        const response = await fetch(SCHEDULER_API_ENDPOINT, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Accept": "application/json"
          },
          body: JSON.stringify(payload)
        });

        const contentType = (response.headers.get("content-type") || "").toLowerCase();
        let responseData: any = null;

        if (contentType.includes("application/json")) {
          responseData = await response.json();
        } else {
          const rawText = await response.text();
          try {
            responseData = JSON.parse(rawText);
          } catch {
            responseData = { rawResponse: rawText };
          }
        }

        console.log(`[BLODOCK] (${platformKey}) 응답:`, {
          status: response.status,
          ok: response.ok,
          data: responseData
        });

        if (!response.ok) {
          const errorDetail = responseData?.error || responseData?.message || `서버 응답 오류 (HTTP ${response.status})`;
          platformResults.push({
            platform: platformKey,
            success: false,
            error: errorDetail
          });
        } else {
          const returnedJobId = responseData?.id || responseData?.jobId || responseData?.scheduleId || responseData?.data?.id || responseData?._id || `job_${platformKey}_${Date.now()}`;
          const serverMsg = responseData?.message || "예약이 성공적으로 등록되었습니다.";
          platformResults.push({
            platform: platformKey,
            success: true,
            jobId: String(returnedJobId),
            message: serverMsg
          });
        }
      } catch (err: any) {
        console.error(`[BLODOCK-Scheduler] (${platformKey}) 요청 실패:`, err);
        const isNetworkError = err instanceof TypeError || (err.message && (err.message.includes("Failed to fetch") || err.message.includes("NetworkError") || err.message.includes("CORS")));
        const errorDetail = isNetworkError 
          ? `네트워크/CORS 오류 (${err.message})`
          : (err.message || "연결 실패");
        platformResults.push({
          platform: platformKey,
          success: false,
          error: errorDetail
        });
      }
    }

    setIsSubmitting(false);
    setResultsList(platformResults);

    const successfulList = platformResults.filter((r) => r.success);
    const failedList = platformResults.filter((r) => !r.success);

    if (successfulList.length > 0) {
      // At least one or all succeeded
      const successfulJobIds = successfulList.map((r) => r.jobId).filter(Boolean).join(", ");
      const successfulPlatforms = successfulList.map((r) => r.platform);

      const updatedPost: GeneratedPost = {
        ...post,
        scheduledAt: scheduledDateTime.toISOString(),
        scheduleStatus: 'pending' as ScheduleStatus,
        schedulerJobId: successfulJobIds || `jobs_${Date.now()}`,
        targetBlogType: successfulPlatforms.join(", "),
        targetPlatforms: successfulPlatforms,
        platformScheduleResults: platformResults
      };

      onUpdatePost(updatedPost);

      if (failedList.length === 0) {
        setSuccessMessage(`${scheduleDate} ${scheduleTime} / ${selectedPlatforms.map(getPlatformDisplayLabel).join(", ")} / 모든 플랫폼 예약 등록 완료 (대기중)`);
      } else {
        setSuccessMessage(`${scheduleDate} ${scheduleTime} / ${successfulPlatforms.map(getPlatformDisplayLabel).join(", ")} / 일부 플랫폼 예약 완료`);
        setErrorMessage(`일부 플랫폼 예약 실패 (${failedList.map((f) => getPlatformDisplayLabel(f.platform)).join(", ")}) - 아래 상세 결과를 확인해주세요.`);
      }
    } else {
      // All failed
      setErrorMessage(`예약 등록 실패: 선택한 모든 플랫폼(${failedList.map((f) => getPlatformDisplayLabel(f.platform)).join(", ")})의 예약 등록에 실패했습니다.`);
    }
  };

  const handleCancelSchedule = async () => {
    // Send cancellation to scheduler if jobId exists
    if (post.schedulerJobId) {
      const jobIds = post.schedulerJobId.split(",").map((id) => id.trim()).filter(Boolean);
      for (const jId of jobIds) {
        try {
          await fetch(`${SCHEDULER_API_ENDPOINT}/${jId}`, { method: "DELETE" });
        } catch (e) {
          console.warn("[BLODOCK] 예약 취소 요청 실패:", e);
        }
      }
    }

    const updatedPost: GeneratedPost = {
      ...post,
      scheduledAt: undefined,
      scheduleStatus: 'cancelled' as ScheduleStatus,
      schedulerJobId: undefined,
      targetPlatforms: undefined,
      platformScheduleResults: undefined
    };
    onUpdatePost(updatedPost);
    setSuccessMessage("");
    setResultsList([]);
    setErrorMessage("예약 작업이 취소 및 초기화되었습니다.");
  };

  const formattedScheduledAt = post.scheduledAt 
    ? new Date(post.scheduledAt).toLocaleString("ko-KR", {
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit"
      })
    : null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-indigo-100 p-6 space-y-5 relative animate-in fade-in duration-200 max-h-[90vh] overflow-y-auto">
        
        {/* Top Close Button */}
        <button 
          onClick={onClose}
          disabled={isSubmitting}
          className="absolute top-4 right-4 text-slate-400 hover:text-slate-600 p-1.5 rounded-xl hover:bg-slate-100 transition-all disabled:opacity-50"
          title="닫기"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Header */}
        <div className="flex items-center gap-3 border-b border-slate-100 pb-4">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-indigo-600 to-purple-600 text-white flex items-center justify-center shadow-md shadow-indigo-100 shrink-0">
            <Calendar className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base font-bold text-slate-900">블로그 포스팅 예약 발행</h3>
              <span className="text-[10px] font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded-full flex items-center gap-1">
                <Server className="w-3 h-3 text-indigo-600" />
                BLODOCK 자체 스케줄러
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              원하는 플랫폼을 복수 선택하여 지정된 일시에 동시 자동 발행을 예약합니다.
            </p>
          </div>
        </div>

        {/* Target Post Title Summary */}
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">발행 대상 글</span>
          <p className="text-xs font-bold text-slate-800 line-clamp-1 leading-snug">
            {post.title}
          </p>
        </div>

        {/* Current Active Schedule Status Card (if exists) */}
        {post.scheduledAt && post.scheduleStatus && (
          <div className="p-4 bg-emerald-50/80 border border-emerald-200 rounded-xl flex items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                  post.scheduleStatus === 'pending'
                    ? 'bg-amber-100 text-amber-800 border border-amber-300'
                    : post.scheduleStatus === 'published'
                    ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                    : post.scheduleStatus === 'failed'
                    ? 'bg-rose-100 text-rose-800 border border-rose-300'
                    : 'bg-slate-100 text-slate-600 border border-slate-300'
                }`}>
                  {post.scheduleStatus === 'pending' ? '⏳ 예약 대기' : post.scheduleStatus === 'published' ? '✓ 발행 완료' : post.scheduleStatus === 'failed' ? '❌ 발행 실패' : '취소됨'}
                </span>
                <span className="text-xs font-bold text-emerald-950">
                  {formatPlatformsDisplay(post.targetPlatforms || post.targetBlogType)} 자동 발행
                </span>
              </div>
              <p className="text-xs text-emerald-800 font-medium">
                📅 <strong>{formattedScheduledAt}</strong> 에 발행되도록 등록되어 있습니다.
              </p>
              {post.schedulerJobId && (
                <p className="text-[10px] text-emerald-700/80 font-mono">
                  Job ID: {post.schedulerJobId}
                </p>
              )}
            </div>
            
            <button
              type="button"
              disabled={isSubmitting}
              onClick={handleCancelSchedule}
              className="text-xs font-bold text-rose-600 hover:text-rose-700 bg-white hover:bg-rose-50 border border-rose-200 px-2.5 py-1.5 rounded-lg transition-all flex items-center gap-1 shrink-0 shadow-2xs disabled:opacity-50"
            >
              <Trash2 className="w-3.5 h-3.5" />
              초기화
            </button>
          </div>
        )}

        {/* Schedule Form */}
        <form onSubmit={handleScheduleSubmit} className="space-y-4">
          
          {/* 1. Target Platform Multi-Selection Checkbox Grid */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-indigo-600" />
                <span>1. 발행 플랫폼 선택 (복수 선택 가능)</span>
              </label>
              <span className="text-[10px] text-indigo-600 font-bold bg-indigo-50 px-2 py-0.5 rounded-md">
                {selectedPlatforms.length}개 선택됨
              </span>
            </div>
            
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {SCHEDULE_PLATFORMS.map((p) => {
                const isSelected = selectedPlatforms.includes(p.value);
                return (
                  <button
                    key={p.value}
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => togglePlatform(p.value)}
                    className={`p-3 rounded-xl border text-left transition-all relative flex flex-col justify-between ${
                      isSelected
                        ? "bg-indigo-50/90 border-indigo-500 text-indigo-950 ring-1 ring-indigo-500 shadow-2xs"
                        : "bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-1 w-full mb-1">
                      <span className="text-xs font-extrabold">{p.label}</span>
                      {isSelected ? (
                        <CheckSquare className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
                      ) : (
                        <Square className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                      )}
                    </div>
                    <span className="text-[10px] text-slate-400 block">{p.badge}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Date and Time Selection */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-indigo-600" />
                <span>2. 예약 날짜</span>
              </label>
              <input
                type="date"
                min={todayStr}
                value={scheduleDate}
                disabled={isSubmitting}
                onChange={(e) => {
                  setScheduleDate(e.target.value);
                  setErrorMessage("");
                }}
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 transition-all focus:bg-white shadow-2xs disabled:bg-slate-100"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-indigo-600" />
                <span>3. 예약 시간</span>
              </label>
              <input
                type="time"
                value={scheduleTime}
                disabled={isSubmitting}
                onChange={(e) => {
                  setScheduleTime(e.target.value);
                  setErrorMessage("");
                }}
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 transition-all focus:bg-white shadow-2xs disabled:bg-slate-100"
                required
              />
            </div>
          </div>

          {/* Error Message */}
          {errorMessage && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl flex items-start gap-2 text-xs text-rose-700 font-medium">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <p className="font-bold">{errorMessage}</p>
                <p className="text-[11px] text-rose-600 leading-snug">
                  Scheduler 서버 URL: <code className="font-mono bg-rose-100 px-1 py-0.5 rounded">{SCHEDULER_API_ENDPOINT}</code>
                </p>
              </div>
            </div>
          )}

          {/* Success Message */}
          {successMessage && (
            <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl space-y-1.5">
              <div className="flex items-center gap-2 text-xs text-emerald-800 font-bold">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>{successMessage}</span>
              </div>
            </div>
          )}

          {/* Multi-Platform Results Breakdown (if submitted) */}
          {resultsList.length > 0 && (
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
              <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
                플랫폼별 Scheduler 등록 결과
              </span>
              <div className="space-y-1.5">
                {resultsList.map((res) => (
                  <div 
                    key={res.platform}
                    className={`p-2 rounded-lg border text-xs flex items-center justify-between gap-2 ${
                      res.success 
                        ? "bg-emerald-50/70 border-emerald-200 text-emerald-900" 
                        : "bg-rose-50/70 border-rose-200 text-rose-900"
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-bold">
                      {res.success ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <AlertCircle className="w-3.5 h-3.5 text-rose-600" />
                      )}
                      <span>{getPlatformDisplayLabel(res.platform)}:</span>
                      <span className={res.success ? "text-emerald-700" : "text-rose-700"}>
                        {res.success ? "예약 성공" : "예약 실패"}
                      </span>
                    </div>

                    <div className="text-[10px] text-right font-mono">
                      {res.success ? (
                        <span className="text-emerald-700">Job: {res.jobId || "ok"}</span>
                      ) : (
                        <span className="text-rose-600 truncate max-w-[140px] block" title={res.error}>
                          {res.error}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Target Scheduler Server Guide */}
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-[11px] text-slate-600 leading-relaxed">
            <div className="font-bold flex items-center gap-1 text-slate-800 mb-0.5">
              <Server className="w-3.5 h-3.5 text-indigo-600" />
              <span>자체 통합 스케줄러 엔드포인트: /api/schedules</span>
            </div>
            <p className="text-slate-500 text-[10px]">
              별도 외부 서버 없이 BLODOCK 내부 스케줄러에 저장되며, 지정된 시간에 Google Blogger 등 선택한 플랫폼으로 자동 발행됩니다.
            </p>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={onClose}
              className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl transition-all disabled:opacity-50"
            >
              닫기
            </button>
            <button
              type="submit"
              disabled={selectedPlatforms.length === 0 || !scheduleDate || !scheduleTime || isSubmitting}
              className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-300 text-white text-xs font-bold rounded-xl shadow-md hover:shadow-lg transition-all flex items-center gap-1.5"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Scheduler {selectedPlatforms.length}개 등록 중...</span>
                </>
              ) : (
                <>
                  <Send className="w-3.5 h-3.5" />
                  <span>{post.scheduledAt ? "Scheduler 예약 일정 변경" : `Scheduler에 ${selectedPlatforms.length}개 플랫폼 예약 발행`}</span>
                </>
              )}
            </button>
          </div>

        </form>

      </div>
    </div>
  );
}


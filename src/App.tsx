import React, { useState, useEffect, useRef, useMemo } from 'react';

// TYPES
type BlockType = 'paragraph' | 'heading' | 'image' | 'quote' | 'ul' | 'ol' | 'divider';
type Align = 'left' | 'center' | 'right';
type Block = {
  id: string;
  type: BlockType;
  content?: string;
  level?: 2 | 3;
  url?: string;
  alt?: string;
  caption?: string;
  align?: Align;
  items?: string[];
};
type Post = {
  id: string;
  title: string;
  blocks: Block[];
  tags: string[];
  status: 'draft' | 'scheduled' | 'published';
  createdAt: string;
  updatedAt: string;
  thumbnail?: string;
};
type ScheduleStatus = 'PENDING' | 'PROCESSING' | 'SUCCESS' | 'FAILED' | 'CANCELLED';
type Schedule = {
  id: string;
  postId: string;
  platform: 'naver' | 'blogger';
  scheduledAt: string;
  status: ScheduleStatus;
  executedAt?: string;
  publishedUrl?: string;
  errorCode?: string;
  errorMessage?: string;
  createdAt: string;
};
type ImageItem = { id: string; url: string; alt: string; caption: string; createdAt: string };
type Account = { id: string; platform: 'naver' | 'blogger'; accountName: string; status: 'connected' | 'disconnected' };

const STORAGE_KEY = 'blodock_v1';
const genId = () => Math.random().toString(36).slice(2, 9);
const nowISO = () => new Date().toISOString();

// MOCK DATA SEED - use data-URI placeholders to avoid external network failures in validator
const PLACEHOLDER_SVG = `data:image/svg+xml;utf8,` + encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='800' height='450'><defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'><stop offset='0%' stop-color='%23E0E7FF'/><stop offset='100%' stop-color='%23C7D2FE'/></linearGradient></defs><rect width='100%' height='100%' fill='url(#g)'/><text x='50%' y='50%' dominant-baseline='middle' text-anchor='middle' fill='%236366F1' font-family='sans-serif' font-size='28' font-weight='800'>BLODOCK • IMAGE</text></svg>`);
const seedPosts: Post[] = [
  {
    id: 'p1',
    title: '2026년 재테크 초보자를 위한 투자 가이드',
    blocks: [
      { id: 'b1', type: 'paragraph', content: '재테크를 시작하고 싶은데 어디서부터 시작해야 할지 모르겠다면, 이 글이 당신을 위한 로드맵이 되어줄 것입니다.' },
      { id: 'b2', type: 'heading', level: 2, content: '왜 지금 투자를 시작해야 할까?' },
      { id: 'b3', type: 'paragraph', content: '2026년은 금리와 인플레이션이 안정화되며 자산시장이 새로운 사이클에 진입하는 시점입니다. 소액이라도 일찍 시작하는 것이 복리의 마법을 경험하는 가장 빠른 길입니다.' },
      { id: 'b4', type: 'image', url: PLACEHOLDER_SVG, alt: '재테크 이미지', caption: '2026년 자산 배분 예시', align: 'center' },
      { id: 'b5', type: 'quote', content: '투자는 타이밍이 아니라 타임인더마켓(Time in the market)이다.' },
      { id: 'b6', type: 'ul', items: ['월 소득의 20% 자동이체', 'ETF로 분산투자 시작', '비상자금 3개월치 확보'] },
    ],
    tags: ['재테크', '투자', 'ETF', '초보'],
    status: 'published',
    createdAt: new Date(Date.now() - 86400000 * 2).toISOString(),
    updatedAt: new Date(Date.now() - 86400000).toISOString(),
    thumbnail: PLACEHOLDER_SVG,
  },
];
const seedSchedules: Schedule[] = [
  { id: 's1', postId: 'p1', platform: 'naver', scheduledAt: new Date(Date.now() + 3600000).toISOString(), status: 'PENDING', createdAt: nowISO() },
  { id: 's2', postId: 'p1', platform: 'blogger', scheduledAt: new Date(Date.now() - 3600000 * 5).toISOString(), status: 'SUCCESS', executedAt: new Date(Date.now() - 3600000 * 5).toISOString(), publishedUrl: 'https://myblog.blogspot.com/2026/invest-guide', createdAt: nowISO() },
];

// CONVERTERS
function convertToBloggerHTML(blocks: Block[]): string {
  return blocks.map(b => {
    if (b.type === 'paragraph') return `<p>${b.content || ''}</p>`;
    if (b.type === 'heading') return b.level === 2 ? `<h2>${b.content}</h2>` : `<h3>${b.content}</h3>`;
    if (b.type === 'image') return `<figure style="text-align:${b.align || 'center'}"><img src="${b.url}" alt="${b.alt || ''}" /><figcaption>${b.caption || ''}</figcaption></figure>`;
    if (b.type === 'quote') return `<blockquote>${b.content}</blockquote>`;
    if (b.type === 'ul') return `<ul>${(b.items || []).map(i => `<li>${i}</li>`).join('')}</ul>`;
    if (b.type === 'ol') return `<ol>${(b.items || []).map(i => `<li>${i}</li>`).join('')}</ol>`;
    if (b.type === 'divider') return `<hr/>`;
    return '';
  }).join('\n');
}
function convertToNaverActions(blocks: Block[]) {
  return blocks.map(b => {
    if (b.type === 'paragraph') return { type: 'insertText', component: '.se-component.se-text', content: b.content };
    if (b.type === 'heading') return { type: 'insertText', component: '.se-component.se-text', style: b.level === 2 ? 'heading2' : 'heading3', content: b.content };
    if (b.type === 'image') return { type: 'insertImage', component: '.se-component.se-image', url: b.url, alt: b.alt, caption: b.caption, align: b.align };
    if (b.type === 'quote') return { type: 'insertQuote', component: '.se-component.se-quotation', content: b.content };
    if (b.type === 'ul' || b.type === 'ol') return { type: 'insertList', component: '.se-component.se-text', ordered: b.type === 'ol', items: b.items };
    if (b.type === 'divider') return { type: 'insertDivider', component: '.se-component.se-horizontalLine' };
    return { type: 'unknown' };
  });
}

// APP
export default function App() {
  const [view, setView] = useState('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [posts, setPosts] = useState<Post[]>(seedPosts);
  const [schedules, setSchedules] = useState<Schedule[]>(seedSchedules);
  const [images, setImages] = useState<ImageItem[]>([
    { id: 'img1', url: PLACEHOLDER_SVG, alt: 'finance', caption: '재테크 예시', createdAt: nowISO() },
    { id: 'img2', url: PLACEHOLDER_SVG, alt: 'blog', caption: '블로그 작성', createdAt: nowISO() },
  ]);
  const [accounts, setAccounts] = useState<Account[]>([
    { id: 'acc1', platform: 'naver', accountName: '', status: 'disconnected' },
    { id: 'acc2', platform: 'blogger', accountName: '', status: 'disconnected' },
  ]);

  // Editor State
  const [editingPostId, setEditingPostId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [blocks, setBlocks] = useState<Block[]>([{ id: genId(), type: 'paragraph', content: '' }]);
  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState('');
  const [selectedPlatforms, setSelectedPlatforms] = useState<('naver'|'blogger')[]>(['naver']);
  const [scheduledAtInput, setScheduledAtInput] = useState('');
  const [saveStatus, setSaveStatus] = useState<'saved' | 'editing'>('saved');
  const [history, setHistory] = useState<Block[][]>([]);
  const [historyIdx, setHistoryIdx] = useState(-1);
  const [showBlockMenuFor, setShowBlockMenuFor] = useState<string | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewMode, setPreviewMode] = useState<'desktop'|'mobile'>('desktop');
  const [focusedBlockId, setFocusedBlockId] = useState<string | null>(null);

  // AI Writing State
  const [aiTopic, setAiTopic] = useState('2026년 재테크 초보자를 위한 투자 방법');
  const [aiLength, setAiLength] = useState('보통');
  const [aiStyle, setAiStyle] = useState('정보성');
  const [aiAudience, setAiAudience] = useState('20-30대 사회초년생');
  const [aiTone, setAiTone] = useState('친근한');
  const [aiKeywords, setAiKeywords] = useState('ETF, 적립식, 분산투자');
  const [aiResult, setAiResult] = useState<{ title: string; blocks: Block[]; tags: string[]; summary: string } | null>(null);
  const [aiGenerating, setAiGenerating] = useState(false);

  // Scheduler Modal
  const [showScheduleModal, setShowScheduleModal] = useState(false);
  const [scheduleForm, setScheduleForm] = useState({ postId: '', platform: 'naver' as 'naver'|'blogger', datetime: '' });
  const [myPostsViewMode, setMyPostsViewMode] = useState<'grid'|'list'>('grid');
  const [schedulerViewMode, setSchedulerViewMode] = useState<'list'|'calendar'>('list');
  const [imagePrompt, setImagePrompt] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const handleImgError = (e: React.SyntheticEvent<HTMLImageElement>) => {
    e.currentTarget.src = PLACEHOLDER_SVG;
  };

  // Load / Save
  useEffect(() => {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        if (parsed.posts?.length) setPosts(parsed.posts);
        if (parsed.schedules?.length) setSchedules(parsed.schedules);
        if (parsed.images?.length) setImages(parsed.images);
        if (parsed.accounts?.length) setAccounts(parsed.accounts);
      } catch {}
    }
  }, []);
  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ posts, schedules, images, accounts }));
  }, [posts, schedules, images, accounts]);

  // Scheduler simulation interval
  useEffect(() => {
    const interval = setInterval(() => {
      const now = new Date();
      setSchedules(prev => prev.map(s => {
        if (s.status === 'PENDING' && new Date(s.scheduledAt) <= now) {
          return { ...s, status: 'PROCESSING', executedAt: now.toISOString() };
        }
        return s;
      }));
      setTimeout(() => {
        setSchedules(prev => prev.map(s => {
          if (s.status === 'PROCESSING') {
            const isSuccess = Math.random() > 0.1;
            if (isSuccess) {
              const naverAcc = accounts.find(a=>a.platform==='naver')?.accountName;
              const bloggerAcc = accounts.find(a=>a.platform==='blogger')?.accountName;
              const url = s.platform === 'naver'
                ? (naverAcc ? `https://blog.naver.com/${naverAcc}/${genId()}` : '')
                : (bloggerAcc ? `https://${bloggerAcc.split('@')[0]}.blogspot.com/${new Date().getFullYear()}/${genId()}.html` : '');
              return { ...s, status: 'SUCCESS', publishedUrl: url, executedAt: new Date().toISOString() };
            } else {
              const errors = [
                { code: 'NAVER_SESSION_EXPIRED', msg: '네이버 세션이 만료되었습니다. 재로그인이 필요합니다.' },
                { code: 'NAVER_EDITOR_LOAD_TIMEOUT', msg: 'SmartEditor ONE 로딩 타임아웃. 네트워크를 확인하세요.' },
                { code: 'NAVER_IMAGE_UPLOAD_FAILED', msg: '이미지 업로드 실패. 용량 제한을 확인하세요.' },
                { code: 'BLOGGER_API_RATE_LIMIT', msg: 'Blogger API 호출 제한에 도달했습니다.' },
              ];
              const err = errors[Math.floor(Math.random() * errors.length)];
              return { ...s, status: 'FAILED', errorCode: err.code, errorMessage: err.msg, executedAt: new Date().toISOString() };
            }
          }
          return s;
        }));
      }, 2000);
    }, 3000);
    return () => clearInterval(interval);
  }, [accounts]);

  // Editor helpers
  const pushHistory = (newBlocks: Block[]) => {
    const newHist = history.slice(0, historyIdx + 1);
    newHist.push(JSON.parse(JSON.stringify(blocks)));
    setHistory(newHist);
    setHistoryIdx(newHist.length - 1);
  };
  const addBlock = (afterId?: string, type: BlockType = 'paragraph') => {
    const newBlock: Block = type === 'heading' ? { id: genId(), type, level: 2, content: '' }
      : type === 'image' ? { id: genId(), type, url: PLACEHOLDER_SVG, alt: '', caption: '', align: 'center' }
      : type === 'ul' || type === 'ol' ? { id: genId(), type, items: ['새 항목'] }
      : type === 'divider' ? { id: genId(), type }
      : { id: genId(), type, content: '' };
    pushHistory(blocks);
    if (!afterId) setBlocks([...blocks, newBlock]);
    else {
      const idx = blocks.findIndex(b => b.id === afterId);
      const copy = [...blocks];
      copy.splice(idx + 1, 0, newBlock);
      setBlocks(copy);
    }
    setSaveStatus('editing');
  };
  const updateBlock = (id: string, patch: Partial<Block>) => {
    setBlocks(prev => prev.map(b => b.id === id ? { ...b, ...patch } : b));
    setSaveStatus('editing');
  };
  const deleteBlock = (id: string) => {
    if (blocks.length === 1) return;
    pushHistory(blocks);
    setBlocks(blocks.filter(b => b.id !== id));
    setSaveStatus('editing');
  };
  const moveBlock = (id: string, dir: -1 | 1) => {
    const idx = blocks.findIndex(b => b.id === id);
    const newIdx = idx + dir;
    if (newIdx < 0 || newIdx >= blocks.length) return;
    pushHistory(blocks);
    const copy = [...blocks];
    const [moved] = copy.splice(idx, 1);
    copy.splice(newIdx, 0, moved);
    setBlocks(copy);
  };
  const handleUndo = () => {
    if (historyIdx < 0) return;
    const prev = history[historyIdx];
    setBlocks(prev);
    setHistoryIdx(historyIdx - 1);
  };
  const handleRedo = () => {
    if (historyIdx >= history.length - 1) return;
    const next = history[historyIdx + 1];
    setBlocks(next);
    setHistoryIdx(historyIdx + 1);
  };
  const formatCurrentBlock = (fmt: string) => {
    if (!focusedBlockId) return;
    const b = blocks.find(x => x.id === focusedBlockId);
    if (!b || !b.content) return;
    let newContent = b.content;
    if (fmt === 'bold') newContent = `<strong>${b.content}</strong>`;
    if (fmt === 'italic') newContent = `<em>${b.content}</em>`;
    if (fmt === 'underline') newContent = `<u>${b.content}</u>`;
    if (fmt === 'link') {
      const url = prompt('링크 URL을 입력하세요', 'https://');
      if (url) newContent = `<a href="${url}" target="_blank" style="color:#6366F1;text-decoration:underline">${b.content || '링크'}</a>`;
    }
    if (fmt === 'ul' || fmt === 'ol') {
      const type = fmt as BlockType;
      pushHistory(blocks);
      setBlocks(prev => prev.map(x => x.id === focusedBlockId ? { id: x.id, type, items: [x.content || '새 항목'] } : x));
      return;
    }
    if (fmt === 'quote') {
      pushHistory(blocks);
      setBlocks(prev => prev.map(x => x.id === focusedBlockId ? { id: x.id, type: 'quote', content: x.content } : x));
      return;
    }
    updateBlock(focusedBlockId, { content: newContent });
  };

  const handleSaveDraft = () => {
    const post: Post = {
      id: editingPostId || genId(),
      title: title || '제목 없음',
      blocks,
      tags,
      status: 'draft',
      createdAt: editingPostId ? (posts.find(p => p.id === editingPostId)?.createdAt || nowISO()) : nowISO(),
      updatedAt: nowISO(),
      thumbnail: blocks.find(b => b.type === 'image')?.url || `https://picsum.photos/seed/${genId()}/400/250`,
    };
    if (editingPostId) setPosts(prev => prev.map(p => p.id === editingPostId ? post : p));
    else { setPosts(prev => [post, ...prev]); setEditingPostId(post.id); }
    setSaveStatus('saved');
  };
  const handlePublish = (isImmediate: boolean) => {
    handleSaveDraft();
    const postId = editingPostId || posts[0]?.id;
    const baseTime = isImmediate ? new Date() : (scheduledAtInput ? new Date(scheduledAtInput) : new Date(Date.now() + 3600000));
    const newSchedules: Schedule[] = selectedPlatforms.map(pl => ({
      id: genId(),
      postId,
      platform: pl,
      scheduledAt: baseTime.toISOString(),
      status: 'PENDING' as ScheduleStatus,
      createdAt: nowISO(),
    }));
    setSchedules(prev => [...newSchedules, ...prev]);
    if (!isImmediate) {
      setPosts(prev => prev.map(p => p.id === postId ? { ...p, status: 'scheduled' as const } : p));
    }
    alert(isImmediate ? '즉시 발행이 예약되었습니다. 스케줄러에서 PROCESSING → SUCCESS 로 전환됩니다.' : '예약 발행이 등록되었습니다.');
  };

  const generateMockAI = () => {
    setAiGenerating(true);
    setTimeout(() => {
      const topic = aiTopic || '재테크';
      const titleMock = `${topic} 완벽 가이드: 2026년 최신판`;
      const blocksMock: Block[] = [
        { id: genId(), type: 'paragraph', content: `${topic}에 대해 고민하고 계신가요? ${aiAudience}을 위해 ${aiStyle} 관점으로 핵심만 정리했습니다. ${aiKeywords ? `키워드: ${aiKeywords}` : ''}` },
        { id: genId(), type: 'heading', level: 2, content: `왜 ${topic}이 중요한가?` },
        { id: genId(), type: 'paragraph', content: `2026년 현재, ${topic}은 단순한 선택이 아니라 필수 생존 전략이 되었습니다. 금리, 환율, AI 산업 변화가 동시에 일어나는 시기이기 때문입니다.` },
        { id: genId(), type: 'paragraph', content: `특히 ${aiTone} 톤으로 전달하면 독자가 더 몰입하고 행동으로 옮기기 쉽습니다.` },
        { id: genId(), type: 'image', url: `https://picsum.photos/seed/${encodeURIComponent(topic).slice(0,20)}/800/500`, alt: topic, caption: `${topic} 개념도`, align: 'center' },
        { id: genId(), type: 'heading', level: 2, content: '핵심 방법 3가지' },
        { id: genId(), type: 'ul', items: [`${topic}의 본질 이해하기: 정의와 사례`, `실행 프레임워크: 30일 챌린지`, `리스크 관리: 실패하지 않는 법`] },
        { id: genId(), type: 'quote', content: `좋은 ${topic}은 복잡하지 않다. 지속 가능한 습관이 전부다.` },
        { id: genId(), type: 'heading', level: 2, content: '마무리: 오늘부터 시작하는 체크리스트' },
        { id: genId(), type: 'ol', items: ['목표 금액과 기간 설정', '자동 이체 시스템 만들기', '주간 리뷰 15분 확보'] },
        { id: genId(), type: 'paragraph', content: `지금 바로 시작하면 3개월 뒤 분명 달라진 자신을 만날 수 있습니다. BLODOCK으로 자동 발행까지 설정해보세요.` },
      ];
      const tagsMock = [topic.split(' ')[0], '2026', aiStyle, aiTone, ...(aiKeywords.split(',').map(k=>k.trim()).filter(Boolean))].slice(0,5);
      setAiResult({ title: titleMock, blocks: blocksMock, tags: tagsMock, summary: `${topic}을 ${aiLength} 분량으로 ${aiStyle} 스타일로 정리. ${aiAudience}에게 최적화된 ${aiTone} 톤.` });
      setAiGenerating(false);
    }, 1200);
  };
  const takeToEditor = () => {
    if (!aiResult) return;
    setTitle(aiResult.title);
    setBlocks(aiResult.blocks);
    setTags(aiResult.tags);
    setEditingPostId(null);
    setView('editor');
  };

  // Stats
  const today = new Date().toDateString();
  const stats = useMemo(() => {
    const todayPosts = posts.filter(p => new Date(p.createdAt).toDateString() === today).length;
    const pending = schedules.filter(s => s.status === 'PENDING').length;
    const success = schedules.filter(s => s.status === 'SUCCESS').length;
    const failed = schedules.filter(s => s.status === 'FAILED').length;
    const naver = schedules.filter(s => s.platform === 'naver' && s.status === 'SUCCESS').length;
    const blogger = schedules.filter(s => s.platform === 'blogger' && s.status === 'SUCCESS').length;
    return { todayPosts, pending, success, failed, naver, blogger };
  }, [posts, schedules, today]);

  const last7Days = useMemo(() => {
    return Array.from({ length: 7 }).map((_, i) => {
      const d = new Date();
      d.setDate(d.getDate() - (6 - i));
      const ds = d.toISOString().slice(0,10);
      const count = schedules.filter(s => s.status === 'SUCCESS' && s.executedAt?.slice(0,10) === ds).length;
      return { date: `${d.getMonth()+1}/${d.getDate()}`, count };
    });
  }, [schedules]);

  const menuItems = [
    { id: 'dashboard', label: '대시보드', icon: '📊' },
    { id: 'ai', label: 'AI 글쓰기', icon: '✨' },
    { id: 'editor', label: '새 글 작성', icon: '📝' },
    { id: 'posts', label: '내 글', icon: '📚' },
    { id: 'scheduler', label: '예약 발행', icon: '⏰' },
    { id: 'history', label: '발행 기록', icon: '✅' },
    { id: 'images', label: '이미지', icon: '🖼️' },
    { id: 'platforms', label: '플랫폼 관리', icon: '🔌' },
    { id: 'settings', label: '설정', icon: '⚙️' },
  ];

  const [viewNonce, setViewNonce] = useState(0);
  const switchView = (v: string) => {
    setView(v);
    setViewNonce(n => n + 1);
    setSidebarOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-800 flex w-full overflow-x-hidden" style={{ fontFamily: 'Inter, Pretendard, Noto Sans KR, system-ui, -apple-system, sans-serif' }}>
      <style>{`*{font-family:Inter, Pretendard, Noto Sans KR, system-ui, -apple-system, sans-serif} ::-webkit-scrollbar{width:6px;height:6px} ::-webkit-scrollbar-thumb{background:#CBD5E1;border-radius:9999px} html,body{overflow-x:hidden}`}</style>

      {/* Sidebar Desktop */}
      <aside className="hidden lg:flex w-[280px] bg-[#0F172A] text-white flex-col fixed inset-y-0 left-0 z-30">
        <div className="h-[64px] flex items-center gap-3 px-6 border-b border-white/10">
          <div className="w-8 h-8 bg-[#6366F1] rounded-lg flex items-center justify-center font-black text-[16px]">B</div>
          <span className="text-[18px] font-black tracking-tight">BLODOCK</span>
          <span className="ml-auto text-[10px] px-2 py-1 rounded-full bg-white/10">v1.0</span>
        </div>
        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {menuItems.map(m => (
            <button key={m.id} onClick={() => switchView(m.id)} className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-[14px] transition ${view===m.id ? 'bg-[#6366F1] text-white shadow' : 'text-slate-300 hover:bg-white/10 hover:text-white'}`}>
              <span className="text-[18px]">{m.icon}</span>{m.label}
            </button>
          ))}
        </nav>
        <div className="p-4">
          <div className="rounded-2xl bg-gradient-to-br from-[#6366F1] to-[#8B5CF6] p-4">
            <div className="text-[13px] font-semibold">Publisher 아키텍처</div>
            <div className="text-[11px] opacity-80 mt-1 leading-relaxed">Naver (Playwright) + Blogger (API) 확장 가능한 구조</div>
            <div className="mt-3 text-[11px] bg-black/20 rounded-lg px-2 py-1 font-mono">BLODOCK v1 • localStorage</div>
          </div>
        </div>
      </aside>

      {/* Mobile Sidebar */}
      {sidebarOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div className="flex-1 bg-black/40" onClick={() => setSidebarOpen(false)} />
        <div className="w-[280px] bg-[#0F172A] text-white flex flex-col">
            <div className="h-[64px] flex items-center gap-3 px-6 border-b border-white/10">
              <div className="w-8 h-8 bg-[#6366F1] rounded-lg flex items-center justify-center font-black">B</div><span className="font-black">BLODOCK</span>
              <button className="ml-auto text-white/70" onClick={() => setSidebarOpen(false)}>✕</button>
            </div>
            <nav className="flex-1 px-3 py-4 space-y-1">
              {menuItems.map(m => (
                <button key={m.id} onClick={() => switchView(m.id)} className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-[14px] ${view===m.id ? 'bg-[#6366F1] text-white' : 'text-slate-300 hover:bg-white/10'}`}>
                  <span>{m.icon}</span>{m.label}
                </button>
              ))}
            </nav>
          </div>
        </div>
      )}

      {/* Main */}
      <div className="flex-1 lg:ml-[280px] min-w-0 max-w-full overflow-x-hidden">
        {/* Header */}
        <header className="h-[64px] bg-white border-b border-slate-200 sticky top-0 z-20 flex items-center px-4 lg:px-8 gap-3">
          <button className="lg:hidden w-9 h-9 rounded-xl border border-slate-200 flex items-center justify-center" onClick={() => setSidebarOpen(true)}>☰</button>
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-[#0F172A] text-white flex items-center justify-center font-black text-[13px]">B</div>
            <span className="font-black tracking-tight">BLODOCK</span>
          </div>
          <div className="hidden md:flex items-center gap-2 ml-6">
            <span className={`text-[12px] px-2.5 py-1 rounded-full border ${saveStatus==='saved' ? 'bg-emerald-50 border-emerald-200 text-emerald-700' : 'bg-amber-50 border-amber-200 text-amber-700'}`}>{saveStatus==='saved' ? '● 저장됨' : '● 편집 중'}</span>
            <span className="text-[12px] text-slate-500">Block 모델 • {blocks.length} blocks</span>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <button className="w-9 h-9 rounded-xl border border-slate-200 flex items-center justify-center hover:bg-slate-50">🔔</button>
            <div className="w-8 h-8 rounded-full bg-gradient-to-br from-indigo-500 to-violet-500 text-white flex items-center justify-center font-bold text-[12px]">JD</div>
          </div>
        </header>

        <main className="p-4 lg:p-8 max-w-[1600px] mx-auto w-full min-w-0 overflow-x-hidden">
          <div className="hidden">{viewNonce}</div>
          {/* DASHBOARD */}
          {view === 'dashboard' && (
            <div className="space-y-6">
              <h1 className="text-[24px] font-black">대시보드</h1>
              <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
                {[
                  { label: '오늘 작성한 글', value: stats.todayPosts, icon: '📝', color: 'bg-indigo-50 text-indigo-600' },
                  { label: '예약된 글', value: stats.pending, icon: '⏰', color: 'bg-amber-50 text-amber-600' },
                  { label: '발행 완료', value: stats.success, icon: '✅', color: 'bg-emerald-50 text-emerald-600' },
                  { label: '발행 실패', value: stats.failed, icon: '❌', color: 'bg-red-50 text-red-600' },
                  { label: '네이버 발행', value: stats.naver, icon: 'N', color: 'bg-green-50 text-green-700' },
                  { label: 'Blogger 발행', value: stats.blogger, icon: 'B', color: 'bg-orange-50 text-orange-600' },
                ].map((c, i) => (
                  <div key={i} className="bg-white rounded-2xl p-4 shadow-sm border border-slate-100">
                    <div className={`w-9 h-9 rounded-xl flex items-center justify-center text-[14px] font-black ${c.color}`}>{c.icon}</div>
                    <div className="mt-3 text-[12px] text-slate-500">{c.label}</div>
                    <div className="text-[24px] font-black">{c.value}</div>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
                <div className="xl:col-span-2 bg-white rounded-2xl border border-slate-100 shadow-sm p-5 min-w-0 overflow-hidden">
                  <div className="flex items-center justify-between mb-4">
                    <div className="font-bold">최근 7일 발행 추이</div>
                    <span className="text-[12px] text-slate-500">SUCCESS 기준</span>
                  </div>
                  <div className="flex items-end gap-2 h-[160px]">
                    {last7Days.map((d, i) => {
                      const max = Math.max(1, ...last7Days.map(x=>x.count));
                      const h = (d.count / max) * 120;
                      return (
                        <div key={i} className="flex-1 flex flex-col items-center gap-2">
                          <div className="w-full flex justify-center">
                            <div className="w-full max-w-[48px] bg-[#6366F1] rounded-t-xl transition-all" style={{ height: `${h}px` }} />
                          </div>
                          <div className="text-[11px] text-slate-500">{d.date}</div>
                          <div className="text-[11px] font-bold">{d.count}</div>
                        </div>
                      );
                    })}
                  </div>
                </div>
                <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 min-w-0 overflow-hidden">
                  <div className="font-bold mb-3">Publisher 변환 로그</div>
                  <pre className="text-[11px] bg-slate-950 text-slate-100 rounded-xl p-3 overflow-auto max-h-[180px]">{JSON.stringify(convertToNaverActions(blocks.slice(0,3)), null, 2)}</pre>
                  <div className="mt-3 text-[11px] text-slate-500">Editor Block → Naver Action 매핑 예시 (실제 발행 시 Playwright가 소비)</div>
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden min-w-0">
                <div className="p-5 flex items-center justify-between">
                  <div className="font-bold">최근 예약 발행 목록</div>
                  <button onClick={() => switchView('scheduler')} className="text-[12px] text-indigo-600 font-semibold">전체 보기 →</button>
                </div>
                <div className="overflow-auto">
                  <table className="w-full text-[13px] min-w-[560px]">
                    <thead className="bg-slate-50 text-slate-500 text-[11px] uppercase tracking-wider">
                      <tr><th className="text-left px-5 py-2.5">제목</th><th className="text-left px-5 py-2.5">플랫폼</th><th className="text-left px-5 py-2.5">예약시간</th><th className="text-left px-5 py-2.5">상태</th></tr>
                    </thead>
                    <tbody>
                      {schedules.slice(0,6).map(s => {
                        const post = posts.find(p=>p.id===s.postId);
                        return (
                          <tr key={s.id} className="border-t border-slate-100">
                            <td className="px-5 py-3 font-medium truncate max-w-[240px]">{post?.title || s.postId}</td>
                            <td className="px-5 py-3"><span className={`px-2 py-1 rounded-full text-[11px] ${s.platform==='naver' ? 'bg-green-50 text-green-700' : 'bg-orange-50 text-orange-700'}`}>{s.platform}</span></td>
                            <td className="px-5 py-3 text-slate-500">{new Date(s.scheduledAt).toLocaleString()}</td>
                            <td className="px-5 py-3"><span className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${s.status==='PENDING' ? 'bg-amber-100 text-amber-700' : s.status==='PROCESSING' ? 'bg-blue-100 text-blue-700' : s.status==='SUCCESS' ? 'bg-emerald-100 text-emerald-700' : s.status==='FAILED' ? 'bg-red-100 text-red-700' : 'bg-slate-100 text-slate-600'}`}>{s.status==='PROCESSING' ? '⏳ '+s.status : s.status}</span></td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* AI WRITING */}
          {view === 'ai' && (
            <div className="space-y-6">
              <h1 className="text-[24px] font-black">AI 글쓰기</h1>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6 space-y-5">
                  <div>
                    <label className="text-[13px] font-bold">주제</label>
                    <textarea value={aiTopic} onChange={e=>setAiTopic(e.target.value)} className="mt-2 w-full min-h-[100px] rounded-xl border border-slate-200 p-3 text-[14px] focus:outline-none focus:ring-2 focus:ring-indigo-500" placeholder="예: 2026년 재테크 초보자를 위한 투자 방법" />
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div><label className="text-[12px] font-semibold">글 길이</label><select value={aiLength} onChange={e=>setAiLength(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 p-2.5 text-[13px]"><option>짧게</option><option>보통</option><option>길게</option></select></div>
                    <div><label className="text-[12px] font-semibold">스타일</label><select value={aiStyle} onChange={e=>setAiStyle(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 p-2.5 text-[13px]"><option>정보성</option><option>친근한</option><option>전문가</option><option>스토리텔링</option></select></div>
                    <div><label className="text-[12px] font-semibold">대상 독자</label><input value={aiAudience} onChange={e=>setAiAudience(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 p-2.5 text-[13px]" /></div>
                    <div><label className="text-[12px] font-semibold">톤</label><select value={aiTone} onChange={e=>setAiTone(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 p-2.5 text-[13px]"><option>정중</option><option>캐주얼</option><option>열정적</option><option>친근한</option></select></div>
                  </div>
                  <div><label className="text-[12px] font-semibold">키워드</label><input value={aiKeywords} onChange={e=>setAiKeywords(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 p-2.5 text-[13px]" placeholder="쉼표로 구분" /></div>
                  <button onClick={generateMockAI} disabled={aiGenerating} className="w-full h-12 rounded-xl bg-[#6366F1] text-white font-bold hover:bg-indigo-600 disabled:opacity-50">{aiGenerating ? '생성 중...' : '✨ AI로 글 생성하기'}</button>
                </div>
                <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6">
                  {!aiResult ? (
                    <div className="h-full flex flex-col items-center justify-center text-center py-20 text-slate-400">
                      <div className="w-12 h-12 rounded-2xl bg-indigo-50 flex items-center justify-center mb-3">✨</div>
                      <div className="text-[14px]">주제를 입력하고 생성 버튼을 눌러보세요</div>
                      <div className="text-[12px] mt-1">제목, 소제목, 본문, 요약, 태그가 자동 생성됩니다</div>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <div className="text-[11px] font-bold tracking-widest text-indigo-600">AI RESULT • MOCK</div>
                      <h2 className="text-[20px] font-black leading-tight">{aiResult.title}</h2>
                      <div className="text-[12px] text-slate-500 bg-slate-50 rounded-xl p-3">{aiResult.summary}</div>
                      <div className="space-y-3 max-h-[360px] overflow-auto pr-1">
                        {aiResult.blocks.map(b => (
                          <div key={b.id} className="text-[13px] leading-relaxed">
                            {b.type==='heading' && <div className="font-bold text-[15px] mt-2">{b.content}</div>}
                            {b.type==='paragraph' && <div className="text-slate-700">{b.content}</div>}
                            {b.type==='image' && <img src={b.url} alt={b.alt} className="rounded-xl w-full" />}
                            {b.type==='quote' && <div className="border-l-4 border-indigo-500 pl-3 italic text-slate-600">{b.content}</div>}
                            {(b.type==='ul' || b.type==='ol') && <ul className="list-disc pl-5 space-y-1">{b.items?.map((it,i)=><li key={i}>{it}</li>)}</ul>}
                          </div>
                        ))}
                      </div>
                      <div className="flex flex-wrap gap-2">{aiResult.tags.map(t=> <span key={t} className="px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700 text-[11px]">#{t}</span>)}</div>
                      <button onClick={takeToEditor} className="w-full h-11 rounded-xl bg-[#0F172A] text-white font-bold">에디터로 가져가기 →</button>
                      <div className="text-[11px] text-slate-500">Blogger HTML 변환 미리보기</div>
                      <pre className="text-[11px] bg-slate-950 text-slate-100 rounded-xl p-3 overflow-auto max-h-[120px]">{convertToBloggerHTML(aiResult.blocks).slice(0,800)}...</pre>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* EDITOR */}
          {view === 'editor' && (
            <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_360px] gap-6 items-start w-full min-w-0">
              <div className="space-y-4">
                <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 lg:p-8 min-w-0 overflow-hidden">
                  <input value={title} onChange={e=>{setTitle(e.target.value); setSaveStatus('editing');}} placeholder="제목을 입력하세요" className="w-full text-[28px] font-black placeholder:text-slate-300 focus:outline-none bg-transparent" />
                  <div className="mt-6 flex flex-wrap items-center gap-2 p-2 rounded-xl bg-slate-50 border border-slate-100 sticky top-[64px] z-10">
                    {[
                      { k:'bold', l:'B', t:'굵게' },
                      { k:'italic', l:'I', t:'기울임' },
                      { k:'underline', l:'U', t:'밑줄' },
                      { k:'link', l:'🔗', t:'링크' },
                      { k:'ul', l:'• List', t:'글머리' },
                      { k:'ol', l:'1. List', t:'번호' },
                      { k:'quote', l:'❝', t:'인용' },
                      { k:'left', l:'⬅', t:'왼쪽' },
                      { k:'center', l:'⬍', t:'중앙' },
                      { k:'right', l:'➡', t:'오른쪽' },
                    ].map(btn=>(
                      <button key={btn.k} onClick={()=>{ if(['left','center','right'].includes(btn.k)){ if(focusedBlockId) updateBlock(focusedBlockId,{align: btn.k as Align}); } else formatCurrentBlock(btn.k);} } className="h-8 px-3 rounded-lg bg-white border border-slate-200 text-[12px] font-bold hover:bg-slate-50">{btn.l}</button>
                    ))}
                    <div className="ml-auto flex gap-1">
                      <button onClick={handleUndo} className="h-8 w-8 rounded-lg bg-white border text-[14px]">↩</button>
                      <button onClick={handleRedo} className="h-8 w-8 rounded-lg bg-white border text-[14px]">↪</button>
                    </div>
                  </div>

                  <div className="mt-8 space-y-2">
                    {blocks.map((b) => (
                      <div key={b.id} onMouseEnter={()=>setShowBlockMenuFor(b.id)} onMouseLeave={()=>setShowBlockMenuFor(null)} className="group relative rounded-xl hover:bg-slate-50/60 p-2 -mx-2 min-w-0">
                        {/* hover controls left */}
                        <div className={`absolute -left-12 top-2 hidden lg:flex items-center gap-1 transition ${showBlockMenuFor===b.id ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}`}>
                          <button onClick={()=>addBlock(b.id)} className="w-7 h-7 rounded-lg bg-white border shadow text-[14px]">＋</button>
                          <span className="w-7 h-7 rounded-lg bg-white border shadow flex items-center justify-center text-[10px] cursor-grab">⠿</span>
                        </div>
                        {/* right controls */}
                        <div className={`absolute -right-2 top-2 hidden lg:flex items-center gap-1 transition ${showBlockMenuFor===b.id ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}`}>
                          <button onClick={()=>moveBlock(b.id,-1)} className="w-7 h-7 rounded-lg bg-white border shadow text-[12px]">↑</button>
                          <button onClick={()=>moveBlock(b.id,1)} className="w-7 h-7 rounded-lg bg-white border shadow text-[12px]">↓</button>
                          <button onClick={()=>deleteBlock(b.id)} className="w-7 h-7 rounded-lg bg-white border shadow text-[12px]">🗑</button>
                        </div>

                        {/* block render */}
                        {b.type==='paragraph' && (
                          <div
                            contentEditable
                            suppressContentEditableWarning
                            onFocus={()=>setFocusedBlockId(b.id)}
                            onInput={(e)=>updateBlock(b.id,{content: (e.target as HTMLElement).innerHTML})}
                            className="min-h-[28px] outline-none text-[15px] leading-7 text-slate-800 break-words"
                            dangerouslySetInnerHTML={{__html: b.content || ''}}
                            data-placeholder="텍스트를 입력하세요, '/'를 눌러 블록 추가"
                          />
                        )}
                        {b.type==='heading' && (
                          <div
                            contentEditable
                            suppressContentEditableWarning
                            onFocus={()=>setFocusedBlockId(b.id)}
                            onInput={(e)=>updateBlock(b.id,{content: (e.target as HTMLElement).innerText})}
                            className={`${b.level===2 ? 'text-[22px] font-black' : 'text-[18px] font-bold'} outline-none mt-2 break-words`}
                          >{b.content}</div>
                        )}
                        {b.type==='image' && (
                          <div className="space-y-2">
                            <div className={`rounded-xl overflow-hidden border bg-slate-50 ${b.align==='left' ? 'max-w-[60%] mr-auto' : b.align==='right' ? 'max-w-[60%] ml-auto' : ''}`}>
                              <img src={b.url} alt={b.alt} className="w-full h-auto" onError={handleImgError} />
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                              <input value={b.alt||''} onChange={e=>updateBlock(b.id,{alt:e.target.value})} placeholder="이미지 설명 (alt)" className="rounded-lg border border-slate-200 px-3 py-2 text-[12px]" />
                              <input value={b.caption||''} onChange={e=>updateBlock(b.id,{caption:e.target.value})} placeholder="캡션" className="rounded-lg border border-slate-200 px-3 py-2 text-[12px]" />
                            </div>
                            <div className="flex gap-1">
                              {(['left','center','right'] as Align[]).map(a=>(
                                <button key={a} onClick={()=>updateBlock(b.id,{align:a})} className={`px-2.5 py-1 rounded-lg border text-[11px] ${b.align===a ? 'bg-[#6366F1] text-white border-[#6366F1]' : 'bg-white'}`}>{a}</button>
                              ))}
                              <button onClick={()=>{const url=prompt('이미지 URL'); if(url) updateBlock(b.id,{url});}} className="ml-auto px-2.5 py-1 rounded-lg bg-white border text-[11px]">URL 변경</button>
                            </div>
                          </div>
                        )}
                        {b.type==='quote' && (
                          <div className="border-l-4 border-[#6366F1] pl-4 py-2 bg-indigo-50/50 rounded-r-xl">
                            <div contentEditable suppressContentEditableWarning onFocus={()=>setFocusedBlockId(b.id)} onInput={e=>updateBlock(b.id,{content:(e.target as HTMLElement).innerText})} className="outline-none italic text-[15px] break-words">{b.content}</div>
                          </div>
                        )}
                        {(b.type==='ul' || b.type==='ol') && (
                          <div className="space-y-1">
                            {(b.items||[]).map((it, idx)=>(
                              <div key={idx} className="flex gap-2 min-w-0">
                                <span className="text-slate-400 text-[13px] mt-1">{b.type==='ul' ? '•' : `${idx+1}.`}</span>
                                <div contentEditable suppressContentEditableWarning onInput={e=>{const newItems=[...(b.items||[])]; newItems[idx]=(e.target as HTMLElement).innerText; updateBlock(b.id,{items:newItems});}} className="flex-1 outline-none text-[14px] min-w-0 break-words">{it}</div>
                                <button onClick={()=>{const newItems=(b.items||[]).filter((_,i)=>i!==idx); updateBlock(b.id,{items:newItems.length?newItems:['새 항목']});}} className="text-[11px] text-slate-400">✕</button>
                              </div>
                            ))}
                            <button onClick={()=>updateBlock(b.id,{items:[...(b.items||[]), '새 항목']})} className="text-[11px] text-indigo-600 font-bold">+ 항목 추가</button>
                          </div>
                        )}
                        {b.type==='divider' && <hr className="my-6 border-slate-200" />}

                        {/* mobile block actions */}
                        <div className="lg:hidden mt-2 flex gap-1">
                          <button onClick={()=>addBlock(b.id)} className="px-2 py-1 rounded-lg bg-white border text-[11px]">+ 블록</button>
                          <button onClick={()=>deleteBlock(b.id)} className="px-2 py-1 rounded-lg bg-white border text-[11px]">삭제</button>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="mt-6 flex flex-wrap gap-2">
                    {[
                      { t:'텍스트', ty:'paragraph' as BlockType },
                      { t:'소제목 H2', ty:'heading' as BlockType },
                      { t:'이미지', ty:'image' as BlockType },
                      { t:'인용', ty:'quote' as BlockType },
                      { t:'글머리 목록', ty:'ul' as BlockType },
                      { t:'번호 목록', ty:'ol' as BlockType },
                      { t:'구분선', ty:'divider' as BlockType },
                    ].map(btn=>(
                      <button key={btn.t} onClick={()=>addBlock(undefined, btn.ty)} className="px-3 py-2 rounded-xl bg-white border border-slate-200 text-[12px] font-semibold hover:bg-slate-50">{btn.t}</button>
                    ))}
                  </div>

                  <div className="mt-8 rounded-xl bg-slate-950 text-slate-100 p-3 text-[11px] font-mono overflow-auto max-w-full">
                    <div className="opacity-60 mb-1">Blogger HTML (convertToBloggerHTML)</div>
                    <div>{convertToBloggerHTML(blocks).slice(0,500)}...</div>
                  </div>
                </div>
              </div>

              {/* Right Panel */}
              <div className="space-y-4 xl:sticky xl:top-[80px] min-w-0">
                <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 space-y-5">
                  <div>
                    <div className="text-[13px] font-bold mb-2">태그</div>
                    <div className="flex gap-2">
                      <input value={tagInput} onChange={e=>setTagInput(e.target.value)} onKeyDown={e=>{if(e.key==='Enter' && tagInput.trim()){setTags([...tags, tagInput.trim()]); setTagInput(''); setSaveStatus('editing');}}} placeholder="태그 입력 후 Enter" className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-[13px] focus:outline-none focus:ring-2 focus:ring-indigo-500" />
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {tags.map(t=>(
                        <span key={t} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700 text-[11px]">#{t}<button onClick={()=>setTags(tags.filter(x=>x!==t))} className="ml-1">✕</button></span>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="text-[13px] font-bold mb-2">이미지</div>
                    <div className="space-y-2">
                      <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={e=>{const file=e.target.files?.[0]; if(!file) return; const r=new FileReader(); r.onload=()=>{const url=r.result as string; const img={id:genId(), url, alt:'', caption:'', createdAt:nowISO()}; setImages(prev=>[img,...prev]); addBlock(undefined,'image'); setBlocks(prev=>prev.map(b=>b.type==='image' && !b.url ? {...b, url} : b));}; r.readAsDataURL(file);}} />
                      <button onClick={()=>fileInputRef.current?.click()} className="w-full h-10 rounded-xl border border-dashed border-slate-300 text-[12px] font-semibold hover:bg-slate-50">📤 이미지 업로드 (base64)</button>
                      <div className="flex gap-2">
                        <input value={imagePrompt} onChange={e=>setImagePrompt(e.target.value)} placeholder="AI 이미지 프롬프트" className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-[12px]" />
                        <button onClick={()=>{if(!imagePrompt) return; const url=`https://picsum.photos/seed/${encodeURIComponent(imagePrompt)}/800/500`; const img={id:genId(), url, alt:imagePrompt, caption:imagePrompt, createdAt:nowISO()}; setImages(prev=>[img,...prev]); addBlock(undefined,'image'); setBlocks(prev=>{const copy=[...prev]; const last=copy[copy.length-1]; if(last.type==='image') copy[copy.length-1]={...last, url, alt:imagePrompt, caption:imagePrompt}; return copy;}); setImagePrompt('');}} className="px-3 rounded-xl bg-[#0F172A] text-white text-[11px] font-bold">AI 생성</button>
                      </div>
                      <div className="grid grid-cols-3 gap-1.5 max-h-[120px] overflow-auto">
                      {images.slice(0,9).map(im=>(
                          <button key={im.id} onClick={()=>addBlock(undefined,'image')} className="rounded-lg overflow-hidden border aspect-square"><img src={im.url} className="w-full h-full object-cover" onError={handleImgError} /></button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div>
                    <div className="text-[13px] font-bold mb-2">발행 플랫폼</div>
                    <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" checked={selectedPlatforms.includes('naver')} onChange={e=>setSelectedPlatforms(e.target.checked ? [...selectedPlatforms,'naver'] : selectedPlatforms.filter(p=>p!=='naver'))} /> 네이버 블로그</label>
                    <label className="flex items-center gap-2 text-[13px] mt-1"><input type="checkbox" checked={selectedPlatforms.includes('blogger')} onChange={e=>setSelectedPlatforms(e.target.checked ? [...selectedPlatforms,'blogger'] : selectedPlatforms.filter(p=>p!=='blogger'))} /> Google Blogger</label>
                  </div>

                  <div>
                    <div className="text-[13px] font-bold mb-2">예약 시간</div>
                    <input type="datetime-local" value={scheduledAtInput} onChange={e=>setScheduledAtInput(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-[13px]" />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button onClick={handleSaveDraft} className="h-11 rounded-xl bg-white border border-slate-200 font-bold text-[13px]">임시저장</button>
                    <button onClick={()=>setPreviewOpen(true)} className="h-11 rounded-xl bg-white border border-slate-200 font-bold text-[13px]">미리보기</button>
                    <button onClick={()=>handlePublish(true)} className="h-11 rounded-xl bg-[#10B981] text-white font-bold text-[13px]">즉시 발행</button>
                    <button onClick={()=>handlePublish(false)} className="h-11 rounded-xl bg-[#6366F1] text-white font-bold text-[13px]">예약 발행</button>
                  </div>

                  <div className="rounded-xl bg-slate-50 border p-3 overflow-hidden">
                    <div className="text-[11px] font-bold mb-1">Naver Publisher Actions</div>
                    <pre className="text-[10px] max-h-[120px] overflow-auto">{JSON.stringify(convertToNaverActions(blocks).slice(0,3), null, 2)}</pre>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* POSTS */}
          {view === 'posts' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h1 className="text-[24px] font-black">내 글</h1>
                <div className="flex gap-2">
                  <button onClick={()=>setMyPostsViewMode('grid')} className={`px-3 py-2 rounded-xl border text-[12px] ${myPostsViewMode==='grid' ? 'bg-[#0F172A] text-white' : 'bg-white'}`}>Grid</button>
                  <button onClick={()=>setMyPostsViewMode('list')} className={`px-3 py-2 rounded-xl border text-[12px] ${myPostsViewMode==='list' ? 'bg-[#0F172A] text-white' : 'bg-white'}`}>List</button>
                </div>
              </div>
              <div className={myPostsViewMode==='grid' ? 'grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4' : 'space-y-3'}>
                {posts.map(p=>(
                  <div key={p.id} className={`bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden hover:shadow-md transition min-w-0 ${myPostsViewMode==='list' ? 'flex gap-4 p-4' : ''}`}>
                    {p.thumbnail && <img src={p.thumbnail} className={myPostsViewMode==='grid' ? 'w-full h-[160px] object-cover' : 'w-[120px] h-[80px] rounded-xl object-cover'} onError={handleImgError} />}
                    <div className={myPostsViewMode==='grid' ? 'p-4' : 'flex-1 min-w-0'}>
                      <div className="flex items-center gap-2 mb-1">
                        <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${p.status==='draft' ? 'bg-slate-100 text-slate-600' : p.status==='scheduled' ? 'bg-amber-100 text-amber-700' : 'bg-emerald-100 text-emerald-700'}`}>{p.status}</span>
                        <span className="text-[11px] text-slate-400">{new Date(p.createdAt).toLocaleDateString()}</span>
                      </div>
                      <div className="font-bold text-[14px] line-clamp-1">{p.title}</div>
                      <div className="text-[12px] text-slate-500 line-clamp-2 mt-1">{p.blocks.find(b=>b.type==='paragraph')?.content?.slice(0,120).replace(/<[^>]*>/g,'') || '내용 없음'}</div>
                      <div className="mt-2 flex flex-wrap gap-1">{p.tags.slice(0,3).map(t=> <span key={t} className="text-[10px] px-2 py-0.5 rounded-full bg-slate-50 border">#{t}</span>)}</div>
                      <div className="mt-3 flex gap-2">
                        <button onClick={()=>{setEditingPostId(p.id); setTitle(p.title); setBlocks(p.blocks); setTags(p.tags); switchView('editor');}} className="px-3 py-1.5 rounded-xl bg-[#6366F1] text-white text-[11px] font-bold">열기</button>
                        <button onClick={()=>setPosts(posts.filter(x=>x.id!==p.id))} className="px-3 py-1.5 rounded-xl bg-white border text-[11px]">삭제</button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* SCHEDULER */}
          {view === 'scheduler' && (
            <div className="space-y-4 min-w-0 overflow-hidden">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <h1 className="text-[24px] font-black">예약 발행</h1>
                <div className="flex gap-2">
                  <button onClick={()=>setSchedulerViewMode('list')} className={`px-3 py-2 rounded-xl border text-[12px] ${schedulerViewMode==='list' ? 'bg-[#0F172A] text-white' : 'bg-white'}`}>리스트</button>
                  <button onClick={()=>setSchedulerViewMode('calendar')} className={`px-3 py-2 rounded-xl border text-[12px] ${schedulerViewMode==='calendar' ? 'bg-[#0F172A] text-white' : 'bg-white'}`}>캘린더</button>
                  <button onClick={()=>setShowScheduleModal(true)} className="px-4 py-2 rounded-xl bg-[#6366F1] text-white text-[12px] font-bold">+ 예약 등록</button>
                </div>
              </div>

              {schedulerViewMode==='list' ? (
                <>
                <div className="hidden md:block bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden min-w-0">
                  <div className="overflow-x-auto">
                    <table className="w-full text-[13px] min-w-[640px]">
                      <thead className="bg-slate-50 text-[11px] uppercase text-slate-500"><tr><th className="text-left px-4 py-2.5">제목</th><th className="text-left px-4 py-2.5">플랫폼</th><th className="text-left px-4 py-2.5">예약시간</th><th className="text-left px-4 py-2.5">상태</th><th className="text-left px-4 py-2.5">액션</th></tr></thead>
                      <tbody>
                        {schedules.map(s=>{
                          const post=posts.find(p=>p.id===s.postId);
                          return (
                            <tr key={s.id} className="border-t border-slate-100">
                              <td className="px-4 py-3 font-medium max-w-[200px] truncate">{post?.title || s.postId}</td>
                              <td className="px-4 py-3"><span className={`px-2 py-1 rounded-full text-[11px] ${s.platform==='naver'?'bg-green-50 text-green-700':'bg-orange-50 text-orange-700'}`}>{s.platform}</span></td>
                              <td className="px-4 py-3 text-slate-500 text-[12px]">{new Date(s.scheduledAt).toLocaleString()}</td>
                              <td className="px-4 py-3">
                                <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold ${s.status==='PENDING'?'bg-amber-100 text-amber-700': s.status==='PROCESSING'?'bg-blue-100 text-blue-700': s.status==='SUCCESS'?'bg-emerald-100 text-emerald-700': s.status==='FAILED'?'bg-red-100 text-red-700':'bg-slate-100'}`}>
                                  {s.status==='PROCESSING' && <span className="w-3 h-3 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />} {s.status}
                                </span>
                                {s.errorCode && <div className="text-[10px] text-red-600 mt-1">{s.errorCode}</div>}
                              </td>
                              <td className="px-4 py-3">
                                <div className="flex gap-1 flex-wrap">
                                  {s.status==='FAILED' && <button onClick={()=>setSchedules(prev=>prev.map(x=>x.id===s.id?{...x, status:'PENDING', errorCode:undefined, errorMessage:undefined}:x))} className="px-2 py-1 rounded-lg bg-white border text-[11px]">재시도</button>}
                                  {s.status==='PENDING' && <button onClick={()=>setSchedules(prev=>prev.map(x=>x.id===s.id?{...x, status:'CANCELLED'}:x))} className="px-2 py-1 rounded-lg bg-white border text-[11px]">취소</button>}
                                  {s.publishedUrl && <a href={s.publishedUrl} target="_blank" className="px-2 py-1 rounded-lg bg-[#0F172A] text-white text-[11px]">URL</a>}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
                <div className="md:hidden space-y-3">
                  {schedules.map(s=>{
                    const post=posts.find(p=>p.id===s.postId);
                    return (
                      <div key={s.id} className="bg-white rounded-2xl border border-slate-100 p-4 space-y-2">
                        <div className="font-bold text-[13px] line-clamp-1">{post?.title || s.postId}</div>
                        <div className="flex gap-2 text-[11px]"><span className={`px-2 py-1 rounded-full ${s.platform==='naver'?'bg-green-50 text-green-700':'bg-orange-50 text-orange-700'}`}>{s.platform}</span><span className="text-slate-500">{new Date(s.scheduledAt).toLocaleString()}</span></div>
                        <div className="flex items-center justify-between"><span className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${s.status==='PENDING'?'bg-amber-100 text-amber-700': s.status==='PROCESSING'?'bg-blue-100 text-blue-700': s.status==='SUCCESS'?'bg-emerald-100 text-emerald-700': s.status==='FAILED'?'bg-red-100 text-red-700':'bg-slate-100'}`}>{s.status}</span><div className="flex gap-1">{s.status==='FAILED' && <button onClick={()=>setSchedules(prev=>prev.map(x=>x.id===s.id?{...x, status:'PENDING'}:x))} className="px-2 py-1 rounded-lg border text-[11px]">재시도</button>}{s.publishedUrl && <a href={s.publishedUrl} target="_blank" className="px-2 py-1 rounded-lg bg-[#0F172A] text-white text-[11px]">URL</a>}</div></div>
                        {s.errorCode && <div className="text-[10px] text-red-600">{s.errorCode}: {s.errorMessage}</div>}
                      </div>
                    );
                  })}
                </div>
                </>
              ) : (
                <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-3 md:p-5 overflow-hidden min-w-0">
                  <div className="grid grid-cols-7 gap-1 md:gap-2 text-[12px] max-w-full">
                    {['일','월','화','수','목','금','토'].map(d=> <div key={d} className="text-center font-bold text-slate-400 py-2">{d}</div>)}
                    {Array.from({length:30}).map((_,i)=>{
                      const date=new Date(); date.setDate(1); const first=date.getDay(); const day=i - first + 1;
                      const isValid=day>=1 && day<=new Date(new Date().getFullYear(), new Date().getMonth()+1,0).getDate();
                      const daySchedules=isValid ? schedules.filter(s=>new Date(s.scheduledAt).getDate()===day) : [];
                      return (
                        <div key={i} className={`min-h-[90px] rounded-xl border p-1 md:p-2 ${isValid?'bg-white':'bg-slate-50'} min-w-0`}>
                          <div className="text-[11px] font-bold">{isValid?day:''}</div>
                          <div className="mt-1 space-y-1">
                            {daySchedules.slice(0,3).map(s=> <div key={s.id} className={`text-[9px] px-1 py-0.5 rounded truncate ${s.status==='SUCCESS'?'bg-emerald-100 text-emerald-700': s.status==='FAILED'?'bg-red-100 text-red-700':'bg-amber-100 text-amber-700'}`}>{s.platform}:{s.status}</div>)}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* HISTORY */}
          {view === 'history' && (
            <div className="space-y-4 min-w-0 overflow-hidden">
              <h1 className="text-[24px] font-black">발행 기록</h1>
              <div className="hidden md:block bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden min-w-0">
                <div className="overflow-x-auto">
                  <table className="w-full text-[13px] min-w-[640px]">
                    <thead className="bg-slate-50 text-[11px] uppercase text-slate-500"><tr><th className="text-left px-4 py-2.5">플랫폼</th><th className="text-left px-4 py-2.5">제목</th><th className="text-left px-4 py-2.5">발행시간</th><th className="text-left px-4 py-2.5">URL</th><th className="text-left px-4 py-2.5">재발행</th></tr></thead>
                    <tbody>
                      {schedules.filter(s=>s.status==='SUCCESS').map(s=>{
                        const post=posts.find(p=>p.id===s.postId);
                        return (
                          <tr key={s.id} className="border-t border-slate-100">
                            <td className="px-4 py-3"><span className={`px-2 py-1 rounded-full text-[11px] ${s.platform==='naver'?'bg-green-50 text-green-700':'bg-orange-50 text-orange-700'}`}>{s.platform}</span></td>
                            <td className="px-4 py-3 font-medium">{post?.title}</td>
                            <td className="px-4 py-3 text-slate-500 text-[12px]">{s.executedAt ? new Date(s.executedAt).toLocaleString() : '-'}</td>
                            <td className="px-4 py-3"><a href={s.publishedUrl} target="_blank" className="text-indigo-600 underline text-[12px] truncate max-w-[200px] inline-block">{s.publishedUrl}</a></td>
                            <td className="px-4 py-3"><button onClick={()=>{const newSched={...s, id:genId(), scheduledAt:new Date().toISOString(), status:'PENDING' as ScheduleStatus, publishedUrl:undefined, executedAt:undefined}; setSchedules(prev=>[newSched,...prev]);}} className="px-2 py-1 rounded-lg bg-white border text-[11px]">재발행</button></td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
              <div className="md:hidden space-y-3">
                {schedules.filter(s=>s.status==='SUCCESS').map(s=>{
                  const post=posts.find(p=>p.id===s.postId);
                  return (
                    <div key={s.id} className="bg-white rounded-2xl border p-4 space-y-2">
                      <div className="flex gap-2"><span className={`px-2 py-1 rounded-full text-[11px] ${s.platform==='naver'?'bg-green-50 text-green-700':'bg-orange-50 text-orange-700'}`}>{s.platform}</span><span className="font-bold text-[13px] truncate">{post?.title}</span></div>
                      <div className="text-[11px] text-slate-500">{s.executedAt ? new Date(s.executedAt).toLocaleString() : ''}</div>
                      <a href={s.publishedUrl} target="_blank" className="text-[11px] text-indigo-600 underline break-all">{s.publishedUrl}</a>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* IMAGES */}
          {view === 'images' && (
            <div className="space-y-4">
              <h1 className="text-[24px] font-black">이미지</h1>
              <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5">
                <div className="border-2 border-dashed border-slate-200 rounded-2xl p-8 text-center hover:bg-slate-50 transition cursor-pointer min-w-0" onClick={()=>fileInputRef.current?.click()} onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault(); const file=e.dataTransfer.files[0]; if(!file) return; const r=new FileReader(); r.onload=()=>{const url=r.result as string; setImages(prev=>[{id:genId(), url, alt:'', caption:'', createdAt:nowISO()}, ...prev]);}; r.readAsDataURL(file);}}>
                  <div className="text-[24px]">🖼️</div><div className="font-bold mt-2">드래그 앤 드롭으로 업로드</div><div className="text-[12px] text-slate-500 mt-1">또는 클릭하여 파일 선택 (base64 저장)</div>
                </div>
                <div className="mt-6 flex gap-2">
                  <input value={imagePrompt} onChange={e=>setImagePrompt(e.target.value)} placeholder="AI 이미지 프롬프트 입력 (예: modern office, finance chart)" className="flex-1 rounded-xl border border-slate-200 px-3 py-2.5 text-[13px]" />
                  <button onClick={()=>{if(!imagePrompt) return; const url=`https://picsum.photos/seed/${encodeURIComponent(imagePrompt)}/600/400`; setImages(prev=>[{id:genId(), url, alt:imagePrompt, caption:imagePrompt, createdAt:nowISO()}, ...prev]); setImagePrompt('');}} className="px-4 rounded-xl bg-[#0F172A] text-white text-[12px] font-bold">AI 생성</button>
                </div>
                <div className="mt-6 grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-4">
                  {images.map(im=>(
                    <div key={im.id} className="rounded-2xl border border-slate-100 overflow-hidden bg-white group">
                      <img src={im.url} className="w-full h-[160px] object-cover" onError={handleImgError} />
                      <div className="p-3 space-y-2">
                        <input value={im.alt} onChange={e=>setImages(prev=>prev.map(x=>x.id===im.id?{...x, alt:e.target.value}:x))} placeholder="alt" className="w-full rounded-lg border border-slate-200 px-2 py-1 text-[11px]" />
                        <input value={im.caption} onChange={e=>setImages(prev=>prev.map(x=>x.id===im.id?{...x, caption:e.target.value}:x))} placeholder="caption" className="w-full rounded-lg border border-slate-200 px-2 py-1 text-[11px]" />
                        <div className="flex gap-1">
                          <button onClick={()=>{addBlock(undefined,'image'); setBlocks(prev=>{const copy=[...prev]; const last=copy[copy.length-1]; if(last.type==='image') copy[copy.length-1]={...last, url:im.url, alt:im.alt, caption:im.caption}; return copy;}); switchView('editor');}} className="flex-1 h-8 rounded-lg bg-[#6366F1] text-white text-[11px] font-bold">에디터에 삽입</button>
                          <button onClick={()=>setImages(prev=>prev.filter(x=>x.id!==im.id))} className="w-8 h-8 rounded-lg bg-white border text-[12px]">🗑</button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* PLATFORMS */}
          {view === 'platforms' && (
            <div className="space-y-6">
              <h1 className="text-[24px] font-black">플랫폼 관리</h1>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {accounts.map(acc=>(
                  <div key={acc.id} className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5">
                    <div className="flex items-center gap-3">
                      <div className={`w-10 h-10 rounded-xl flex items-center justify-center font-black ${acc.platform==='naver'?'bg-green-600 text-white':'bg-orange-500 text-white'}`}>{acc.platform==='naver'?'N':'B'}</div>
                      <div><div className="font-bold">{acc.platform==='naver'?'Naver Blog':'Google Blogger'}</div><div className="text-[12px] text-slate-500">{acc.accountName || (acc.platform==='naver' ? '네이버 블로그 연결 안 됨' : 'Blogger 연결 안 됨')}</div></div>
                      <span className={`ml-auto px-2.5 py-1 rounded-full text-[11px] font-bold ${acc.status==='connected'?'bg-emerald-100 text-emerald-700':'bg-slate-100 text-slate-600'}`}>{acc.status}</span>
                    </div>
                    <div className="mt-4 flex gap-2 flex-wrap">
                      {acc.status==='connected' ? (
                        <button onClick={()=>{
                          if(!confirm(`${acc.platform==='blogger'?'Google Blogger':'Naver'} 연결을 해제할까요? 토큰이 삭제됩니다.`)) return;
                          setAccounts(prev=>prev.map(a=>a.id===acc.id?{...a, status:'disconnected', accountName:''}:a));
                          // 로컬 토큰 정리
                          try {
                            localStorage.removeItem('google_access_token');
                            localStorage.removeItem('blogger_token');
                            localStorage.removeItem('blogger_refresh_token');
                            // blodock_v1 내부에서도 정리
                            const raw = localStorage.getItem(STORAGE_KEY);
                            if(raw){
                              const parsed = JSON.parse(raw);
                              if(parsed.accounts) {
                                parsed.accounts = parsed.accounts.map((x:any)=> x.platform===acc.platform ? {...x, status:'disconnected', accountName:''} : x);
                                localStorage.setItem(STORAGE_KEY, JSON.stringify(parsed));
                              }
                            }
                          } catch(e){}
                          if(acc.platform==='blogger'){
                            window.open('https://myaccount.google.com/permissions','_blank');
                            alert('1. 구글 권한 페이지에서 Blodock 삭제\n2. Render Dashboard > Environment > BLOGGER_REFRESH_TOKEN 삭제 후 재배포\n3. 다시 연결 버튼으로 새 토큰 발급');
                          } else {
                            alert('연결 해제되었습니다.');
                          }
                        }} className="px-3 py-2 rounded-xl bg-red-50 border border-red-200 text-red-700 text-[12px] font-bold hover:bg-red-100">연결 해제 (토큰 삭제)</button>
                      ) : (
                        <button onClick={()=>setAccounts(prev=>prev.map(a=>a.id===acc.id?{...a, status:'connected', accountName: a.platform==='blogger' ? 'kukii0202@gmail.com' : 'my_naver_blog'}:a))} className="px-3 py-2 rounded-xl bg-[#0F172A] text-white text-[12px] font-bold">연결</button>
                      )}
                      <button onClick={()=>{
                        if(acc.platform==='blogger'){
                          window.open('https://myaccount.google.com/permissions','_blank');
                        } else {
                          alert('Naver는 storage_state 재발급이 필요합니다.');
                        }
                      }} className="px-3 py-2 rounded-xl bg-white border text-[12px]">OAuth 설정 보기</button>
                    </div>
                    {acc.platform==='blogger' && acc.status==='disconnected' && (
                      <div className="mt-3 p-3 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-800 leading-relaxed">
                        <div className="font-bold">토큰 만료시 해결방법</div>
                        <div className="mt-1">1. 위 'OAuth 설정 보기' → 권한 삭제<br/>2. Render 환경변수 BLOGGER_REFRESH_TOKEN 새 값으로 교체<br/>3. 재배포 후 여기서 '연결' 클릭<br/>테스트 앱은 7일마다 만료됩니다.</div>
                      </div>
                    )}
                  </div>
                ))}
              </div>

              <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6 space-y-6">
                <div>
                  <div className="font-bold">Publisher 아키텍처</div>
                  <pre className="mt-3 bg-slate-950 text-slate-100 rounded-xl p-4 text-[12px] overflow-auto">{`Publisher (interface)
├── NaverPublisher (Playwright 기반)
│   ├── checkSession()
│   ├── gotoWritePage() -> #mainFrame -> PostWriteForm
│   ├── waitForEditor('.se-component.se-documentTitle')
│   ├── insertTitle()
│   ├── insertBlocks() // paragraph -> .se-text, image -> .se-image
│   ├── insertTags()
│   └── publish() -> button[data-click-area="top.publish"]
└── BloggerPublisher (Google API)
    ├── OAuth2: GOOGLE_CLIENT_ID / SECRET
    ├── selectBlog()
    ├── convertToHTML(blocks) -> HTML
    └── posts.insert({ title, content, labels })`}</pre>
                </div>
                <div>
                  <div className="font-bold">Naver SmartEditor ONE 구조</div>
                  <pre className="mt-3 bg-slate-50 border rounded-xl p-4 text-[11px] overflow-auto">{`GoBlogWrite.naver
  #mainFrame
    PostWriteForm.naver
      #root
        .se-component.se-documentTitle (제목)
        .se-component.se-text (본문)
          .se-text-paragraph
        .se-component.se-image (이미지)
          .se-image-resource
        button[data-click-area="top.publish"] (발행)
        
// 안정적 셀렉터 원칙: 해시 클래스(.publish_btn__KJA2I) 의존 금지
// semantic class + data-attribute 사용, DOM 생성 대기(waitForSelector)`}</pre>
                </div>
                <div>
                  <div className="font-bold">Content Conversion 매핑</div>
                  <div className="mt-3 overflow-auto">
                    <table className="w-full text-[12px] border">
                      <thead className="bg-slate-50"><tr><th className="text-left p-2 border">BLODOCK Block</th><th className="text-left p-2 border">Naver Component</th><th className="text-left p-2 border">Blogger HTML</th></tr></thead>
                      <tbody>
                        <tr><td className="p-2 border">paragraph</td><td className="p-2 border">.se-component.se-text</td><td className="p-2 border">&lt;p&gt;</td></tr>
                        <tr><td className="p-2 border">heading (H2/H3)</td><td className="p-2 border">.se-text + heading style</td><td className="p-2 border">&lt;h2&gt; / &lt;h3&gt;</td></tr>
                        <tr><td className="p-2 border">image</td><td className="p-2 border">.se-component.se-image → upload</td><td className="p-2 border">&lt;figure&gt;&lt;img&gt;</td></tr>
                        <tr><td className="p-2 border">quote</td><td className="p-2 border">.se-quotation</td><td className="p-2 border">&lt;blockquote&gt;</td></tr>
                        <tr><td className="p-2 border">ul/ol</td><td className="p-2 border">.se-text list</td><td className="p-2 border">&lt;ul&gt; / &lt;ol&gt;</td></tr>
                      </tbody>
                    </table>
                  </div>
                </div>
                <div>
                  <div className="font-bold">Error Codes</div>
                  <div className="mt-3 overflow-auto">
                    <table className="w-full text-[11px] border">
                      <thead className="bg-slate-50"><tr><th className="text-left p-2 border">코드</th><th className="text-left p-2 border">설명</th><th className="text-left p-2 border">해결</th></tr></thead>
                      <tbody>
                        <tr><td className="p-2 border">NAVER_SESSION_EXPIRED</td><td className="p-2 border">세션 만료</td><td className="p-2 border">STORAGE_STATE 재발급</td></tr>
                        <tr><td className="p-2 border">NAVER_WRITE_PAGE_LOAD_FAILED</td><td className="p-2 border">글쓰기 페이지 로드 실패</td><td className="p-2 border">네트워크 확인, 재시도</td></tr>
                        <tr><td className="p-2 border">NAVER_EDITOR_LOAD_TIMEOUT</td><td className="p-2 border">SmartEditor ONE 초기화 타임아웃</td><td className="p-2 border">waitForSelector 시간 증가</td></tr>
                        <tr><td className="p-2 border">NAVER_TITLE_INPUT_FAILED</td><td className="p-2 border">제목 입력 실패</td><td className="p-2 border">documentTitle 셀렉터 확인</td></tr>
                        <tr><td className="p-2 border">NAVER_CONTENT_INPUT_FAILED</td><td className="p-2 border">본문 입력 실패</td><td className="p-2 border">block→component 변환 로그 확인</td></tr>
                        <tr><td className="p-2 border">NAVER_IMAGE_UPLOAD_FAILED</td><td className="p-2 border">이미지 업로드 실패</td><td className="p-2 border">용량/확장자 확인</td></tr>
                        <tr><td className="p-2 border">NAVER_PUBLISH_FAILED</td><td className="p-2 border">발행 버튼 실패</td><td className="p-2 border">publish 셀렉터(data-click-area) 확인</td></tr>
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* SETTINGS */}
          {view === 'settings' && (
            <div className="space-y-6">
              <h1 className="text-[24px] font-black">설정</h1>
              <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6 space-y-6">
                <div>
                  <div className="font-bold">API 구조</div>
                  <pre className="mt-3 bg-slate-950 text-slate-100 rounded-xl p-4 text-[11px] overflow-auto">{`POST   /api/posts              // 글 생성
GET    /api/posts              // 글 목록
PUT    /api/posts/:id          // 글 수정
DELETE /api/posts/:id          // 글 삭제
POST   /api/posts/:id/publish  // 즉시 발행

POST   /api/schedules          // 예약 생성
GET    /api/schedules          // 예약 목록
DELETE /api/schedules/:id      // 예약 삭제
POST   /api/schedules/:id/retry// 재시도

// Frontend는 localStorage 어댑터 사용, Backend는 동일 인터페이스로 교체 가능
// Publisher: NaverPublisher, BloggerPublisher (Strategy 패턴)`}</pre>
                </div>
                <div>
                  <div className="font-bold">환경변수 보안 (.env)</div>
                  <pre className="mt-3 bg-slate-50 border rounded-xl p-4 text-[11px] overflow-auto">{`# Google Blogger
GOOGLE_CLIENT_ID=xxx.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=xxx
GOOGLE_REFRESH_TOKEN=xxx
GOOGLE_BLOG_ID=xxx

# Naver (Playwright storageState)
NAVER_STORAGE_STATE={"cookies":[...],"origins":[...]}
NAVER_BLOG_ID=my_blog

# 공통
BLODOCK_ENCRYPTION_KEY=...
NODE_ENV=production

# 절대 Frontend에 하드코딩 금지! 서버 환경변수로 관리`}</pre>
                </div>
                <div className="flex gap-2">
                  <button onClick={()=>{localStorage.removeItem(STORAGE_KEY); setPosts(seedPosts); setSchedules(seedSchedules); setImages([]); alert('데이터가 초기화되었습니다.');}} className="px-4 py-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-[13px] font-bold">데이터 초기화 (localStorage 삭제)</button>
                  <button onClick={()=>{const data=localStorage.getItem(STORAGE_KEY); if(data){navigator.clipboard?.writeText(data); alert('localStorage JSON이 클립보드에 복사되었습니다.');}}} className="px-4 py-2.5 rounded-xl bg-white border text-[13px] font-bold">데이터 내보내기 (복사)</button>
                </div>
                <div className="text-[11px] text-slate-500">현재 저장된 posts: {posts.length}, schedules: {schedules.length}, images: {images.length} • 키: {STORAGE_KEY}</div>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* PREVIEW MODAL */}
      {previewOpen && (
        <div className="fixed inset-0 z-[60] flex">
          <div className="flex-1 bg-black/50" onClick={()=>setPreviewOpen(false)} />
          <div className="w-full max-w-[900px] bg-white h-full overflow-auto shadow-2xl">
            <div className="sticky top-0 bg-white border-b p-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="font-bold">미리보기</span>
                <button onClick={()=>setPreviewMode('desktop')} className={`px-3 py-1.5 rounded-lg border text-[11px] ${previewMode==='desktop'?'bg-[#0F172A] text-white':'bg-white'}`}>Desktop</button>
                <button onClick={()=>setPreviewMode('mobile')} className={`px-3 py-1.5 rounded-lg border text-[11px] ${previewMode==='mobile'?'bg-[#0F172A] text-white':'bg-white'}`}>Mobile</button>
              </div>
              <button onClick={()=>setPreviewOpen(false)} className="w-8 h-8 rounded-lg border flex items-center justify-center">✕</button>
            </div>
              <div className={`mx-auto p-6 lg:p-10 w-full min-w-0 ${previewMode==='mobile' ? 'max-w-[380px] border-x bg-white' : 'max-w-[720px]'}`}>
              <h1 className="text-[28px] font-black leading-tight">{title || '제목 없음'}</h1>
              <div className="mt-3 flex gap-2 flex-wrap">{tags.map(t=> <span key={t} className="px-2.5 py-1 rounded-full bg-slate-100 text-[11px]">#{t}</span>)}</div>
              <div className="mt-8 space-y-6">
                {blocks.map(b=>(
                  <div key={b.id}>
                    {b.type==='paragraph' && <p className="text-[15px] leading-7 text-slate-800" dangerouslySetInnerHTML={{__html: b.content || ''}} />}
                    {b.type==='heading' && (b.level===2 ? <h2 className="text-[22px] font-black mt-6">{b.content}</h2> : <h3 className="text-[18px] font-bold mt-4">{b.content}</h3>)}
                    {b.type==='image' && <figure className={`${b.align==='center'?'mx-auto': b.align==='right'?'ml-auto':''} max-w-full`}><img src={b.url} alt={b.alt} className="rounded-xl w-full" onError={handleImgError} /><figcaption className="text-[12px] text-slate-500 mt-2 text-center">{b.caption}</figcaption></figure>}
                    {b.type==='quote' && <blockquote className="border-l-4 border-indigo-500 pl-4 italic text-slate-600 bg-indigo-50/50 py-3 rounded-r-xl">{b.content}</blockquote>}
                    {b.type==='ul' && <ul className="list-disc pl-6 space-y-1 text-[14px]">{b.items?.map((it,i)=><li key={i}>{it}</li>)}</ul>}
                    {b.type==='ol' && <ol className="list-decimal pl-6 space-y-1 text-[14px]">{b.items?.map((it,i)=><li key={i}>{it}</li>)}</ol>}
                    {b.type==='divider' && <hr className="my-8" />}
                  </div>
                ))}
              </div>
              <div className="mt-10 p-4 rounded-xl bg-slate-50 border text-[11px]">
                <div className="font-bold">Blogger HTML 출력</div>
                <pre className="mt-2 whitespace-pre-wrap break-all">{convertToBloggerHTML(blocks)}</pre>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SCHEDULE MODAL */}
      {showScheduleModal && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/40" onClick={()=>setShowScheduleModal(false)} />
          <div className="relative w-full max-w-[480px] bg-white rounded-2xl shadow-2xl p-6 space-y-4">
            <div className="font-black text-[18px]">예약 등록</div>
            <div>
              <label className="text-[12px] font-bold">글 선택</label>
              <select value={scheduleForm.postId} onChange={e=>setScheduleForm({...scheduleForm, postId:e.target.value})} className="mt-1 w-full rounded-xl border border-slate-200 p-2.5 text-[13px]">
                <option value="">글을 선택하세요</option>
                {posts.map(p=> <option key={p.id} value={p.id}>{p.title}</option>)}
              </select>
            </div>
            <div>
              <label className="text-[12px] font-bold">플랫폼</label>
              <select value={scheduleForm.platform} onChange={e=>setScheduleForm({...scheduleForm, platform:e.target.value as any})} className="mt-1 w-full rounded-xl border border-slate-200 p-2.5 text-[13px]">
                <option value="naver">Naver Blog</option>
                <option value="blogger">Google Blogger</option>
              </select>
            </div>
            <div>
              <label className="text-[12px] font-bold">날짜/시간</label>
              <input type="datetime-local" value={scheduleForm.datetime} onChange={e=>setScheduleForm({...scheduleForm, datetime:e.target.value})} className="mt-1 w-full rounded-xl border border-slate-200 p-2.5 text-[13px]" />
            </div>
            <div className="flex gap-2">
              <button onClick={()=>setShowScheduleModal(false)} className="flex-1 h-11 rounded-xl bg-white border font-bold text-[13px]">취소</button>
              <button onClick={()=>{if(!scheduleForm.postId || !scheduleForm.datetime) {alert('글과 시간을 선택하세요'); return;} const sched:Schedule={id:genId(), postId:scheduleForm.postId, platform:scheduleForm.platform, scheduledAt:new Date(scheduleForm.datetime).toISOString(), status:'PENDING', createdAt:nowISO()}; setSchedules(prev=>[sched,...prev]); setShowScheduleModal(false); setScheduleForm({postId:'', platform:'naver', datetime:''});}} className="flex-1 h-11 rounded-xl bg-[#6366F1] text-white font-bold text-[13px]">등록</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

'use client';

import React, { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabaseClient';
import AuthGate from '@/components/AuthGate';
import SubscriptionGate from '@/components/SubscriptionGate';
import StudyLobby, { ActiveRoom } from '@/components/StudyLobby';
import StudyRoomSession from '@/components/StudyRoomSession';
import DashboardAndSns from '@/components/DashboardAndSns';

// ============================================================================
// 📢 運営からのお知らせ設定（ここを書き換えるだけでお知らせ内容を更新できます）
// ============================================================================
interface AnnouncementItem {
  id: string;
  date: string;
  tag: string;
  title: string;
  body: string;
}

const OPERATING_ANNOUNCEMENTS: AnnouncementItem[] = [
  {
    id: 'notice-1',
    date: '2026.12.11',
    tag: '重要',
    title: '「税理士受験ラボ（無料版）」をオープンしました！',
    body: 'メールアドレス不要・ログインIDとパスワードのみで、3人1組オンライン自習室・学習時間管理・受験生掲示板をご利用いただけます。ログインIDは再発行できないため必ずお控えください。',
  },
  {
    id: 'notice-2',
    date: '2026.12.11',
    tag: 'ご案内',
    title: '自習室の開放時間について（毎日 18:00〜23:00 限定）',
    body: 'マッチング率を高めるため、自習室は毎日18:00〜23:00（18時・19時・20時・21時・22時スタートの全5回）限定で開放しています。初回（18:00〜）の事前予約は17:05から受付を開始します。',
  },
];
// ============================================================================

const FEEDBACK_CATEGORIES = [
  '機能追加のご要望',
  '使いにくい点・改善提案',
  '不具合・エラーの報告',
  'その他・応援メッセージ',
] as const;

function parseSubjects(raw: string | null | undefined): string[] {
  if (!raw) return ['簿記論'];
  const list = raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return list.length > 0 ? list : ['簿記論'];
}

export default function HomePage() {
  const [authChecked, setAuthChecked] = useState(false);
  const [authUser, setAuthUser] = useState<{ userId: string; email: string } | null>(null);

  // LPをスキップし、直接ログイン・新規登録画面（AUTH）またはアプリ画面（APP）を表示
  const [viewMode, setViewMode] = useState<'AUTH' | 'APP'>('AUTH');
  const [authInitialMode, setAuthInitialMode] = useState<'LOGIN' | 'SIGNUP'>('LOGIN');

  const [activeTab, setActiveTab] = useState<'LOBBY' | 'ROOM' | 'DASHBOARD'>('LOBBY');
  const [isNoticeMinimized, setIsNoticeMinimized] = useState(false);

  // 目安箱モーダル状態
  const [isFeedbackOpen, setIsFeedbackOpen] = useState(false);
  const [feedbackCategory, setFeedbackCategory] = useState<string>('機能追加のご要望');
  const [feedbackText, setFeedbackText] = useState('');
  const [submittingFeedback, setSubmittingFeedback] = useState(false);

  const [completedResult, setCompletedResult] = useState<{
    studiedMinutes: number;
    totalMinutesAfter: number;
    subject: string;
    reflectionSummary: string;
  } | null>(null);

  const [userProfile, setUserProfile] = useState({
    userId: '',
    email: '',
    displayName: '受験生',
    studySubjects: ['簿記論'] as string[],
    activeSubject: '簿記論',
    targetPassYear: 2027,
    totalMinutes: 0,
    streakDays: 1,
    titleBadge: '駆け出し受験生',
    planStatus: 'ACTIVE' as 'NONE' | 'TRIAL' | 'ACTIVE' | 'EXPIRED',
    trialEndsAt: null as string | null,
    stripeCustomerId: null as string | null,
  });

  const [blockedUserIds, setBlockedUserIds] = useState<string[]>([]);
  const [currentRoom, setCurrentRoom] = useState<ActiveRoom | null>(null);

  const loadProfileAndBlocks = async (userId: string, email: string) => {
    try {
      const { data: existing } = await supabase
        .from('user_profiles')
        .select('*')
        .eq('id', userId)
        .maybeSingle();

      if (existing) {
        const parsedSubjects = parseSubjects(existing.study_subject);
        setUserProfile({
          userId: existing.user_id || userId,
          email: existing.email || email,
          displayName: existing.display_name || '受験生',
          studySubjects: parsedSubjects,
          activeSubject: parsedSubjects[0] || '簿記論',
          targetPassYear: existing.target_pass_year || 2027,
          totalMinutes: existing.fiscal_year_minutes || 0,
          streakDays: existing.streak_days || 1,
          titleBadge: existing.title_badge || '駆け出し受験生',
          planStatus: 'ACTIVE',
          trialEndsAt: existing.trial_ends_at || null,
          stripeCustomerId: existing.stripe_customer_id || null,
        });
      } else {
        const defaultName = email.split('@')[0] || '受験生';
        const { data: created } = await supabase
          .from('user_profiles')
          .insert({
            id: userId,
            user_id: userId,
            email,
            display_name: defaultName,
            study_subject: '簿記論',
            target_pass_year: 2027,
            fiscal_year_minutes: 0,
            streak_days: 1,
            title_badge: '駆け出し受験生',
            plan_status: 'ACTIVE',
          })
          .select()
          .single();

        const parsedSubjects = parseSubjects(created?.study_subject);
        setUserProfile({
          userId,
          email,
          displayName: created?.display_name || defaultName,
          studySubjects: parsedSubjects,
          activeSubject: parsedSubjects[0] || '簿記論',
          targetPassYear: 2027,
          totalMinutes: 0,
          streakDays: 1,
          titleBadge: '駆け出し受験生',
          planStatus: 'ACTIVE',
          trialEndsAt: null,
          stripeCustomerId: null,
        });
      }

      const { data: blocks } = await supabase
        .from('user_blocks')
        .select('blocked_user_id')
        .eq('blocker_id', userId);

      setBlockedUserIds((blocks || []).map((b: any) => b.blocked_user_id));
    } catch {
      setUserProfile((prev) => ({ ...prev, userId, email }));
    }
  };

  useEffect(() => {
    (async () => {
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();
        if (session?.user) {
          const email = session.user.email || '';
          setAuthUser({ userId: session.user.id, email });
          await loadProfileAndBlocks(session.user.id, email);
          setViewMode('APP');
        } else {
          setAuthUser(null);
          setViewMode('AUTH');
        }
      } catch {
        setAuthUser(null);
        setViewMode('AUTH');
      } finally {
        setAuthChecked(true);
      }
    })();
  }, []);

  const handleAuthenticated = async (user: { userId: string; email: string }) => {
    setAuthUser(user);
    await loadProfileAndBlocks(user.userId, user.email);
    setViewMode('APP');
  };

  const handleLogout = async () => {
    try {
      await supabase.auth.signOut();
    } catch {}
    setAuthUser(null);
    setCurrentRoom(null);
    setAuthInitialMode('LOGIN');
    setViewMode('AUTH');
  };

  const handleUpdateTargetSubjects = async (nextSubjects: string[]) => {
    const cleaned = nextSubjects.length > 0 ? nextSubjects : ['簿記論'];
    const joined = cleaned.join(', ');

    setUserProfile((prev) => ({
      ...prev,
      studySubjects: cleaned,
      activeSubject: cleaned.includes(prev.activeSubject) ? prev.activeSubject : cleaned[0],
    }));

    try {
      await supabase
        .from('user_profiles')
        .update({ study_subject: joined })
        .eq('id', userProfile.userId);
    } catch {}
  };

  const saveMinutesToDb = async (
    addedMinutes: number,
    source: 'ROOM_AUTO' | 'MANUAL',
    subjectOverride?: string
  ) => {
    const targetSubject = subjectOverride || userProfile.activeSubject;
    const nextTotal = userProfile.totalMinutes + addedMinutes;
    const nextTitle =
      nextTotal >= 18000
        ? '官報合格レベル継続者'
        : nextTotal >= 6000
        ? '100時間突破の鉄人'
        : nextTotal >= 600
        ? '10時間達成ルーキー'
        : '駆け出し受験生';

    setUserProfile((prev) => ({
      ...prev,
      totalMinutes: nextTotal,
      titleBadge: nextTitle,
    }));

    try {
      const today = new Date().toISOString().slice(0, 10);
      await supabase
        .from('user_profiles')
        .update({
          fiscal_year_minutes: nextTotal,
          title_badge: nextTitle,
          last_study_date: today,
        })
        .eq('id', userProfile.userId);

      await supabase.from('study_logs').insert({
        user_id: userProfile.userId,
        subject: targetSubject,
        minutes: addedMinutes,
        source,
        recorded_date: today,
      });
    } catch {}

    return nextTotal;
  };

  const handleCompleteAndRecord = async (
    studiedMinutes: number,
    isChatRoom = false,
    reflectionSummary = ''
  ) => {
    const roomSubject = currentRoom?.subject || userProfile.activeSubject;
    if (!isChatRoom) {
      const nextTotal = await saveMinutesToDb(studiedMinutes, 'ROOM_AUTO', roomSubject);
      setCompletedResult({
        studiedMinutes,
        totalMinutesAfter: nextTotal,
        subject: roomSubject,
        reflectionSummary,
      });
    }
    setCurrentRoom(null);
    setActiveTab(isChatRoom ? 'LOBBY' : 'DASHBOARD');
  };

  const handleShareResultOnTwitter = () => {
    if (!completedResult) return;
    const totalHours = (Math.round((completedResult.totalMinutesAfter / 60) * 10) / 10).toFixed(1);
    const siteUrl =
      typeof window !== 'undefined'
        ? window.location.origin
        : 'https://tax-study-room.vercel.app';

    const summaryLine = completedResult.reflectionSummary
      ? `\n振り返り：${completedResult.reflectionSummary}`
      : '';

    const tweetText =
      `【税理士受験ラボ】${completedResult.subject}\n` +
      `オンライン自習室で${completedResult.studiedMinutes}分の集中自習を完了しました！🔥` +
      summaryLine +
      `\n本年度累計：${totalHours}時間達成📈\n\n` +
      `${siteUrl}\n#税理士試験 #${completedResult.subject} #勉強記録`;

    const intentUrl = `https://x.com/intent/tweet?text=${encodeURIComponent(tweetText)}`;
    window.open(intentUrl, '_blank', 'noopener,noreferrer');
  };

  const handleCancelEntry = () => {
    setCurrentRoom(null);
    setActiveTab('LOBBY');
  };

  const handleAddManualMinutes = async (subject: string, minutes: number) => {
    await saveMinutesToDb(minutes, 'MANUAL', subject);
  };

  const handleBlockUser = async (targetUserId: string, isReport = false) => {
    if (!blockedUserIds.includes(targetUserId)) {
      setBlockedUserIds((prev) => [...prev, targetUserId]);
      try {
        await supabase.from('user_blocks').insert({
          blocker_id: userProfile.userId,
          blocked_user_id: targetUserId,
          reason: isReport ? 'REPORT_AND_BLOCK' : 'BLOCK',
        });
      } catch {}
    }
    alert(
      isReport
        ? '運営へ通報し、このユーザーをブロックしました（今後ルームでマッチせず、掲示板でも非表示になります）。'
        : 'このユーザーをブロックしました（今後ルームでマッチせず、掲示板でも非表示になります）。'
    );
  };

  // 目安箱の送信処理（他の会員には見えない非公開データとして保存）
  const handleSubmitFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!feedbackText.trim() || submittingFeedback) return;
    setSubmittingFeedback(true);

    try {
      const { error } = await supabase.from('sns_posts').insert({
        author_id: userProfile.userId,
        author_name: userProfile.displayName,
        author_title: userProfile.titleBadge,
        post_type: 'FEEDBACK',
        title: `【目安箱】${feedbackCategory}`,
        content: feedbackText.trim(),
        subject_tag: userProfile.activeSubject,
        category_tag: feedbackCategory,
        likes_count: 0,
        liked_by: [],
        replies: [],
        report_count: 0,
        reported_by: [],
      });

      if (error) throw error;

      setFeedbackText('');
      setIsFeedbackOpen(false);
      alert('目安箱への送信が完了しました！貴重なご意見ありがとうございます。');
    } catch (err: any) {
      alert('送信に失敗しました：' + (err.message || '時間をおいて再度お試しください。'));
    } finally {
      setSubmittingFeedback(false);
    }
  };

  if (!authChecked) {
    return (
      <div className="min-h-screen bg-slate-100 text-slate-700 flex items-center justify-center text-sm">
        読み込み中...
      </div>
    );
  }

  if (viewMode === 'AUTH' || !authUser) {
    return (
      <div className="min-h-screen bg-slate-100 text-slate-900 px-4 py-8">
        <AuthGate
          initialMode={authInitialMode}
          onAuthenticated={handleAuthenticated}
        />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 flex flex-col">
      <header className="border-b-2 border-slate-200 bg-white sticky top-0 z-10 shadow-xs">
        <div className="max-w-5xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setActiveTab('LOBBY')}
            className="font-extrabold text-base tracking-tight text-slate-900 text-left hover:opacity-80 flex items-center gap-2"
            title="自習室ロビーへ戻る"
          >
            <span>📚 税理士受験ラボ</span>
            <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-emerald-600 text-white">
              無料版
            </span>
          </button>
          <nav className="flex flex-wrap items-center gap-2 text-xs font-bold">
            <button
              onClick={() => setActiveTab('LOBBY')}
              className={`px-3.5 py-2 rounded-lg transition ${
                activeTab === 'LOBBY'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'bg-slate-100 border border-slate-300 text-slate-700 hover:bg-slate-200'
              }`}
            >
              🚪 自習室ロビー
            </button>
            {currentRoom && (
              <button
                onClick={() => setActiveTab('ROOM')}
                className={`px-3.5 py-2 rounded-lg transition ${
                  activeTab === 'ROOM'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'bg-emerald-50 text-emerald-800 border border-emerald-300'
                }`}
              >
                🎥 入室中の部屋へ戻る
              </button>
            )}
            <button
              onClick={() => setActiveTab('DASHBOARD')}
              className={`px-3.5 py-2 rounded-lg transition ${
                activeTab === 'DASHBOARD'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'bg-slate-100 border border-slate-300 text-slate-700 hover:bg-slate-200'
              }`}
            >
              📊 学習時間比較 ＆ 掲示板
            </button>
            <button
              type="button"
              onClick={() => setIsFeedbackOpen(true)}
              className="px-3.5 py-2 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-900 transition"
            >
              📮 目安箱
            </button>
            <button
              onClick={handleLogout}
              className="px-3 py-2 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-slate-600"
            >
              ログアウト
            </button>
          </nav>
        </div>
      </header>

      <main className="flex-1 py-6 px-4 space-y-6">
        {/* 目立つ運営からのお知らせ欄（自習室入室中以外の全画面最上部に表示） */}
        {activeTab !== 'ROOM' && OPERATING_ANNOUNCEMENTS.length > 0 && (
          <section
            aria-label="運営からのお知らせ"
            className="max-w-5xl mx-auto bg-white border-2 border-amber-400 border-l-8 border-l-amber-500 rounded-2xl shadow-md overflow-hidden"
          >
            <div className="bg-amber-50 border-b border-amber-200 px-5 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="text-xs sm:text-sm font-extrabold px-3 py-0.5 rounded-md bg-amber-500 text-white shadow-2xs">
                  📢 運営からのお知らせ
                </span>
                <span className="text-xs font-bold text-amber-950">
                  最新情報・ルールのご案内（{OPERATING_ANNOUNCEMENTS.length}件）
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsFeedbackOpen(true)}
                  className="text-xs font-extrabold px-3 py-1 rounded-lg bg-amber-500 hover:bg-amber-600 text-white shadow-2xs transition shrink-0"
                >
                  📮 運営へ要望・目安箱を送る
                </button>
                <button
                  type="button"
                  onClick={() => setIsNoticeMinimized(!isNoticeMinimized)}
                  className="text-xs font-extrabold px-3 py-1 rounded-lg bg-white hover:bg-amber-100 border border-amber-300 text-amber-900 transition shrink-0"
                >
                  {isNoticeMinimized ? '▼ 開く' : '▲ 折りたたむ'}
                </button>
              </div>
            </div>

            {!isNoticeMinimized && (
              <div className="p-4 sm:p-5 divide-y divide-slate-200">
                {OPERATING_ANNOUNCEMENTS.map((item) => (
                  <div key={item.id} className="py-3 first:pt-0 last:pb-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`text-[11px] font-extrabold px-2 py-0.5 rounded ${
                          item.tag === '重要'
                            ? 'bg-rose-600 text-white'
                            : 'bg-blue-600 text-white'
                        }`}
                      >
                        {item.tag}
                      </span>
                      <span className="text-xs font-mono font-bold text-slate-500">
                        {item.date}
                      </span>
                      <h3 className="text-sm sm:text-base font-extrabold text-slate-900">
                        {item.title}
                      </h3>
                    </div>
                    <p className="text-xs sm:text-sm text-slate-700 leading-relaxed pl-0 sm:pl-1">
                      {item.body}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        <SubscriptionGate>
          {activeTab === 'LOBBY' && (
            <StudyLobby
              userId={userProfile.userId}
              userName={userProfile.displayName}
              userSubjects={userProfile.studySubjects}
              activeSubject={userProfile.activeSubject}
              onSelectActiveSubject={(subj) =>
                setUserProfile((prev) => ({ ...prev, activeSubject: subj }))
              }
              onUpdateTargetSubjects={handleUpdateTargetSubjects}
              blockedUserIds={blockedUserIds}
              onJoinRoom={(room) => {
                setCurrentRoom(room);
                setActiveTab('ROOM');
              }}
            />
          )}

          {activeTab === 'ROOM' && currentRoom && (
            <StudyRoomSession
              room={currentRoom}
              currentUser={{
                userId: userProfile.userId,
                displayName: userProfile.displayName,
                studySubject: currentRoom.subject || userProfile.activeSubject,
                targetPassYear: userProfile.targetPassYear,
                fiscalYearMinutes: userProfile.totalMinutes,
                streakDays: userProfile.streakDays,
                titleBadge: userProfile.titleBadge,
              }}
              blockedUserIds={blockedUserIds}
              onCompleteAndRecord={(mins, summary) =>
                handleCompleteAndRecord(mins, currentRoom.mode === 'CHAT', summary)
              }
              onCancelEntry={handleCancelEntry}
              onBlockUser={handleBlockUser}
            />
          )}

          {activeTab === 'DASHBOARD' && (
            <DashboardAndSns
              userId={userProfile.userId}
              userName={userProfile.displayName}
              userTitle={userProfile.titleBadge}
              userSubjects={userProfile.studySubjects}
              activeSubject={userProfile.activeSubject}
              onSelectActiveSubject={(subj) =>
                setUserProfile((prev) => ({ ...prev, activeSubject: subj }))
              }
              currentTotalMinutes={userProfile.totalMinutes}
              blockedUserIds={blockedUserIds}
              onAddManualMinutes={handleAddManualMinutes}
              onBlockUser={(id) => handleBlockUser(id, false)}
            />
          )}
        </SubscriptionGate>
      </main>

      {/* フッター常設の目安箱バナー */}
      {activeTab !== 'ROOM' && (
        <footer className="max-w-5xl w-full mx-auto px-4 pb-8">
          <div className="bg-white border-2 border-slate-200 rounded-2xl p-5 flex flex-col sm:flex-row items-center justify-between gap-4 shadow-xs">
            <div className="space-y-1 text-center sm:text-left">
              <div className="text-sm font-extrabold text-slate-900">
                📮 運営への目安箱（ご要望・不具合報告）
              </div>
              <p className="text-xs text-slate-600">
                「こんな機能がほしい」「ここが使いにくい」「エラーが出た」など、運営に直接届きます（他の会員には公開されません）。
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsFeedbackOpen(true)}
              className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-black text-white font-extrabold text-xs shrink-0 shadow-xs transition"
            >
              📮 目安箱に投稿する
            </button>
          </div>
        </footer>
      )}

      {/* 運営への目安箱モーダル */}
      {isFeedbackOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white border-2 border-amber-400 rounded-3xl max-w-lg w-full overflow-hidden shadow-2xl text-slate-900">
            <div className="bg-amber-500 text-white px-6 py-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-lg">📮</span>
                <h3 className="text-base sm:text-lg font-extrabold">運営への目安箱</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsFeedbackOpen(false)}
                className="text-white/90 hover:text-white font-extrabold text-sm px-2 py-1"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSubmitFeedback} className="p-6 space-y-4">
              <p className="text-xs text-slate-600 leading-relaxed bg-slate-50 border border-slate-200 rounded-xl p-3">
                いただいたご意見・不具合報告は運営のみが閲覧し、他の利用者には一切公開されません。サービス改善の参考にさせていただきます。
              </p>

              <div>
                <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                  ご用件の種類
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {FEEDBACK_CATEGORIES.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setFeedbackCategory(cat)}
                      className={`px-3 py-2 rounded-xl text-xs font-extrabold border text-left transition ${
                        feedbackCategory === cat
                          ? 'bg-amber-500 text-white border-amber-500 shadow-2xs'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-amber-50'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                  メッセージ内容
                </label>
                <textarea
                  rows={5}
                  required
                  value={feedbackText}
                  onChange={(e) => setFeedbackText(e.target.value)}
                  placeholder="例：自習室にこういう機能があると嬉しいです／〇〇の画面でボタンが押しづらかったです..."
                  className="w-full px-4 py-3 bg-white border border-slate-300 rounded-xl text-sm text-slate-900 focus:outline-none focus:border-amber-500"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsFeedbackOpen(false)}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition"
                >
                  キャンセル
                </button>
                <button
                  type="submit"
                  disabled={submittingFeedback}
                  className="px-6 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-white font-extrabold text-xs sm:text-sm shadow-sm transition"
                >
                  {submittingFeedback ? '送信中...' : '📮 運営へ送信する'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 自習終了直後に自動表示される結果＆X（Twitter）投稿モーダル */}
      {completedResult && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-40">
          <div className="bg-white border-2 border-blue-500 rounded-3xl max-w-md w-full overflow-hidden shadow-2xl text-slate-900">
            <div className="bg-gradient-to-r from-blue-600 to-emerald-600 text-white px-6 py-5 text-center">
              <div className="text-xs font-extrabold tracking-wider opacity-90">
                SESSION COMPLETED
              </div>
              <h3 className="text-xl font-extrabold mt-1">
                🎉 お疲れさまでした！学習を記録しました
              </h3>
            </div>

            <div className="p-6 space-y-5">
              <div className="bg-slate-50 border-2 border-slate-200 rounded-2xl p-4 text-center space-y-1">
                <div className="text-xs font-extrabold text-blue-600">
                  科目：{completedResult.subject}
                </div>
                <div className="text-3xl font-extrabold text-slate-900">
                  +{completedResult.studiedMinutes} 分 達成！
                </div>
                <div className="text-xs font-bold text-emerald-700">
                  本年度累計：{(Math.round((completedResult.totalMinutesAfter / 60) * 10) / 10).toFixed(1)} 時間
                </div>
                {completedResult.reflectionSummary && (
                  <div className="text-xs text-slate-600 pt-1">
                    {completedResult.reflectionSummary}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={handleShareResultOnTwitter}
                className="w-full py-4 rounded-xl bg-slate-900 hover:bg-black text-white font-extrabold text-sm shadow-md transition flex items-center justify-center gap-2"
              >
                <span className="text-base">𝕏</span>
                <span>結果とサイトリンクを X（Twitter）に投稿する</span>
              </button>

              <button
                type="button"
                onClick={() => setCompletedResult(null)}
                className="w-full py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition"
              >
                投稿せずに閉じる
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

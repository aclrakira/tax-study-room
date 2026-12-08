'use client';

import React, { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabaseClient';
import HelpButton from './HelpButton';

interface SnsPostItem {
  id: string;
  authorId: string;
  authorName: string;
  authorTitle: string;
  postType: 'X_SHORT' | 'BLOG';
  title?: string;
  content: string;
  subjectTag: string;
  studyMinutesAttached?: number;
  reportCount: number;
  reportedBy: string[];
  createdAt: string;
}

interface LeaderboardRow {
  userId: string;
  name: string;
  title: string;
  hours: number;
}

interface Props {
  userId: string;
  userName: string;
  userTitle: string;
  userSubject: string;
  currentTotalMinutes: number;
  blockedUserIds: string[];
  onAddManualMinutes: (subject: string, minutes: number) => void;
  onBlockUser: (targetUserId: string) => void;
}

const PASSER_BENCHMARK_HOURS: Record<string, number> = {
  簿記論: 450,
  財務諸表論: 450,
  簿財同時学習: 850,
  法人税法: 600,
  所得税法: 600,
  相続税法: 550,
  消費税法: 350,
  固定資産税: 250,
  国税徴収法: 250,
  住民税: 250,
  事業税: 250,
  酒税法: 200,
};

export default function DashboardAndSns({
  userId,
  userName,
  userTitle,
  userSubject,
  currentTotalMinutes,
  blockedUserIds,
  onAddManualMinutes,
  onBlockUser,
}: Props) {
  const [manualMinutes, setManualMinutes] = useState(60);
  const [leaderboardSubject, setLeaderboardSubject] = useState(userSubject);
  const [leaderboardPeriod, setLeaderboardPeriod] = useState<'WEEKLY' | 'FISCAL_YEAR'>('WEEKLY');
  const [leaderboard, setLeaderboard] = useState<LeaderboardRow[]>([]);
  const [loadingLeaderboard, setLoadingLeaderboard] = useState(false);

  const [postMode, setPostMode] = useState<'X_SHORT' | 'BLOG'>('X_SHORT');
  const [blogTitle, setBlogTitle] = useState('');
  const [postContent, setPostContent] = useState('');
  const [snsFilter, setSnsFilter] = useState<'ALL' | 'X_SHORT' | 'BLOG'>('ALL');
  const [posts, setPosts] = useState<SnsPostItem[]>([]);
  const [processingPostId, setProcessingPostId] = useState<string | null>(null);

  const loadPosts = async () => {
    try {
      const { data: postList } = await supabase
        .from('sns_posts')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(50);

      const mappedPosts: SnsPostItem[] = (postList || [])
        .filter((p: any) => (p.report_count || 0) < 5)
        .map((p: any) => ({
          id: p.id,
          authorId: p.author_id,
          authorName: p.author_name || '受験生',
          authorTitle: p.author_title || '駆け出し受験生',
          postType: (p.post_type || 'X_SHORT') as 'X_SHORT' | 'BLOG',
          title: p.title,
          content: p.content,
          subjectTag: p.subject_tag || '簿記論',
          studyMinutesAttached: p.study_minutes_attached,
          reportCount: p.report_count || 0,
          reportedBy: Array.isArray(p.reported_by) ? p.reported_by : [],
          createdAt: p.created_at ? new Date(p.created_at).toLocaleString('ja-JP') : '最近',
        }));
      setPosts(mappedPosts);
    } catch {}
  };

  const loadLeaderboard = async () => {
    setLoadingLeaderboard(true);
    try {
      if (leaderboardPeriod === 'FISCAL_YEAR') {
        const { data: users } = await supabase
          .from('user_profiles')
          .select('user_id, display_name, title_badge, fiscal_year_minutes')
          .eq('study_subject', leaderboardSubject)
          .order('fiscal_year_minutes', { ascending: false })
          .limit(20);

        const ranked: LeaderboardRow[] = (users || [])
          .filter((u: any) => !blockedUserIds.includes(u.user_id))
          .map((u: any) => ({
            userId: u.user_id,
            name: u.user_id === userId ? `${u.display_name}（あなた）` : u.display_name,
            title: u.title_badge || '駆け出し受験生',
            hours: Math.round(((u.fiscal_year_minutes || 0) / 60) * 10) / 10,
          }))
          .slice(0, 10);

        setLeaderboard(ranked);
      } else {
        // 直近7日間（今日を含む過去7日分）の開始日を取得
        const startDate = new Date();
        startDate.setDate(startDate.getDate() - 6);
        const sinceDateStr = startDate.toISOString().slice(0, 10);

        const { data: logs } = await supabase
          .from('study_logs')
          .select('user_id, minutes, recorded_date')
          .eq('subject', leaderboardSubject)
          .gte('recorded_date', sinceDateStr);

        const minutesByUser: Record<string, number> = {};
        (logs || []).forEach((row: any) => {
          if (!row.user_id || blockedUserIds.includes(row.user_id)) return;
          minutesByUser[row.user_id] = (minutesByUser[row.user_id] || 0) + (Number(row.minutes) || 0);
        });

        const activeUserIds = Object.keys(minutesByUser).filter((id) => minutesByUser[id] > 0);

        if (activeUserIds.length === 0) {
          setLeaderboard([]);
          return;
        }

        const { data: profiles } = await supabase
          .from('user_profiles')
          .select('user_id, display_name, title_badge')
          .in('user_id', activeUserIds);

        const profileMap: Record<string, { displayName: string; titleBadge: string }> = {};
        (profiles || []).forEach((p: any) => {
          profileMap[p.user_id] = {
            displayName: p.display_name || '受験生',
            titleBadge: p.title_badge || '駆け出し受験生',
          };
        });

        const ranked: LeaderboardRow[] = activeUserIds
          .sort((a, b) => minutesByUser[b] - minutesByUser[a])
          .slice(0, 10)
          .map((uid) => {
            const prof = profileMap[uid] || {
              displayName: uid === userId ? userName : '受験生',
              titleBadge: uid === userId ? userTitle : '駆け出し受験生',
            };
            return {
              userId: uid,
              name: uid === userId ? `${prof.displayName}（あなた）` : prof.displayName,
              title: prof.titleBadge,
              hours: Math.round((minutesByUser[uid] / 60) * 10) / 10,
            };
          });

        setLeaderboard(ranked);
      }
    } catch {
      setLeaderboard([]);
    } finally {
      setLoadingLeaderboard(false);
    }
  };

  useEffect(() => {
    loadPosts();
  }, []);

  useEffect(() => {
    loadLeaderboard();
  }, [leaderboardSubject, leaderboardPeriod, currentTotalMinutes]);

  const targetHours = PASSER_BENCHMARK_HOURS[userSubject] || 450;
  const myHours = Math.round((currentTotalMinutes / 60) * 10) / 10;
  const progressPct = Math.min(100, Math.round((myHours / targetHours) * 100));
  const remainingHours = Math.max(0, Math.round((targetHours - myHours) * 10) / 10);

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (manualMinutes <= 0) return;
    onAddManualMinutes(userSubject, manualMinutes);
    alert(`${userSubject}の学習時間を ${manualMinutes}分 追加保存しました！`);
  };

  const handlePostSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!postContent.trim()) return;
    if (postMode === 'BLOG' && !blogTitle.trim()) {
      alert('ブログ記事のタイトルを入力してください。');
      return;
    }
    try {
      const { data: created, error } = await supabase
        .from('sns_posts')
        .insert({
          author_id: userId,
          author_name: userName,
          author_title: userTitle,
          post_type: postMode,
          title: postMode === 'BLOG' ? blogTitle.trim() : null,
          content: postContent.trim(),
          subject_tag: userSubject,
          report_count: 0,
          reported_by: [],
        })
        .select()
        .single();

      if (error) throw error;

      const newPost: SnsPostItem = {
        id: created.id,
        authorId: userId,
        authorName: userName,
        authorTitle: userTitle,
        postType: postMode,
        title: postMode === 'BLOG' ? blogTitle.trim() : undefined,
        content: postContent.trim(),
        subjectTag: userSubject,
        reportCount: 0,
        reportedBy: [],
        createdAt: 'たった今',
      };
      setPosts([newPost, ...posts]);
      setBlogTitle('');
      setPostContent('');
    } catch (err: any) {
      alert('投稿の保存に失敗しました：' + err.message);
    }
  };

  const handleDeletePost = async (postId: string) => {
    if (processingPostId) return;
    if (!window.confirm('この投稿を削除しますか？')) return;

    setProcessingPostId(postId);
    try {
      const { error } = await supabase
        .from('sns_posts')
        .delete()
        .eq('id', postId)
        .eq('author_id', userId);

      if (error) throw error;
      setPosts((prev) => prev.filter((p) => p.id !== postId));
    } catch (err: any) {
      alert('投稿の削除に失敗しました：' + err.message);
    } finally {
      setProcessingPostId(null);
    }
  };

  const handleReportPost = async (post: SnsPostItem) => {
    if (processingPostId) return;
    if (post.reportedBy.includes(userId)) {
      alert('この投稿はすでに通報済みです。');
      return;
    }
    if (
      !window.confirm(
        'この投稿を不適切な内容として通報しますか？\n（通報が5件に達すると自動的に削除されます）'
      )
    ) {
      return;
    }

    setProcessingPostId(post.id);
    try {
      const { data: latest, error: fetchErr } = await supabase
        .from('sns_posts')
        .select('report_count, reported_by')
        .eq('id', post.id)
        .maybeSingle();

      if (fetchErr) throw fetchErr;

      if (!latest) {
        setPosts((prev) => prev.filter((p) => p.id !== post.id));
        alert('この投稿はすでに自動削除されました。');
        return;
      }

      const currentReporters: string[] = Array.isArray(latest.reported_by) ? latest.reported_by : [];
      if (currentReporters.includes(userId)) {
        setPosts((prev) =>
          prev.map((p) =>
            p.id === post.id
              ? { ...p, reportCount: latest.report_count || currentReporters.length, reportedBy: currentReporters }
              : p
          )
        );
        alert('この投稿はすでに通報済みです。');
        return;
      }

      const nextReporters = [...currentReporters, userId];
      const nextCount = Math.max((latest.report_count || 0) + 1, nextReporters.length);

      if (nextCount >= 5) {
        const { error: delErr } = await supabase
          .from('sns_posts')
          .delete()
          .eq('id', post.id);

        if (delErr) throw delErr;

        setPosts((prev) => prev.filter((p) => p.id !== post.id));
        alert('通報が5件に達したため、この投稿は自動的に削除されました。');
      } else {
        const { error: updErr } = await supabase
          .from('sns_posts')
          .update({
            report_count: nextCount,
            reported_by: nextReporters,
          })
          .eq('id', post.id);

        if (updErr) throw updErr;

        setPosts((prev) =>
          prev.map((p) =>
            p.id === post.id
              ? { ...p, reportCount: nextCount, reportedBy: nextReporters }
              : p
          )
        );
        alert(`通報を受け付けました（現在 ${nextCount}/5件）。5件に達すると自動削除されます。`);
      }
    } catch (err: any) {
      alert('通報の処理に失敗しました：' + err.message);
    } finally {
      setProcessingPostId(null);
    }
  };

  const visiblePosts = posts
    .filter((p) => !blockedUserIds.includes(p.authorId))
    .filter((p) => (snsFilter === 'ALL' ? true : p.postType === snsFilter));

  return (
    <div className="max-w-5xl mx-auto p-4 md:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 text-white">
      <div className="lg:col-span-5 space-y-6">
        {/* 合格者平均との比較枠 */}
        <div className="bg-slate-900 border border-slate-700 rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-bold text-base">📊 合格者平均との比較</h3>
            <div className="flex items-center gap-2">
              <span className="text-xs px-2.5 py-0.5 bg-blue-600 rounded-full font-bold">
                {userSubject}
              </span>
              <HelpButton
                title="合格者平均との比較"
                description="税理士試験の科目ごとの一般的な合格必要時間（目安）と、あなたの今年度の累計学習時間を比較して達成率を表示します。"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 text-center">
            <div className="bg-slate-800 p-3 rounded-xl">
              <div className="text-xs text-slate-400">あなたの累計</div>
              <div className="text-2xl font-extrabold text-emerald-400 mt-0.5">
                {myHours} <span className="text-xs font-normal">時間</span>
              </div>
            </div>
            <div className="bg-slate-800 p-3 rounded-xl">
              <div className="text-xs text-slate-400">合格者平均ライン</div>
              <div className="text-2xl font-extrabold text-white mt-0.5">
                {targetHours} <span className="text-xs font-normal">時間</span>
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between text-xs text-slate-300">
              <span>達成率：{progressPct}%</span>
              <span>合格平均まで残り：{remainingHours}時間</span>
            </div>
            <div className="w-full h-3 bg-slate-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-blue-500 to-emerald-400 transition-all"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        </div>

        {/* 学習時間の手入力枠 */}
        <div className="bg-slate-900 border border-slate-700 rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-bold text-base">⏱️ 学習時間の手入力</h3>
            <HelpButton
              title="学習時間の手入力"
              description="オンライン自習室での自動記録に加えて、予備校の講義視聴や移動中の理論暗記など、自習室外で勉強した時間（分単位）を手動で合算できます。"
            />
          </div>
          <p className="text-xs text-slate-400">
            自習室以外の時間（移動中の理論暗記や予備校講義など）を手動で合算できます。
          </p>
          <form onSubmit={handleManualSubmit} className="flex gap-2">
            <input
              type="number"
              min={5}
              max={720}
              step={5}
              value={manualMinutes}
              onChange={(e) => setManualMinutes(Number(e.target.value))}
              className="w-28 px-3 py-2 bg-slate-800 border border-slate-600 rounded-lg text-sm"
            />
            <span className="self-center text-sm text-slate-300">分</span>
            <button
              type="submit"
              className="flex-1 py-2 bg-emerald-600 hover:bg-emerald-500 font-bold rounded-lg text-sm"
            >
              記録を追加
            </button>
          </form>
        </div>

        {/* リーダーボード枠（1週間単位 / 本年度の累計 トグル切り替え） */}
        <div className="bg-slate-900 border border-slate-700 rounded-2xl p-5 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-bold text-base">🏆 リーダーボード</h3>
            <div className="flex items-center gap-2">
              <select
                value={leaderboardSubject}
                onChange={(e) => setLeaderboardSubject(e.target.value)}
                className="text-xs bg-slate-800 border border-slate-600 rounded px-2 py-1"
              >
                {Object.keys(PASSER_BENCHMARK_HOURS).map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
              <HelpButton
                title="科目別リーダーボード"
                description={
                  'トグルで2種類のランキングを切り替えられます。\n【1週間（直近7日間）】過去7日間の学習時間ランキングです。最近始めた方も上位を狙えます。\n【本年度の累計】今年度の累計学習時間ランキング（上位10名）です。'
                }
              />
            </div>
          </div>

          {/* 期間切り替えトグル */}
          <div className="grid grid-cols-2 p-1 bg-slate-950 border border-slate-800 rounded-xl text-xs font-bold">
            <button
              type="button"
              onClick={() => setLeaderboardPeriod('WEEKLY')}
              className={`py-2 rounded-lg transition ${
                leaderboardPeriod === 'WEEKLY'
                  ? 'bg-blue-600 text-white shadow'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              📅 1週間（直近7日間）
            </button>
            <button
              type="button"
              onClick={() => setLeaderboardPeriod('FISCAL_YEAR')}
              className={`py-2 rounded-lg transition ${
                leaderboardPeriod === 'FISCAL_YEAR'
                  ? 'bg-blue-600 text-white shadow'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              📈 本年度の累計
            </button>
          </div>

          <div className="space-y-2">
            {loadingLeaderboard ? (
              <div className="text-xs text-slate-400 py-4 text-center">
                ランキングを読み込み中...
              </div>
            ) : leaderboard.length === 0 ? (
              <div className="text-xs text-slate-400 py-4 text-center">
                {leaderboardPeriod === 'WEEKLY'
                  ? 'この科目の直近7日間の記録データはまだありません'
                  : 'この科目の本年度の累計データはまだありません'}
              </div>
            ) : (
              leaderboard.map((row, idx) => (
                <div
                  key={`${row.userId}-${idx}`}
                  className="flex items-center justify-between bg-slate-800/80 px-3 py-2.5 rounded-xl text-sm"
                >
                  <div className="flex items-center gap-2.5">
                    <span className="font-bold text-amber-400 w-6">#{idx + 1}</span>
                    <div>
                      <div className="font-bold text-xs">{row.name}</div>
                      <div className="text-[10px] text-slate-400">🏅 {row.title}</div>
                    </div>
                  </div>
                  <div className="font-mono font-bold text-emerald-400">{row.hours}h</div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      <div className="lg:col-span-7 space-y-5">
        {/* 掲示板＆ブログ投稿フォーム枠 */}
        <div className="bg-slate-900 border border-slate-700 rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setPostMode('X_SHORT')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold ${
                  postMode === 'X_SHORT' ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-400'
                }`}
              >
                💬 掲示板（短文つぶやき）
              </button>
              <button
                type="button"
                onClick={() => setPostMode('BLOG')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold ${
                  postMode === 'BLOG' ? 'bg-amber-600 text-white' : 'bg-slate-800 text-slate-400'
                }`}
              >
                📝 ブログ（勉強法・体験記）
              </button>
            </div>
            <HelpButton
              title="掲示板 ＆ ブログ投稿"
              description={
                '【掲示板】今日の勉強記録やちょっとした気付きを短文で気軽に投稿できます。\n【ブログ】タイトル付きで勉強法や模試の振り返りを長文で残せます。自分の投稿はいつでも削除可能です。'
              }
            />
          </div>

          <form onSubmit={handlePostSubmit} className="space-y-2.5">
            {postMode === 'BLOG' && (
              <input
                type="text"
                value={blogTitle}
                onChange={(e) => setBlogTitle(e.target.value)}
                placeholder="ブログ記事のタイトル"
                className="w-full px-3 py-2 bg-slate-800 border border-slate-600 rounded-xl text-sm font-bold"
              />
            )}
            <textarea
              rows={postMode === 'BLOG' ? 4 : 2}
              value={postContent}
              onChange={(e) => setPostContent(e.target.value)}
              placeholder={
                postMode === 'X_SHORT'
                  ? '今日の積み上げや気付きを掲示板に投稿しよう（140字目安）'
                  : '勉強の工夫や模試の振り返りを詳しく残そう'
              }
              className="w-full px-3 py-2 bg-slate-800 border border-slate-600 rounded-xl text-sm"
            />
            <div className="flex justify-end">
              <button
                type="submit"
                className="px-5 py-2 bg-blue-600 hover:bg-blue-500 font-bold rounded-xl text-xs"
              >
                {postMode === 'X_SHORT' ? '掲示板に投稿する' : 'ブログを公開する'}
              </button>
            </div>
          </form>
        </div>

        {/* フィルター＆投稿一覧枠 */}
        <div className="bg-slate-900/40 border border-slate-800 rounded-2xl p-4 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex flex-wrap gap-2 text-xs">
              {(['ALL', 'X_SHORT', 'BLOG'] as const).map((f) => (
                <button
                  key={f}
                  onClick={() => setSnsFilter(f)}
                  className={`px-3 py-1.5 rounded-full font-bold ${
                    snsFilter === f ? 'bg-white text-slate-900' : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  {f === 'ALL' && 'すべて表示'}
                  {f === 'X_SHORT' && '掲示板のみ'}
                  {f === 'BLOG' && 'ブログのみ'}
                </button>
              ))}
            </div>
            <HelpButton
              title="投稿一覧・通報と削除"
              description="受験生仲間の投稿を「すべて表示」「掲示板のみ」「ブログのみ」で切り替えられます。不適切な投稿には「通報する」を押すことができ、通報が5件集まると自動的に削除されます。"
            />
          </div>

          <div className="space-y-3">
            {visiblePosts.length === 0 ? (
              <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-6 text-center text-sm text-slate-400">
                まだ投稿がありません。最初の1件を投稿してみましょう！
              </div>
            ) : (
              visiblePosts.map((post) => {
                const isMine = post.authorId === userId;
                const alreadyReported = post.reportedBy.includes(userId);

                return (
                  <div
                    key={post.id}
                    className="bg-slate-900 border border-slate-700 rounded-2xl p-5 space-y-2.5"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-white">
                          {post.authorName} {isMine && '（あなた）'}
                        </span>
                        <span className="px-2 py-0.5 bg-amber-500/20 text-amber-300 rounded text-[10px]">
                          🏅 {post.authorTitle}
                        </span>
                        <span className="px-2 py-0.5 bg-blue-500/20 text-blue-300 rounded text-[10px]">
                          {post.subjectTag}
                        </span>
                        <span className="px-2 py-0.5 bg-slate-800 text-slate-400 rounded text-[10px]">
                          {post.postType === 'BLOG' ? '📝 ブログ' : '💬 掲示板'}
                        </span>
                      </div>
                      <span className="text-slate-500 whitespace-nowrap">{post.createdAt}</span>
                    </div>

                    {post.postType === 'BLOG' && post.title && (
                      <h4 className="text-base font-bold text-amber-200 pt-1">{post.title}</h4>
                    )}

                    <p className="text-sm text-slate-200 leading-relaxed whitespace-pre-wrap">
                      {post.content}
                    </p>

                    {post.studyMinutesAttached && (
                      <div className="inline-block text-xs bg-emerald-500/20 text-emerald-300 px-2.5 py-1 rounded-lg font-bold">
                        ⏱️ 自習室完了記録：+{post.studyMinutesAttached}分
                      </div>
                    )}

                    <div className="pt-2 border-t border-slate-800 flex items-center justify-end gap-4">
                      {isMine ? (
                        <button
                          type="button"
                          disabled={processingPostId === post.id}
                          onClick={() => handleDeletePost(post.id)}
                          className="text-[11px] text-rose-400 hover:text-rose-300 underline disabled:opacity-50"
                        >
                          🗑️ 削除する
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            disabled={alreadyReported || processingPostId === post.id}
                            onClick={() => handleReportPost(post)}
                            className={`text-[11px] underline ${
                              alreadyReported
                                ? 'text-slate-600 cursor-not-allowed no-underline'
                                : 'text-amber-400 hover:text-amber-300'
                            }`}
                          >
                            {alreadyReported
                              ? `🚨 通報済み（${post.reportCount}/5）`
                              : '🚨 通報する'}
                          </button>
                          <button
                            type="button"
                            onClick={() => onBlockUser(post.authorId)}
                            className="text-[11px] text-slate-500 hover:text-rose-400 underline"
                          >
                            ブロック（非表示）
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

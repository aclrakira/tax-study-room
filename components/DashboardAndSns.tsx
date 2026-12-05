'use client';

import React, { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabaseClient';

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
  createdAt: string;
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
  const [leaderboard, setLeaderboard] = useState<Array<{ name: string; title: string; hours: number }>>([]);

  const [postMode, setPostMode] = useState<'X_SHORT' | 'BLOG'>('X_SHORT');
  const [blogTitle, setBlogTitle] = useState('');
  const [postContent, setPostContent] = useState('');
  const [snsFilter, setSnsFilter] = useState<'ALL' | 'X_SHORT' | 'BLOG'>('ALL');
  const [posts, setPosts] = useState<SnsPostItem[]>([]);

  const loadSnsAndLeaderboard = async () => {
    try {
      const { data: postList } = await supabase
        .from('sns_posts')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(50);

      const mappedPosts: SnsPostItem[] = (postList || []).map((p: any) => ({
        id: p.id,
        authorId: p.author_id,
        authorName: p.author_name || '受験生',
        authorTitle: p.author_title || '駆け出し受験生',
        postType: (p.post_type || 'X_SHORT') as 'X_SHORT' | 'BLOG',
        title: p.title,
        content: p.content,
        subjectTag: p.subject_tag || '簿記論',
        studyMinutesAttached: p.study_minutes_attached,
        createdAt: p.created_at ? new Date(p.created_at).toLocaleString('ja-JP') : '最近',
      }));
      setPosts(mappedPosts);

      const { data: users } = await supabase
        .from('user_profiles')
        .select('user_id, display_name, title_badge, fiscal_year_minutes')
        .eq('study_subject', leaderboardSubject)
        .order('fiscal_year_minutes', { ascending: false })
        .limit(20);

      const ranked = (users || [])
        .filter((u: any) => !blockedUserIds.includes(u.user_id))
        .map((u: any) => ({
          name: u.user_id === userId ? `${u.display_name}（あなた）` : u.display_name,
          title: u.title_badge || '駆け出し受験生',
          hours: Math.round(((u.fiscal_year_minutes || 0) / 60) * 10) / 10,
        }))
        .slice(0, 10);
      setLeaderboard(ranked);
    } catch {}
  };

  useEffect(() => {
    loadSnsAndLeaderboard();
  }, [leaderboardSubject, currentTotalMinutes]);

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
        createdAt: 'たった今',
      };
      setPosts([newPost, ...posts]);
      setBlogTitle('');
      setPostContent('');
    } catch (err: any) {
      alert('投稿の保存に失敗しました：' + err.message);
    }
  };

  const visiblePosts = posts
    .filter((p) => !blockedUserIds.includes(p.authorId))
    .filter((p) => (snsFilter === 'ALL' ? true : p.postType === snsFilter));

  return (
    <div className="max-w-5xl mx-auto p-4 md:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 text-white">
      <div className="lg:col-span-5 space-y-6">
        <div className="bg-slate-900 border border-slate-700 rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-base">📊 合格者平均との比較</h3>
            <span className="text-xs px-2.5 py-0.5 bg-blue-600 rounded-full font-bold">
              {userSubject}
            </span>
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

        <div className="bg-slate-900 border border-slate-700 rounded-2xl p-5 space-y-3">
          <h3 className="font-bold text-base">⏱️ 学習時間の手入力</h3>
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

        <div className="bg-slate-900 border border-slate-700 rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-base">🏆 リーダーボード</h3>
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
          </div>
          <div className="space-y-2">
            {leaderboard.length === 0 ? (
              <div className="text-xs text-slate-400 py-3 text-center">
                この科目の記録データはまだありません
              </div>
            ) : (
              leaderboard.map((row, idx) => (
                <div
                  key={`${row.name}-${idx}`}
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
        <div className="bg-slate-900 border border-slate-700 rounded-2xl p-5 space-y-3">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setPostMode('X_SHORT')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold ${
                postMode === 'X_SHORT' ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-400'
              }`}
            >
              𝕏 X方式（短文つぶやき）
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
                  ? '今日の積み上げや気付きをポストしよう（140字目安）'
                  : '勉強の工夫や模試の振り返りを詳しく残そう'
              }
              className="w-full px-3 py-2 bg-slate-800 border border-slate-600 rounded-xl text-sm"
            />
            <div className="flex justify-end">
              <button
                type="submit"
                className="px-5 py-2 bg-blue-600 hover:bg-blue-500 font-bold rounded-xl text-xs"
              >
                {postMode === 'X_SHORT' ? 'ポストする' : 'ブログを公開する'}
              </button>
            </div>
          </form>
        </div>

        <div className="flex gap-2 text-xs">
          {(['ALL', 'X_SHORT', 'BLOG'] as const).map((f) => (
            <button
              key={f}
              onClick={() => setSnsFilter(f)}
              className={`px-3 py-1.5 rounded-full font-bold ${
                snsFilter === f ? 'bg-white text-slate-900' : 'bg-slate-800 text-slate-400'
              }`}
            >
              {f === 'ALL' && 'すべて表示'}
              {f === 'X_SHORT' && 'X方式のみ'}
              {f === 'BLOG' && 'ブログのみ'}
            </button>
          ))}
        </div>

        <div className="space-y-3">
          {visiblePosts.length === 0 ? (
            <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-6 text-center text-sm text-slate-400">
              まだ投稿がありません。最初の1件をポストしてみましょう！
            </div>
          ) : (
            visiblePosts.map((post) => (
              <div
                key={post.id}
                className="bg-slate-900 border border-slate-700 rounded-2xl p-5 space-y-2.5"
              >
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-white">{post.authorName}</span>
                    <span className="px-2 py-0.5 bg-amber-500/20 text-amber-300 rounded text-[10px]">
                      🏅 {post.authorTitle}
                    </span>
                    <span className="px-2 py-0.5 bg-blue-500/20 text-blue-300 rounded text-[10px]">
                      {post.subjectTag}
                    </span>
                  </div>
                  <span className="text-slate-500">{post.createdAt}</span>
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

                {post.authorId !== userId && (
                  <div className="pt-2 border-t border-slate-800 flex justify-end">
                    <button
                      onClick={() => onBlockUser(post.authorId)}
                      className="text-[11px] text-slate-500 hover:text-rose-400 underline"
                    >
                      このユーザーをブロック（ルーム＆SNS非表示）
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

'use client';

import React, { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabaseClient';

interface PostItem {
  id: string;
  userId: string;
  userName: string;
  userTitle: string;
  subject: string;
  content: string;
  createdAt: string;
}

interface Props {
  userId: string;
  userName: string;
  userTitle: string;
  userSubject: string;
  currentTotalMinutes: number;
  blockedUserIds: string[];
  onAddManualMinutes: (subject: string, minutes: number) => Promise<void>;
  onBlockUser: (targetUserId: string) => void;
}

const TARGET_HOURS_BY_SUBJECT: Record<string, number> = {
  簿記論: 700,
  財務諸表論: 750,
  簿財同時学習: 1050,
  法人税法: 1250,
  所得税法: 1100,
  相続税法: 1000,
  消費税法: 650,
  固定資産税: 450,
  国税徴収法: 450,
  住民税: 375,
  事業税: 375,
  酒税法: 325,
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
  const [manualHours, setManualHours] = useState('1');
  const [manualMins, setManualMins] = useState('0');
  const [postText, setPostText] = useState('');
  const [showStatsHelp, setShowStatsHelp] = useState(false);
  const [showBoardHelp, setShowBoardHelp] = useState(false);
  const [posts, setPosts] = useState<PostItem[]>([]);
  const [loadingPosts, setLoadingPosts] = useState(true);

  const fetchPosts = async () => {
    setLoadingPosts(true);
    try {
      const { data } = await supabase
        .from('sns_posts')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(50);

      const formatted: PostItem[] = (data || []).map((row: any) => ({
        id: row.id,
        userId: row.author_id,
        userName: row.author_name,
        userTitle: row.author_title || '受験生',
        subject: row.subject_tag || '簿記論',
        content: row.content,
        createdAt: row.created_at
          ? new Date(row.created_at).toLocaleString('ja-JP', {
              month: 'numeric',
              day: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
            })
          : '',
      }));

      setPosts(formatted);
    } catch {
      setPosts([]);
    } finally {
      setLoadingPosts(false);
    }
  };

  useEffect(() => {
    fetchPosts();
  }, []);

  const targetHours = TARGET_HOURS_BY_SUBJECT[userSubject] || 800;
  const currentHours = Math.round((currentTotalMinutes / 60) * 10) / 10;
  const passerAvgCurrentHours = Math.round(targetHours * 0.42);
  const progressPct = Math.min(100, Math.round((currentHours / targetHours) * 100));

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const total = (Number(manualHours) || 0) * 60 + (Number(manualMins) || 0);
    if (total <= 0) return;
    await onAddManualMinutes(userSubject, total);
    alert(`${total}分の学習時間を記録しました！`);
  };

  const handleCreatePost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!postText.trim()) return;
    const text = postText.trim();
    setPostText('');

    try {
      const { data: inserted } = await supabase
        .from('sns_posts')
        .insert({
          author_id: userId,
          author_name: userName,
          author_title: userTitle,
          post_type: 'X_SHORT',
          content: text,
          subject_tag: userSubject,
        })
        .select()
        .single();

      const newPost: PostItem = {
        id: inserted?.id || `post-${Date.now()}`,
        userId,
        userName,
        userTitle,
        subject: userSubject,
        content: text,
        createdAt: 'たった今',
      };
      setPosts((prev) => [newPost, ...prev]);
    } catch {
      setPosts((prev) => [
        {
          id: `post-${Date.now()}`,
          userId,
          userName,
          userTitle,
          subject: userSubject,
          content: text,
          createdAt: 'たった今',
        },
        ...prev,
      ]);
    }
  };

  const handleDeletePost = async (postId: string) => {
    if (!window.confirm('この投稿を削除しますか？')) return;
    setPosts((prev) => prev.filter((p) => p.id !== postId));
    try {
      await supabase.from('sns_posts').delete().eq('id', postId).eq('author_id', userId);
    } catch {}
  };

  const visiblePosts = posts.filter((p) => !blockedUserIds.includes(p.userId));

  return (
    <div className="max-w-5xl mx-auto space-y-8">
      {/* 機能ブロック1：学習時間管理＆合格者平均比較 */}
      <section className="bg-white border-2 border-emerald-200 border-t-4 border-t-emerald-600 rounded-2xl overflow-hidden shadow-md">
        <div className="bg-emerald-50/90 border-b border-emerald-200 px-6 py-4 flex items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-xs font-extrabold px-2.5 py-0.5 rounded bg-emerald-600 text-white">
              {userTitle}
            </span>
            <h2 className="text-lg sm:text-xl font-extrabold text-slate-900">
              {userSubject}｜学習時間管理 ＆ 合格者平均比較
            </h2>
          </div>
          <button
            type="button"
            onMouseEnter={() => setShowStatsHelp(true)}
            onMouseLeave={() => setShowStatsHelp(false)}
            onClick={() => setShowStatsHelp(!showStatsHelp)}
            className="w-7 h-7 rounded-full bg-white hover:bg-emerald-600 hover:text-white border border-emerald-300 text-emerald-700 font-extrabold text-xs flex items-center justify-center shrink-0 cursor-help"
            aria-label="学習時間比較の解説"
          >
            ？
          </button>
        </div>

        <div className="p-6 sm:p-7 space-y-6">
          {showStatsHelp && (
            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-300 text-xs text-slate-800 space-y-1">
              <div className="font-extrabold text-emerald-800">💡 学習時間比較について</div>
              <p>・自習室での自動記録に加え、予備校での自習やスキマ時間の勉強も下のフォームから手入力で合算できます。</p>
              <p>・合格目安時間（{userSubject}：{targetHours}時間）および現時点の合格者平均ペースとリアルタイムで比較できます。</p>
            </div>
          )}

          <div className="grid sm:grid-cols-3 gap-4">
            <div className="bg-blue-50 border-2 border-blue-200 rounded-2xl p-4">
              <div className="text-xs font-extrabold text-blue-700">あなたの累計学習時間</div>
              <div className="text-3xl font-extrabold text-slate-900 mt-1">
                {currentHours} <span className="text-sm font-bold text-slate-600">時間</span>
              </div>
              <div className="text-xs font-bold text-blue-700 mt-1">達成率 {progressPct}%</div>
            </div>

            <div className="bg-emerald-50 border-2 border-emerald-200 rounded-2xl p-4">
              <div className="text-xs font-extrabold text-emerald-700">現時点の合格者平均ペース</div>
              <div className="text-3xl font-extrabold text-emerald-700 mt-1">
                {passerAvgCurrentHours} <span className="text-sm font-bold text-slate-600">時間</span>
              </div>
              <div className="text-xs font-bold text-slate-600 mt-1">
                差：{currentHours - passerAvgCurrentHours >= 0 ? `+${(currentHours - passerAvgCurrentHours).toFixed(1)}` : (currentHours - passerAvgCurrentHours).toFixed(1)} 時間
              </div>
            </div>

            <div className="bg-slate-100 border-2 border-slate-300 rounded-2xl p-4">
              <div className="text-xs font-extrabold text-slate-700">{userSubject} 合格目安ライン</div>
              <div className="text-3xl font-extrabold text-slate-900 mt-1">
                {targetHours} <span className="text-sm font-bold text-slate-600">時間</span>
              </div>
              <div className="text-xs font-bold text-slate-600 mt-1">
                残り {Math.max(0, targetHours - currentHours).toFixed(1)} 時間
              </div>
            </div>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2">
            <div className="flex justify-between text-xs font-extrabold text-slate-700">
              <span>合格目安ラインまでの進捗</span>
              <span className="text-blue-600">{progressPct}%</span>
            </div>
            <div className="w-full h-4 bg-slate-200 rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-blue-600 to-emerald-500 rounded-full transition-all"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>

          <form
            onSubmit={handleManualSubmit}
            className="bg-slate-100 border border-slate-300 rounded-xl p-4 flex flex-wrap items-end gap-3"
          >
            <div>
              <label className="block text-xs font-extrabold text-slate-700 mb-1">
                自習室以外の学習時間を追加（時間）
              </label>
              <input
                type="number"
                min={0}
                max={24}
                value={manualHours}
                onChange={(e) => setManualHours(e.target.value)}
                className="w-24 px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 font-bold"
              />
            </div>
            <div>
              <label className="block text-xs font-extrabold text-slate-700 mb-1">（分）</label>
              <input
                type="number"
                min={0}
                max={59}
                step={5}
                value={manualMins}
                onChange={(e) => setManualMins(e.target.value)}
                className="w-24 px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 font-bold"
              />
            </div>
            <button
              type="submit"
              className="px-5 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs shadow-xs"
            >
              ＋ 学習時間を記録する
            </button>
          </form>
        </div>
      </section>

      {/* 機能ブロック2：受験生専用掲示板 */}
      <section className="bg-white border-2 border-indigo-200 border-t-4 border-t-indigo-600 rounded-2xl overflow-hidden shadow-md">
        <div className="bg-indigo-50/90 border-b border-indigo-200 px-6 py-4 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-lg sm:text-xl font-extrabold text-slate-900">
              受験生専用掲示板（学習ログ・振り返り共有）
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              同じ目標を持つ受験生だけの安心・クローズドな掲示板です。
            </p>
          </div>
          <button
            type="button"
            onMouseEnter={() => setShowBoardHelp(true)}
            onMouseLeave={() => setShowBoardHelp(false)}
            onClick={() => setShowBoardHelp(!showBoardHelp)}
            className="w-7 h-7 rounded-full bg-white hover:bg-indigo-600 hover:text-white border border-indigo-300 text-indigo-700 font-extrabold text-xs flex items-center justify-center shrink-0 cursor-help"
            aria-label="掲示板の解説"
          >
            ？
          </button>
        </div>

        <div className="p-6 sm:p-7 space-y-5">
          {showBoardHelp && (
            <div className="p-4 rounded-xl bg-indigo-50 border border-indigo-200 text-xs text-slate-800 space-y-1">
              <div className="font-extrabold text-indigo-800">💡 受験生専用掲示板の使い方</div>
              <p>・今日の勉強内容や理論暗記のコツ、答練の振り返りなどを投稿できます。</p>
              <p>・自分の投稿は右下の「🗑️ 削除する」からいつでも削除できます。</p>
            </div>
          )}

          <form
            onSubmit={handleCreatePost}
            className="bg-slate-50 border border-slate-300 rounded-xl p-4 space-y-3"
          >
            <textarea
              rows={3}
              value={postText}
              onChange={(e) => setPostText(e.target.value)}
              placeholder="今日の積み上げや学習の振り返りを共有しましょう..."
              className="w-full px-4 py-3 bg-white border border-slate-300 rounded-xl text-sm text-slate-900 focus:outline-none focus:border-indigo-600"
            />
            <div className="flex justify-end">
              <button
                type="submit"
                className="px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold text-xs shadow-xs"
              >
                掲示板に投稿する
              </button>
            </div>
          </form>

          {loadingPosts ? (
            <div className="text-center py-6 text-xs font-bold text-slate-500">
              投稿を読み込み中...
            </div>
          ) : visiblePosts.length === 0 ? (
            <div className="text-center py-8 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-500">
              まだ投稿はありません。最初の学習記録を投稿してみましょう！
            </div>
          ) : (
            <div className="space-y-3 pt-1">
              {visiblePosts.map((post) => {
                const isMine = post.userId === userId;
                return (
                  <div
                    key={post.id}
                    className={`border-2 rounded-xl p-4 space-y-2 ${
                      isMine
                        ? 'border-indigo-200 bg-indigo-50/40'
                        : 'border-slate-200 bg-slate-50/80'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-extrabold text-sm text-slate-900">
                          {post.userName}
                        </span>
                        <span className="text-[11px] font-extrabold px-2.5 py-0.5 rounded-full bg-blue-600 text-white">
                          {post.subject}
                        </span>
                      </div>
                      <span className="text-xs font-medium text-slate-500">{post.createdAt}</span>
                    </div>

                    <p className="text-sm text-slate-800 leading-relaxed whitespace-pre-wrap bg-white border border-slate-200 rounded-lg p-3">
                      {post.content}
                    </p>

                    <div className="flex justify-end pt-0.5">
                      {isMine ? (
                        <button
                          type="button"
                          onClick={() => handleDeletePost(post.id)}
                          className="text-xs font-extrabold text-rose-600 hover:text-rose-800 bg-rose-50 border border-rose-200 px-2.5 py-1 rounded-lg"
                        >
                          🗑️ 削除する
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onBlockUser(post.userId)}
                          className="text-xs text-slate-500 hover:text-slate-800 underline"
                        >
                          このユーザーを非表示（ブロック）
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

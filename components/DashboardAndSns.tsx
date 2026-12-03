'use client';

import React, { useState } from 'react';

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
  userSubject,
  currentTotalMinutes,
  blockedUserIds,
  onAddManualMinutes,
  onBlockUser,
}: Props) {
  const [manualMinutes, setManualMinutes] = useState(60);
  const [leaderboardSubject, setLeaderboardSubject] = useState(userSubject);

  const [postMode, setPostMode] = useState<'X_SHORT' | 'BLOG'>('X_SHORT');
  const [blogTitle, setBlogTitle] = useState('');
  const [postContent, setPostContent] = useState('');
  const [snsFilter, setSnsFilter] = useState<'ALL' | 'X_SHORT' | 'BLOG'>('ALL');

  const [posts, setPosts] = useState<SnsPostItem[]>([
    {
      id: 'p1',
      authorId: 'u2',
      authorName: 'たなか（簿財）',
      authorTitle: '理論暗記マスター',
      postType: 'X_SHORT',
      content: '3人1組自習室で総合問題1年分完了！1人だったら絶対スマホ見てた…。',
      subjectTag: '簿記論',
      studyMinutesAttached: 100,
      createdAt: '15分前',
    },
    {
      id: 'p2',
      authorId: 'u3',
      authorName: 'さとう（法人）',
      authorTitle: '週末追い込み勢',
      postType: 'BLOG',
      title: '社会人受験生が平日に2.5時間捻出するためにやめた3つのこと',
      content:
        'フルタイム勤務しながら法人税法に合格するため、帰宅後すぐ自習室に予約を入れて強制的に机に向かうルーティンを作りました。最初の15分さえ乗り切れば集中できます。',
      subjectTag: '法人税法',
      createdAt: '2時間前',
    },
  ]);

  const targetHours = PASSER_BENCHMARK_HOURS[userSubject] || 450;
  const myHours = Math.round((currentTotalMinutes / 60) * 10) / 10;
  const progressPct = Math.min(100, Math.round((myHours / targetHours) * 100));
  const remainingHours = Math.max(0, Math.round((targetHours - myHours) * 10) / 10);

  const leaderboard = [
    { rank: 1, name: 'たなか（簿財）', title: '理論暗記マスター', hours: 420.5 },
    { rank: 2, name: `${userName}（あなた）`, title: '朝活の鉄人', hours: myHours },
    { rank: 3, name: 'みさき（簿記）', title: '継続14日達成', hours: 285.0 },
  ].sort((a, b) => b.hours - a.hours);

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (manualMinutes <= 0) return;
    onAddManualMinutes(userSubject, manualMinutes);
    alert(`${userSubject}の学習時間を ${manualMinutes}分 追加しました！`);
  };

  const handlePostSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!postContent.trim()) return;
    if (postMode === 'BLOG' && !blogTitle.trim()) {
      alert('ブログ記事のタイトルを入力してください。');
      return;
    }
    const newPost: SnsPostItem = {
      id: `p-${Date.now()}`,
      authorId: userId,
      authorName: userName,
      authorTitle: '朝活の鉄人',
      postType: postMode,
      title: postMode === 'BLOG' ? blogTitle : undefined,
      content: postContent,
      subjectTag: userSubject,
      createdAt: 'たった今',
    };
    setPosts([newPost, ...posts]);
    setBlogTitle('');
    setPostContent('');
  };

  const visiblePosts = posts
    .filter((p) => !blockedUserIds.includes(p.authorId))
    .filter((p) => (snsFilter === 'ALL' ? true : p.postType === snsFilter));

  return (
    <div className="max-w-5xl mx-auto p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 text-white">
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
            {leaderboard.map((row, idx) => (
              <div
                key={row.name}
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
            ))}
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
          {visiblePosts.map((post) => (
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
          ))}
        </div>
      </div>
    </div>
  );
}

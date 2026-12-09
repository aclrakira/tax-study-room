'use client';

import React, { useState } from 'react';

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

  const [posts, setPosts] = useState<PostItem[]>([
    {
      id: 'init-1',
      userId: 'peer-1',
      userName: 'サトウ（大原通信）',
      userTitle: '100時間突破の鉄人',
      subject: userSubject,
      content: '仕事終わりに60分1コマ完了！3人1組だとスマホを触らずに一気に解き切れるので助かります。',
      createdAt: '2時間前',
    },
    {
      id: 'init-2',
      userId: 'peer-2',
      userName: 'ヤマダ（社会人受験）',
      userTitle: '10時間達成ルーキー',
      subject: userSubject,
      content: '理論の柱挙げがようやく定着してきました。明日も朝6時から1コマ入室します！',
      createdAt: '5時間前',
    },
  ]);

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

  const handleCreatePost = (e: React.FormEvent) => {
    e.preventDefault();
    if (!postText.trim()) return;
    const newPost: PostItem = {
      id: `post-${Date.now()}`,
      userId,
      userName,
      userTitle,
      subject: userSubject,
      content: postText.trim(),
      createdAt: 'たった今',
    };
    setPosts((prev) => [newPost, ...prev]);
    setPostText('');
  };

  const handleDeletePost = (postId: string) => {
    if (!window.confirm('この投稿を削除しますか？')) return;
    setPosts((prev) => prev.filter((p) => p.id !== postId));
  };

  const visiblePosts = posts.filter((p) => !blockedUserIds.includes(p.userId));

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {/* 1. 学習時間管理＆合格者平均比較 */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-sm space-y-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="inline-block text-xs font-bold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 mb-1.5">
              {userTitle}
            </span>
            <h2 className="text-xl font-extrabold text-slate-900">
              {userSubject}｜学習時間管理 ＆ 合格者平均比較
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setShowStatsHelp(!showStatsHelp)}
            className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-700 font-extrabold text-sm flex items-center justify-center shrink-0"
            title="学習時間比較の解説"
          >
            ？
          </button>
        </div>

        {showStatsHelp && (
          <div className="p-4 rounded-xl bg-blue-50 border border-blue-200 text-xs text-slate-800 space-y-1">
            <div className="font-extrabold text-blue-800">💡 学習時間比較について</div>
            <p>・自習室での自動記録に加え、予備校での自習やスキマ時間の勉強も下のフォームから手入力で合算できます。</p>
            <p>・合格目安時間（{userSubject}：{targetHours}時間）および現時点の合格者平均ペースとリアルタイムで比較できます。</p>
          </div>
        )}

        <div className="grid sm:grid-cols-3 gap-4">
          <div className="bg-blue-50/70 border border-blue-200 rounded-2xl p-4">
            <div className="text-xs font-bold text-blue-700">あなたの累計学習時間</div>
            <div className="text-3xl font-extrabold text-slate-900 mt-1">
              {currentHours} <span className="text-sm font-bold text-slate-600">時間</span>
            </div>
            <div className="text-xs text-slate-500 mt-1">達成率 {progressPct}%</div>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4">
            <div className="text-xs font-bold text-slate-600">現時点の合格者平均ペース</div>
            <div className="text-3xl font-extrabold text-emerald-600 mt-1">
              {passerAvgCurrentHours} <span className="text-sm font-bold text-slate-600">時間</span>
            </div>
            <div className="text-xs text-slate-500 mt-1">
              差：{currentHours - passerAvgCurrentHours >= 0 ? `+${(currentHours - passerAvgCurrentHours).toFixed(1)}` : (currentHours - passerAvgCurrentHours).toFixed(1)} 時間
            </div>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4">
            <div className="text-xs font-bold text-slate-600">{userSubject} 合格目安ライン</div>
            <div className="text-3xl font-extrabold text-slate-800 mt-1">
              {targetHours} <span className="text-sm font-bold text-slate-600">時間</span>
            </div>
            <div className="text-xs text-slate-500 mt-1">
              残り {Math.max(0, targetHours - currentHours).toFixed(1)} 時間
            </div>
          </div>
        </div>

        {/* 進捗バー */}
        <div className="space-y-2">
          <div className="flex justify-between text-xs font-bold text-slate-700">
            <span>合格目安ラインまでの進捗</span>
            <span>{progressPct}%</span>
          </div>
          <div className="w-full h-3.5 bg-slate-200 rounded-full overflow-hidden">
            <div
              className="h-full bg-blue-600 rounded-full transition-all"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        {/* 自習室以外の学習時間手入力フォーム */}
        <form
          onSubmit={handleManualSubmit}
          className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex flex-wrap items-end gap-3"
        >
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              自習室以外の学習時間を追加（時間）
            </label>
            <input
              type="number"
              min={0}
              max={24}
              value={manualHours}
              onChange={(e) => setManualHours(e.target.value)}
              className="w-24 px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-900"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">（分）</label>
            <input
              type="number"
              min={0}
              max={59}
              step={5}
              value={manualMins}
              onChange={(e) => setManualMins(e.target.value)}
              className="w-24 px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-900"
            />
          </div>
          <button
            type="submit"
            className="px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-2xs"
          >
            ＋ 学習時間を記録する
          </button>
        </form>
      </div>

      {/* 2. 受験生専用掲示板 */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-sm space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-xl font-extrabold text-slate-900">
              受験生専用掲示板（学習ログ・振り返り共有）
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              同じ目標を持つ受験生だけの安心・クローズドな掲示板です。
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowBoardHelp(!showBoardHelp)}
            className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-700 font-extrabold text-sm flex items-center justify-center shrink-0"
            title="掲示板の解説"
          >
            ？
          </button>
        </div>

        {showBoardHelp && (
          <div className="p-4 rounded-xl bg-blue-50 border border-blue-200 text-xs text-slate-800 space-y-1">
            <div className="font-extrabold text-blue-800">💡 受験生専用掲示板の使い方</div>
            <p>・今日の勉強内容や理論暗記のコツ、答練の振り返りなどを投稿できます。</p>
            <p>・自分の投稿は右下の「🗑️ 削除する」からいつでも削除できます。</p>
          </div>
        )}

        <form onSubmit={handleCreatePost} className="space-y-3">
          <textarea
            rows={3}
            value={postText}
            onChange={(e) => setPostText(e.target.value)}
            placeholder="今日の積み上げや学習の振り返りを共有しましょう..."
            className="w-full px-4 py-3 bg-white border border-slate-300 rounded-xl text-sm text-slate-900 focus:outline-none focus:border-blue-600"
          />
          <div className="flex justify-end">
            <button
              type="submit"
              className="px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-xs"
            >
              投稿する
            </button>
          </div>
        </form>

        <div className="space-y-3 pt-2">
          {visiblePosts.map((post) => {
            const isMine = post.userId === userId;
            return (
              <div
                key={post.id}
                className="border border-slate-200 rounded-xl p-4 bg-slate-50/60 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-extrabold text-sm text-slate-900">
                      {post.userName}
                    </span>
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                      {post.subject}
                    </span>
                  </div>
                  <span className="text-xs text-slate-400">{post.createdAt}</span>
                </div>

                <p className="text-sm text-slate-800 leading-relaxed whitespace-pre-wrap">
                  {post.content}
                </p>

                <div className="flex justify-end pt-1">
                  {isMine ? (
                    <button
                      type="button"
                      onClick={() => handleDeletePost(post.id)}
                      className="text-xs font-bold text-rose-600 hover:text-rose-800"
                    >
                      🗑️ 削除する
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onBlockUser(post.userId)}
                      className="text-xs text-slate-400 hover:text-slate-700 underline"
                    >
                      このユーザーを非表示（ブロック）
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

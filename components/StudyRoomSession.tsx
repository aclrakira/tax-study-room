'use client';

import React, { useEffect, useState } from 'react';
import { ActiveRoom } from './StudyLobby';

interface Props {
  room: ActiveRoom;
  currentUser: {
    userId: string;
    displayName: string;
    studySubject: string;
    targetPassYear: number;
    fiscalYearMinutes: number;
    streakDays: number;
    titleBadge: string;
  };
  blockedUserIds: string[];
  onCompleteAndRecord: (studiedMinutes: number) => void;
  onCancelEntry: () => void;
  onBlockUser: (targetUserId: string, isReport?: boolean) => void;
}

export default function StudyRoomSession({
  room,
  currentUser,
  blockedUserIds,
  onCompleteAndRecord,
  onCancelEntry,
  onBlockUser,
}: Props) {
  const isChatRoom = room.mode === 'CHAT';
  const [goalText, setGoalText] = useState('');
  const [goalDeclared, setGoalDeclared] = useState(isChatRoom);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [showReflectionModal, setShowReflectionModal] = useState(false);
  const [reflectionText, setReflectionText] = useState('');
  const [achievementRate, setAchievementRate] = useState(100);
  const [showHelp, setShowHelp] = useState(false);

  useEffect(() => {
    if (!goalDeclared) return;
    const timer = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [goalDeclared]);

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const handleDeclareGoal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!goalText.trim()) {
      alert('今回の自習で取り組む目標を入力してください。');
      return;
    }
    setGoalDeclared(true);
  };

  const handleFinishSession = () => {
    if (isChatRoom) {
      onCompleteAndRecord(0);
      return;
    }
    setShowReflectionModal(true);
  };

  const handleConfirmReflection = (e: React.FormEvent) => {
    e.preventDefault();
    const recordedMins = Math.max(1, Math.round(elapsedSeconds / 60) || room.durationMinutes);
    onCompleteAndRecord(recordedMins);
  };

  const visibleMembers = room.members.filter(
    (m) => !blockedUserIds.includes(m.userId)
  );

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-sm space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4">
          <div>
            <span
              className={`inline-block text-xs font-bold px-2.5 py-0.5 rounded-full mb-1.5 ${
                isChatRoom
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  : 'bg-blue-50 text-blue-700 border border-blue-200'
              }`}
            >
              {isChatRoom ? '☕ 雑談ルーム（目標宣言・振り返り不要）' : `📚 ${room.subject} 集中自習中`}
            </span>
            <h2 className="text-xl font-extrabold text-slate-900">{room.title}</h2>
          </div>

          <div className="flex items-center gap-2">
            <div className="bg-slate-100 border border-slate-200 px-4 py-2 rounded-xl text-right">
              <div className="text-[11px] font-bold text-slate-500">経過時間</div>
              <div className="text-lg font-mono font-extrabold text-blue-600">
                {formatTimer(elapsedSeconds)}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowHelp(!showHelp)}
              className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-700 font-extrabold text-sm flex items-center justify-center"
              title="ルール解説"
            >
              ？
            </button>
          </div>
        </div>

        {showHelp && (
          <div className="p-4 rounded-xl bg-blue-50 border border-blue-200 text-xs text-slate-800 space-y-1">
            <div className="font-extrabold text-blue-800">💡 ルーム内のルール</div>
            <p>・手元や姿勢のみを映すぼかしカメラでの参加を推奨しています（顔出し不要）。</p>
            <p>・退室時は必ず「学習を終了して退室する」ボタンを押すと学習時間が自動記録されます。</p>
          </div>
        )}

        {/* 自習部屋のみ：目標宣言ステップ（宣言するまでZoomボタンを表示しない） */}
        {!isChatRoom && !goalDeclared ? (
          <form
            onSubmit={handleDeclareGoal}
            className="bg-amber-50 border border-amber-200 rounded-2xl p-6 space-y-4"
          >
            <div className="font-extrabold text-amber-950 text-base">
              STEP 1：今回の自習目標を宣言してから入室してください
            </div>
            <p className="text-xs text-amber-900 leading-relaxed">
              目標を宣言すると、ルームメンバーに共有され、Zoom入室ボタンが表示されます。
            </p>
            <input
              type="text"
              required
              value={goalText}
              onChange={(e) => setGoalText(e.target.value)}
              placeholder="例：法人税法の個別計算問題を2題解き、間違いノートにまとめる"
              className="w-full px-4 py-3 bg-white border border-amber-300 rounded-xl text-sm text-slate-900"
            />
            <div className="flex flex-wrap gap-3">
              <button
                type="submit"
                className="px-6 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm shadow-xs"
              >
                目標を宣言してZoom入室ボタンを表示する
              </button>
              <button
                type="button"
                onClick={onCancelEntry}
                className="px-4 py-3 rounded-xl bg-white border border-slate-300 text-slate-600 font-bold text-xs"
              >
                ロビーへ戻る
              </button>
            </div>
          </form>
        ) : (
          <div className="bg-blue-50/70 border border-blue-200 rounded-2xl p-6 space-y-4">
            {!isChatRoom && (
              <div className="bg-white border border-blue-200 rounded-xl p-3.5 text-sm">
                <span className="text-xs font-bold text-blue-600 block mb-0.5">
                  あなたの目標宣言
                </span>
                <strong className="text-slate-900">{goalText}</strong>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <a
                href={room.zoomUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-extrabold text-sm shadow-sm transition"
              >
                🎥 Zoom自習室を開く（別タブ）
              </a>

              <button
                type="button"
                onClick={handleFinishSession}
                className="px-5 py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm shadow-xs transition"
              >
                {isChatRoom ? '雑談ルームを退室する' : '✅ 学習を終了して振り返り・自動記録する'}
              </button>
            </div>
          </div>
        )}

        {/* 同席メンバー一覧（ブロック・通報ボタン付き） */}
        <div className="space-y-3">
          <h3 className="text-sm font-extrabold text-slate-800">
            同席メンバー（{visibleMembers.length} / 3名）
          </h3>
          <div className="grid sm:grid-cols-3 gap-3">
            {visibleMembers.map((member) => {
              const isMe = member.userId === currentUser.userId;
              return (
                <div
                  key={member.userId}
                  className={`border rounded-xl p-4 space-y-2 ${
                    isMe
                      ? 'bg-blue-50/50 border-blue-300'
                      : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-extrabold text-sm text-slate-900">
                      {member.displayName} {isMe && '（あなた）'}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500">科目: {member.studySubject}</div>
                  {!isChatRoom && (
                    <div className="text-xs bg-white border border-slate-200 rounded-lg p-2 text-slate-700">
                      {isMe ? goalText || '（目標宣言待ち）' : member.goalText || '集中学習中'}
                    </div>
                  )}
                  {!isMe && (
                    <div className="pt-1 flex items-center gap-2 text-[11px]">
                      <button
                        type="button"
                        onClick={() => onBlockUser(member.userId, false)}
                        className="text-slate-500 hover:text-slate-800 underline"
                      >
                        ブロック
                      </button>
                      <button
                        type="button"
                        onClick={() => onBlockUser(member.userId, true)}
                        className="text-rose-600 hover:text-rose-800 underline"
                      >
                        通報してブロック
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* 自習終了時の振り返りモーダル */}
      {showReflectionModal && !isChatRoom && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 z-30">
          <form
            onSubmit={handleConfirmReflection}
            className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4 text-slate-900"
          >
            <h3 className="text-lg font-extrabold">お疲れさまでした！今回の振り返り</h3>
            <p className="text-xs text-slate-600">
              振り返りを記録すると、今回の学習時間が自動的に累計へ加算されます。
            </p>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                目標達成度（{achievementRate}%）
              </label>
              <input
                type="range"
                min={0}
                max={100}
                step={10}
                value={achievementRate}
                onChange={(e) => setAchievementRate(Number(e.target.value))}
                className="w-full"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                振り返りメモ（任意）
              </label>
              <textarea
                rows={3}
                value={reflectionText}
                onChange={(e) => setReflectionText(e.target.value)}
                placeholder="例：予定通り2題完了。次は計算スピードを意識する。"
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm text-slate-900"
              />
            </div>
            <div className="flex gap-2 justify-end">
              <button
                type="button"
                onClick={() => setShowReflectionModal(false)}
                className="px-4 py-2.5 rounded-xl bg-slate-100 text-slate-700 font-bold text-xs"
              >
                戻る
              </button>
              <button
                type="submit"
                className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs"
              >
                記録して終了する
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

'use client';

import React, { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabaseClient';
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
  const [blurChecked, setBlurChecked] = useState(false);
  const [muteChecked, setMuteChecked] = useState(false);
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

  const leaveRoomInDb = async (reflection?: string, achieved?: boolean) => {
    try {
      await supabase
        .from('room_participants')
        .update({
          is_active: false,
          reflection_text: reflection || null,
          achieved_goal: achieved ?? null,
        })
        .eq('room_id', room.id)
        .eq('user_id', currentUser.userId);

      const { data: remaining } = await supabase
        .from('room_participants')
        .select('id')
        .eq('room_id', room.id)
        .eq('is_active', true);

      const count = (remaining || []).length;
      await supabase
        .from('study_rooms')
        .update({
          current_count: count,
          status: count === 0 ? 'FINISHED' : 'WAITING',
        })
        .eq('id', room.id);
    } catch {}
  };

  const handleDeclareGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!goalText.trim()) {
      alert('今回の自習で取り組む目標を入力してください。');
      return;
    }
    try {
      await supabase
        .from('room_participants')
        .update({ goal_declaration: goalText.trim() })
        .eq('room_id', room.id)
        .eq('user_id', currentUser.userId);
    } catch {}
    setGoalDeclared(true);
  };

  const handleFinishSession = async () => {
    if (isChatRoom) {
      await leaveRoomInDb();
      onCompleteAndRecord(0);
      return;
    }
    setShowReflectionModal(true);
  };

  const handleConfirmReflection = async (e: React.FormEvent) => {
    e.preventDefault();
    const recordedMins = Math.max(1, Math.round(elapsedSeconds / 60) || room.durationMinutes);
    await leaveRoomInDb(reflectionText.trim(), achievementRate >= 80);
    onCompleteAndRecord(recordedMins);
  };

  const handleCancel = async () => {
    await leaveRoomInDb();
    onCancelEntry();
  };

  const visibleMembers = room.members.filter(
    (m) => !blockedUserIds.includes(m.userId)
  );

  const currentStep = showReflectionModal ? 3 : goalDeclared ? 2 : 1;
  const canOpenZoom = isChatRoom || (blurChecked && muteChecked);

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {!isChatRoom && (
        <div className="bg-white border-2 border-slate-300 rounded-2xl p-3 shadow-xs">
          <div className="grid grid-cols-3 gap-2 text-center text-xs font-extrabold">
            <div
              className={`py-2.5 px-2 rounded-xl border transition ${
                currentStep === 1
                  ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                  : 'bg-slate-100 text-slate-400 border-slate-200'
              }`}
            >
              ① 目標宣言
            </div>
            <div
              className={`py-2.5 px-2 rounded-xl border transition ${
                currentStep === 2
                  ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                  : 'bg-slate-100 text-slate-400 border-slate-200'
              }`}
            >
              ② ZOOM自習中
            </div>
            <div
              className={`py-2.5 px-2 rounded-xl border transition ${
                currentStep === 3
                  ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                  : 'bg-slate-100 text-slate-400 border-slate-200'
              }`}
            >
              ③ 退室時の振り返り（記録完了）
            </div>
          </div>
        </div>
      )}

      <div
        className={`bg-white border-2 rounded-2xl overflow-hidden shadow-md ${
          isChatRoom
            ? 'border-emerald-300 border-t-4 border-t-emerald-600'
            : 'border-blue-300 border-t-4 border-t-blue-600'
        }`}
      >
        <div
          className={`px-6 py-4 border-b flex flex-wrap items-center justify-between gap-3 ${
            isChatRoom
              ? 'bg-emerald-50 border-emerald-200'
              : 'bg-blue-50 border-blue-200'
          }`}
        >
          <div>
            <span
              className={`inline-block text-xs font-extrabold px-2.5 py-0.5 rounded-full text-white mb-1 ${
                isChatRoom ? 'bg-emerald-600' : 'bg-blue-600'
              }`}
            >
              {isChatRoom ? '☕ 雑談ルーム（宣言・振り返り不要）' : `📚 ${room.subject} 集中自習室`}
            </span>
            <h2 className="text-lg sm:text-xl font-extrabold text-slate-900">{room.title}</h2>
          </div>

          <div className="flex items-center gap-2">
            <div className="bg-white border-2 border-slate-300 px-4 py-1.5 rounded-xl text-right">
              <div className="text-[10px] font-bold text-slate-500">経過時間</div>
              <div className="text-lg font-mono font-extrabold text-blue-600">
                {formatTimer(elapsedSeconds)}
              </div>
            </div>
            <button
              type="button"
              onMouseEnter={() => setShowHelp(true)}
              onMouseLeave={() => setShowHelp(false)}
              onClick={() => setShowHelp(!showHelp)}
              className="w-8 h-8 rounded-full bg-white hover:bg-blue-600 hover:text-white border border-slate-300 text-slate-700 font-extrabold text-sm flex items-center justify-center cursor-help"
              aria-label="ルーム内ルール解説"
            >
              ？
            </button>
          </div>
        </div>

        <div className="p-6 sm:p-7 space-y-6">
          {showHelp && (
            <div className="p-4 rounded-xl bg-blue-50 border border-blue-300 text-xs text-slate-800 space-y-1">
              <div className="font-extrabold text-blue-800">💡 ルーム内のルール</div>
              <p>・手元や姿勢のみを映すぼかしカメラ＋マイクミュートでの参加が必須です。</p>
              <p>・Zoomを閉じただけでは記録されません。「③ 退室時の振り返り」を完了した時点で初めて記録されます。</p>
            </div>
          )}

          {!isChatRoom && !goalDeclared ? (
            <form
              onSubmit={handleDeclareGoal}
              className="bg-amber-50 border-2 border-amber-300 rounded-2xl p-6 space-y-4"
            >
              <div className="font-extrabold text-amber-950 text-base">
                STEP 1：今回の自習目標を宣言してください
              </div>
              <p className="text-xs text-amber-900 leading-relaxed">
                目標を宣言するとルームメンバーに共有され、Zoom入室画面へ進めます。
              </p>
              <input
                type="text"
                required
                value={goalText}
                onChange={(e) => setGoalText(e.target.value)}
                placeholder="例：法人税法の個別計算問題を2題解き、間違いノートにまとめる"
                className="w-full px-4 py-3 bg-white border-2 border-amber-300 rounded-xl text-sm text-slate-900"
              />
              <div className="flex flex-wrap gap-3">
                <button
                  type="submit"
                  className="px-6 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-extrabold text-sm shadow-sm"
                >
                  目標を宣言して次へ進む →
                </button>
                <button
                  type="button"
                  onClick={handleCancel}
                  className="px-4 py-3 rounded-xl bg-white border border-slate-300 text-slate-700 font-bold text-xs"
                >
                  ロビーへ戻る
                </button>
              </div>
            </form>
          ) : (
            <div className="bg-slate-50 border-2 border-slate-300 rounded-2xl p-6 space-y-5">
              {!isChatRoom && (
                <div className="bg-white border-l-4 border-l-blue-600 border border-slate-200 rounded-r-xl p-3.5 text-sm">
                  <span className="text-xs font-extrabold text-blue-600 block mb-0.5">
                    あなたの目標宣言
                  </span>
                  <strong className="text-slate-900">{goalText}</strong>
                </div>
              )}

              {!isChatRoom && (
                <div className="bg-amber-50 border border-amber-300 rounded-xl p-4 space-y-2.5">
                  <div className="text-xs font-extrabold text-amber-950">
                    必須確認（2つにチェックを入れるとZoomボタンが有効になります）
                  </div>
                  <label className="flex items-center gap-2.5 text-xs sm:text-sm font-bold text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={blurChecked}
                      onChange={(e) => setBlurChecked(e.target.checked)}
                      className="w-4 h-4 accent-blue-600"
                    />
                    <span>① カメラの「背景ぼかし」をONにして手元・姿勢のみ映します</span>
                  </label>
                  <label className="flex items-center gap-2.5 text-xs sm:text-sm font-bold text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={muteChecked}
                      onChange={(e) => setMuteChecked(e.target.checked)}
                      className="w-4 h-4 accent-blue-600"
                    />
                    <span>② マイクを「ミュート」にして私語なしで集中します</span>
                  </label>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                {canOpenZoom ? (
                  <a
                    href={room.zoomUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-extrabold text-sm shadow-md transition"
                  >
                    🎥 Zoom自習室を開く（別タブ）
                  </a>
                ) : (
                  <button
                    type="button"
                    disabled
                    className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-slate-300 text-slate-500 font-extrabold text-sm cursor-not-allowed"
                  >
                    🔒 上記2点にチェックでZoom開放
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleFinishSession}
                  className="px-5 py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-sm shadow-sm transition"
                >
                  {isChatRoom ? '雑談ルームを退室する' : '✅ ③ 振り返りを入力して記録完了する'}
                </button>
              </div>
            </div>
          )}

          {/* 同席メンバー枠 */}
          <div className="bg-slate-100 border border-slate-300 rounded-2xl p-5 space-y-3">
            <h3 className="text-sm font-extrabold text-slate-900">
              同席メンバー（{visibleMembers.length} / 3名）
            </h3>
            <div className="grid sm:grid-cols-3 gap-3">
              {visibleMembers.map((member) => {
                const isMe = member.userId === currentUser.userId;
                return (
                  <div
                    key={member.userId}
                    className={`border-2 rounded-xl p-4 space-y-2 bg-white shadow-2xs ${
                      isMe ? 'border-blue-500' : 'border-slate-200'
                    }`}
                  >
                    <div className="font-extrabold text-sm text-slate-900">
                      {member.displayName}{' '}
                      {isMe && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-100 text-blue-800">
                          あなた
                        </span>
                      )}
                    </div>
                    <div className="text-xs font-bold text-slate-500">
                      科目: {member.studySubject}
                    </div>
                    {!isChatRoom && (
                      <div className="text-xs bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-slate-800">
                        {isMe ? goalText || '（目標宣言待ち）' : member.goalText || '集中学習中'}
                      </div>
                    )}
                    {!isMe && (
                      <div className="pt-1 flex items-center gap-3 text-[11px] font-bold">
                        <button
                          type="button"
                          onClick={() => onBlockUser(member.userId, false)}
                          className="text-slate-500 hover:text-slate-900 underline"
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
      </div>

      {showReflectionModal && !isChatRoom && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-30">
          <form
            onSubmit={handleConfirmReflection}
            className="bg-white border-2 border-emerald-500 rounded-2xl max-w-md w-full overflow-hidden shadow-2xl text-slate-900"
          >
            <div className="bg-emerald-600 text-white px-6 py-4">
              <div className="text-xs font-bold opacity-90">STEP 3 / 3</div>
              <h3 className="text-lg font-extrabold">退室時の振り返り（記録完了）</h3>
            </div>
            <div className="p-6 space-y-4">
              <p className="text-xs text-slate-600">
                振り返りを記録すると、今回の学習時間が自動的に累計へ加算されます。
              </p>
              <div>
                <label className="block text-xs font-extrabold text-slate-800 mb-1">
                  目標達成度（{achievementRate}%）
                </label>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={10}
                  value={achievementRate}
                  onChange={(e) => setAchievementRate(Number(e.target.value))}
                  className="w-full accent-emerald-600"
                />
              </div>
              <div>
                <label className="block text-xs font-extrabold text-slate-800 mb-1">
                  振り返りメモ（任意）
                </label>
                <textarea
                  rows={3}
                  value={reflectionText}
                  onChange={(e) => setReflectionText(e.target.value)}
                  placeholder="例：予定通り2題完了。次は計算スピードを意識する。"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-sm text-slate-900"
                />
              </div>
              <div className="flex gap-2 justify-end pt-2">
                <button
                  type="button"
                  onClick={() => setShowReflectionModal(false)}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 border border-slate-300 text-slate-700 font-bold text-xs"
                >
                  戻る
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs shadow-sm"
                >
                  記録して退室完了する
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

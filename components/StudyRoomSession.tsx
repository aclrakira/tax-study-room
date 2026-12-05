'use client';

import React, { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabaseClient';
import { ActiveRoom } from './StudyLobby';

type Phase = 'DECLARE' | 'STUDYING_MUTED' | 'REFLECT';

interface ParticipantItem {
  id: string;
  userId: string;
  displayName: string;
  studySubject: string;
  targetPassYear: number;
  fiscalYearMinutes: number;
  streakDays: number;
  titleBadge: string;
  goalDeclaration: string;
  isMuted: boolean;
}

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
  onCompleteAndRecord: (minutes: number) => void;
  onBlockUser: (targetUserId: string, isReport: boolean) => void;
}

export default function StudyRoomSession({
  room,
  currentUser,
  blockedUserIds,
  onCompleteAndRecord,
  onBlockUser,
}: Props) {
  const [phase, setPhase] = useState<Phase>('DECLARE');
  const [myGoal, setMyGoal] = useState('');
  const [reflection, setReflection] = useState('');
  const [achieved, setAchieved] = useState<boolean>(true);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [participants, setParticipants] = useState<ParticipantItem[]>([]);
  const [myParticipantId, setMyParticipantId] = useState<string | null>(null);

  const syncParticipants = async () => {
    try {
      const { data: list } = await supabase
        .from('room_participants')
        .select('*')
        .eq('room_id', room.id)
        .eq('is_active', true);

      let currentList = list || [];
      const alreadyIn = currentList.find((p: any) => p.user_id === currentUser.userId);

      if (!alreadyIn) {
        const { data: created } = await supabase
          .from('room_participants')
          .insert({
            room_id: room.id,
            user_id: currentUser.userId,
            display_name: currentUser.displayName,
            study_subject: currentUser.studySubject,
            target_pass_year: currentUser.targetPassYear,
            fiscal_year_minutes: currentUser.fiscalYearMinutes,
            streak_days: currentUser.streakDays,
            title_badge: currentUser.titleBadge,
            goal_declaration: '',
            is_muted: false,
            is_active: true,
          })
          .select()
          .single();

        if (created) {
          setMyParticipantId(created.id);
          currentList = [...currentList, created];
        }
      } else {
        setMyParticipantId(alreadyIn.id);
      }

      setParticipants(
        currentList.map((p: any) => ({
          id: p.id,
          userId: p.user_id,
          displayName: p.display_name,
          studySubject: p.study_subject,
          targetPassYear: p.target_pass_year || 2027,
          fiscalYearMinutes: p.fiscal_year_minutes || 0,
          streakDays: p.streak_days || 1,
          titleBadge: p.title_badge || '駆け出し受験生',
          goalDeclaration: p.goal_declaration || '',
          isMuted: Boolean(p.is_muted),
        }))
      );
    } catch {
      setParticipants([
        {
          id: 'self',
          userId: currentUser.userId,
          displayName: currentUser.displayName,
          studySubject: currentUser.studySubject,
          targetPassYear: currentUser.targetPassYear,
          fiscalYearMinutes: currentUser.fiscalYearMinutes,
          streakDays: currentUser.streakDays,
          titleBadge: currentUser.titleBadge,
          goalDeclaration: myGoal,
          isMuted: phase === 'STUDYING_MUTED',
        },
      ]);
    }
  };

  useEffect(() => {
    syncParticipants();
    const poll = setInterval(syncParticipants, 10000);
    return () => clearInterval(poll);
  }, [room.id]);

  useEffect(() => {
    if (phase !== 'STUDYING_MUTED') return;
    const timer = setInterval(() => setElapsedSeconds((prev) => prev + 1), 1000);
    return () => clearInterval(timer);
  }, [phase]);

  const handleStartStudy = async () => {
    if (!myGoal.trim()) return alert('ルーム終了までにやることを宣言してください。');
    if (myParticipantId) {
      try {
        await supabase
          .from('room_participants')
          .update({
            goal_declaration: myGoal.trim(),
            is_muted: true,
          })
          .eq('id', myParticipantId);
      } catch {}
    }
    setPhase('STUDYING_MUTED');
    syncParticipants();
  };

  const handleLeaveRoom = async () => {
    const studiedMinutes = Math.max(1, Math.round(elapsedSeconds / 60));
    try {
      if (myParticipantId) {
        await supabase
          .from('room_participants')
          .update({
            reflection_text: reflection,
            achieved_goal: achieved,
            is_active: false,
          })
          .eq('id', myParticipantId);
      }
      const nextCount = Math.max(0, participants.length - 1);
      await supabase
        .from('study_rooms')
        .update({
          current_count: nextCount,
          status: nextCount === 0 ? 'FINISHED' : 'WAITING',
        })
        .eq('id', room.id);
    } catch {}
    onCompleteAndRecord(studiedMinutes);
  };

  const visibleParticipants = participants.filter((p) => !blockedUserIds.includes(p.userId));
  const slots = [0, 1, 2].map((idx) => visibleParticipants[idx] || null);

  return (
    <div className="max-w-5xl mx-auto p-6 bg-slate-900 text-white rounded-2xl border border-slate-700 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-700 pb-4">
        <div>
          <span className="text-xs font-bold px-3 py-1 rounded-full bg-blue-600">
            {room.mode === 'RANDOM' && `ランダムマッチング（${room.subject}）`}
            {room.mode === 'ORIGINAL' && `オリジナルルーム（${room.subject}）`}
            {room.mode === 'CHAT' && `雑談部屋：${room.chatTheme || '息抜きトーク'}`}
          </span>
          <h2 className="text-xl font-bold mt-2">
            {phase === 'DECLARE' && '① 開始前宣言フェーズ（Zoom入室＆目標宣言）'}
            {phase === 'STUDYING_MUTED' && '② 集中自習中（宣言完了・自動ミュート中）'}
            {phase === 'REFLECT' && '③ 終了反省フェーズ（目標達成の振り返り）'}
          </h2>
        </div>
        <div className="text-right">
          <div className="text-xs text-slate-400">今回の自習経過</div>
          <div className="text-2xl font-mono font-bold text-emerald-400">
            {Math.floor(elapsedSeconds / 60)}分 {elapsedSeconds % 60}秒
          </div>
        </div>
      </div>

      <div className="bg-blue-950/60 border border-blue-500/40 rounded-xl p-4 flex flex-col md:flex-row items-center justify-between gap-4">
        <div className="text-xs space-y-1 text-slate-200">
          <div className="font-bold text-sm text-blue-300">🎥 Zoom自習室への接続ルール（カメラぼかし・マイク制御）</div>
          <p>・Zoom入室時は必ず<strong>「背景をぼかす」</strong>をONにし、手元または肩上のみ映してください。</p>
          <p>・開始時の目標宣言が終わったら、Zoom側のマイクも必ず<strong>ミュート</strong>にしてください。</p>
        </div>
        {room.zoomUrl ? (
          <a
            href={room.zoomUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="px-5 py-3 bg-blue-600 hover:bg-blue-500 font-bold rounded-xl text-sm whitespace-nowrap shadow"
          >
            🔗 Zoom自習室を開く（別タブ）
          </a>
        ) : (
          <span className="text-xs text-amber-300 bg-amber-500/10 px-3 py-2 rounded-lg">
            ※環境変数 NEXT_PUBLIC_ZOOM_DEFAULT_URL にZoom URLを登録するとここにZoom入室ボタンが表示されます
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {slots.map((m, idx) =>
          m ? (
            <div key={m.id} className="bg-slate-800 rounded-xl p-4 border border-slate-700 flex flex-col justify-between space-y-3">
              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-sm text-white">
                    {m.displayName} {m.userId === currentUser.userId && '（あなた）'}
                  </span>
                  <span className="px-2 py-0.5 bg-amber-500/20 text-amber-300 rounded font-semibold">
                    🏅 {m.titleBadge}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span>🔒 カメラぼかし推奨</span>
                  <span>{m.isMuted ? '🔇 ミュート中' : '🎙️ 宣言待ち'}</span>
                </div>
                <div className="grid grid-cols-2 gap-1 text-slate-300 bg-slate-900/70 p-2 rounded">
                  <div>科目：<strong className="text-blue-300">{m.studySubject}</strong></div>
                  <div>目標：<strong>{m.targetPassYear}年度</strong></div>
                  <div>今年度：<strong>{Math.round(m.fiscalYearMinutes / 60)}時間</strong></div>
                  <div>連続入室：<strong className="text-emerald-400">{m.streakDays}日</strong></div>
                </div>
                <div className="p-2.5 bg-slate-700/50 rounded text-slate-200">
                  <span className="text-slate-400">今回の宣言：</span>
                  {m.userId === currentUser.userId ? (myGoal || m.goalDeclaration || '（未宣言）') : (m.goalDeclaration || '（宣言入力中...）')}
                </div>
              </div>

              {m.userId !== currentUser.userId && (
                <div className="pt-2 border-t border-slate-700 flex justify-end gap-3">
                  <button
                    onClick={() => onBlockUser(m.userId, false)}
                    className="text-[11px] text-slate-400 hover:text-white underline"
                  >
                    ブロック
                  </button>
                  <button
                    onClick={() => onBlockUser(m.userId, true)}
                    className="text-[11px] text-rose-400 hover:text-rose-300 underline"
                  >
                    通報してブロック
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div
              key={`empty-${idx}`}
              className="bg-slate-800/40 rounded-xl p-4 border border-dashed border-slate-700 flex flex-col items-center justify-center text-center text-slate-500 min-h-[200px]"
            >
              <span className="text-2xl mb-1">🪑</span>
              <div className="text-xs font-bold">空き席（他の受験生の入室待ち）</div>
              <div className="text-[11px] mt-1">最大3名まで自動でマッチングされます</div>
            </div>
          )
        )}
      </div>

      {phase === 'DECLARE' && (
        <div className="bg-slate-800 p-4 rounded-xl border border-blue-500/40 space-y-3">
          <p className="text-sm text-blue-200">
            💡 ルーム終了までにやることを宣言してください（宣言後に自動ミュート状態へ切り替わります）。
          </p>
          <div className="flex flex-col md:flex-row gap-2">
            <input
              type="text"
              value={myGoal}
              onChange={(e) => setMyGoal(e.target.value)}
              placeholder="例：簿記論の個別問題集を15ページ進める！"
              className="flex-1 px-3 py-2 rounded-lg bg-slate-900 border border-slate-600 text-sm"
            />
            <button
              onClick={handleStartStudy}
              className="px-5 py-2 bg-blue-600 hover:bg-blue-500 font-bold rounded-lg text-sm whitespace-nowrap"
            >
              宣言してミュート開始
            </button>
          </div>
        </div>
      )}

      {phase === 'STUDYING_MUTED' && (
        <div className="flex flex-wrap justify-between items-center gap-3 bg-slate-800 p-4 rounded-xl">
          <span className="text-sm text-slate-300">
            宣言通り集中しましょう。終了時間が来たら反省フェーズへ進みます。
          </span>
          <button
            onClick={() => setPhase('REFLECT')}
            className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 font-bold rounded-lg text-sm"
          >
            終了して目標達成を反省する
          </button>
        </div>
      )}

      {phase === 'REFLECT' && (
        <div className="bg-slate-800 p-4 rounded-xl border border-emerald-500/40 space-y-3">
          <div className="flex items-center gap-4 text-sm">
            <span>宣言した目標は達成できましたか？</span>
            <label className="flex items-center gap-1">
              <input type="radio" checked={achieved} onChange={() => setAchieved(true)} /> 達成できた
            </label>
            <label className="flex items-center gap-1">
              <input type="radio" checked={!achieved} onChange={() => setAchieved(false)} /> 未達・次回リベンジ
            </label>
          </div>
          <div className="flex flex-col md:flex-row gap-2">
            <input
              type="text"
              value={reflection}
              onChange={(e) => setReflection(e.target.value)}
              placeholder="一言振り返り（例：予定通り完了！次は理論暗記をやります）"
              className="flex-1 px-3 py-2 rounded-lg bg-slate-900 border border-slate-600 text-sm"
            />
            <button
              onClick={handleLeaveRoom}
              className="px-5 py-2 bg-amber-600 hover:bg-amber-500 font-bold rounded-lg text-sm whitespace-nowrap"
            >
              退室して学習時間を自動記録
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

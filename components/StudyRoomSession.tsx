'use client';

import React, { useEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabaseClient';
import { ActiveRoom } from './StudyLobby';
import HelpButton from './HelpButton';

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
  onCancelEntry: () => void;
  onBlockUser: (targetUserId: string, isReport: boolean) => void;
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

  const [phase, setPhase] = useState<Phase>(isChatRoom ? 'STUDYING_MUTED' : 'DECLARE');
  const [hasEntered, setHasEntered] = useState<boolean>(isChatRoom);
  const [myGoal, setMyGoal] = useState('');
  const [reflection, setReflection] = useState('');
  const [achieved, setAchieved] = useState<boolean>(true);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [participants, setParticipants] = useState<ParticipantItem[]>([]);
  const [myParticipantId, setMyParticipantId] = useState<string | null>(null);

  // 自習室でのぼかし・ミュート強制確認
  const [blurConfirmed, setBlurConfirmed] = useState(false);
  const [muteConfirmed, setMuteConfirmed] = useState(false);

  const isLeavingRef = useRef(false);

  const fetchParticipantsOnly = async () => {
    try {
      const { data: list } = await supabase
        .from('room_participants')
        .select('*')
        .eq('room_id', room.id)
        .eq('is_active', true);

      setParticipants(
        (list || []).map((p: any) => ({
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
    } catch {}
  };

  const registerAndSyncParticipants = async (initialGoal = '') => {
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
            goal_declaration: initialGoal,
            is_muted: !isChatRoom,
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
          goalDeclaration: initialGoal,
          isMuted: !isChatRoom,
        },
      ]);
    }
  };

  useEffect(() => {
    if (hasEntered) {
      registerAndSyncParticipants(myGoal);
    } else {
      fetchParticipantsOnly();
    }
    const poll = setInterval(() => {
      if (hasEntered) {
        registerAndSyncParticipants(myGoal);
      } else {
        fetchParticipantsOnly();
      }
    }, 10000);
    return () => clearInterval(poll);
  }, [room.id, hasEntered]);

  useEffect(() => {
    if (!hasEntered) return;
    if (!isChatRoom && phase !== 'STUDYING_MUTED') return;
    const timer = setInterval(() => setElapsedSeconds((prev) => prev + 1), 1000);
    return () => clearInterval(timer);
  }, [hasEntered, isChatRoom, phase]);

  const handleStartStudy = async () => {
    if (!myGoal.trim()) {
      alert('入室するには、ルーム終了までにやることを宣言してください。');
      return;
    }
    setHasEntered(true);
    setPhase('STUDYING_MUTED');
    await registerAndSyncParticipants(myGoal.trim());
  };

  const handleAbortBeforeEnter = async () => {
    try {
      const nextCount = Math.max(0, participants.length);
      if (nextCount === 0) {
        await supabase
          .from('study_rooms')
          .update({ current_count: 0, status: 'FINISHED' })
          .eq('id', room.id);
      } else {
        await supabase
          .from('study_rooms')
          .update({ current_count: nextCount, status: 'WAITING' })
          .eq('id', room.id);
      }
    } catch {}
    onCancelEntry();
  };

  const handleLeaveRoom = async () => {
    if (isLeavingRef.current) return;
    isLeavingRef.current = true;

    const studiedMinutes = Math.max(1, Math.round(elapsedSeconds / 60));
    try {
      if (myParticipantId) {
        await supabase
          .from('room_participants')
          .update({
            reflection_text: isChatRoom ? '' : reflection,
            achieved_goal: isChatRoom ? null : achieved,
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

  const steps: Array<{ key: Phase; label: string }> = [
    { key: 'DECLARE', label: '① 目標宣言' },
    { key: 'STUDYING_MUTED', label: '② ZOOM自習中' },
    { key: 'REFLECT', label: '③ 退室時の振り返り（記録完了）' },
  ];

  const isZoomUnlocked = isChatRoom || (blurConfirmed && muteConfirmed);

  return (
    <div className="max-w-5xl mx-auto p-6 bg-slate-900 text-white rounded-2xl border border-slate-700 space-y-6">
      {/* 進行ステップバー（現在地をハイライトし、他は地味に表示） */}
      {!isChatRoom && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-xs font-bold">
          {steps.map((s) => {
            const isCurrent = phase === s.key;
            return (
              <div
                key={s.key}
                className={`px-4 py-3 rounded-xl border text-center transition ${
                  isCurrent
                    ? 'bg-blue-600 border-blue-300 text-white shadow-lg shadow-blue-950/60'
                    : 'bg-slate-950/40 border-slate-800/70 text-slate-600'
                }`}
              >
                {s.label}
              </div>
            );
          })}
        </div>
      )}

      {/* ヘッダー枠 */}
      <div className="relative flex flex-wrap items-center justify-between gap-4 border-b border-slate-700 pb-4 pr-10">
        <div className="absolute top-0 right-0">
          <HelpButton
            title={isChatRoom ? '雑談ルームの使い方' : '3人1組自習室の使い方'}
            description={
              isChatRoom
                ? '目標宣言や振り返りなしで気軽に会話・情報交換ができる雑談ルームです。「Zoom雑談ルームを開く」から通話に参加し、終わったら「雑談部屋を退室する」を押してください。'
                : '①まず「今回やること」を目標宣言すると入室（Zoomリンク開放）できます。\n②Zoomの背景ぼかし・ミュートにチェックを入れて自習し、終了時はこの画面で「自習を終了して振り返りへ進む」を押します。\n③「退室時の振り返り」を完了した時点で初めて学習時間が記録されます（Zoomを閉じただけでは記録されません）。'
            }
          />
        </div>
        <div>
          <span
            className={`text-xs font-bold px-3 py-1 rounded-full ${
              isChatRoom ? 'bg-emerald-600' : 'bg-blue-600'
            }`}
          >
            {room.mode === 'RANDOM' && `ランダムマッチング（${room.subject}）`}
            {room.mode === 'ORIGINAL' && `オリジナルルーム（${room.subject}）`}
            {room.mode === 'CHAT' && `雑談部屋：${room.chatTheme || '息抜きトーク'}`}
          </span>
          <h2 className="text-xl font-bold mt-2">
            {isChatRoom && '☕ 雑談部屋（フリートーク・情報交換中）'}
            {!isChatRoom && phase === 'DECLARE' && '① 目標宣言（入力するとZoom自習室へ入室できます）'}
            {!isChatRoom && phase === 'STUDYING_MUTED' && '② ZOOM自習中（宣言完了・ミュート集中）'}
            {!isChatRoom && phase === 'REFLECT' && '③ 退室時の振り返り（ここまで完了で学習時間を記録）'}
          </h2>
        </div>
        {hasEntered && (
          <div className="text-right">
            <div className="text-xs text-slate-400">
              {isChatRoom ? '今回の滞在時間' : '今回の自習経過'}
            </div>
            <div className="text-2xl font-mono font-bold text-emerald-400">
              {Math.floor(elapsedSeconds / 60)}分 {elapsedSeconds % 60}秒
            </div>
          </div>
        )}
      </div>

      {/* 入室前の目標宣言ゲート（自習室のみ必須） */}
      {!isChatRoom && !hasEntered && (
        <div className="relative bg-slate-800 p-5 rounded-xl border-2 border-blue-500/60 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-blue-300">
                ✍️ ルーム入室前に「今回やること」を宣言してください
              </h3>
              <p className="text-xs text-slate-300 mt-1">
                目標宣言を入力して「宣言して入室する」を押すと、座席が確定してZoom自習室の入室ボタンが開放されます。
              </p>
            </div>
            <HelpButton
              title="入室前の目標宣言"
              description="自習室ではダラダラ勉強を防ぐため、入室前に具体的なタスク宣言を必須としています。宣言内容は同じ部屋の最大3名のメンバーに表示されます。"
            />
          </div>
          <div className="flex flex-col md:flex-row gap-2">
            <input
              type="text"
              value={myGoal}
              onChange={(e) => setMyGoal(e.target.value)}
              placeholder="例：簿記論の個別問題集を15ページ進める！"
              className="flex-1 px-3.5 py-2.5 rounded-lg bg-slate-900 border border-slate-600 text-sm"
            />
            <button
              onClick={handleStartStudy}
              className="px-5 py-2.5 bg-blue-600 hover:bg-blue-500 font-bold rounded-lg text-sm whitespace-nowrap shadow"
            >
              宣言して入室する
            </button>
            <button
              onClick={handleAbortBeforeEnter}
              className="px-4 py-2.5 bg-slate-700 hover:bg-slate-600 text-slate-300 font-bold rounded-lg text-xs whitespace-nowrap"
            >
              ロビーへ戻る
            </button>
          </div>
        </div>
      )}

      {/* Zoom自習室接続案内枠（ぼかし・ミュート強制チェック付き） */}
      <div className="relative bg-blue-950/60 border border-blue-500/40 rounded-xl p-4 space-y-3 pr-12">
        <div className="absolute top-3 right-3">
          <HelpButton
            title="ぼかし・ミュート強制と記録条件"
            description="プライバシー保護と集中維持のため、自習室では「背景ぼかし」と「マイクミュート」を強制しています。両方への同意チェックを入れるとZoomリンクが有効になります。また、Zoomを閉じただけでは学習時間は記録されず、必ず「③ 退室時の振り返り」を完了してください。"
          />
        </div>

        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="text-xs space-y-1 text-slate-200">
            <div className="font-bold text-sm text-blue-300">
              🎥 {isChatRoom ? 'Zoom雑談ルームへの接続' : 'Zoom自習室への接続（背景ぼかし・マイクミュート強制）'}
            </div>
            {isChatRoom ? (
              <p>・通話が終わったら、この画面の「雑談部屋を退室する」ボタンを押して退出してください。</p>
            ) : (
              <>
                <p>・プライバシー保護のため<strong>「背景をぼかす」</strong>を必ずONにし、手元または肩上のみ映してください。</p>
                <p>・入室後はマイクを<strong>必ずミュート（強制）</strong>にして自習を進めてください。</p>
                <p className="text-amber-300 font-bold">
                  ※Zoomを閉じた時点・退室しただけでは学習時間は記録されません。必ずこの画面で「③ 退室時の振り返り」を完了した時点で記録されます。
                </p>
              </>
            )}
          </div>

          <div className="shrink-0">
            {!hasEntered ? (
              <span className="inline-block text-xs font-bold text-amber-300 bg-amber-500/10 border border-amber-500/30 px-4 py-2.5 rounded-xl whitespace-nowrap">
                🔒 目標宣言後にZoomリンクが開放されます
              </span>
            ) : !isZoomUnlocked ? (
              <button
                type="button"
                disabled
                className="px-4 py-3 bg-slate-800 border border-slate-600 text-slate-400 font-bold rounded-xl text-xs whitespace-nowrap cursor-not-allowed"
              >
                🔒 下の2項目にチェックでZoom開放
              </button>
            ) : room.zoomUrl ? (
              <a
                href={room.zoomUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-block px-5 py-3 bg-blue-600 hover:bg-blue-500 font-bold rounded-xl text-sm whitespace-nowrap shadow"
              >
                🔗 {isChatRoom ? 'Zoom雑談ルームを開く（別タブ）' : 'Zoom自習室を開く（別タブ）'}
              </a>
            ) : (
              <span className="text-xs text-amber-300 bg-amber-500/10 px-3 py-2 rounded-lg">
                ※環境変数 NEXT_PUBLIC_ZOOM_DEFAULT_URL にZoom URLを登録すると表示されます
              </span>
            )}
          </div>
        </div>

        {/* 自習室入室後の必須チェックボックス（ぼかし＆ミュート強制） */}
        {!isChatRoom && hasEntered && (
          <div className="pt-2.5 border-t border-blue-500/30 flex flex-col sm:flex-row gap-3 sm:gap-6 text-xs">
            <label className="flex items-center gap-2 cursor-pointer select-none text-slate-100 font-bold">
              <input
                type="checkbox"
                checked={blurConfirmed}
                onChange={(e) => setBlurConfirmed(e.target.checked)}
                className="w-4 h-4 accent-blue-500 rounded"
              />
              <span>Zoomの「背景をぼかす」を必ずONにします（必須）</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer select-none text-slate-100 font-bold">
              <input
                type="checkbox"
                checked={muteConfirmed}
                onChange={(e) => setMuteConfirmed(e.target.checked)}
                className="w-4 h-4 accent-blue-500 rounded"
              />
              <span>Zoomのマイクを必ずミュートにします（必須）</span>
            </label>
          </div>
        )}
      </div>

      {/* 3人座席グリッド */}
      <div className="relative space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-slate-400">現在の入室メンバー（最大3名）</span>
          <HelpButton
            title="3人座席カード"
            description="同じ部屋の受験生プロフィールと宣言内容が表示されます。迷惑行為があった場合はカード右下の「ブロック」「通報してブロック」から非表示にできます。"
          />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {slots.map((m, idx) =>
            m ? (
              <div
                key={m.id}
                className="bg-slate-800 rounded-xl p-4 border border-slate-700 flex flex-col justify-between space-y-3"
              >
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
                    <span>{isChatRoom ? '☕ 雑談ルーム参加中' : '🔒 背景ぼかし必須'}</span>
                    {!isChatRoom && <span className="text-emerald-400 font-bold">🔇 ミュート強制中</span>}
                  </div>
                  <div className="grid grid-cols-2 gap-1 text-slate-300 bg-slate-900/70 p-2 rounded">
                    <div>科目：<strong className="text-blue-300">{m.studySubject}</strong></div>
                    <div>目標：<strong>{m.targetPassYear}年度</strong></div>
                    <div>今年度：<strong>{Math.round(m.fiscalYearMinutes / 60)}時間</strong></div>
                    <div>連続入室：<strong className="text-emerald-400">{m.streakDays}日</strong></div>
                  </div>
                  {!isChatRoom && (
                    <div className="p-2.5 bg-slate-700/50 rounded text-slate-200">
                      <span className="text-slate-400">今回の宣言：</span>
                      {m.userId === currentUser.userId
                        ? myGoal || m.goalDeclaration || '（未宣言）'
                        : m.goalDeclaration || '（宣言入力中...）'}
                    </div>
                  )}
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
      </div>

      {/* 雑談部屋の退室バー（目標宣言・振り返り不要） */}
      {isChatRoom && hasEntered && (
        <div className="flex flex-wrap justify-between items-center gap-3 bg-slate-800 p-4 rounded-xl border border-emerald-500/30">
          <span className="text-sm text-slate-300">
            雑談部屋では目標宣言や振り返りは不要です。退室するときは下のボタンを押してください。
          </span>
          <button
            onClick={handleLeaveRoom}
            className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 font-bold rounded-lg text-sm whitespace-nowrap"
          >
            雑談部屋を退室する
          </button>
        </div>
      )}

      {/* 自習室の集中自習中バー */}
      {!isChatRoom && hasEntered && phase === 'STUDYING_MUTED' && (
        <div className="flex flex-wrap justify-between items-center gap-3 bg-slate-800 p-4 rounded-xl border border-blue-500/30">
          <div className="space-y-0.5">
            <div className="text-sm text-slate-200 font-bold">
              宣言通り集中しましょう。自習を終えるときは右のボタンから「③ 退室時の振り返り」へ進んでください。
            </div>
            <div className="text-xs text-amber-300">
              ※Zoomを閉じただけでは学習時間は記録されません。「③ 退室時の振り返り」を完了した時点で記録されます。
            </div>
          </div>
          <button
            onClick={() => setPhase('REFLECT')}
            className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 font-bold rounded-lg text-sm whitespace-nowrap"
          >
            自習を終了して振り返りへ進む
          </button>
        </div>
      )}

      {/* 自習室の終了反省・退室完了フェーズ */}
      {!isChatRoom && hasEntered && phase === 'REFLECT' && (
        <div className="bg-slate-800 p-4 rounded-xl border-2 border-amber-500/50 space-y-3">
          <div className="text-xs font-bold text-amber-300 bg-amber-500/10 border border-amber-500/30 px-3 py-2 rounded-lg">
            📝 【最終ステップ】以下の振り返りを入力して「振り返りを完了して退室・記録する」を押した時点で、今回の学習時間が正式に記録されます。
          </div>
          <div className="flex flex-wrap items-center gap-4 text-sm">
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
              placeholder="一言振り返り（任意：空欄のまま記録完了もできます）"
              className="flex-1 px-3 py-2 rounded-lg bg-slate-900 border border-slate-600 text-sm"
            />
            <button
              onClick={handleLeaveRoom}
              className="px-5 py-2 bg-amber-600 hover:bg-amber-500 font-bold rounded-lg text-sm whitespace-nowrap shadow"
            >
              振り返りを完了して退室・記録する
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

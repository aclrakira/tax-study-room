'use client';

import React, { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabaseClient';
import HelpButton from './HelpButton';

export type RoomMode = 'RANDOM' | 'ORIGINAL' | 'CHAT';

export interface ActiveRoom {
  id: string;
  mode: RoomMode;
  subject: string;
  chatTheme?: string | null;
  hostName: string;
  hostUserId: string;
  currentMembers: number;
  maxCapacity: number;
  zoomUrl?: string | null;
  slotKey?: string;
  sessionStartMs?: number;
  sessionEndMs?: number;
}

interface Props {
  userId: string;
  userName: string;
  userSubject: string;
  blockedUserIds: string[];
  onJoinRoom: (room: ActiveRoom) => void;
}

interface EntrantPreview {
  userId: string;
  displayName: string;
  subject: string;
  roomId: string;
}

const CORE_HOURS = [20, 21, 22];

function pad2(n: number) {
  return String(n).padStart(2, '0');
}

function formatSlotKey(date: Date) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}T${pad2(
    date.getHours()
  )}:00`;
}

function formatRemain(ms: number) {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}分${pad2(s)}秒`;
}

function getScheduleInfo(now: Date) {
  const minute = now.getMinutes();
  const currHourStart = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    now.getHours(),
    0,
    0,
    0
  );
  const nextHourStart = new Date(currHourStart.getTime() + 60 * 60 * 1000);

  const isLateWindow = minute < 5;
  const targetStart = isLateWindow ? currHourStart : nextHourStart;
  const targetEnd = new Date(targetStart.getTime() + 50 * 60 * 1000);
  const lateDeadline = new Date(targetStart.getTime() + 5 * 60 * 1000);

  const isBreakChatOpen = minute >= 50;
  const breakStart = new Date(currHourStart.getTime() + 50 * 60 * 1000);
  const breakEnd = nextHourStart;

  return {
    targetStart,
    targetEnd,
    lateDeadline,
    slotKey: formatSlotKey(targetStart),
    slotTag: `SLOT:${formatSlotKey(targetStart)}`,
    isLateWindow,
    isPreFiveMin: !isLateWindow && minute >= 55,
    isBreakChatOpen,
    breakStart,
    breakEnd,
  };
}

export default function StudyLobby({
  userId,
  userName,
  userSubject,
  blockedUserIds,
  onJoinRoom,
}: Props) {
  const [now, setNow] = useState<Date>(() => new Date());
  const [entrants, setEntrants] = useState<EntrantPreview[]>([]);
  const [loading, setLoading] = useState(true);
  const [joining, setJoining] = useState(false);
  const [canceling, setCanceling] = useState(false);

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const schedule = getScheduleInfo(now);

  const fetchSlotEntrants = async (slotTag: string) => {
    try {
      const { data: slotRooms } = await supabase
        .from('study_rooms')
        .select('id, subject, status')
        .eq('room_type', 'RANDOM')
        .eq('chat_theme', slotTag)
        .neq('status', 'FINISHED');

      const rooms = slotRooms || [];
      if (rooms.length === 0) {
        setEntrants([]);
        return;
      }

      const roomIds = rooms.map((r: any) => r.id);
      const { data: parts } = await supabase
        .from('room_participants')
        .select('user_id, display_name, study_subject, room_id')
        .in('room_id', roomIds)
        .eq('is_active', true);

      const uniqueMap = new Map<string, EntrantPreview>();
      (parts || []).forEach((p: any) => {
        if (!p.user_id || blockedUserIds.includes(p.user_id)) return;
        uniqueMap.set(p.user_id, {
          userId: p.user_id,
          displayName: p.display_name || '受験生',
          subject: p.study_subject || '簿記論',
          roomId: p.room_id,
        });
      });

      setEntrants(Array.from(uniqueMap.values()));
    } catch {
      setEntrants([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSlotEntrants(schedule.slotTag);
    const poll = setInterval(() => {
      fetchSlotEntrants(schedule.slotTag);
    }, 5000);
    return () => clearInterval(poll);
  }, [schedule.slotTag, blockedUserIds.length]);

  // 予約キャンセル処理
  const handleCancelReservation = async () => {
    const myEntrant = entrants.find((e) => e.userId === userId);
    if (!myEntrant || canceling) return;

    if (!window.confirm('この回の自習室予約をキャンセルしますか？')) return;

    setCanceling(true);
    try {
      await supabase
        .from('room_participants')
        .update({ is_active: false })
        .eq('room_id', myEntrant.roomId)
        .eq('user_id', userId);

      const { data: remaining } = await supabase
        .from('room_participants')
        .select('id')
        .eq('room_id', myEntrant.roomId)
        .eq('is_active', true);

      const nextCount = (remaining || []).length;
      await supabase
        .from('study_rooms')
        .update({
          current_count: nextCount,
          status: nextCount === 0 ? 'FINISHED' : 'WAITING',
        })
        .eq('id', myEntrant.roomId);

      setEntrants((prev) => prev.filter((e) => e.userId !== userId));
      alert('予約をキャンセルしました。');
    } catch (err: any) {
      alert('キャンセル処理に失敗しました：' + err.message);
    } finally {
      setCanceling(false);
    }
  };

  const handleEnterScheduledSession = async () => {
    if (joining) return;
    setJoining(true);

    const currentSchedule = getScheduleInfo(new Date());
    const slotTag = currentSchedule.slotTag;
    const sessionStartMs = currentSchedule.targetStart.getTime();
    const sessionEndMs = currentSchedule.targetEnd.getTime();

    try {
      const { data: existingRooms } = await supabase
        .from('study_rooms')
        .select('*')
        .eq('room_type', 'RANDOM')
        .eq('chat_theme', slotTag)
        .neq('status', 'FINISHED')
        .order('created_at', { ascending: true });

      const rooms = existingRooms || [];
      const roomIds = rooms.map((r: any) => r.id);

      let activeParts: any[] = [];
      if (roomIds.length > 0) {
        const { data: parts } = await supabase
          .from('room_participants')
          .select('*')
          .in('room_id', roomIds)
          .eq('is_active', true);
        activeParts = parts || [];
      }

      const alreadyMine = activeParts.find((p: any) => p.user_id === userId);
      if (alreadyMine) {
        const myRoom = rooms.find((r: any) => r.id === alreadyMine.room_id);
        const memberCount = activeParts.filter((p: any) => p.room_id === alreadyMine.room_id).length;
        onJoinRoom({
          id: alreadyMine.room_id,
          mode: 'RANDOM',
          subject: myRoom?.subject || userSubject,
          chatTheme: slotTag,
          hostName: myRoom?.host_name || userName,
          hostUserId: myRoom?.host_user_id || userId,
          currentMembers: Math.max(1, memberCount),
          maxCapacity: 3,
          slotKey: currentSchedule.slotKey,
          sessionStartMs,
          sessionEndMs,
        });
        return;
      }

      const roomStates = rooms.map((r: any) => {
        const members = activeParts.filter((p: any) => p.room_id === r.id);
        return {
          room: r,
          members,
          count: members.length,
        };
      });

      const openStates = roomStates.filter((s) => s.count < 3);
      const chosen =
        openStates.find((s) => s.room.subject === userSubject && s.count === 2) ||
        openStates.find((s) => s.room.subject === userSubject && s.count === 1) ||
        openStates.find((s) => s.count === 2) ||
        openStates.find((s) => s.count === 1) ||
        openStates[0] ||
        null;

      let assignedRoomId = '';
      let assignedRoomSubject = userSubject;
      let assignedHostName = userName;
      let assignedHostId = userId;
      let assignedCount = 1;

      if (chosen) {
        assignedRoomId = chosen.room.id;
        assignedRoomSubject = chosen.room.subject || userSubject;
        assignedHostName = chosen.room.host_name || userName;
        assignedHostId = chosen.room.host_user_id || userId;
        assignedCount = chosen.count + 1;

        await supabase.from('room_participants').insert({
          room_id: assignedRoomId,
          user_id: userId,
          display_name: userName,
          study_subject: userSubject,
          goal_declaration: '',
          is_muted: true,
          is_active: true,
        });

        await supabase
          .from('study_rooms')
          .update({
            current_count: assignedCount,
            status: assignedCount >= 3 ? 'ACTIVE' : 'WAITING',
          })
          .eq('id', assignedRoomId);
      } else {
        const { data: createdRoom, error: createErr } = await supabase
          .from('study_rooms')
          .insert({
            room_type: 'RANDOM',
            subject: userSubject,
            chat_theme: slotTag,
            host_user_id: userId,
            host_name: userName,
            status: 'WAITING',
            max_capacity: 3,
            current_count: 1,
          })
          .select()
          .single();

        if (createErr) throw createErr;

        assignedRoomId = createdRoom.id;
        await supabase.from('room_participants').insert({
          room_id: assignedRoomId,
          user_id: userId,
          display_name: userName,
          study_subject: userSubject,
          goal_declaration: '',
          is_muted: true,
          is_active: true,
        });

        const fullRoomState = roomStates.find((s) => s.count === 3);
        if (fullRoomState) {
          const movableMember =
            fullRoomState.members.find(
              (m: any) => m.user_id !== fullRoomState.room.host_user_id && m.study_subject === userSubject
            ) ||
            fullRoomState.members.find((m: any) => m.user_id !== fullRoomState.room.host_user_id);

          if (movableMember) {
            await supabase
              .from('room_participants')
              .update({ room_id: assignedRoomId })
              .eq('id', movableMember.id);

            await supabase
              .from('study_rooms')
              .update({ current_count: 2, status: 'WAITING' })
              .eq('id', fullRoomState.room.id);

            await supabase
              .from('study_rooms')
              .update({ current_count: 2, status: 'WAITING' })
              .eq('id', assignedRoomId);

            assignedCount = 2;
          }
        }
      }

      onJoinRoom({
        id: assignedRoomId,
        mode: 'RANDOM',
        subject: assignedRoomSubject,
        chatTheme: slotTag,
        hostName: assignedHostName,
        hostUserId: assignedHostId,
        currentMembers: assignedCount,
        maxCapacity: 3,
        slotKey: currentSchedule.slotKey,
        sessionStartMs,
        sessionEndMs,
      });
    } catch (err: any) {
      alert('エントリーに失敗しました：' + err.message);
    } finally {
      setJoining(false);
    }
  };

  const handleJoinBreakChat = async () => {
    const currentSchedule = getScheduleInfo(new Date());
    if (!currentSchedule.isBreakChatOpen) {
      alert('雑談部屋は毎時50分〜00分の10分間休憩タイム限定で開放されます。');
      return;
    }
    if (joining) return;
    setJoining(true);

    const breakTag = `BREAK:${formatSlotKey(currentSchedule.breakStart)}`;
    try {
      const { data: openChats } = await supabase
        .from('study_rooms')
        .select('*')
        .eq('room_type', 'CHAT')
        .eq('chat_theme', breakTag)
        .eq('status', 'WAITING')
        .order('created_at', { ascending: true });

      const targetChat = (openChats || []).find((r: any) => (r.current_count || 1) < 3);

      if (targetChat) {
        const nextCount = (targetChat.current_count || 1) + 1;
        await supabase
          .from('study_rooms')
          .update({
            current_count: nextCount,
            status: nextCount >= 3 ? 'ACTIVE' : 'WAITING',
          })
          .eq('id', targetChat.id);

        onJoinRoom({
          id: targetChat.id,
          mode: 'CHAT',
          subject: '休憩雑談',
          chatTheme: '10分間休憩トーク',
          hostName: targetChat.host_name || '受験生',
          hostUserId: targetChat.host_user_id,
          currentMembers: nextCount,
          maxCapacity: 3,
          sessionStartMs: currentSchedule.breakStart.getTime(),
          sessionEndMs: currentSchedule.breakEnd.getTime(),
        });
      } else {
        const { data: created, error } = await supabase
          .from('study_rooms')
          .insert({
            room_type: 'CHAT',
            subject: '休憩雑談',
            chat_theme: breakTag,
            host_user_id: userId,
            host_name: userName,
            status: 'WAITING',
            max_capacity: 3,
            current_count: 1,
          })
          .select()
          .single();

        if (error) throw error;

        onJoinRoom({
          id: created.id,
          mode: 'CHAT',
          subject: '休憩雑談',
          chatTheme: '10分間休憩トーク',
          hostName: userName,
          hostUserId: userId,
          currentMembers: 1,
          maxCapacity: 3,
          sessionStartMs: currentSchedule.breakStart.getTime(),
          sessionEndMs: currentSchedule.breakEnd.getTime(),
        });
      }
    } catch (err: any) {
      alert('雑談部屋への入室に失敗しました：' + err.message);
    } finally {
      setJoining(false);
    }
  };

  const startHourStr = `${pad2(schedule.targetStart.getHours())}:00`;
  const endHourStr = `${pad2(schedule.targetEnd.getHours())}:50`;
  const lateLimitStr = `${pad2(schedule.lateDeadline.getHours())}:05`;
  const isCoreTime = CORE_HOURS.includes(schedule.targetStart.getHours());

  const entrantCount = entrants.length;
  const remainder = entrantCount % 3;
  const neededForNextGroup = remainder === 0 ? 3 : 3 - remainder;
  const isAlreadyEntered = entrants.some((e) => e.userId === userId);

  return (
    <div className="max-w-5xl mx-auto p-4 md:p-6 space-y-6 text-white">
      {/* 1. メイン：定時一斉スタート自習室のエントリーカード */}
      <div className="relative bg-gradient-to-br from-blue-950 via-slate-900 to-slate-900 border-2 border-blue-500/60 rounded-2xl p-6 space-y-5 shadow-xl">
        <div className="absolute top-4 right-4">
          <HelpButton
            title="定時一斉スタート方式（50分自習＋10分振り返り）"
            description={
              '利用者の分散を防ぐため、毎時00分に一斉スタート・50分に一斉終了します。\n・同科目優先で2〜3人部屋に自動振り分け（4人なら2人×2に自動分割され、1人ぼっちになりません）\n・予約後もロビーのキャンセルボタンからいつでも取り消し可能です。'
            }
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 pr-8">
          <span className="text-xs font-extrabold px-3 py-1 rounded-full bg-blue-600 text-white">
            ⏰ 毎時00分一斉スタート制（50分自習＋10分振り返り）
          </span>
          {isCoreTime && (
            <span className="text-xs font-extrabold px-3 py-1 rounded-full bg-amber-500/20 border border-amber-400/50 text-amber-300">
              🔥 集中コアタイム枠（20:00 / 21:00 / 22:00）
            </span>
          )}
          {schedule.isLateWindow ? (
            <span className="text-xs font-bold px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/50 text-emerald-300">
              ⚡ 開催中・遅刻入室受付中（{lateLimitStr}まで）
            </span>
          ) : schedule.isPreFiveMin ? (
            <span className="text-xs font-bold px-3 py-1 rounded-full bg-amber-500/20 border border-amber-400/50 text-amber-200">
              ✍️ 開始5分前・事前目標宣言受付中
            </span>
          ) : (
            <span className="text-xs font-bold px-3 py-1 rounded-full bg-slate-800 border border-slate-700 text-slate-300">
              📅 次回開催枠のエントリー受付中
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
          <div className="lg:col-span-7 space-y-2.5">
            <h2 className="text-2xl md:text-3xl font-extrabold tracking-tight">
              {startHourStr} 〜 {endHourStr} の自習回
            </h2>
            <p className="text-sm text-slate-300 leading-relaxed">
              あなたの科目（<strong className="text-blue-300">{userSubject}</strong>）を優先して、
              <strong className="text-white">2〜3人1組</strong>へ自動振り分けします（端数が出ても1人部屋にならないよう自動調整）。
            </p>

            {/* リアルタイムエントリー人数表示 */}
            <div className="bg-slate-950/80 border border-blue-500/30 rounded-xl p-3.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-sm font-bold text-emerald-300">
                  🔥 現在 <span className="text-xl font-extrabold text-white">{entrantCount}</span> 人がエントリー中
                </div>
                <div className="text-xs text-slate-300">
                  {entrantCount === 0
                    ? 'あなたが最初のエントリー者になります！'
                    : entrantCount === 1
                    ? 'あと 1 人で2人ペア成立・あと 2 人で3人部屋が成立！'
                    : `複数人マッチング成立中！（あと ${neededForNextGroup} 人で次の3人部屋が成立）`}
                </div>
              </div>

              {!loading && entrants.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {entrants.map((e) => (
                    <span
                      key={e.userId}
                      className="text-[11px] px-2.5 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-slate-200"
                    >
                      {e.displayName}（{e.subject}）
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="lg:col-span-5 bg-slate-950/70 border border-slate-800 rounded-2xl p-5 space-y-3 text-center">
            <div className="text-xs text-slate-400 font-bold">
              {schedule.isLateWindow
                ? `遅刻入室締切（${lateLimitStr}）まで残り`
                : `${startHourStr} の一斉スタートまで残り`}
            </div>
            <div className="text-3xl font-mono font-extrabold text-amber-300">
              {schedule.isLateWindow
                ? formatRemain(schedule.lateDeadline.getTime() - now.getTime())
                : formatRemain(schedule.targetStart.getTime() - now.getTime())}
            </div>

            {isAlreadyEntered ? (
              <div className="space-y-2">
                <button
                  type="button"
                  disabled={joining}
                  onClick={handleEnterScheduledSession}
                  className="w-full py-3.5 px-5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-extrabold rounded-xl text-sm shadow-lg transition"
                >
                  🚪 {startHourStr}〜{endHourStr}の待機・自習室へ戻る
                </button>
                <button
                  type="button"
                  disabled={canceling}
                  onClick={handleCancelReservation}
                  className="w-full py-2.5 px-4 bg-slate-800 hover:bg-rose-950/80 border border-slate-700 hover:border-rose-500/60 text-slate-300 hover:text-rose-200 font-bold rounded-xl text-xs transition"
                >
                  {canceling ? 'キャンセル処理中...' : '❌ 予約をキャンセルする'}
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={joining}
                onClick={handleEnterScheduledSession}
                className="w-full py-3.5 px-5 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-extrabold rounded-xl text-sm shadow-lg transition"
              >
                {joining
                  ? 'グループ振り分け中...'
                  : `⚡ ${startHourStr}〜${endHourStr}の回にエントリーする`}
              </button>
            )}

            <div className="text-[11px] text-slate-400 leading-relaxed">
              ※開始前に入室して目標宣言を入力できます。{endHourStr}の終了時刻前に途中退室すると学習時間は記録されません。
            </div>
          </div>
        </div>
      </div>

      {/* 2. 1日の時間割・集中コアタイム案内 ＆ 休憩タイム限定雑談部屋 */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
        <div className="md:col-span-7 relative bg-slate-900 border border-slate-700 rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between pr-8">
            <h3 className="font-bold text-base">🗓️ 時間割と集中コアタイム</h3>
            <div className="absolute top-4 right-4">
              <HelpButton
                title="時間割とコアタイム"
                description="人が集まりやすい「20:00 / 21:00 / 22:00」を集中コアタイムとして推奨しています。どの時間帯も毎時00分スタート・50分終了の共通サイクルで進行します。"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 text-center text-xs">
            {CORE_HOURS.map((h) => {
              const active = schedule.targetStart.getHours() === h;
              return (
                <div
                  key={h}
                  className={`p-2.5 rounded-xl border font-bold ${
                    active
                      ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                      : 'bg-slate-800/70 border-slate-700 text-slate-300'
                  }`}
                >
                  <div>🔥 {pad2(h)}:00〜{pad2(h)}:50</div>
                  <div className="text-[10px] text-slate-400 mt-0.5">夜間の集中コアタイム</div>
                </div>
              );
            })}
          </div>

          <ul className="text-xs text-slate-300 space-y-1.5 pt-1">
            <li>・<strong>毎時 55分〜00分：</strong> 開始前待機＆今回の目標宣言（50分で終わる具体的な量を宣言）</li>
            <li>・<strong>毎時 00分〜50分：</strong> 50分間の集中自習（遅刻入室は<strong>05分</strong>まで受付）</li>
            <li>・<strong>毎時 50分〜00分：</strong> 一斉に振り返り入力（完了で50分記録）＆10分間休憩</li>
          </ul>
        </div>

        <div className="md:col-span-5 relative bg-slate-900 border border-slate-700 rounded-2xl p-5 flex flex-col justify-between space-y-4">
          <div className="space-y-2 pr-8">
            <div className="flex items-center gap-2">
              <h3 className="font-bold text-base">☕ 休憩タイム限定・雑談部屋</h3>
            </div>
            <div className="absolute top-4 right-4">
              <HelpButton
                title="休憩タイム限定・雑談部屋"
                description="自習時間中の利用者分散を防ぐため、雑談部屋は毎時50分〜00分の10分間休憩タイム限定で開放されます。目標宣言や振り返りなしで息抜き・情報交換ができます。"
              />
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              自習時間中の分散を防ぐため、雑談部屋は<strong>毎時50分〜00分の10分間休憩タイム限定</strong>で開放されます。
            </p>
          </div>

          {schedule.isBreakChatOpen ? (
            <button
              type="button"
              disabled={joining}
              onClick={handleJoinBreakChat}
              className="w-full py-3 px-4 bg-emerald-600 hover:bg-emerald-500 font-bold rounded-xl text-sm shadow transition"
            >
              ☕ 休憩雑談部屋に入る（〜{pad2(schedule.breakEnd.getHours())}:00まで）
            </button>
          ) : (
            <div className="w-full py-3 px-4 bg-slate-800 border border-slate-700 rounded-xl text-center text-xs text-slate-400 font-bold">
              🔒 次の休憩タイム（{pad2(now.getHours())}:50〜）に開放されます
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

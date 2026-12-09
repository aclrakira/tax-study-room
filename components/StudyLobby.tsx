'use client';

import React, { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabaseClient';

export interface ActiveRoom {
  id: string;
  title: string;
  subject: string;
  mode: 'STUDY' | 'CHAT';
  durationMinutes: number;
  zoomUrl: string;
  slotKey?: string;
  sessionStartMs?: number;
  sessionEndMs?: number;
  members: {
    userId: string;
    displayName: string;
    studySubject: string;
    goalText?: string;
  }[];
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

const WEEKDAY_CORE_HOURS = [20, 21, 22];
const HOLIDAY_DAYTIME_HOURS = [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19];
const HOLIDAY_ALL_CORE_HOURS = [...HOLIDAY_DAYTIME_HOURS, ...WEEKDAY_CORE_HOURS];

// 日本の土日・祝日判定
function isHolidayOrWeekend(date: Date): boolean {
  const day = date.getDay();
  if (day === 0 || day === 6) return true; // 日曜・土曜

  const y = date.getFullYear();
  const m = date.getMonth() + 1;
  const d = date.getDate();

  // 固定祝日
  const fixedHolidays = [
    '1-1',   // 元日
    '2-11',  // 建国記念の日
    '2-23',  // 天皇誕生日
    '4-29',  // 昭和の日
    '5-3',   // 憲法記念日
    '5-4',   // みどりの日
    '5-5',   // こどもの日
    '8-11',  // 山の日
    '11-3',  // 文化の日
    '11-23', // 勤労感謝の日
  ];
  if (fixedHolidays.includes(`${m}-${d}`)) return true;

  // ハッピーマンデー（第N月曜日）
  const nthMonday = Math.floor((d - 1) / 7) + 1;
  if (day === 1) {
    if (m === 1 && nthMonday === 2) return true;  // 成人の日
    if (m === 7 && nthMonday === 3) return true;  // 海の日
    if (m === 9 && nthMonday === 3) return true;  // 敬老の日
    if (m === 10 && nthMonday === 2) return true; // スポーツの日
  }

  // 春分の日・秋分の日（簡易計算）
  const vernalEquinox = Math.floor(20.8431 + 0.242194 * (y - 1980) - Math.floor((y - 1980) / 4));
  const autumnalEquinox = Math.floor(23.2488 + 0.242194 * (y - 1980) - Math.floor((y - 1980) / 4));
  if (m === 3 && d === vernalEquinox) return true;
  if (m === 9 && d === autumnalEquinox) return true;

  return false;
}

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

  // 毎時00分〜04分59秒までは開催中の回へ遅刻入室可能、05分以降は次の回（翌時00分）の事前予約受付
  const isLateWindow = minute < 5;
  const targetStart = isLateWindow ? currHourStart : nextHourStart;
  const targetEnd = new Date(targetStart.getTime() + 50 * 60 * 1000);
  const lateDeadline = new Date(targetStart.getTime() + 5 * 60 * 1000);

  // 毎時50分〜59分59秒は10分間の休憩・雑談開放タイム
  const isBreakChatOpen = minute >= 50;
  const breakStart = new Date(currHourStart.getTime() + 50 * 60 * 1000);
  const breakEnd = nextHourStart;

  const isHoliday = isHolidayOrWeekend(targetStart);
  const targetHour = targetStart.getHours();
  const isCoreTime = isHoliday
    ? HOLIDAY_ALL_CORE_HOURS.includes(targetHour)
    : WEEKDAY_CORE_HOURS.includes(targetHour);
  const isHolidayDaytime = isHoliday && HOLIDAY_DAYTIME_HOURS.includes(targetHour);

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
    isHoliday,
    isCoreTime,
    isHolidayDaytime,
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
  const [showMatchHelp, setShowMatchHelp] = useState(false);
  const [showScheduleHelp, setShowScheduleHelp] = useState(false);
  const [showChatHelp, setShowChatHelp] = useState(false);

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

  // 事前予約のキャンセル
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

  // 毎時00分スタート回の事前予約・入室（2〜3人自動振り分け）
  const handleEnterScheduledSession = async () => {
    if (joining) return;
    setJoining(true);

    const currentSchedule = getScheduleInfo(new Date());
    const slotTag = currentSchedule.slotTag;
    const sessionStartMs = currentSchedule.targetStart.getTime();
    const sessionEndMs = currentSchedule.targetEnd.getTime();
    const startHourLabel = `${pad2(currentSchedule.targetStart.getHours())}:00`;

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
        const roomMembers = activeParts
          .filter((p: any) => p.room_id === alreadyMine.room_id)
          .map((p: any) => ({
            userId: p.user_id,
            displayName: p.display_name,
            studySubject: p.study_subject,
            goalText: p.goal_declaration || undefined,
          }));

        onJoinRoom({
          id: alreadyMine.room_id,
          title: `${startHourLabel}〜 ${myRoom?.subject || userSubject} 3人1組オンライン自習室`,
          subject: myRoom?.subject || userSubject,
          mode: 'STUDY',
          durationMinutes: 50,
          zoomUrl: '',
          slotKey: currentSchedule.slotKey,
          sessionStartMs,
          sessionEndMs,
          members: roomMembers,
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
      let assignedMembers: ActiveRoom['members'] = [];

      if (chosen) {
        assignedRoomId = chosen.room.id;
        assignedRoomSubject = chosen.room.subject || userSubject;

        await supabase.from('room_participants').insert({
          room_id: assignedRoomId,
          user_id: userId,
          display_name: userName,
          study_subject: userSubject,
          goal_declaration: '',
          is_muted: true,
          is_active: true,
        });

        const nextCount = chosen.count + 1;
        await supabase
          .from('study_rooms')
          .update({
            current_count: nextCount,
            status: nextCount >= 3 ? 'ACTIVE' : 'WAITING',
          })
          .eq('id', assignedRoomId);

        assignedMembers = [
          ...chosen.members.map((m: any) => ({
            userId: m.user_id,
            displayName: m.display_name,
            studySubject: m.study_subject,
            goalText: m.goal_declaration || undefined,
          })),
          {
            userId,
            displayName: userName,
            studySubject: userSubject,
          },
        ];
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

        assignedMembers = [
          {
            userId,
            displayName: userName,
            studySubject: userSubject,
          },
        ];

        // 端数発生時は 3+1 → 2+2 に自動再編成して1人ぼっちを防止
        const fullRoomState = roomStates.find((s) => s.count === 3);
        if (fullRoomState) {
          const movableMember =
            fullRoomState.members.find(
              (m: any) =>
                m.user_id !== fullRoomState.room.host_user_id && m.study_subject === userSubject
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

            assignedMembers.push({
              userId: movableMember.user_id,
              displayName: movableMember.display_name,
              studySubject: movableMember.study_subject,
              goalText: movableMember.goal_declaration || undefined,
            });
          }
        }
      }

      onJoinRoom({
        id: assignedRoomId,
        title: `${startHourLabel}〜 ${assignedRoomSubject} 3人1組オンライン自習室`,
        subject: assignedRoomSubject,
        mode: 'STUDY',
        durationMinutes: 50,
        zoomUrl: '',
        slotKey: currentSchedule.slotKey,
        sessionStartMs,
        sessionEndMs,
        members: assignedMembers,
      });
    } catch (err: any) {
      alert('予約・入室処理に失敗しました：' + err.message);
    } finally {
      setJoining(false);
    }
  };

  // 休憩タイム（毎時50分〜00分）限定の雑談部屋入室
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
        .neq('status', 'FINISHED')
        .order('created_at', { ascending: true });

      const targetChat = (openChats || []).find((r: any) => (r.current_count || 1) < 3);

      if (targetChat) {
        await supabase.from('room_participants').insert({
          room_id: targetChat.id,
          user_id: userId,
          display_name: userName,
          study_subject: userSubject,
          goal_declaration: '',
          is_muted: false,
          is_active: true,
        });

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
          title: '10分間休憩・雑談ルーム',
          subject: '全科目共通',
          mode: 'CHAT',
          durationMinutes: 10,
          zoomUrl: '',
          sessionStartMs: currentSchedule.breakStart.getTime(),
          sessionEndMs: currentSchedule.breakEnd.getTime(),
          members: [
            {
              userId,
              displayName: userName,
              studySubject: userSubject,
            },
          ],
        });
      } else {
        const { data: created, error } = await supabase
          .from('study_rooms')
          .insert({
            room_type: 'CHAT',
            subject: '全科目共通',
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

        await supabase.from('room_participants').insert({
          room_id: created.id,
          user_id: userId,
          display_name: userName,
          study_subject: userSubject,
          goal_declaration: '',
          is_muted: false,
          is_active: true,
        });

        onJoinRoom({
          id: created.id,
          title: '10分間休憩・雑談ルーム',
          subject: '全科目共通',
          mode: 'CHAT',
          durationMinutes: 10,
          zoomUrl: '',
          sessionStartMs: currentSchedule.breakStart.getTime(),
          sessionEndMs: currentSchedule.breakEnd.getTime(),
          members: [
            {
              userId,
              displayName: userName,
              studySubject: userSubject,
            },
          ],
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

  const entrantCount = entrants.length;
  const remainder = entrantCount % 3;
  const neededForNextGroup = remainder === 0 ? 3 : 3 - remainder;
  const isAlreadyEntered = entrants.some((e) => e.userId === userId);

  return (
    <div className="max-w-5xl mx-auto space-y-8">
      {/* 機能ブロック1：毎時00分一斉スタート自習室の事前予約・待機人数カード */}
      <section className="bg-white border-2 border-blue-200 border-t-4 border-t-blue-600 rounded-2xl overflow-hidden shadow-md">
        <div className="bg-blue-50/90 border-b border-blue-200 px-6 py-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-extrabold px-2.5 py-0.5 rounded bg-blue-600 text-white">
              ⏰ 毎時00分一斉スタート制（50分自習＋10分振り返り）
            </span>
            {schedule.isHolidayDaytime ? (
              <span className="text-xs font-extrabold px-2.5 py-0.5 rounded bg-orange-500 text-white">
                ☀️ 休日・日中集中開催枠（08:00〜22:00 毎時開催）
              </span>
            ) : schedule.isCoreTime ? (
              <span className="text-xs font-extrabold px-2.5 py-0.5 rounded bg-amber-500 text-white">
                🔥 夜間集中コアタイム（20:00 / 21:00 / 22:00）
              </span>
            ) : null}
            {schedule.isLateWindow ? (
              <span className="text-xs font-extrabold px-2.5 py-0.5 rounded bg-emerald-600 text-white">
                ⚡ 開催中・遅刻入室受付中（{lateLimitStr}まで）
              </span>
            ) : (
              <span className="text-xs font-extrabold px-2.5 py-0.5 rounded bg-white border border-blue-300 text-blue-800">
                📅 事前予約（エントリー）受付中
              </span>
            )}
          </div>

          <button
            type="button"
            onMouseEnter={() => setShowMatchHelp(true)}
            onMouseLeave={() => setShowMatchHelp(false)}
            onClick={() => setShowMatchHelp(!showMatchHelp)}
            className="w-7 h-7 rounded-full bg-white hover:bg-blue-600 hover:text-white border border-blue-300 text-blue-700 font-extrabold text-xs flex items-center justify-center shrink-0 transition cursor-help"
            aria-label="定時一斉スタートの解説"
          >
            ？
          </button>
        </div>

        <div className="p-6 sm:p-7 space-y-5">
          {showMatchHelp && (
            <div className="p-4 rounded-xl bg-blue-50 border border-blue-300 text-xs sm:text-sm text-slate-800 space-y-1.5 leading-relaxed">
              <div className="font-extrabold text-blue-800">💡 毎時00分スタート・事前予約制の仕組み</div>
              <p>・利用者の分散を防ぐため、ルームは<strong>毎時00分ちょうどに一斉スタート・50分に一斉終了</strong>します（遅刻入室は05分まで）。</p>
              <p>・<strong>土日祝（休日）は日中（08:00〜19:00）も夜間（20:00〜22:00）も毎時00分から50分刻みで終日開催</strong>しています。</p>
              <p>・同科目優先で2〜3人1組に自動振り分け（4人集まった場合は2人×2に自動分割され、1人ぼっちになりません）。</p>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
            <div className="lg:col-span-7 space-y-3">
              <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
                {startHourStr} 〜 {endHourStr} の自習回
              </h2>
              <p className="text-sm text-slate-700 leading-relaxed">
                あなたの科目（<strong className="text-blue-700">{userSubject}</strong>）を優先して
                <strong>2〜3人1組</strong>へ自動マッチングします。
              </p>

              {/* リアルタイム待機・予約人数ボックス */}
              <div className="bg-emerald-50/80 border-2 border-emerald-200 rounded-2xl p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-sm font-extrabold text-emerald-900">
                    🔥 現在の予約・待機人数：
                    <span className="text-2xl font-extrabold text-emerald-700 mx-1">
                      {entrantCount}
                    </span>
                    名
                  </div>
                  <div className="text-xs font-bold text-slate-700 bg-white px-2.5 py-1 rounded-lg border border-emerald-200">
                    {entrantCount === 0
                      ? 'あなたが最初の予約者になります！'
                      : entrantCount === 1
                      ? 'あと 1 名でペア成立・あと 2 名で3人部屋成立！'
                      : `複数人マッチング成立中！（あと ${neededForNextGroup} 名で次の3人部屋成立）`}
                  </div>
                </div>

                {!loading && entrants.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {entrants.map((e) => (
                      <span
                        key={e.userId}
                        className="text-xs font-bold px-2.5 py-1 rounded-full bg-white border border-emerald-300 text-slate-800 shadow-2xs"
                      >
                        👤 {e.displayName}（{e.subject}）
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* 右側：カウントダウン＆予約ボタン枠 */}
            <div className="lg:col-span-5 bg-slate-50 border-2 border-slate-300 rounded-2xl p-5 space-y-3.5 text-center">
              <div className="text-xs font-extrabold text-slate-600">
                {schedule.isLateWindow
                  ? `遅刻入室締切（${lateLimitStr}）まで残り`
                  : `${startHourStr} の一斉スタートまで残り`}
              </div>
              <div className="text-3xl font-mono font-extrabold text-blue-600">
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
                    className="w-full py-3.5 px-5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-extrabold rounded-xl text-sm shadow-md transition"
                  >
                    {schedule.isLateWindow
                      ? `🎥 ${startHourStr}〜${endHourStr}の自習室へ戻る →`
                      : `🚪 ${startHourStr}〜の待機室へ入る（目標宣言） →`}
                  </button>
                  <button
                    type="button"
                    disabled={canceling}
                    onClick={handleCancelReservation}
                    className="w-full py-2.5 px-4 bg-white hover:bg-rose-50 border border-slate-300 hover:border-rose-300 text-slate-600 hover:text-rose-700 font-bold rounded-xl text-xs transition"
                  >
                    {canceling ? 'キャンセル処理中...' : '❌ 予約をキャンセルする'}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={joining}
                  onClick={handleEnterScheduledSession}
                  className="w-full py-4 px-5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-extrabold rounded-xl text-sm shadow-md transition"
                >
                  {joining
                    ? 'グループ振り分け中...'
                    : schedule.isLateWindow
                    ? `⚡ ${startHourStr}〜${endHourStr}の回に今すぐ入室する →`
                    : `📅 ${startHourStr}〜${endHourStr}の回を事前予約する →`}
                </button>
              )}

              <p className="text-[11px] text-slate-500 leading-relaxed">
                ※00分ちょうどに一斉開始・{endHourStr}に一斉終了します。終了時刻前の途中退室は学習時間が記録されません。
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 機能ブロック2：時間割ルール枠 ＆ 休憩タイム限定雑談部屋 */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
        {/* 時間割と集中コアタイム（アンバー帯） */}
        <section className="md:col-span-7 bg-white border-2 border-amber-200 border-t-4 border-t-amber-500 rounded-2xl overflow-hidden shadow-md">
          <div className="bg-amber-50/90 border-b border-amber-200 px-6 py-3.5 flex items-center justify-between gap-2">
            <h3 className="font-extrabold text-base text-slate-900">
              {schedule.isHoliday
                ? '☀️ 休日（土日祝）終日開催スケジュール'
                : '🗓️ 時間割と集中コアタイム'}
            </h3>
            <button
              type="button"
              onMouseEnter={() => setShowScheduleHelp(true)}
              onMouseLeave={() => setShowScheduleHelp(false)}
              onClick={() => setShowScheduleHelp(!showScheduleHelp)}
              className="w-7 h-7 rounded-full bg-white hover:bg-amber-500 hover:text-white border border-amber-300 text-amber-700 font-extrabold text-xs flex items-center justify-center shrink-0 cursor-help"
              aria-label="時間割の解説"
            >
              ？
            </button>
          </div>

          <div className="p-6 space-y-4">
            {showScheduleHelp && (
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-xs text-slate-800 space-y-1">
                <p>・<strong>土日祝（休日）：</strong>日中（08:00〜19:00）および夜間（20:00〜22:00）まで、毎時00分〜50分の自習室が終日開催されます。</p>
                <p>・<strong>平日：</strong>毎時00分〜50分の開催に加え、20:00 / 21:00 / 22:00 を夜間集中コアタイムとして推奨しています。</p>
              </div>
            )}

            {schedule.isHoliday ? (
              <div className="grid grid-cols-3 gap-2.5 text-center text-xs">
                <div
                  className={`p-3 rounded-xl border-2 font-extrabold ${
                    schedule.targetStart.getHours() >= 8 && schedule.targetStart.getHours() <= 12
                      ? 'bg-orange-50 border-orange-500 text-orange-950'
                      : 'bg-slate-50 border-slate-200 text-slate-700'
                  }`}
                >
                  <div>🌅 08:00〜12:50</div>
                  <div className="text-[10px] text-slate-500 font-bold mt-0.5">
                    午前・毎時00分開催
                  </div>
                </div>
                <div
                  className={`p-3 rounded-xl border-2 font-extrabold ${
                    schedule.targetStart.getHours() >= 13 && schedule.targetStart.getHours() <= 18
                      ? 'bg-orange-50 border-orange-500 text-orange-950'
                      : 'bg-slate-50 border-slate-200 text-slate-700'
                  }`}
                >
                  <div>☀️ 13:00〜18:50</div>
                  <div className="text-[10px] text-slate-500 font-bold mt-0.5">
                    午後・毎時00分開催
                  </div>
                </div>
                <div
                  className={`p-3 rounded-xl border-2 font-extrabold ${
                    schedule.targetStart.getHours() >= 19 && schedule.targetStart.getHours() <= 22
                      ? 'bg-amber-50 border-amber-500 text-amber-950'
                      : 'bg-slate-50 border-slate-200 text-slate-700'
                  }`}
                >
                  <div>🔥 19:00〜22:50</div>
                  <div className="text-[10px] text-slate-500 font-bold mt-0.5">
                    夜間・毎時00分開催
                  </div>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2.5 text-center text-xs">
                {WEEKDAY_CORE_HOURS.map((h) => {
                  const active = schedule.targetStart.getHours() === h;
                  return (
                    <div
                      key={h}
                      className={`p-3 rounded-xl border-2 font-extrabold ${
                        active
                          ? 'bg-amber-50 border-amber-500 text-amber-900'
                          : 'bg-slate-50 border-slate-200 text-slate-700'
                      }`}
                    >
                      <div>🔥 {pad2(h)}:00〜{pad2(h)}:50</div>
                      <div className="text-[10px] text-slate-500 font-bold mt-0.5">
                        夜間集中コアタイム
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <ul className="text-xs text-slate-700 space-y-2 bg-slate-50 border border-slate-200 rounded-xl p-4">
              <li>・<strong>休日の日中：</strong> 休日は日中（08:00〜）から夜まで毎時00分スタートでいつでも開催</li>
              <li>・<strong>毎時 05分〜59分：</strong> 事前予約受付＆待機室での目標宣言（50分で終わる量を宣言）</li>
              <li>・<strong>毎時 00分〜50分：</strong> 50分間の集中自習（遅刻入室は<strong>05分</strong>まで受付）</li>
              <li>・<strong>毎時 50分〜00分：</strong> 一斉に振り返り入力（完了で50分記録）＆10分間休憩</li>
            </ul>
          </div>
        </section>

        {/* 休憩タイム限定・雑談部屋（エメラルド帯） */}
        <section className="md:col-span-5 bg-white border-2 border-emerald-200 border-t-4 border-t-emerald-600 rounded-2xl overflow-hidden shadow-md flex flex-col justify-between">
          <div>
            <div className="bg-emerald-50/90 border-b border-emerald-200 px-6 py-3.5 flex items-center justify-between gap-2">
              <h3 className="font-extrabold text-base text-slate-900">
                ☕ 休憩タイム限定・雑談部屋
              </h3>
              <button
                type="button"
                onMouseEnter={() => setShowChatHelp(true)}
                onMouseLeave={() => setShowChatHelp(false)}
                onClick={() => setShowChatHelp(!showChatHelp)}
                className="w-7 h-7 rounded-full bg-white hover:bg-emerald-600 hover:text-white border border-emerald-300 text-emerald-700 font-extrabold text-xs flex items-center justify-center shrink-0 cursor-help"
                aria-label="雑談部屋の解説"
              >
                ？
              </button>
            </div>

            <div className="p-6 space-y-3">
              {showChatHelp && (
                <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-slate-800">
                  自習時間中の利用者分散を防ぐため、雑談部屋は毎時50分〜00分の10分間休憩タイム限定で開放されます。目標宣言や振り返りなしで息抜きできます。
                </div>
              )}
              <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                自習時間中の分散を防ぐため、雑談部屋は<strong>毎時50分〜00分の10分間休憩タイム限定</strong>で開放されます（マイク会話可・目標宣言不要）。
              </p>
            </div>
          </div>

          <div className="px-6 pb-6">
            {schedule.isBreakChatOpen ? (
              <button
                type="button"
                disabled={joining}
                onClick={handleJoinBreakChat}
                className="w-full py-3.5 px-4 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold rounded-xl text-sm shadow-sm transition"
              >
                ☕ 休憩雑談部屋に入る（〜{pad2(schedule.breakEnd.getHours())}:00まで）
              </button>
            ) : (
              <div className="w-full py-3.5 px-4 bg-slate-100 border border-slate-300 rounded-xl text-center text-xs text-slate-500 font-extrabold">
                🔒 次の休憩タイム（{pad2(now.getHours())}:50〜）に開放されます
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

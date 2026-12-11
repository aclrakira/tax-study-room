'use client';

import React, { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabaseClient';
import { TAX_SUBJECTS } from './AuthGate';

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
  userSubjects: string[];
  activeSubject: string;
  onSelectActiveSubject: (subject: string) => void;
  onUpdateTargetSubjects: (subjects: string[]) => Promise<void>;
  blockedUserIds: string[];
  onJoinRoom: (room: ActiveRoom) => void;
}

interface EntrantPreview {
  userId: string;
  displayName: string;
  subject: string;
  roomId: string;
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
  userSubjects,
  activeSubject,
  onSelectActiveSubject,
  onUpdateTargetSubjects,
  blockedUserIds,
  onJoinRoom,
}: Props) {
  const [now, setNow] = useState<Date>(() => new Date());
  const [entrants, setEntrants] = useState<EntrantPreview[]>([]);
  const [loading, setLoading] = useState(true);
  const [joining, setJoining] = useState(false);
  const [canceling, setCanceling] = useState(false);
  const [showMatchHelp, setShowMatchHelp] = useState(false);
  const [showChatHelp, setShowChatHelp] = useState(false);

  // 本年度の目標科目編集状態
  const [editingSubjects, setEditingSubjects] = useState(false);
  const [draftSubjects, setDraftSubjects] = useState<string[]>(userSubjects);
  const [savingSubjects, setSavingSubjects] = useState(false);

  useEffect(() => {
    setDraftSubjects(userSubjects);
  }, [userSubjects]);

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

  const toggleDraftSubject = (subj: string) => {
    setDraftSubjects((prev) =>
      prev.includes(subj) ? prev.filter((s) => s !== subj) : [...prev, subj]
    );
  };

  const handleSaveTargetSubjects = async () => {
    if (draftSubjects.length === 0) {
      alert('本年度の目標科目を1つ以上選択してください。');
      return;
    }
    setSavingSubjects(true);
    try {
      await onUpdateTargetSubjects(draftSubjects);
      setEditingSubjects(false);
    } finally {
      setSavingSubjects(false);
    }
  };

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
          title: `${startHourLabel}〜 ${myRoom?.subject || activeSubject} 3人1組オンライン自習室`,
          subject: myRoom?.subject || activeSubject,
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
        openStates.find((s) => s.room.subject === activeSubject && s.count === 2) ||
        openStates.find((s) => s.room.subject === activeSubject && s.count === 1) ||
        openStates.find((s) => s.count === 2) ||
        openStates.find((s) => s.count === 1) ||
        openStates[0] ||
        null;

      let assignedRoomId = '';
      let assignedRoomSubject = activeSubject;
      let assignedMembers: ActiveRoom['members'] = [];

      if (chosen) {
        assignedRoomId = chosen.room.id;
        assignedRoomSubject = chosen.room.subject || activeSubject;

        await supabase.from('room_participants').insert({
          room_id: assignedRoomId,
          user_id: userId,
          display_name: userName,
          study_subject: activeSubject,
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
            studySubject: activeSubject,
          },
        ];
      } else {
        const { data: createdRoom, error: createErr } = await supabase
          .from('study_rooms')
          .insert({
            room_type: 'RANDOM',
            subject: activeSubject,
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
          study_subject: activeSubject,
          goal_declaration: '',
          is_muted: true,
          is_active: true,
        });

        assignedMembers = [
          {
            userId,
            displayName: userName,
            studySubject: activeSubject,
          },
        ];

        const fullRoomState = roomStates.find((s) => s.count === 3);
        if (fullRoomState) {
          const movableMember =
            fullRoomState.members.find(
              (m: any) =>
                m.user_id !== fullRoomState.room.host_user_id && m.study_subject === activeSubject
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
          study_subject: activeSubject,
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
              studySubject: activeSubject,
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
          study_subject: activeSubject,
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
              studySubject: activeSubject,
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
    <div className="max-w-5xl mx-auto space-y-6">
      {/* 1段目：自習室セクション */}
      <section className="bg-white border-2 border-blue-200 border-t-4 border-t-blue-600 rounded-2xl overflow-visible shadow-md">
        <div className="bg-blue-50/90 border-b border-blue-200 px-6 py-4 rounded-t-xl flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-sm sm:text-base font-extrabold px-3.5 py-1 rounded-lg bg-blue-600 text-white shadow-2xs">
              📚 自習室
            </span>
            <span className="text-xs font-extrabold px-2.5 py-1 rounded-full bg-white border border-blue-200 text-blue-900">
              ⏰ 毎時00分スタート（50分間自習＋10分振り返り）
            </span>
            {schedule.isLateWindow ? (
              <span className="text-xs font-extrabold px-2.5 py-1 rounded-full bg-emerald-600 text-white">
                ⚡ 開催中・遅刻入室受付中（{lateLimitStr}まで）
              </span>
            ) : (
              <span className="text-xs font-extrabold px-2.5 py-1 rounded-full bg-blue-100 text-blue-800">
                📅 事前予約（エントリー）受付中
              </span>
            )}
          </div>

          <div className="relative inline-block shrink-0">
            <button
              type="button"
              onMouseEnter={() => setShowMatchHelp(true)}
              onMouseLeave={() => setShowMatchHelp(false)}
              onClick={() => setShowMatchHelp(!showMatchHelp)}
              className="w-7 h-7 rounded-full bg-white hover:bg-blue-600 hover:text-white border border-blue-300 text-blue-700 font-extrabold text-xs flex items-center justify-center transition cursor-help"
              aria-label="自習室・開催スケジュールの解説"
            >
              ？
            </button>
            {showMatchHelp && (
              <div className="pointer-events-none absolute right-0 top-full mt-2 w-72 sm:w-80 p-3.5 rounded-xl bg-white border-2 border-blue-300 shadow-xl text-xs text-slate-800 space-y-1.5 leading-relaxed z-30">
                <div className="font-extrabold text-blue-800">💡 自習室の開催スケジュールと仕組み</div>
                <p>・平日・休日を問わず、どの時間帯でも<strong>毎時00分〜50分の50分間自習</strong>を開催しています。</p>
                <p>・<strong>毎時 05分〜59分：</strong>次の回（翌時00分〜）の事前予約＆待機室での目標宣言</p>
                <p>・<strong>毎時 00分〜50分：</strong>50分間の集中自習（遅刻入室は<strong>05分</strong>まで受付）</p>
                <p>・<strong>毎時 50分〜00分：</strong>一斉に振り返り入力（完了で50分記録）＆10分間休憩</p>
                <p>・同科目優先で2〜3人1組に自動振り分け（4人なら2人×2に自動分割され、1人ぼっちになりません）。</p>
              </div>
            )}
          </div>
        </div>

        <div className="p-6 sm:p-7 space-y-5">
          {/* 本年度の目標科目表示 ＆ あとから変更パネル */}
          <div className="bg-slate-50 border border-slate-300 rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-extrabold text-slate-700">
                  🎯 本年度の目標科目：
                </span>
                {userSubjects.map((subj) => {
                  const isCurrent = subj === activeSubject;
                  return (
                    <button
                      key={subj}
                      type="button"
                      onClick={() => onSelectActiveSubject(subj)}
                      className={`text-xs font-extrabold px-3 py-1 rounded-full border transition ${
                        isCurrent
                          ? 'bg-blue-600 text-white border-blue-600 shadow-2xs'
                          : 'bg-white text-slate-700 border-slate-300 hover:bg-blue-50'
                      }`}
                      title="クリックで今回の自習科目に選択"
                    >
                      {subj} {isCurrent && '（今回学習）'}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => {
                  setDraftSubjects(userSubjects);
                  setEditingSubjects(!editingSubjects);
                }}
                className="text-xs font-extrabold px-3 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 transition"
              >
                {editingSubjects ? '閉じる' : '✏️ 目標科目を変更'}
              </button>
            </div>

            {userSubjects.length > 1 && !editingSubjects && (
              <p className="text-[11px] text-slate-500">
                ※複数科目登録中です。上の科目バッジをクリックすると、今回の自習室で取り組む科目を切り替えられます。
              </p>
            )}

            {editingSubjects && (
              <div className="pt-2 border-t border-slate-200 space-y-3">
                <div className="text-xs font-bold text-slate-700">
                  本年度の目標科目を選択してください（複数選択可）：
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {TAX_SUBJECTS.map((subj) => {
                    const checked = draftSubjects.includes(subj);
                    return (
                      <button
                        key={subj}
                        type="button"
                        onClick={() => toggleDraftSubject(subj)}
                        className={`px-2.5 py-2 rounded-lg text-xs font-extrabold border text-left transition flex items-center justify-between ${
                          checked
                            ? 'bg-blue-600 text-white border-blue-600'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-blue-50'
                        }`}
                      >
                        <span className="truncate">{subj}</span>
                        <span className="ml-1 text-[10px]">{checked ? '✓' : '＋'}</span>
                      </button>
                    );
                  })}
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingSubjects(false)}
                    className="px-3.5 py-2 rounded-lg bg-white border border-slate-300 text-xs font-bold text-slate-600"
                  >
                    キャンセル
                  </button>
                  <button
                    type="button"
                    disabled={savingSubjects}
                    onClick={handleSaveTargetSubjects}
                    className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold shadow-2xs"
                  >
                    {savingSubjects ? '保存中...' : '目標科目を保存する'}
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
            <div className="lg:col-span-7 space-y-3">
              <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
                {startHourStr} 〜 {endHourStr} の自習回
              </h2>
              <p className="text-sm text-slate-700 leading-relaxed">
                今回の学習科目（<strong className="text-blue-700">{activeSubject}</strong>）を優先して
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

      {/* 2段目：休憩＆雑談セクション */}
      <section className="bg-white border-2 border-emerald-200 border-t-4 border-t-emerald-600 rounded-2xl overflow-visible shadow-md">
        <div className="bg-emerald-50/90 border-b border-emerald-200 px-6 py-4 rounded-t-xl flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-sm sm:text-base font-extrabold px-3.5 py-1 rounded-lg bg-emerald-600 text-white shadow-2xs">
              ☕ 休憩＆雑談
            </span>
            <h3 className="font-extrabold text-sm sm:text-base text-slate-900">
              毎時50分〜00分の10分間休憩タイム限定ルーム
            </h3>
          </div>
          <div className="relative inline-block shrink-0">
            <button
              type="button"
              onMouseEnter={() => setShowChatHelp(true)}
              onMouseLeave={() => setShowChatHelp(false)}
              onClick={() => setShowChatHelp(!showChatHelp)}
              className="w-7 h-7 rounded-full bg-white hover:bg-emerald-600 hover:text-white border border-emerald-300 text-emerald-700 font-extrabold text-xs flex items-center justify-center cursor-help"
              aria-label="休憩＆雑談の解説"
            >
              ？
            </button>
            {showChatHelp && (
              <div className="pointer-events-none absolute right-0 top-full mt-2 w-64 sm:w-72 p-3 rounded-xl bg-white border-2 border-emerald-300 shadow-xl text-xs text-slate-800 leading-relaxed z-30">
                自習時間中の利用者分散を防ぐため、雑談部屋は毎時50分〜00分の10分間休憩タイム限定で開放されます。目標宣言や振り返りなしで息抜きできます。
              </div>
            )}
          </div>
        </div>

        <div className="p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
            自習時間中の分散を防ぐため、雑談部屋は<strong>毎時50分〜00分の10分間休憩タイム限定</strong>で開放されます（マイク会話可・目標宣言不要）。
          </p>

          <div className="w-full sm:w-auto shrink-0">
            {schedule.isBreakChatOpen ? (
              <button
                type="button"
                disabled={joining}
                onClick={handleJoinBreakChat}
                className="w-full sm:w-auto py-3.5 px-6 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold rounded-xl text-sm shadow-sm transition"
              >
                ☕ 休憩＆雑談ルームに入る（〜{pad2(schedule.breakEnd.getHours())}:00まで）
              </button>
            ) : (
              <div className="w-full sm:w-auto py-3 px-5 bg-slate-100 border border-slate-300 rounded-xl text-center text-xs text-slate-500 font-extrabold">
                🔒 次の休憩タイム（{pad2(now.getHours())}:50〜）に開放されます
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}

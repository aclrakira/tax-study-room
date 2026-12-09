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

const DEFAULT_ZOOM_URL = process.env.NEXT_PUBLIC_DEFAULT_ZOOM_URL || 'https://zoom.us/';

export default function StudyLobby({
  userId,
  userName,
  userSubject,
  blockedUserIds,
  onJoinRoom,
}: Props) {
  const [selectedMode, setSelectedMode] = useState<'STUDY' | 'CHAT'>('STUDY');
  const [durationMinutes, setDurationMinutes] = useState<number>(60);
  const [customZoomUrl, setCustomZoomUrl] = useState<string>('');
  const [showMatchHelp, setShowMatchHelp] = useState(false);
  const [showRoomsHelp, setShowRoomsHelp] = useState(false);
  const [activeRooms, setActiveRooms] = useState<ActiveRoom[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(true);
  const [joining, setJoining] = useState(false);

  const fetchRealRooms = async () => {
    setLoadingRooms(true);
    try {
      const { data: roomsData } = await supabase
        .from('study_rooms')
        .select('*')
        .in('status', ['WAITING', 'ACTIVE'])
        .order('created_at', { ascending: false });

      if (!roomsData || roomsData.length === 0) {
        setActiveRooms([]);
        return;
      }

      const roomIds = roomsData.map((r: any) => r.id);
      const { data: participantsData } = await supabase
        .from('room_participants')
        .select('*')
        .in('room_id', roomIds)
        .eq('is_active', true);

      const formatted: ActiveRoom[] = roomsData
        .map((r: any) => {
          const members = (participantsData || [])
            .filter((p: any) => p.room_id === r.id)
            .map((p: any) => ({
              userId: p.user_id,
              displayName: p.display_name,
              studySubject: p.study_subject,
              goalText: p.goal_declaration || undefined,
            }));

          const isChat = r.room_type === 'CHAT';
          return {
            id: r.id,
            title: isChat
              ? r.chat_theme || '受験生休憩・雑談ルーム'
              : `${r.subject} 3人1組オンライン自習室`,
            subject: r.subject || '全科目共通',
            mode: (isChat ? 'CHAT' : 'STUDY') as 'STUDY' | 'CHAT',
            durationMinutes: 60,
            zoomUrl: r.zoom_url || DEFAULT_ZOOM_URL,
            members,
          };
        })
        .filter((room) => {
          const hasBlocked = room.members.some((m) =>
            blockedUserIds.includes(m.userId)
          );
          return !hasBlocked && room.members.length > 0 && room.members.length < 3;
        });

      setActiveRooms(formatted);
    } catch {
      setActiveRooms([]);
    } finally {
      setLoadingRooms(false);
    }
  };

  useEffect(() => {
    fetchRealRooms();
  }, [blockedUserIds]);

  const handleCreateOrJoinMatch = async () => {
    if (joining) return;
    setJoining(true);
    try {
      const zoomUrl = customZoomUrl.trim() || DEFAULT_ZOOM_URL;

      // 同じモード・空き枠のある既存ルームがあれば優先合流
      const candidate = activeRooms.find(
        (r) =>
          r.mode === selectedMode &&
          r.members.length < 3 &&
          (selectedMode === 'CHAT' || r.subject === userSubject)
      );

      if (candidate) {
        await handleJoinExistingRoom(candidate);
        return;
      }

      // 新規ルームを作成
      const roomTitle =
        selectedMode === 'STUDY'
          ? `${userSubject} 3人1組オンライン自習室`
          : '受験生休憩・雑談ルーム';

      const { data: createdRoom, error } = await supabase
        .from('study_rooms')
        .insert({
          room_type: selectedMode === 'CHAT' ? 'CHAT' : 'RANDOM',
          subject: selectedMode === 'STUDY' ? userSubject : '全科目共通',
          chat_theme: selectedMode === 'CHAT' ? roomTitle : null,
          host_user_id: userId,
          host_name: userName,
          status: 'WAITING',
          max_capacity: 3,
          current_count: 1,
          zoom_url: zoomUrl,
        })
        .select()
        .single();

      const roomId = createdRoom?.id || `room-${Date.now()}`;

      if (!error && createdRoom) {
        await supabase.from('room_participants').insert({
          room_id: createdRoom.id,
          user_id: userId,
          display_name: userName,
          study_subject: userSubject,
          goal_declaration: '',
          is_muted: false,
          is_active: true,
        });
      }

      onJoinRoom({
        id: roomId,
        title: roomTitle,
        subject: selectedMode === 'STUDY' ? userSubject : '全科目共通',
        mode: selectedMode,
        durationMinutes,
        zoomUrl,
        members: [
          {
            userId,
            displayName: userName,
            studySubject: userSubject,
          },
        ],
      });
    } finally {
      setJoining(false);
    }
  };

  const handleJoinExistingRoom = async (room: ActiveRoom) => {
    const alreadyIn = room.members.some((m) => m.userId === userId);
    const nextMembers = alreadyIn
      ? room.members
      : [
          ...room.members,
          {
            userId,
            displayName: userName,
            studySubject: userSubject,
          },
        ];

    try {
      if (!alreadyIn) {
        await supabase.from('room_participants').insert({
          room_id: room.id,
          user_id: userId,
          display_name: userName,
          study_subject: userSubject,
          goal_declaration: '',
          is_muted: false,
          is_active: true,
        });

        await supabase
          .from('study_rooms')
          .update({
            current_count: nextMembers.length,
            status: nextMembers.length >= 3 ? 'ACTIVE' : 'WAITING',
          })
          .eq('id', room.id);
      }
    } catch {}

    onJoinRoom({
      ...room,
      members: nextMembers,
    });
  };

  return (
    <div className="max-w-4xl mx-auto space-y-8">
      {/* 機能ブロック1：ルームマッチング作成枠 */}
      <section className="bg-white border-2 border-blue-200 border-t-4 border-t-blue-600 rounded-2xl overflow-hidden shadow-md">
        <div className="bg-blue-50/90 border-b border-blue-200 px-6 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="text-xs font-extrabold px-2.5 py-0.5 rounded bg-blue-600 text-white">
              STEP 1
            </span>
            <h2 className="text-lg sm:text-xl font-extrabold text-slate-900">
              3人1組オンライン自習室 マッチング・入室
            </h2>
          </div>
          <button
            type="button"
            onMouseEnter={() => setShowMatchHelp(true)}
            onMouseLeave={() => setShowMatchHelp(false)}
            onClick={() => setShowMatchHelp(!showMatchHelp)}
            className="w-7 h-7 rounded-full bg-white hover:bg-blue-600 hover:text-white border border-blue-300 text-blue-700 font-extrabold text-xs flex items-center justify-center shrink-0 transition cursor-help"
            aria-label="マッチング機能の解説"
          >
            ？
          </button>
        </div>

        <div className="p-6 sm:p-7 space-y-5">
          {showMatchHelp && (
            <div className="p-4 rounded-xl bg-blue-50 border border-blue-300 text-xs sm:text-sm text-slate-800 space-y-1.5 leading-relaxed">
              <div className="font-extrabold text-blue-800">💡 オンライン自習室の使い方</div>
              <p>・<strong>自習部屋：</strong>入室後に「今回の目標宣言」を入力するとZoom入室ボタンが有効になります。退室時に振り返りを記録すると学習時間が自動加算されます。</p>
              <p>・<strong>雑談部屋：</strong>勉強の合間の息抜きや情報交換用です。目標宣言・振り返りなしで気軽に入退室できます（学習時間には加算されません）。</p>
            </div>
          )}

          <div className="grid sm:grid-cols-2 gap-4">
            <button
              type="button"
              onClick={() => setSelectedMode('STUDY')}
              className={`p-4 rounded-xl border-2 text-left transition ${
                selectedMode === 'STUDY'
                  ? 'border-blue-600 bg-blue-50 shadow-xs'
                  : 'border-slate-200 bg-slate-50 hover:bg-white'
              }`}
            >
              <div className="flex items-center justify-between mb-1">
                <span className="font-extrabold text-sm text-slate-900">
                  📚 集中自習部屋（3人1組）
                </span>
                {selectedMode === 'STUDY' && (
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-blue-600 text-white">
                    選択中
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                目標宣言＋振り返りシステム付き。退室時に学習時間が自動記録されます。
              </p>
            </button>

            <button
              type="button"
              onClick={() => setSelectedMode('CHAT')}
              className={`p-4 rounded-xl border-2 text-left transition ${
                selectedMode === 'CHAT'
                  ? 'border-emerald-600 bg-emerald-50 shadow-xs'
                  : 'border-slate-200 bg-slate-50 hover:bg-white'
              }`}
            >
              <div className="flex items-center justify-between mb-1">
                <span className="font-extrabold text-sm text-slate-900">
                  ☕ 休憩・雑談部屋
                </span>
                {selectedMode === 'CHAT' && (
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-600 text-white">
                    選択中
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                勉強の合間の息抜き・情報交換用ルームです（目標宣言・振り返り不要）。
              </p>
            </button>
          </div>

          <div className="grid sm:grid-cols-2 gap-4 bg-slate-50 border border-slate-200 rounded-xl p-4">
            <div>
              <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                1コマの予定時間
              </label>
              <select
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Number(e.target.value))}
                className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-sm text-slate-900 font-medium"
              >
                <option value={30}>30分（スキマ時間集中）</option>
                <option value={50}>50分（ポモドーロ1セット）</option>
                <option value={60}>60分（標準1コマ）</option>
                <option value={90}>90分（答練・総合問題演習）</option>
                <option value={120}>120分（本試験形式通し演習）</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                自習室用 Zoom URL（任意・空欄時は標準ルーム）
              </label>
              <input
                type="url"
                value={customZoomUrl}
                onChange={(e) => setCustomZoomUrl(e.target.value)}
                placeholder="https://zoom.us/j/..."
                className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-sm text-slate-900"
              />
            </div>
          </div>

          <button
            type="button"
            disabled={joining}
            onClick={handleCreateOrJoinMatch}
            className={`w-full py-4 rounded-xl text-white font-extrabold text-base shadow-md transition disabled:opacity-50 ${
              selectedMode === 'STUDY'
                ? 'bg-blue-600 hover:bg-blue-700'
                : 'bg-emerald-600 hover:bg-emerald-700'
            }`}
          >
            {joining
              ? 'ルームを準備中...'
              : selectedMode === 'STUDY'
              ? `「${userSubject}」の3人1組自習室へ入室する →`
              : '休憩・雑談ルームへ入室する →'}
          </button>
        </div>
      </section>

      {/* 機能ブロック2：現在入室可能なルーム一覧 */}
      <section className="bg-white border-2 border-indigo-200 border-t-4 border-t-indigo-600 rounded-2xl overflow-hidden shadow-md">
        <div className="bg-indigo-50/90 border-b border-indigo-200 px-6 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="text-xs font-extrabold px-2.5 py-0.5 rounded bg-indigo-600 text-white">
              STEP 2
            </span>
            <h3 className="text-base sm:text-lg font-extrabold text-slate-900">
              現在入室可能なルーム一覧（空き枠参加）
            </h3>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={fetchRealRooms}
              className="text-xs font-bold px-2.5 py-1 rounded-lg bg-white border border-indigo-300 text-indigo-700 hover:bg-indigo-50"
            >
              ↻ 更新
            </button>
            <button
              type="button"
              onMouseEnter={() => setShowRoomsHelp(true)}
              onMouseLeave={() => setShowRoomsHelp(false)}
              onClick={() => setShowRoomsHelp(!showRoomsHelp)}
              className="w-7 h-7 rounded-full bg-white hover:bg-indigo-600 hover:text-white border border-indigo-300 text-indigo-700 font-extrabold text-xs flex items-center justify-center shrink-0 transition cursor-help"
              aria-label="ルーム一覧の解説"
            >
              ？
            </button>
          </div>
        </div>

        <div className="p-6 space-y-4">
          {showRoomsHelp && (
            <div className="p-3.5 rounded-xl bg-indigo-50 border border-indigo-200 text-xs text-slate-800">
              他の登録ユーザーが待機・学習中のルームがある場合に一覧表示されます。ブロック済みのユーザーがいる部屋は自動で除外されます。
            </div>
          )}

          {loadingRooms ? (
            <div className="text-center py-8 text-xs font-bold text-slate-500">
              ルーム状況を確認中...
            </div>
          ) : activeRooms.length === 0 ? (
            <div className="text-center py-8 bg-slate-50 border border-slate-200 rounded-xl px-4">
              <p className="text-sm font-bold text-slate-700">
                現在待機中の公開ルームはありません
              </p>
              <p className="text-xs text-slate-500 mt-1">
                上の「STEP 1」から新しいルームを作成して入室すると、ここに表示されて他の受験生が合流できるようになります。
              </p>
            </div>
          ) : (
            <div className="grid md:grid-cols-2 gap-4">
              {activeRooms.map((room) => {
                const isStudy = room.mode === 'STUDY';
                return (
                  <div
                    key={room.id}
                    className={`border-2 rounded-xl p-4 flex flex-col justify-between gap-4 ${
                      isStudy
                        ? 'border-blue-200 bg-blue-50/40'
                        : 'border-emerald-200 bg-emerald-50/40'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <span
                          className={`text-[11px] font-extrabold px-2.5 py-0.5 rounded-full text-white ${
                            isStudy ? 'bg-blue-600' : 'bg-emerald-600'
                          }`}
                        >
                          {isStudy ? '集中自習' : '雑談ルーム'}
                        </span>
                        <span className="text-xs font-extrabold text-slate-700 bg-white px-2.5 py-0.5 rounded-full border border-slate-200">
                          定員 {room.members.length} / 3名
                        </span>
                      </div>
                      <div className="font-extrabold text-slate-900 text-sm mb-2.5">
                        {room.title}
                      </div>
                      <div className="space-y-2">
                        {room.members.map((m) => (
                          <div
                            key={m.userId}
                            className="text-xs bg-white border border-slate-200 rounded-lg p-2.5 text-slate-700 shadow-2xs"
                          >
                            <div className="font-bold text-slate-900">{m.displayName}</div>
                            {m.goalText && (
                              <div className="text-[11px] text-slate-600 mt-0.5">
                                目標: {m.goalText}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleJoinExistingRoom(room)}
                      className={`w-full py-2.5 rounded-xl font-extrabold text-xs transition text-white shadow-2xs ${
                        isStudy
                          ? 'bg-blue-600 hover:bg-blue-700'
                          : 'bg-emerald-600 hover:bg-emerald-700'
                      }`}
                    >
                      このルームに参加する
                    </button>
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

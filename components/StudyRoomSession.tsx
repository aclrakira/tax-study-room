'use client';

import React, { useEffect, useRef, useState } from 'react';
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
  onCompleteAndRecord: (studiedMinutes: number, reflectionSummary?: string) => void;
  onCancelEntry: () => void;
  onBlockUser: (targetUserId: string, isReport?: boolean) => void;
}

interface RoomMember {
  userId: string;
  displayName: string;
  studySubject: string;
  goalText?: string;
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

  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [micEnabled, setMicEnabled] = useState(isChatRoom);

  const [members, setMembers] = useState<RoomMember[]>(room.members);
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});

  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const blurredStreamRef = useRef<MediaStream | null>(null);
  const rawStreamRef = useRef<MediaStream | null>(null);
  const peersRef = useRef<Record<string, RTCPeerConnection>>({});

  useEffect(() => {
    if (!goalDeclared) return;
    const timer = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [goalDeclared]);

  useEffect(() => {
    if (!goalDeclared) return;
    const fetchMembers = async () => {
      try {
        const { data } = await supabase
          .from('room_participants')
          .select('user_id, display_name, study_subject, goal_declaration')
          .eq('room_id', room.id)
          .eq('is_active', true);

        if (data && data.length > 0) {
          setMembers(
            data.map((p: any) => ({
              userId: p.user_id,
              displayName: p.display_name,
              studySubject: p.study_subject,
              goalText: p.goal_declaration || undefined,
            }))
          );
        }
      } catch {}
    };

    fetchMembers();
    const interval = setInterval(fetchMembers, 5000);
    return () => clearInterval(interval);
  }, [goalDeclared, room.id]);

  useEffect(() => {
    if (cameraReady && localVideoRef.current && blurredStreamRef.current) {
      localVideoRef.current.srcObject = blurredStreamRef.current;
      localVideoRef.current.play().catch(() => {});
    }
  }, [cameraReady, members]);

  useEffect(() => {
    if (!goalDeclared) return;

    let stopped = false;
    let animFrameId: number | null = null;
    let channel: any = null;
    let hiddenSourceVideo: HTMLVideoElement | null = null;

    const initMediaAndRtc = async () => {
      try {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
          throw new Error('お使いのブラウザはカメラ機能に対応していません');
        }

        const rawStream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 640 }, height: { ideal: 360 }, facingMode: 'user' },
          audio: isChatRoom,
        });
        if (stopped) {
          rawStream.getTracks().forEach((t) => t.stop());
          return;
        }
        rawStreamRef.current = rawStream;

        const sourceVideo = document.createElement('video');
        sourceVideo.srcObject = rawStream;
        sourceVideo.muted = true;
        sourceVideo.playsInline = true;
        sourceVideo.setAttribute('playsinline', 'true');
        sourceVideo.style.position = 'fixed';
        sourceVideo.style.width = '1px';
        sourceVideo.style.height = '1px';
        sourceVideo.style.opacity = '0';
        sourceVideo.style.pointerEvents = 'none';
        document.body.appendChild(sourceVideo);
        hiddenSourceVideo = sourceVideo;

        await sourceVideo.play();

        const tinyCanvas = document.createElement('canvas');
        tinyCanvas.width = 24;
        tinyCanvas.height = 14;
        const tinyCtx = tinyCanvas.getContext('2d');

        const canvas = document.createElement('canvas');
        canvas.width = 480;
        canvas.height = 270;
        const ctx = canvas.getContext('2d');

        const renderBlurredFrame = () => {
          if (stopped) return;
          if (ctx && tinyCtx && sourceVideo.readyState >= 2) {
            tinyCtx.drawImage(sourceVideo, 0, 0, tinyCanvas.width, tinyCanvas.height);
            ctx.save();
            ctx.imageSmoothingEnabled = true;
            if ('filter' in ctx) {
              ctx.filter = 'blur(12px)';
            }
            ctx.drawImage(tinyCanvas, -20, -12, canvas.width + 40, canvas.height + 24);
            ctx.restore();
          }
          animFrameId = requestAnimationFrame(renderBlurredFrame);
        };
        renderBlurredFrame();

        const processedStream = canvas.captureStream(15);
        if (isChatRoom) {
          rawStream.getAudioTracks().forEach((track) => {
            processedStream.addTrack(track);
          });
        }
        blurredStreamRef.current = processedStream;

        if (localVideoRef.current) {
          localVideoRef.current.srcObject = processedStream;
          localVideoRef.current.play().catch(() => {});
        }
        setCameraReady(true);
        setCameraError('');
      } catch (err: any) {
        setCameraReady(false);
        setCameraError(
          err?.name === 'NotAllowedError'
            ? 'ブラウザのカメラ許可がブロックされています。アドレスバー左側のアイコンからカメラを「許可」にして再読み込みしてください。'
            : 'カメラが見つからないか他アプリで使用中のため、アイコン表示で参加中です。'
        );
      }

      channel = supabase.channel(`room-rtc-${room.id}`, {
        config: { broadcast: { self: false } },
      });

      const createPeer = (targetUserId: string, initiator: boolean) => {
        if (peersRef.current[targetUserId]) {
          peersRef.current[targetUserId].close();
        }
        const pc = new RTCPeerConnection({
          iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
        });
        peersRef.current[targetUserId] = pc;

        if (blurredStreamRef.current) {
          blurredStreamRef.current.getTracks().forEach((track) => {
            pc.addTrack(track, blurredStreamRef.current!);
          });
        }

        pc.ontrack = (event) => {
          const [stream] = event.streams;
          if (stream) {
            setRemoteStreams((prev) => ({ ...prev, [targetUserId]: stream }));
          }
        };

        pc.onicecandidate = (event) => {
          if (event.candidate) {
            channel.send({
              type: 'broadcast',
              event: 'signal',
              payload: {
                from: currentUser.userId,
                to: targetUserId,
                candidate: event.candidate,
              },
            });
          }
        };

        if (initiator) {
          pc.createOffer()
            .then((offer) => pc.setLocalDescription(offer))
            .then(() => {
              channel.send({
                type: 'broadcast',
                event: 'signal',
                payload: {
                  from: currentUser.userId,
                  to: targetUserId,
                  sdp: pc.localDescription,
                },
              });
            })
            .catch(() => {});
        }

        return pc;
      };

      channel
        .on('broadcast', { event: 'join' }, ({ payload }: any) => {
          if (!payload?.userId || payload.userId === currentUser.userId) return;
          createPeer(payload.userId, true);
        })
        .on('broadcast', { event: 'signal' }, async ({ payload }: any) => {
          if (!payload || payload.to !== currentUser.userId) return;
          const fromId = payload.from;
          let pc = peersRef.current[fromId];
          if (!pc) {
            pc = createPeer(fromId, false);
          }
          try {
            if (payload.sdp) {
              await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
              if (payload.sdp.type === 'offer') {
                const answer = await pc.createAnswer();
                await pc.setLocalDescription(answer);
                channel.send({
                  type: 'broadcast',
                  event: 'signal',
                  payload: {
                    from: currentUser.userId,
                    to: fromId,
                    sdp: pc.localDescription,
                  },
                });
              }
            } else if (payload.candidate) {
              await pc.addIceCandidate(new RTCIceCandidate(payload.candidate));
            }
          } catch {}
        })
        .subscribe((status: string) => {
          if (status === 'SUBSCRIBED') {
            channel.send({
              type: 'broadcast',
              event: 'join',
              payload: { userId: currentUser.userId },
            });
          }
        });
    };

    initMediaAndRtc();

    return () => {
      stopped = true;
      if (animFrameId) cancelAnimationFrame(animFrameId);
      if (hiddenSourceVideo && hiddenSourceVideo.parentNode) {
        hiddenSourceVideo.parentNode.removeChild(hiddenSourceVideo);
      }
      rawStreamRef.current?.getTracks().forEach((t) => t.stop());
      blurredStreamRef.current?.getTracks().forEach((t) => t.stop());
      Object.values(peersRef.current).forEach((pc) => pc.close());
      peersRef.current = {};
      if (channel) supabase.removeChannel(channel);
    };
  }, [goalDeclared, isChatRoom, room.id, currentUser.userId]);

  const toggleChatMic = () => {
    if (!isChatRoom || !rawStreamRef.current) return;
    const next = !micEnabled;
    rawStreamRef.current.getAudioTracks().forEach((t) => {
      t.enabled = next;
    });
    setMicEnabled(next);
  };

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  // X（Twitter）であと1〜2名を募集する投稿画面を開く
  const handleRecruitOnTwitter = () => {
    const currentCount = visibleMembers.length;
    const remainingSeats = Math.max(1, 3 - currentCount);
    const siteUrl =
      typeof window !== 'undefined'
        ? `${window.location.origin}/?room=${encodeURIComponent(room.id)}`
        : 'https://tax-study-room.vercel.app';

    const goalLine = goalText.trim() ? `\n目標：「${goalText.trim()}」` : '';
    const tweetText =
      `【${room.subject} オンライン自習室】現在${currentCount}名で自習中！あと${remainingSeats}名募集しています📚` +
      goalLine +
      `\n\nカメラ全体ぼかし＆自動ミュートで集中できます。一緒に電卓叩きませんか？👇\n` +
      `${siteUrl}\n#税理士試験 #${room.subject} #オンライン自習室`;

    const intentUrl = `https://x.com/intent/tweet?text=${encodeURIComponent(tweetText)}`;
    window.open(intentUrl, '_blank', 'noopener,noreferrer');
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
    const summary = `目標達成度${achievementRate}%${
      reflectionText.trim() ? `（${reflectionText.trim()}）` : ''
    }`;
    onCompleteAndRecord(recordedMins, summary);
  };

  const handleCancel = async () => {
    await leaveRoomInDb();
    onCancelEntry();
  };

  const visibleMembers = members.filter((m) => !blockedUserIds.includes(m.userId));
  const slots: (RoomMember | null)[] = [
    visibleMembers[0] || null,
    visibleMembers[1] || null,
    visibleMembers[2] || null,
  ];

  const currentStep = showReflectionModal ? 3 : goalDeclared ? 2 : 1;
  const isNotFull = visibleMembers.length < 3;

  return (
    <div className="max-w-5xl mx-auto space-y-6">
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
              ② 映像自習中（自動ぼかし・ミュート）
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
              <div className="font-extrabold text-blue-800">💡 サイト内ビデオ自習室の仕組み</div>
              <p>・外部アプリは不要です。カメラ映像の<strong>画面全体（顔・手元・背景すべて）に強いぼかし</strong>が自動適用されます。</p>
              <p>・自習室では<strong>マイクがシステム側で完全OFF</strong>に固定されます（雑談部屋のみ会話できます）。</p>
              <p>・3人揃っていない場合は「Xであと1人募集する」ボタンから参加リンク付きポストを投稿できます。</p>
            </div>
          )}

          {!isChatRoom && !goalDeclared ? (
            <form
              onSubmit={handleDeclareGoal}
              className="bg-amber-50 border-2 border-amber-300 rounded-2xl p-6 space-y-4"
            >
              <div className="font-extrabold text-amber-950 text-base">
                STEP 1：今回の自習目標を宣言して入室してください
              </div>
              <p className="text-xs text-amber-900 leading-relaxed">
                目標を宣言するとカメラが起動し、画面全体ぼかし＋自動ミュートの状態で3人自習室に入室します。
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
                  目標を宣言して映像自習室へ入る →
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
            <div className="space-y-6">
              {/* 3人未満のときに表示される「Xであと1人募集する」バナー */}
              {!isChatRoom && isNotFull && (
                <div className="bg-sky-50 border-2 border-sky-300 rounded-2xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-extrabold text-sky-800">
                      📢 現在 {visibleMembers.length} / 3名（あと {3 - visibleMembers.length} 名募集中）
                    </div>
                    <p className="text-xs text-slate-700 mt-0.5">
                      X（Twitter）に参加リンク付き募集ポストを出して、同じ科目の受験生を呼び込めます。
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleRecruitOnTwitter}
                    className="shrink-0 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-black text-white font-extrabold text-xs shadow-xs transition flex items-center gap-1.5"
                  >
                    <span>𝕏</span>
                    <span>あと{3 - visibleMembers.length}人をXで募集する</span>
                  </button>
                </div>
              )}

              {/* ステータス・操作バー */}
              <div className="bg-slate-50 border-2 border-slate-300 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2 text-xs font-extrabold">
                  <span className="px-3 py-1 rounded-full bg-slate-900 text-white">
                    🔒 画面全体ぼかし強制ON
                  </span>
                  {isChatRoom ? (
                    <button
                      type="button"
                      onClick={toggleChatMic}
                      className={`px-3 py-1 rounded-full border transition ${
                        micEnabled
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-rose-100 text-rose-700 border-rose-300'
                      }`}
                    >
                      {micEnabled ? '🎙️ マイクON（クリックでミュート）' : '🔇 マイクミュート中'}
                    </button>
                  ) : (
                    <span className="px-3 py-1 rounded-full bg-rose-100 text-rose-800 border border-rose-300">
                      🔇 自習中につきマイク完全ミュート強制
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  onClick={handleFinishSession}
                  className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs sm:text-sm shadow-sm transition"
                >
                  {isChatRoom
                    ? '雑談ルームを退室する'
                    : '✅ ③ 振り返りを入力して記録完了する'}
                </button>
              </div>

              {cameraError && (
                <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-xs font-bold text-amber-900">
                  ※ {cameraError}
                </div>
              )}

              {/* 3人座席ビデオグリッド */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {slots.map((member, idx) => {
                  if (!member) {
                    return (
                      <div
                        key={`empty-${idx}`}
                        className="border-2 border-dashed border-slate-300 bg-slate-50 rounded-2xl p-4 flex flex-col justify-between min-h-[270px]"
                      >
                        <div className="h-44 rounded-xl bg-slate-200/70 flex flex-col items-center justify-center text-slate-500">
                          <span className="text-2xl mb-1">🪑</span>
                          <span className="text-xs font-extrabold">空席（あと1名募集中）</span>
                        </div>
                        {!isChatRoom ? (
                          <button
                            type="button"
                            onClick={handleRecruitOnTwitter}
                            className="w-full py-2 rounded-xl bg-slate-900 hover:bg-black text-white font-extrabold text-xs transition"
                          >
                            𝕏 この空き枠の募集リンクを投稿
                          </button>
                        ) : (
                          <div className="text-center text-xs text-slate-400 font-bold py-2">
                            他の受験生の参加待ち
                          </div>
                        )}
                      </div>
                    );
                  }

                  const isMe = member.userId === currentUser.userId;
                  const remoteStream = remoteStreams[member.userId];

                  return (
                    <div
                      key={member.userId}
                      className={`border-2 rounded-2xl p-4 bg-white shadow-sm flex flex-col justify-between space-y-3 ${
                        isMe ? 'border-blue-500' : 'border-slate-300'
                      }`}
                    >
                      <div className="relative h-44 bg-slate-900 rounded-xl overflow-hidden flex items-center justify-center">
                        {isMe ? (
                          <>
                            <video
                              ref={localVideoRef}
                              autoPlay
                              playsInline
                              muted
                              className={`w-full h-full object-cover blur-md scale-110 ${
                                cameraReady ? 'block' : 'hidden'
                              }`}
                            />
                            {!cameraReady && (
                              <div className="text-center text-slate-300 px-3">
                                <div className="text-3xl mb-1">📚</div>
                                <div className="text-xs font-bold">カメラ起動中（自習中）</div>
                              </div>
                            )}
                          </>
                        ) : remoteStream ? (
                          <video
                            autoPlay
                            playsInline
                            muted={!isChatRoom}
                            ref={(el) => {
                              if (el && el.srcObject !== remoteStream) {
                                el.srcObject = remoteStream;
                                el.play().catch(() => {});
                              }
                            }}
                            className="w-full h-full object-cover blur-md scale-110"
                          />
                        ) : (
                          <div className="text-center text-slate-300 px-3">
                            <div className="text-3xl mb-1">✍️</div>
                            <div className="text-xs font-bold">接続中・集中学習中</div>
                          </div>
                        )}

                        <span className="absolute top-2 left-2 text-[10px] font-extrabold bg-black/70 text-white px-2 py-0.5 rounded">
                          🔒 全体ぼかしON
                        </span>
                        <span className="absolute top-2 right-2 text-[10px] font-extrabold bg-black/70 text-white px-2 py-0.5 rounded">
                          {isChatRoom ? '🎙️ 会話可' : '🔇 ミュート'}
                        </span>
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-extrabold text-sm text-slate-900 truncate">
                            {member.displayName}
                          </span>
                          {isMe && (
                            <span className="text-[10px] font-extrabold px-2 py-0.5 rounded bg-blue-600 text-white shrink-0">
                              あなた
                            </span>
                          )}
                        </div>
                        <div className="text-xs font-bold text-slate-500">
                          科目: {member.studySubject}
                        </div>
                        {!isChatRoom && (
                          <div className="text-xs bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-slate-800">
                            <span className="text-[10px] font-extrabold text-blue-600 block">
                              目標宣言：
                            </span>
                            {isMe ? goalText : member.goalText || '集中学習中'}
                          </div>
                        )}
                      </div>

                      {!isMe && (
                        <div className="pt-1 border-t border-slate-200 flex items-center justify-end gap-3 text-[11px] font-bold">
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
          )}
        </div>
      </div>

      {/* ステップ3：振り返りモーダル */}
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
                振り返りを記録すると、今回の学習時間が自動的に累計へ加算され、結果のXシェア画面が表示されます。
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
                  記録して完了画面へ進む
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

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

const ICE_SERVERS: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

function pad2(n: number) {
  return String(n).padStart(2, '0');
}

function formatCountdown(ms: number) {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${pad2(m)}:${pad2(s)}`;
}

function VideoTile({
  stream,
  isLocal,
  displayName,
  cameraStatus,
}: {
  stream: MediaStream | null;
  isLocal: boolean;
  displayName: string;
  cameraStatus?: string;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (stream) {
      el.srcObject = stream;
      el.play().catch(() => {});
    } else {
      el.srcObject = null;
    }
  }, [stream]);

  return (
    <div className="relative w-full aspect-video bg-slate-950 rounded-lg overflow-hidden border border-slate-700/80 flex items-center justify-center">
      {stream ? (
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted={isLocal}
          className={`w-full h-full object-cover blur-[2px] scale-105 ${isLocal ? 'scale-x-[-1]' : ''}`}
        />
      ) : (
        <div className="flex flex-col items-center justify-center text-center px-3 text-slate-400 space-y-1">
          <span className="text-2xl">🧑‍💻</span>
          <span className="text-[11px] font-bold text-slate-300">{displayName}</span>
          <span className="text-[10px] text-slate-500">
            {cameraStatus || 'カメラ映像を待機中...'}
          </span>
        </div>
      )}
      <div className="absolute bottom-1.5 left-1.5 px-2 py-0.5 rounded bg-slate-950/80 text-[10px] text-emerald-300 font-bold">
        🔒 画面全体ぼかし適用中
      </div>
    </div>
  );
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

  // スケジュール時刻の復元（万一未指定でも現在時刻から算出）
  const fallbackStart = (() => {
    const d = new Date();
    const h = d.getMinutes() < 5 ? d.getHours() : d.getHours() + 1;
    return new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, 0, 0, 0).getTime();
  })();
  const sessionStartMs = room.sessionStartMs || fallbackStart;
  const sessionEndMs =
    room.sessionEndMs || sessionStartMs + (isChatRoom ? 10 : 50) * 60 * 1000;

  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [activeRoomId, setActiveRoomId] = useState<string>(room.id);
  const [phase, setPhase] = useState<Phase>(isChatRoom ? 'STUDYING_MUTED' : 'DECLARE');
  const [goalDeclared, setGoalDeclared] = useState<boolean>(isChatRoom);
  const [declaredAtMs, setDeclaredAtMs] = useState<number | null>(isChatRoom ? Date.now() : null);

  const [myGoal, setMyGoal] = useState('');
  const [reflection, setReflection] = useState('');
  const [achieved, setAchieved] = useState<boolean>(true);
  const [participants, setParticipants] = useState<ParticipantItem[]>([]);
  const [myParticipantId, setMyParticipantId] = useState<string | null>(null);

  // WebRTC & 画面全体ぼかし映像状態
  const [cameraEnabled, setCameraEnabled] = useState<boolean>(true);
  const [chatMicEnabled, setChatMicEnabled] = useState<boolean>(isChatRoom);
  const [localBlurredStream, setLocalBlurredStream] = useState<MediaStream | null>(null);
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});
  const [cameraStatusText, setCameraStatusText] = useState<string>('全体ぼかしカメラを起動中...');

  const isLeavingRef = useRef(false);
  const localStreamRef = useRef<MediaStream | null>(null);
  const rawCameraStreamRef = useRef<MediaStream | null>(null);
  const peerConnectionsRef = useRef<Record<string, RTCPeerConnection>>({});
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);

  const isBeforeStart = !isChatRoom && nowMs < sessionStartMs;
  const isSessionFinishedTime = !isChatRoom && nowMs >= sessionEndMs;
  const isMediaActive = isChatRoom || (goalDeclared && !isBeforeStart && phase === 'STUDYING_MUTED');

  // 1秒ごとの同期時計 ＆ 一斉スタート・一斉終了の自動切り替え
  useEffect(() => {
    const timer = setInterval(() => {
      const current = Date.now();
      setNowMs(current);

      if (!isChatRoom && goalDeclared) {
        if (current >= sessionEndMs) {
          setPhase((prev) => (prev !== 'REFLECT' ? 'REFLECT' : prev));
        } else if (current >= sessionStartMs) {
          setPhase((prev) => (prev === 'DECLARE' ? 'STUDYING_MUTED' : prev));
        }
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [isChatRoom, goalDeclared, sessionStartMs, sessionEndMs]);

  // 参加者同期（3+1→2+2の自動再編成が行われた場合も新しいroom_idへ自動追従）
  const syncParticipants = async () => {
    try {
      let targetRoomId = activeRoomId;

      if (!isChatRoom) {
        const { data: myRows } = await supabase
          .from('room_participants')
          .select('id, room_id, goal_declaration')
          .eq('user_id', currentUser.userId)
          .eq('is_active', true)
          .order('created_at', { ascending: false })
          .limit(1);

        if (myRows && myRows.length > 0) {
          targetRoomId = myRows[0].room_id;
          setMyParticipantId(myRows[0].id);
          if (targetRoomId !== activeRoomId) {
            setActiveRoomId(targetRoomId);
          }
          if (myRows[0].goal_declaration && !goalDeclared) {
            setMyGoal(myRows[0].goal_declaration);
            setGoalDeclared(true);
            setDeclaredAtMs(Date.now());
          }
        }
      }

      const { data: list } = await supabase
        .from('room_participants')
        .select('*')
        .eq('room_id', targetRoomId)
        .eq('is_active', true);

      let currentList = list || [];
      const alreadyIn = currentList.find((p: any) => p.user_id === currentUser.userId);

      if (!alreadyIn) {
        const { data: created } = await supabase
          .from('room_participants')
          .insert({
            room_id: targetRoomId,
            user_id: currentUser.userId,
            display_name: currentUser.displayName,
            study_subject: currentUser.studySubject,
            target_pass_year: currentUser.targetPassYear,
            fiscal_year_minutes: currentUser.fiscalYearMinutes,
            streak_days: currentUser.streakDays,
            title_badge: currentUser.titleBadge,
            goal_declaration: myGoal.trim(),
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
          goalDeclaration: myGoal,
          isMuted: !isChatRoom,
        },
      ]);
    }
  };

  useEffect(() => {
    syncParticipants();
    const poll = setInterval(syncParticipants, 5000);
    return () => clearInterval(poll);
  }, [activeRoomId]);

  // 1. 画面全体ぼかしカメラ ＋ 強制ミュート（自習室は音声完全OFF）の起動処理
  useEffect(() => {
    if (!isMediaActive) return;

    let cancelled = false;
    let drawTimer: ReturnType<typeof setInterval> | null = null;
    let rawStream: MediaStream | null = null;
    let outputStream: MediaStream | null = null;

    const cleanupMedia = () => {
      cancelled = true;
      if (drawTimer) clearInterval(drawTimer);
      if (rawStream) {
        rawStream.getTracks().forEach((t) => t.stop());
      }
      if (outputStream) {
        outputStream.getTracks().forEach((t) => t.stop());
      }
      rawCameraStreamRef.current = null;
      localStreamRef.current = null;
      setLocalBlurredStream(null);
    };

    if (!cameraEnabled) {
      cleanupMedia();
      setCameraStatusText('カメラOFF中（プライバシー保護）');
      Object.values(peerConnectionsRef.current).forEach((pc) => {
        pc.getSenders().forEach((sender) => {
          if (sender.track && sender.track.kind === 'video') {
            sender.replaceTrack(null).catch(() => {});
          }
        });
      });
      return;
    }

    (async () => {
      try {
        setCameraStatusText('全体ぼかしカメラを起動中...');

        rawStream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 480 }, height: { ideal: 270 }, facingMode: 'user' },
          audio: isChatRoom,
        });

        if (cancelled) {
          rawStream.getTracks().forEach((t) => t.stop());
          return;
        }
        rawCameraStreamRef.current = rawStream;

        if (isChatRoom) {
          rawStream.getAudioTracks().forEach((t) => {
            t.enabled = chatMicEnabled;
          });
        }

        const hiddenVideo = document.createElement('video');
        hiddenVideo.srcObject = rawStream;
        hiddenVideo.muted = true;
        hiddenVideo.playsInline = true;
        await hiddenVideo.play();

        const width = hiddenVideo.videoWidth || 480;
        const height = hiddenVideo.videoHeight || 270;

        const tinyCanvas = document.createElement('canvas');
        tinyCanvas.width = 24;
        tinyCanvas.height = 14;
        const tinyCtx = tinyCanvas.getContext('2d');

        const outCanvas = document.createElement('canvas');
        outCanvas.width = width;
        outCanvas.height = height;
        const outCtx = outCanvas.getContext('2d');

        const drawFullBlurredFrame = () => {
          if (cancelled || !tinyCtx || !outCtx) return;
          if (hiddenVideo.readyState < 2) return;

          tinyCtx.imageSmoothingEnabled = true;
          tinyCtx.drawImage(hiddenVideo, 0, 0, tinyCanvas.width, tinyCanvas.height);

          outCtx.save();
          outCtx.imageSmoothingEnabled = true;
          if ('filter' in outCtx) {
            outCtx.filter = 'blur(8px)';
          }
          outCtx.drawImage(tinyCanvas, -16, -16, width + 32, height + 32);
          outCtx.restore();
        };

        drawFullBlurredFrame();
        drawTimer = setInterval(drawFullBlurredFrame, 66);

        const canvasStream = outCanvas.captureStream(15);
        if (isChatRoom) {
          rawStream.getAudioTracks().forEach((track) => canvasStream.addTrack(track));
        }

        outputStream = canvasStream;
        localStreamRef.current = canvasStream;
        setLocalBlurredStream(canvasStream);
        setCameraStatusText('');

        const videoTrack = canvasStream.getVideoTracks()[0];
        const audioTrack = canvasStream.getAudioTracks()[0];
        Object.values(peerConnectionsRef.current).forEach((pc) => {
          const senders = pc.getSenders();
          const vSender = senders.find((s) => s.track?.kind === 'video');
          if (vSender && videoTrack) {
            vSender.replaceTrack(videoTrack).catch(() => {});
          } else if (videoTrack) {
            pc.addTrack(videoTrack, canvasStream);
          }

          if (isChatRoom && audioTrack) {
            const aSender = senders.find((s) => s.track?.kind === 'audio');
            if (aSender) {
              aSender.replaceTrack(audioTrack).catch(() => {});
            } else {
              pc.addTrack(audioTrack, canvasStream);
            }
          }
        });
      } catch {
        if (rawStream) {
          rawStream.getTracks().forEach((t) => t.stop());
        }
        setLocalBlurredStream(null);
        setCameraStatusText('カメラ未許可のため映像を自動保護中');
      }
    })();

    return cleanupMedia;
  }, [isMediaActive, cameraEnabled, isChatRoom]);

  // 雑談部屋のマイクON/OFF切替
  useEffect(() => {
    if (!isChatRoom) return;
    if (rawCameraStreamRef.current) {
      rawCameraStreamRef.current.getAudioTracks().forEach((t) => {
        t.enabled = chatMicEnabled;
      });
    }
    if (localStreamRef.current) {
      localStreamRef.current.getAudioTracks().forEach((t) => {
        t.enabled = chatMicEnabled;
      });
    }
  }, [chatMicEnabled, isChatRoom]);

  // 2. Supabase Realtime を使った最大3人WebRTCメッシュ接続
  useEffect(() => {
    if (!isMediaActive) return;

    const channel = supabase.channel(`room-webrtc-${activeRoomId}`, {
      config: { broadcast: { self: false } },
    });
    channelRef.current = channel;

    const createPeer = (targetUserId: string) => {
      const existing = peerConnectionsRef.current[targetUserId];
      if (existing) return existing;

      const pc = new RTCPeerConnection(ICE_SERVERS);
      peerConnectionsRef.current[targetUserId] = pc;

      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((track) => {
          if (localStreamRef.current) {
            pc.addTrack(track, localStreamRef.current);
          }
        });
      }

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          channel.send({
            type: 'broadcast',
            event: 'webrtc-signal',
            payload: {
              from: currentUser.userId,
              to: targetUserId,
              signalType: 'ice',
              candidate: event.candidate,
            },
          });
        }
      };

      pc.ontrack = (event) => {
        const [stream] = event.streams;
        if (stream) {
          setRemoteStreams((prev) => ({ ...prev, [targetUserId]: stream }));
        }
      };

      pc.onconnectionstatechange = () => {
        if (['disconnected', 'failed', 'closed'].includes(pc.connectionState)) {
          setRemoteStreams((prev) => {
            const next = { ...prev };
            delete next[targetUserId];
            return next;
          });
        }
      };

      return pc;
    };

    const initiateOfferTo = async (targetUserId: string) => {
      const pc = createPeer(targetUserId);
      const offer = await pc.createOffer({
        offerToReceiveVideo: true,
        offerToReceiveAudio: isChatRoom,
      });
      await pc.setLocalDescription(offer);
      channel.send({
        type: 'broadcast',
        event: 'webrtc-signal',
        payload: {
          from: currentUser.userId,
          to: targetUserId,
          signalType: 'offer',
          sdp: offer,
        },
      });
    };

    channel
      .on('broadcast', { event: 'peer-hello' }, async ({ payload }: any) => {
        const otherId = payload?.userId as string | undefined;
        if (!otherId || otherId === currentUser.userId) return;

        if (currentUser.userId < otherId) {
          await initiateOfferTo(otherId);
        } else {
          channel.send({
            type: 'broadcast',
            event: 'peer-ack',
            payload: { from: currentUser.userId, to: otherId },
          });
        }
      })
      .on('broadcast', { event: 'peer-ack' }, async ({ payload }: any) => {
        if (payload?.to !== currentUser.userId) return;
        const otherId = payload?.from as string | undefined;
        if (otherId && currentUser.userId < otherId) {
          await initiateOfferTo(otherId);
        }
      })
      .on('broadcast', { event: 'webrtc-signal' }, async ({ payload }: any) => {
        if (payload?.to !== currentUser.userId) return;
        const fromId = payload?.from as string | undefined;
        if (!fromId) return;

        const pc = createPeer(fromId);
        try {
          if (payload.signalType === 'offer' && payload.sdp) {
            await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            channel.send({
              type: 'broadcast',
              event: 'webrtc-signal',
              payload: {
                from: currentUser.userId,
                to: fromId,
                signalType: 'answer',
                sdp: answer,
              },
            });
          } else if (payload.signalType === 'answer' && payload.sdp) {
            await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
          } else if (payload.signalType === 'ice' && payload.candidate) {
            await pc.addIceCandidate(new RTCIceCandidate(payload.candidate));
          }
        } catch {}
      })
      .on('broadcast', { event: 'peer-leave' }, ({ payload }: any) => {
        const leftId = payload?.userId as string | undefined;
        if (!leftId) return;
        const pc = peerConnectionsRef.current[leftId];
        if (pc) {
          pc.close();
          delete peerConnectionsRef.current[leftId];
        }
        setRemoteStreams((prev) => {
          const next = { ...prev };
          delete next[leftId];
          return next;
        });
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          channel.send({
            type: 'broadcast',
            event: 'peer-hello',
            payload: { userId: currentUser.userId },
          });
        }
      });

    const helloInterval = setInterval(() => {
      channel.send({
        type: 'broadcast',
        event: 'peer-hello',
        payload: { userId: currentUser.userId },
      });
    }, 8000);

    return () => {
      clearInterval(helloInterval);
      channel.send({
        type: 'broadcast',
        event: 'peer-leave',
        payload: { userId: currentUser.userId },
      });
      Object.values(peerConnectionsRef.current).forEach((pc) => pc.close());
      peerConnectionsRef.current = {};
      setRemoteStreams({});
      supabase.removeChannel(channel);
      channelRef.current = null;
    };
  }, [isMediaActive, activeRoomId, currentUser.userId, isChatRoom]);

  // 目標宣言の確定（開始前なら保存して開始時刻まで待機、開始済みなら即自習スタート）
  const handleConfirmGoal = async () => {
    if (!myGoal.trim()) {
      alert('この50分間でやることを目標宣言してください。');
      return;
    }

    const trimmed = myGoal.trim();
    const nowTime = Date.now();
    setGoalDeclared(true);
    setDeclaredAtMs(nowTime);

    if (nowTime >= sessionStartMs) {
      setPhase(nowTime >= sessionEndMs ? 'REFLECT' : 'STUDYING_MUTED');
    }

    try {
      if (myParticipantId) {
        await supabase
          .from('room_participants')
          .update({ goal_declaration: trimmed })
          .eq('id', myParticipantId);
      }
      await syncParticipants();
    } catch {}
  };

  // 終了時刻（:50）前の途中退室（学習時間は記録しないペナルティ）
  const handleEarlyLeaveWithoutRecord = async () => {
    if (isLeavingRef.current) return;

    const endLabel = `${pad2(new Date(sessionEndMs).getHours())}:${pad2(
      new Date(sessionEndMs).getMinutes()
    )}`;
    if (
      !window.confirm(
        `終了時刻（${endLabel}）より前に途中退室すると、今回の学習時間は一切記録されません。\n本当に途中退室しますか？`
      )
    ) {
      return;
    }

    isLeavingRef.current = true;
    try {
      if (myParticipantId) {
        await supabase
          .from('room_participants')
          .update({ is_active: false })
          .eq('id', myParticipantId);
      } else {
        await supabase
          .from('room_participants')
          .update({ is_active: false })
          .eq('room_id', activeRoomId)
          .eq('user_id', currentUser.userId);
      }

      const nextCount = Math.max(0, participants.length - 1);
      await supabase
        .from('study_rooms')
        .update({
          current_count: nextCount,
          status: nextCount === 0 ? 'FINISHED' : 'WAITING',
        })
        .eq('id', activeRoomId);
    } catch {}

    alert('途中退室したため、今回の学習時間は記録されませんでした。');
    onCancelEntry();
  };

  // 50分完了後の振り返り完了＆学習時間記録（雑談部屋は記録なしで退室）
  const handleCompleteSession = async () => {
    if (isLeavingRef.current) return;
    isLeavingRef.current = true;

    const effectiveStart = Math.max(sessionStartMs, declaredAtMs || sessionStartMs);
    const studiedMinutes = Math.min(
      50,
      Math.max(1, Math.round((sessionEndMs - effectiveStart) / 60000))
    );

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
        .eq('id', activeRoomId);
    } catch {}

    onCompleteAndRecord(studiedMinutes);
  };

  const visibleParticipants = participants.filter((p) => !blockedUserIds.includes(p.userId));
  const slots = [0, 1, 2].map((idx) => visibleParticipants[idx] || null);

  const startDateObj = new Date(sessionStartMs);
  const endDateObj = new Date(sessionEndMs);
  const timeRangeLabel = `${pad2(startDateObj.getHours())}:${pad2(
    startDateObj.getMinutes()
  )}〜${pad2(endDateObj.getHours())}:${pad2(endDateObj.getMinutes())}`;

  const steps: Array<{ key: Phase; label: string }> = [
    { key: 'DECLARE', label: '① 目標宣言（開始前待機）' },
    { key: 'STUDYING_MUTED', label: '② 集中自習中（50分一斉タイマー）' },
    { key: 'REFLECT', label: '③ 退室時の振り返り（記録完了）' },
  ];

  return (
    <div className="max-w-5xl mx-auto p-6 bg-slate-900 text-white rounded-2xl border border-slate-700 space-y-6">
      {/* 進行ステップバー（現在地のみハイライト） */}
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
            title={isChatRoom ? '休憩タイム雑談部屋' : '定時一斉スタート自習室'}
            description={
              isChatRoom
                ? '毎時50分〜00分の10分間休憩タイム限定で開放される雑談ルームです。画面全体には自動でぼかしがかかります。'
                : '①開始時刻までに「この50分間でやること」を宣言します。\n②00分ちょうどに全員一斉スタートし、50分ちょうどに自動で振り返り画面へ切り替わります。\n③50分の終了前に途中退室すると学習時間は記録されません。'
            }
          />
        </div>
        <div>
          <span
            className={`text-xs font-bold px-3 py-1 rounded-full ${
              isChatRoom ? 'bg-emerald-600' : 'bg-blue-600'
            }`}
          >
            {isChatRoom
              ? `☕ 10分間休憩・雑談部屋（${timeRangeLabel}）`
              : `⏰ 定時一斉自習回（${timeRangeLabel}）`}
          </span>
          <h2 className="text-xl font-bold mt-2">
            {isChatRoom && '☕ 休憩雑談タイム（画面全体ぼかし自動適用・会話OK）'}
            {!isChatRoom && phase === 'DECLARE' && '① 目標宣言 ＆ 一斉スタート待機'}
            {!isChatRoom && phase === 'STUDYING_MUTED' && '② 集中自習中（画面全体ぼかし強制・完全ミュート）'}
            {!isChatRoom && phase === 'REFLECT' && '③ 退室時の振り返り（完了で学習時間を記録）'}
          </h2>
        </div>

        {/* 一斉同期カウントダウン */}
        <div className="text-right">
          {isChatRoom ? (
            <>
              <div className="text-xs text-slate-400">休憩タイム終了まで</div>
              <div className="text-2xl font-mono font-bold text-emerald-400">
                {formatCountdown(sessionEndMs - nowMs)}
              </div>
            </>
          ) : isBeforeStart ? (
            <>
              <div className="text-xs text-amber-300 font-bold">一斉スタートまであと</div>
              <div className="text-2xl font-mono font-extrabold text-amber-300">
                {formatCountdown(sessionStartMs - nowMs)}
              </div>
            </>
          ) : !isSessionFinishedTime ? (
            <>
              <div className="text-xs text-slate-400">
                {pad2(endDateObj.getHours())}:50 一斉終了まで残り
              </div>
              <div className="text-2xl font-mono font-bold text-emerald-400">
                {formatCountdown(sessionEndMs - nowMs)}
              </div>
            </>
          ) : (
            <>
              <div className="text-xs text-emerald-300 font-bold">50分自習完了！</div>
              <div className="text-lg font-extrabold text-emerald-400">振り返り入力受付中</div>
            </>
          )}
        </div>
      </div>

      {/* ① 目標宣言 ＆ 開始前待機パネル（自習室） */}
      {!isChatRoom && (!goalDeclared || isBeforeStart) && (
        <div className="relative bg-slate-800 p-5 rounded-xl border-2 border-blue-500/60 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-blue-300">
                {goalDeclared
                  ? '✅ 目標宣言済み！開始時刻（00分）になると自動で一斉スタートします'
                  : `✍️ ${timeRangeLabel} の50分間でやることを宣言してください`}
              </h3>
              <p className="text-xs text-slate-300 mt-1">
                終了時刻（{pad2(endDateObj.getHours())}:50）が決まっているため、50分で確実に終わる具体的な分量を設定しましょう。
              </p>
            </div>
            <HelpButton
              title="事前目標宣言と一斉スタート"
              description="開始時刻までに目標宣言を保存しておくと、00分になった瞬間に同じ部屋の全員で一斉にカメラとカウントダウンがスタートします。"
            />
          </div>

          <div className="flex flex-col md:flex-row gap-2">
            <input
              type="text"
              value={myGoal}
              onChange={(e) => setMyGoal(e.target.value)}
              placeholder="例：簿記論の個別問題集を4題解いて丸付けまで終わらせる！"
              className="flex-1 px-3.5 py-2.5 rounded-lg bg-slate-900 border border-slate-600 text-sm"
            />
            <button
              type="button"
              onClick={handleConfirmGoal}
              className="px-5 py-2.5 bg-blue-600 hover:bg-blue-500 font-bold rounded-lg text-sm whitespace-nowrap shadow"
            >
              {goalDeclared
                ? '宣言内容を更新する'
                : isBeforeStart
                ? '目標を保存して開始を待つ'
                : '宣言して自習を開始する'}
            </button>
          </div>
        </div>
      )}

      {/* 自動全体ぼかし＆強制ミュート ステータスバー */}
      {isMediaActive && (
        <div className="relative bg-blue-950/60 border border-blue-500/40 rounded-xl p-4 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 pr-12">
          <div className="absolute top-3 right-3">
            <HelpButton
              title="画面全体ぼかし・強制ミュート"
              description="プライバシー保護のため、顔・手元のノート・背景を含むカメラの画面全体に強いぼかし加工を施した映像のみを相手へ送信します。自習室ではマイクの音声取得を行わないため100%ミュートが維持されます。"
            />
          </div>
          <div className="text-xs space-y-1 text-slate-200">
            <div className="font-bold text-sm text-blue-300">
              🛡️ {isChatRoom ? '画面全体ぼかし自動適用中（雑談マイク有効）' : '画面全体ぼかし自動強制 ＋ マイク完全ミュート強制中'}
            </div>
            {isChatRoom ? (
              <p>・プライバシー保護のため画面全体に自動でぼかしがかかります。マイクは右のボタンでON/OFFできます。</p>
            ) : (
              <>
                <p>・顔や手元の文字が特定されないよう、<strong>カメラの画面全体に強いぼかしをかけた映像のみ</strong>が共有されます。</p>
                <p>・自習室では音声データを一切送信しないため、<strong>マイクは常に完全ミュート（解除不可）</strong>です。</p>
                <p className="text-amber-300 font-bold">
                  ※{pad2(endDateObj.getHours())}:50 の終了時刻前に途中退室すると学習時間は記録されません。
                </p>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setCameraEnabled((prev) => !prev)}
              className={`px-3.5 py-2 rounded-lg text-xs font-bold border transition ${
                cameraEnabled
                  ? 'bg-slate-800 border-blue-400/50 text-blue-200 hover:bg-slate-700'
                  : 'bg-rose-950/60 border-rose-500/50 text-rose-300 hover:bg-rose-900/60'
              }`}
            >
              {cameraEnabled ? '📷 カメラON（全体ぼかし中）' : '📷 カメラOFF中'}
            </button>

            {isChatRoom ? (
              <button
                type="button"
                onClick={() => setChatMicEnabled((prev) => !prev)}
                className={`px-3.5 py-2 rounded-lg text-xs font-bold border transition ${
                  chatMicEnabled
                    ? 'bg-emerald-600 border-emerald-400 text-white'
                    : 'bg-slate-800 border-slate-600 text-slate-300'
                }`}
              >
                {chatMicEnabled ? '🎙️ マイクON（会話可）' : '🔇 マイクミュート中'}
              </button>
            ) : (
              <span className="px-3.5 py-2 rounded-lg text-xs font-bold bg-slate-900 border border-slate-700 text-emerald-400">
                🔇 マイク強制ミュート固定
              </span>
            )}
          </div>
        </div>
      )}

      {/* 3人座席グリッド */}
      <div className="relative space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-slate-400">
            同じ回のメンバー（{visibleParticipants.length}/3名）
          </span>
          <HelpButton
            title="2〜3人座席カード"
            description="同科目優先で自動振り分けされたメンバーの全体ぼかしカメラ映像・受験科目・目標宣言が表示されます。"
          />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {slots.map((m, idx) =>
            m ? (
              <div
                key={m.id}
                className="bg-slate-800 rounded-xl p-4 border border-slate-700 flex flex-col justify-between space-y-3"
              >
                <div className="space-y-2.5 text-xs">
                  {isMediaActive ? (
                    <VideoTile
                      stream={
                        m.userId === currentUser.userId
                          ? localBlurredStream
                          : remoteStreams[m.userId] || null
                      }
                      isLocal={m.userId === currentUser.userId}
                      displayName={m.displayName}
                      cameraStatus={
                        m.userId === currentUser.userId
                          ? cameraStatusText
                          : '相手のカメラ映像を待機中...'
                      }
                    />
                  ) : (
                    <div className="w-full aspect-video bg-slate-950/90 rounded-lg border border-slate-700/80 flex flex-col items-center justify-center text-center px-3 space-y-1">
                      <span className="text-2xl">⏳</span>
                      <span className="text-xs font-bold text-blue-300">
                        {isBeforeStart ? '開始時刻（00分）にカメラ一斉起動' : '自習終了・振り返り中'}
                      </span>
                    </div>
                  )}

                  <div className="flex items-center justify-between">
                    <span className="font-bold text-sm text-white">
                      {m.displayName} {m.userId === currentUser.userId && '（あなた）'}
                    </span>
                    <span className="px-2 py-0.5 bg-amber-500/20 text-amber-300 rounded font-semibold">
                      🏅 {m.titleBadge}
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>🔒 画面全体ぼかし強制</span>
                    <span className="text-emerald-400 font-bold">
                      {isChatRoom ? '🎙️ 休憩雑談' : '🔇 完全ミュート'}
                    </span>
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
                        ? myGoal || m.goalDeclaration || '（入力待ち...）'
                        : m.goalDeclaration || '（開始前の目標入力中...）'}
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
                className="bg-slate-800/40 rounded-xl p-4 border border-dashed border-slate-700 flex flex-col items-center justify-center text-center text-slate-500 min-h-[260px]"
              >
                <span className="text-2xl mb-1">🪑</span>
                <div className="text-xs font-bold">空き席（他の受験生のエントリー待ち）</div>
                <div className="text-[11px] mt-1">開始時刻までに2〜3人グループへ自動調整されます</div>
              </div>
            )
          )}
        </div>
      </div>

      {/* 雑談部屋の退室バー */}
      {isChatRoom && (
        <div className="flex flex-wrap justify-between items-center gap-3 bg-slate-800 p-4 rounded-xl border border-emerald-500/30">
          <span className="text-sm text-slate-300">
            10分間の休憩雑談部屋です。次の自習回に備えて退室するときは右のボタンを押してください。
          </span>
          <button
            onClick={handleCompleteSession}
            className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 font-bold rounded-lg text-sm whitespace-nowrap"
          >
            雑談部屋を退室する
          </button>
        </div>
      )}

      {/* 自習室の途中退室バー（50分完了前は記録なしのみ） */}
      {!isChatRoom && phase !== 'REFLECT' && (
        <div className="flex flex-wrap justify-between items-center gap-3 bg-slate-800/80 p-4 rounded-xl border border-slate-700">
          <div className="space-y-0.5">
            <div className="text-xs font-bold text-slate-200">
              {pad2(endDateObj.getHours())}:50 になると自動で「③ 退室時の振り返り画面」へ切り替わります。
            </div>
            <div className="text-[11px] text-amber-300">
              ※集中力維持のため、終了時刻（{pad2(endDateObj.getHours())}:50）より前に途中退室すると学習時間は記録されません。
            </div>
          </div>
          <button
            type="button"
            onClick={handleEarlyLeaveWithoutRecord}
            className="px-4 py-2 bg-slate-700 hover:bg-rose-900/70 border border-slate-600 hover:border-rose-500/50 text-slate-300 hover:text-rose-200 font-bold rounded-lg text-xs whitespace-nowrap transition"
          >
            途中退室する（記録なし）
          </button>
        </div>
      )}

      {/* ③ 50分完了後の振り返り＆記録完了フェーズ */}
      {!isChatRoom && phase === 'REFLECT' && (
        <div className="bg-slate-800 p-5 rounded-xl border-2 border-amber-500/60 space-y-3">
          <div className="text-xs font-bold text-amber-300 bg-amber-500/10 border border-amber-500/30 px-3 py-2 rounded-lg">
            🎉 50分間の自習お疲れさまでした！以下の振り返りを完了すると学習時間が正式に記録されます。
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
              type="button"
              onClick={handleCompleteSession}
              className="px-5 py-2.5 bg-amber-600 hover:bg-amber-500 font-bold rounded-lg text-sm whitespace-nowrap shadow"
            >
              振り返りを完了して退室・記録する
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

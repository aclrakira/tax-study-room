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
          className={`w-full h-full object-cover ${isLocal ? 'scale-x-[-1]' : ''}`}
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
        🔒 背景ぼかし自動適用中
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

  const [phase, setPhase] = useState<Phase>(isChatRoom ? 'STUDYING_MUTED' : 'DECLARE');
  const [hasEntered, setHasEntered] = useState<boolean>(isChatRoom);
  const [myGoal, setMyGoal] = useState('');
  const [reflection, setReflection] = useState('');
  const [achieved, setAchieved] = useState<boolean>(true);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [participants, setParticipants] = useState<ParticipantItem[]>([]);
  const [myParticipantId, setMyParticipantId] = useState<string | null>(null);

  // WebRTC & 背景ぼかし映像状態
  const [cameraEnabled, setCameraEnabled] = useState<boolean>(true);
  const [chatMicEnabled, setChatMicEnabled] = useState<boolean>(isChatRoom);
  const [localBlurredStream, setLocalBlurredStream] = useState<MediaStream | null>(null);
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});
  const [cameraStatusText, setCameraStatusText] = useState<string>('ぼかしカメラを起動中...');

  const isLeavingRef = useRef(false);
  const localStreamRef = useRef<MediaStream | null>(null);
  const rawCameraStreamRef = useRef<MediaStream | null>(null);
  const peerConnectionsRef = useRef<Record<string, RTCPeerConnection>>({});
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);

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

  // 1. 強制背景ぼかしカメラ ＋ 強制ミュート（自習室は音声完全OFF）の起動処理
  useEffect(() => {
    if (!hasEntered) return;

    let cancelled = false;
    let rafId = 0;
    let segmenter: any = null;
    let rawStream: MediaStream | null = null;
    let outputStream: MediaStream | null = null;

    const cleanupMedia = () => {
      cancelled = true;
      if (rafId) cancelAnimationFrame(rafId);
      if (segmenter && typeof segmenter.close === 'function') {
        try {
          segmenter.close();
        } catch {}
      }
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
      // 既存のピア接続から映像トラックを停止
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
        setCameraStatusText('ぼかしAIを読み込み中...');

        // 自習室では audio: false を強制（マイク権限も音声送信も一切行わない）
        rawStream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 480 }, height: { ideal: 270 }, facingMode: 'user' },
          audio: isChatRoom,
        });

        if (cancelled) {
          rawStream.getTracks().forEach((t) => t.stop());
          return;
        }
        rawCameraStreamRef.current = rawStream;

        // 雑談部屋の初期マイク状態反映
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

        // 出力用キャンバス（ぼかし合成済み映像のみをWebRTCへ流す）
        const outCanvas = document.createElement('canvas');
        outCanvas.width = width;
        outCanvas.height = height;
        const outCtx = outCanvas.getContext('2d');

        // 切り抜き前景用キャンバス
        const fgCanvas = document.createElement('canvas');
        fgCanvas.width = width;
        fgCanvas.height = height;
        const fgCtx = fgCanvas.getContext('2d');

        // 全ブラウザ対応の強力背景ぼかし用縮小キャンバス
        const blurSmallCanvas = document.createElement('canvas');
        blurSmallCanvas.width = 28;
        blurSmallCanvas.height = 16;
        const blurSmallCtx = blurSmallCanvas.getContext('2d');

        // MediaPipe Tasks Vision をCDNから動的ロード（package.json変更不要）
        const dynamicImport = new Function('u', 'return import(u)') as (u: string) => Promise<any>;
        const visionPkg = await dynamicImport(
          'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/+esm'
        );
        const { FilesetResolver, ImageSegmenter } = visionPkg;

        const vision = await FilesetResolver.forVisionTasks(
          'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm'
        );

        segmenter = await ImageSegmenter.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath:
              'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite',
            delegate: 'GPU',
          },
          runningMode: 'VIDEO',
          outputCategoryMask: false,
          outputConfidenceMasks: true,
        });

        if (cancelled) {
          cleanupMedia();
          return;
        }

        const maskCanvas = document.createElement('canvas');
        const maskCtx = maskCanvas.getContext('2d');
        let reusableImageData: ImageData | null = null;
        let lastVideoTime = -1;

        const renderBlurredFrame = () => {
          if (cancelled) return;

          if (
            hiddenVideo.readyState >= 2 &&
            hiddenVideo.currentTime !== lastVideoTime &&
            outCtx &&
            fgCtx &&
            blurSmallCtx &&
            maskCtx
          ) {
            lastVideoTime = hiddenVideo.currentTime;
            const result = segmenter.segmentForVideo(hiddenVideo, performance.now());
            const masks = result?.confidenceMasks;

            if (masks && masks.length > 0) {
              const personMask = masks[masks.length - 1];
              const mW = personMask.width;
              const mH = personMask.height;
              const floatData: Float32Array = personMask.getAsFloat32Array();

              if (maskCanvas.width !== mW || maskCanvas.height !== mH) {
                maskCanvas.width = mW;
                maskCanvas.height = mH;
                reusableImageData = maskCtx.createImageData(mW, mH);
              }

              if (reusableImageData) {
                const pixels = reusableImageData.data;
                for (let i = 0; i < floatData.length; i++) {
                  const v = floatData[i];
                  const alpha =
                    v >= 0.55 ? 255 : v <= 0.2 ? 0 : Math.round(((v - 0.2) / 0.35) * 255);
                  const idx = i * 4;
                  pixels[idx] = 255;
                  pixels[idx + 1] = 255;
                  pixels[idx + 2] = 255;
                  pixels[idx + 3] = alpha;
                }
                maskCtx.putImageData(reusableImageData, 0, 0);
              }

              // 1. 背景を極小解像度に落としてから引き伸ばし＋ブラー（全ブラウザで確実に強いぼかしをかける）
              blurSmallCtx.drawImage(hiddenVideo, 0, 0, blurSmallCanvas.width, blurSmallCanvas.height);
              outCtx.save();
              outCtx.imageSmoothingEnabled = true;
              if ('filter' in outCtx) {
                outCtx.filter = 'blur(10px)';
              }
              outCtx.drawImage(blurSmallCanvas, -16, -16, width + 32, height + 32);
              outCtx.restore();

              // 2. 人物シルエットだけを切り抜いて手前に合成
              fgCtx.clearRect(0, 0, width, height);
              fgCtx.drawImage(maskCanvas, 0, 0, width, height);
              fgCtx.globalCompositeOperation = 'source-in';
              fgCtx.drawImage(hiddenVideo, 0, 0, width, height);
              fgCtx.globalCompositeOperation = 'source-over';

              outCtx.drawImage(fgCanvas, 0, 0, width, height);
            }

            if (masks) {
              masks.forEach((m: any) => {
                if (m && typeof m.close === 'function') m.close();
              });
            }
          }

          rafId = requestAnimationFrame(renderBlurredFrame);
        };

        renderBlurredFrame();

        // ぼかし済みキャンバス映像（＋雑談部屋のみ音声トラック）を配信ストリームに設定
        const canvasStream = outCanvas.captureStream(20);
        if (isChatRoom) {
          rawStream.getAudioTracks().forEach((track) => canvasStream.addTrack(track));
        }

        outputStream = canvasStream;
        localStreamRef.current = canvasStream;
        setLocalBlurredStream(canvasStream);
        setCameraStatusText('');

        // すでに接続中のWebRTCピアにもぼかし済みトラックをセット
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
        // カメラ拒否やぼかし非対応端末では、生背景の流出を防ぐため映像を送らずアバター表示にする
        if (rawStream) {
          rawStream.getTracks().forEach((t) => t.stop());
        }
        setLocalBlurredStream(null);
        setCameraStatusText('カメラ未許可またはぼかし非対応端末のため映像を自動保護中');
      }
    })();

    return cleanupMedia;
  }, [hasEntered, cameraEnabled, isChatRoom]);

  // 雑談部屋のマイクON/OFF切替（自習室では常にマイク無効）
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
    if (!hasEntered) return;

    const channel = supabase.channel(`room-webrtc-${room.id}`, {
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

        // ID順で片側だけOfferを送ることで衝突を防止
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
  }, [hasEntered, room.id, currentUser.userId, isChatRoom]);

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
    { key: 'STUDYING_MUTED', label: '② 集中自習中（自動ぼかし・完全ミュート）' },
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
            title={isChatRoom ? '雑談ルームの使い方' : '3人1組自習室の使い方'}
            description={
              isChatRoom
                ? '目標宣言や振り返りなしで気軽に会話・情報交換ができる雑談ルームです。背景は自動でぼかし加工されます。'
                : '①「今回やること」を目標宣言すると入室できます。\n②入室後はサイト内で自動背景ぼかし＋完全ミュート（音声送信なし）でカメラが繋がります。\n③「③ 退室時の振り返り」を完了した時点で初めて学習時間が記録されます。'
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
            {isChatRoom && '☕ 雑談部屋（背景ぼかし自動適用・会話OK）'}
            {!isChatRoom && phase === 'DECLARE' && '① 目標宣言（入力すると自習室へ入室できます）'}
            {!isChatRoom && phase === 'STUDYING_MUTED' && '② 集中自習中（背景ぼかし強制・完全ミュート）'}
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
                目標宣言を入力して「宣言して入室する」を押すと、背景ぼかしカメラが自動起動して3人部屋に入室できます。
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

      {/* 自動ぼかし＆強制ミュート ステータスバー */}
      {hasEntered && (
        <div className="relative bg-blue-950/60 border border-blue-500/40 rounded-xl p-4 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 pr-12">
          <div className="absolute top-3 right-3">
            <HelpButton
              title="自動背景ぼかし・強制ミュートの仕組み"
              description="外部アプリ（Zoom等）は不要です。カメラ映像はブラウザ内のAIで自動的に背景ぼかし加工された映像のみが相手へ送信されます。また自習室ではマイクの音声取得自体を行わないため、操作に関わらず100%ミュートが維持されます。"
            />
          </div>
          <div className="text-xs space-y-1 text-slate-200">
            <div className="font-bold text-sm text-blue-300">
              🛡️ {isChatRoom ? '背景ぼかし自動適用中（雑談マイク有効）' : '背景ぼかし自動強制 ＋ マイク完全ミュート強制中'}
            </div>
            {isChatRoom ? (
              <p>・プライバシー保護のため背景は自動でぼかされます。マイクは右のボタンでいつでもON/OFFできます。</p>
            ) : (
              <>
                <p>・カメラの生背景は送信されず、<strong>AIで背景をぼかした映像のみ</strong>が自動共有されます。</p>
                <p>・自習室では音声データを一切送信しないため、<strong>マイクは常に完全ミュート（解除不可）</strong>です。</p>
                <p className="text-amber-300 font-bold">
                  ※画面を閉じただけでは学習時間は記録されません。必ず「③ 退室時の振り返り」を完了した時点で記録されます。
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
              {cameraEnabled ? '📷 カメラON（自動ぼかし中）' : '📷 カメラOFF中'}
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

      {/* 3人座席グリッド（ライブぼかし映像付き） */}
      <div className="relative space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-slate-400">現在の入室メンバー（最大3名）</span>
          <HelpButton
            title="3人座席カード"
            description="入室中のメンバーのぼかしカメラ映像・受験科目・目標宣言が表示されます。迷惑行為があった場合はカード右下の「ブロック」「通報してブロック」から非表示にできます。"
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
                  {/* ライブ映像タイル（自分の席はローカルぼかし映像、相手はWebRTC受信映像） */}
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

                  <div className="flex items-center justify-between">
                    <span className="font-bold text-sm text-white">
                      {m.displayName} {m.userId === currentUser.userId && '（あなた）'}
                    </span>
                    <span className="px-2 py-0.5 bg-amber-500/20 text-amber-300 rounded font-semibold">
                      🏅 {m.titleBadge}
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>🔒 背景ぼかし強制</span>
                    <span className="text-emerald-400 font-bold">
                      {isChatRoom ? '🎙️ 雑談ルーム' : '🔇 完全ミュート中'}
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
                className="bg-slate-800/40 rounded-xl p-4 border border-dashed border-slate-700 flex flex-col items-center justify-center text-center text-slate-500 min-h-[260px]"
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
              ※画面を閉じただけでは学習時間は記録されません。「③ 退室時の振り返り」を完了した時点で記録されます。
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

'use client';

import React, { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabaseClient';
import HelpButton from './HelpButton';

interface ReplyItem {
  id: string;
  authorId: string;
  authorName: string;
  content: string;
  createdAt: string;
}

interface SnsPostItem {
  id: string;
  authorId: string;
  authorName: string;
  authorTitle: string;
  postType: 'X_SHORT' | 'BLOG';
  categoryTag: string;
  title?: string;
  content: string;
  subjectTag: string;
  imageUrl?: string | null;
  imagePath?: string | null;
  studyMinutesAttached?: number;
  likesCount: number;
  likedBy: string[];
  replies: ReplyItem[];
  reportCount: number;
  reportedBy: string[];
  createdAt: string;
  createdAtMs: number;
}

interface LeaderboardRow {
  userId: string;
  name: string;
  title: string;
  hours: number;
}

interface Props {
  userId: string;
  userName: string;
  userTitle: string;
  userSubject: string;
  currentTotalMinutes: number;
  blockedUserIds: string[];
  onAddManualMinutes: (subject: string, minutes: number) => void;
  onBlockUser: (targetUserId: string) => void;
}

const PASSER_BENCHMARK_HOURS: Record<string, number> = {
  簿記論: 450,
  財務諸表論: 450,
  簿財同時学習: 850,
  法人税法: 600,
  所得税法: 600,
  相続税法: 550,
  消費税法: 350,
  固定資産税: 250,
  国税徴収法: 250,
  住民税: 250,
  事業税: 250,
  酒税法: 200,
};

const BLOG_CATEGORIES = ['理論', '計算', '勉強法', '模試結果報告'] as const;
type BlogCategory = (typeof BLOG_CATEGORIES)[number];

const IMAGE_ALLOWED_CATEGORIES: BlogCategory[] = ['模試結果報告', '勉強法'];
const AUTO_DELETE_DAYS = 180; // 180日（約6ヶ月）経過で自動削除

// スマホ写真などを約100KB前後に自動圧縮してストレージ容量を節約する関数
async function compressImageFile(file: File): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const maxDim = 1000;
      let width = img.width;
      let height = img.height;

      if (width > maxDim || height > maxDim) {
        if (width >= height) {
          height = Math.round((height * maxDim) / width);
          width = maxDim;
        } else {
          width = Math.round((width * maxDim) / height);
          height = maxDim;
        }
      }

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('画像処理に失敗しました'));
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      canvas.toBlob(
        (blob) => {
          if (blob) resolve(blob);
          else reject(new Error('画像の圧縮に失敗しました'));
        },
        'image/jpeg',
        0.75
      );
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('画像の読み込みに失敗しました'));
    };

    img.src = objectUrl;
  });
}

export default function DashboardAndSns({
  userId,
  userName,
  userTitle,
  userSubject,
  currentTotalMinutes,
  blockedUserIds,
  onAddManualMinutes,
  onBlockUser,
}: Props) {
  const [manualMinutes, setManualMinutes] = useState(60);
  const [leaderboardSubject, setLeaderboardSubject] = useState(userSubject);
  const [leaderboardPeriod, setLeaderboardPeriod] = useState<'WEEKLY' | 'FISCAL_YEAR'>('WEEKLY');
  const [leaderboard, setLeaderboard] = useState<LeaderboardRow[]>([]);
  const [loadingLeaderboard, setLoadingLeaderboard] = useState(false);

  // 投稿フォーム状態
  const [postMode, setPostMode] = useState<'X_SHORT' | 'BLOG'>('X_SHORT');
  const [postCategory, setPostCategory] = useState<BlogCategory>('勉強法');
  const [postSubjectTag, setPostSubjectTag] = useState<string>(userSubject);
  const [blogTitle, setBlogTitle] = useState('');
  const [postContent, setPostContent] = useState('');
  const [selectedImageFile, setSelectedImageFile] = useState<File | null>(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);
  const [submittingPost, setSubmittingPost] = useState(false);

  // 検索・絞り込み状態
  const [searchKeyword, setSearchKeyword] = useState('');
  const [snsFilter, setSnsFilter] = useState<'ALL' | 'X_SHORT' | 'BLOG'>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [subjectFilter, setSubjectFilter] = useState<string>('ALL');

  const [posts, setPosts] = useState<SnsPostItem[]>([]);
  const [processingPostId, setProcessingPostId] = useState<string | null>(null);

  // 返信入力状態
  const [openReplyPostIds, setOpenReplyPostIds] = useState<Record<string, boolean>>({});
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});

  const canAttachImage =
    postMode === 'BLOG' && IMAGE_ALLOWED_CATEGORIES.includes(postCategory);

  // カテゴリやモード変更時に画像添付対象外なら選択画像をクリア
  useEffect(() => {
    if (!canAttachImage && selectedImageFile) {
      setSelectedImageFile(null);
      if (imagePreviewUrl) {
        URL.revokeObjectURL(imagePreviewUrl);
        setImagePreviewUrl(null);
      }
    }
  }, [canAttachImage]);

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    if (imagePreviewUrl) {
      URL.revokeObjectURL(imagePreviewUrl);
      setImagePreviewUrl(null);
    }
    if (!file) {
      setSelectedImageFile(null);
      return;
    }
    if (!file.type.startsWith('image/')) {
      alert('画像ファイル（JPG / PNG / WebPなど）を選択してください。');
      return;
    }
    setSelectedImageFile(file);
    setImagePreviewUrl(URL.createObjectURL(file));
  };

  // 投稿一覧の読み込み ＆ 180日経過した古い投稿・画像の自動削除
  const loadPostsAndAutoCleanup = async () => {
    try {
      const { data: postList } = await supabase
        .from('sns_posts')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(100);

      const nowMs = Date.now();
      const expireLimitMs = AUTO_DELETE_DAYS * 24 * 60 * 60 * 1000;

      const validRows: any[] = [];
      const expiredRows: any[] = [];

      (postList || []).forEach((p: any) => {
        const createdMs = p.created_at ? new Date(p.created_at).getTime() : nowMs;
        if (nowMs - createdMs > expireLimitMs) {
          expiredRows.push(p);
        } else if ((p.report_count || 0) < 5) {
          validRows.push(p);
        }
      });

      // 期限切れの投稿と添付画像をバックグラウンドで自動削除
      if (expiredRows.length > 0) {
        const expiredPaths = expiredRows
          .map((r) => r.image_path)
          .filter((path): path is string => Boolean(path));

        if (expiredPaths.length > 0) {
          supabase.storage.from('blog-images').remove(expiredPaths).catch(() => {});
        }

        const expiredIds = expiredRows.map((r) => r.id);
        supabase.from('sns_posts').delete().in('id', expiredIds).catch(() => {});
      }

      const mappedPosts: SnsPostItem[] = validRows.map((p: any) => ({
        id: p.id,
        authorId: p.author_id,
        authorName: p.author_name || '受験生',
        authorTitle: p.author_title || '駆け出し受験生',
        postType: (p.post_type || 'X_SHORT') as 'X_SHORT' | 'BLOG',
        categoryTag: p.category_tag || '理論',
        title: p.title,
        content: p.content,
        subjectTag: p.subject_tag || '簿記論',
        imageUrl: p.image_url || null,
        imagePath: p.image_path || null,
        studyMinutesAttached: p.study_minutes_attached,
        likesCount: p.likes_count || 0,
        likedBy: Array.isArray(p.liked_by) ? p.liked_by : [],
        replies: Array.isArray(p.replies) ? p.replies : [],
        reportCount: p.report_count || 0,
        reportedBy: Array.isArray(p.reported_by) ? p.reported_by : [],
        createdAt: p.created_at ? new Date(p.created_at).toLocaleString('ja-JP') : '最近',
        createdAtMs: p.created_at ? new Date(p.created_at).getTime() : nowMs,
      }));
      setPosts(mappedPosts);
    } catch {}
  };

  const loadLeaderboard = async () => {
    setLoadingLeaderboard(true);
    try {
      if (leaderboardPeriod === 'FISCAL_YEAR') {
        const { data: users } = await supabase
          .from('user_profiles')
          .select('user_id, display_name, title_badge, fiscal_year_minutes')
          .eq('study_subject', leaderboardSubject)
          .order('fiscal_year_minutes', { ascending: false })
          .limit(20);

        const ranked: LeaderboardRow[] = (users || [])
          .filter((u: any) => !blockedUserIds.includes(u.user_id))
          .map((u: any) => ({
            userId: u.user_id,
            name: u.user_id === userId ? `${u.display_name}（あなた）` : u.display_name,
            title: u.title_badge || '駆け出し受験生',
            hours: Math.round(((u.fiscal_year_minutes || 0) / 60) * 10) / 10,
          }))
          .slice(0, 10);

        setLeaderboard(ranked);
      } else {
        const startDate = new Date();
        startDate.setDate(startDate.getDate() - 6);
        const sinceDateStr = startDate.toISOString().slice(0, 10);

        const { data: logs } = await supabase
          .from('study_logs')
          .select('user_id, minutes, recorded_date')
          .eq('subject', leaderboardSubject)
          .gte('recorded_date', sinceDateStr);

        const minutesByUser: Record<string, number> = {};
        (logs || []).forEach((row: any) => {
          if (!row.user_id || blockedUserIds.includes(row.user_id)) return;
          minutesByUser[row.user_id] = (minutesByUser[row.user_id] || 0) + (Number(row.minutes) || 0);
        });

        const activeUserIds = Object.keys(minutesByUser).filter((id) => minutesByUser[id] > 0);

        if (activeUserIds.length === 0) {
          setLeaderboard([]);
          return;
        }

        const { data: profiles } = await supabase
          .from('user_profiles')
          .select('user_id, display_name, title_badge')
          .in('user_id', activeUserIds);

        const profileMap: Record<string, { displayName: string; titleBadge: string }> = {};
        (profiles || []).forEach((p: any) => {
          profileMap[p.user_id] = {
            displayName: p.display_name || '受験生',
            titleBadge: p.title_badge || '駆け出し受験生',
          };
        });

        const ranked: LeaderboardRow[] = activeUserIds
          .sort((a, b) => minutesByUser[b] - minutesByUser[a])
          .slice(0, 10)
          .map((uid) => {
            const prof = profileMap[uid] || {
              displayName: uid === userId ? userName : '受験生',
              titleBadge: uid === userId ? userTitle : '駆け出し受験生',
            };
            return {
              userId: uid,
              name: uid === userId ? `${prof.displayName}（あなた）` : prof.displayName,
              title: prof.titleBadge,
              hours: Math.round((minutesByUser[uid] / 60) * 10) / 10,
            };
          });

        setLeaderboard(ranked);
      }
    } catch {
      setLeaderboard([]);
    } finally {
      setLoadingLeaderboard(false);
    }
  };

  useEffect(() => {
    loadPostsAndAutoCleanup();
  }, []);

  useEffect(() => {
    loadLeaderboard();
  }, [leaderboardSubject, leaderboardPeriod, currentTotalMinutes]);

  const targetHours = PASSER_BENCHMARK_HOURS[userSubject] || 450;
  const myHours = Math.round((currentTotalMinutes / 60) * 10) / 10;
  const progressPct = Math.min(100, Math.round((myHours / targetHours) * 100));
  const remainingHours = Math.max(0, Math.round((targetHours - myHours) * 10) / 10);

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (manualMinutes <= 0) return;
    onAddManualMinutes(userSubject, manualMinutes);
    alert(`${userSubject}の学習時間を ${manualMinutes}分 追加保存しました！`);
  };

  const handlePostSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingPost) return;
    if (!postContent.trim()) return;
    if (postMode === 'BLOG' && !blogTitle.trim()) {
      alert('ブログ記事のタイトルを入力してください。');
      return;
    }

    setSubmittingPost(true);
    try {
      let uploadedImageUrl: string | null = null;
      let uploadedImagePath: string | null = null;

      // 「模試結果報告」または「勉強法」のブログ投稿時のみ画像を圧縮アップロード
      if (canAttachImage && selectedImageFile) {
        const compressedBlob = await compressImageFile(selectedImageFile);
        const filePath = `${userId}/${Date.now()}.jpg`;

        const { error: uploadErr } = await supabase.storage
          .from('blog-images')
          .upload(filePath, compressedBlob, {
            contentType: 'image/jpeg',
            upsert: false,
          });

        if (uploadErr) {
          throw new Error('画像のアップロードに失敗しました：' + uploadErr.message);
        }

        const { data: pubUrlData } = supabase.storage
          .from('blog-images')
          .getPublicUrl(filePath);

        uploadedImageUrl = pubUrlData.publicUrl;
        uploadedImagePath = filePath;
      }

      const { data: created, error } = await supabase
        .from('sns_posts')
        .insert({
          author_id: userId,
          author_name: userName,
          author_title: userTitle,
          post_type: postMode,
          category_tag: postCategory,
          title: postMode === 'BLOG' ? blogTitle.trim() : null,
          content: postContent.trim(),
          subject_tag: postSubjectTag,
          image_url: uploadedImageUrl,
          image_path: uploadedImagePath,
          likes_count: 0,
          liked_by: [],
          replies: [],
          report_count: 0,
          reported_by: [],
        })
        .select()
        .single();

      if (error) throw error;

      const newPost: SnsPostItem = {
        id: created.id,
        authorId: userId,
        authorName: userName,
        authorTitle: userTitle,
        postType: postMode,
        categoryTag: postCategory,
        title: postMode === 'BLOG' ? blogTitle.trim() : undefined,
        content: postContent.trim(),
        subjectTag: postSubjectTag,
        imageUrl: uploadedImageUrl,
        imagePath: uploadedImagePath,
        likesCount: 0,
        likedBy: [],
        replies: [],
        reportCount: 0,
        reportedBy: [],
        createdAt: 'たった今',
        createdAtMs: Date.now(),
      };

      setPosts([newPost, ...posts]);
      setBlogTitle('');
      setPostContent('');
      setSelectedImageFile(null);
      if (imagePreviewUrl) {
        URL.revokeObjectURL(imagePreviewUrl);
        setImagePreviewUrl(null);
      }
    } catch (err: any) {
      alert('投稿の保存に失敗しました：' + err.message);
    } finally {
      setSubmittingPost(false);
    }
  };

  // いいね切り替え
  const handleToggleLike = async (post: SnsPostItem) => {
    if (processingPostId === post.id) return;
    setProcessingPostId(post.id);

    const alreadyLiked = post.likedBy.includes(userId);
    const nextLikedBy = alreadyLiked
      ? post.likedBy.filter((id) => id !== userId)
      : [...post.likedBy, userId];
    const nextCount = nextLikedBy.length;

    setPosts((prev) =>
      prev.map((p) =>
        p.id === post.id ? { ...p, likesCount: nextCount, likedBy: nextLikedBy } : p
      )
    );

    try {
      await supabase
        .from('sns_posts')
        .update({
          likes_count: nextCount,
          liked_by: nextLikedBy,
        })
        .eq('id', post.id);
    } catch {} finally {
      setProcessingPostId(null);
    }
  };

  // 返信の追加
  const handleAddReply = async (post: SnsPostItem) => {
    const text = (replyDrafts[post.id] || '').trim();
    if (!text || processingPostId === post.id) return;

    setProcessingPostId(post.id);
    const newReply: ReplyItem = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      authorId: userId,
      authorName: userName,
      content: text,
      createdAt: new Date().toLocaleString('ja-JP', {
        month: 'numeric',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }),
    };

    const nextReplies = [...post.replies, newReply];

    try {
      const { error } = await supabase
        .from('sns_posts')
        .update({ replies: nextReplies })
        .eq('id', post.id);

      if (error) throw error;

      setPosts((prev) =>
        prev.map((p) => (p.id === post.id ? { ...p, replies: nextReplies } : p))
      );
      setReplyDrafts((prev) => ({ ...prev, [post.id]: '' }));
      setOpenReplyPostIds((prev) => ({ ...prev, [post.id]: true }));
    } catch (err: any) {
      alert('返信の送信に失敗しました：' + err.message);
    } finally {
      setProcessingPostId(null);
    }
  };

  // 自分の返信を削除
  const handleDeleteReply = async (post: SnsPostItem, replyId: string) => {
    if (processingPostId === post.id) return;
    setProcessingPostId(post.id);

    const nextReplies = post.replies.filter((r) => r.id !== replyId);
    try {
      await supabase
        .from('sns_posts')
        .update({ replies: nextReplies })
        .eq('id', post.id);

      setPosts((prev) =>
        prev.map((p) => (p.id === post.id ? { ...p, replies: nextReplies } : p))
      );
    } catch {} finally {
      setProcessingPostId(null);
    }
  };

  const handleDeletePost = async (post: SnsPostItem) => {
    if (processingPostId) return;
    if (!window.confirm('この投稿を削除しますか？')) return;

    setProcessingPostId(post.id);
    try {
      if (post.imagePath) {
        await supabase.storage.from('blog-images').remove([post.imagePath]).catch(() => {});
      }

      const { error } = await supabase
        .from('sns_posts')
        .delete()
        .eq('id', post.id)
        .eq('author_id', userId);

      if (error) throw error;
      setPosts((prev) => prev.filter((p) => p.id !== post.id));
    } catch (err: any) {
      alert('投稿の削除に失敗しました：' + err.message);
    } finally {
      setProcessingPostId(null);
    }
  };

  const handleReportPost = async (post: SnsPostItem) => {
    if (processingPostId) return;
    if (post.reportedBy.includes(userId)) {
      alert('この投稿はすでに通報済みです。');
      return;
    }
    if (
      !window.confirm(
        'この投稿を不適切な内容として通報しますか？\n（通報が5件に達すると自動的に削除されます）'
      )
    ) {
      return;
    }

    setProcessingPostId(post.id);
    try {
      const { data: latest, error: fetchErr } = await supabase
        .from('sns_posts')
        .select('report_count, reported_by, image_path')
        .eq('id', post.id)
        .maybeSingle();

      if (fetchErr) throw fetchErr;

      if (!latest) {
        setPosts((prev) => prev.filter((p) => p.id !== post.id));
        alert('この投稿はすでに自動削除されました。');
        return;
      }

      const currentReporters: string[] = Array.isArray(latest.reported_by) ? latest.reported_by : [];
      if (currentReporters.includes(userId)) {
        setPosts((prev) =>
          prev.map((p) =>
            p.id === post.id
              ? { ...p, reportCount: latest.report_count || currentReporters.length, reportedBy: currentReporters }
              : p
          )
        );
        alert('この投稿はすでに通報済みです。');
        return;
      }

      const nextReporters = [...currentReporters, userId];
      const nextCount = Math.max((latest.report_count || 0) + 1, nextReporters.length);

      if (nextCount >= 5) {
        if (latest.image_path) {
          await supabase.storage.from('blog-images').remove([latest.image_path]).catch(() => {});
        }
        const { error: delErr } = await supabase
          .from('sns_posts')
          .delete()
          .eq('id', post.id);

        if (delErr) throw delErr;

        setPosts((prev) => prev.filter((p) => p.id !== post.id));
        alert('通報が5件に達したため、この投稿は自動的に削除されました。');
      } else {
        const { error: updErr } = await supabase
          .from('sns_posts')
          .update({
            report_count: nextCount,
            reported_by: nextReporters,
          })
          .eq('id', post.id);

        if (updErr) throw updErr;

        setPosts((prev) =>
          prev.map((p) =>
            p.id === post.id
              ? { ...p, reportCount: nextCount, reportedBy: nextReporters }
              : p
          )
        );
        alert(`通報を受け付けました（現在 ${nextCount}/5件）。5件に達すると自動削除されます。`);
      }
    } catch (err: any) {
      alert('通報の処理に失敗しました：' + err.message);
    } finally {
      setProcessingPostId(null);
    }
  };

  const kw = searchKeyword.trim().toLowerCase();
  const visiblePosts = posts
    .filter((p) => !blockedUserIds.includes(p.authorId))
    .filter((p) => (snsFilter === 'ALL' ? true : p.postType === snsFilter))
    .filter((p) => (categoryFilter === 'ALL' ? true : p.categoryTag === categoryFilter))
    .filter((p) => (subjectFilter === 'ALL' ? true : p.subjectTag === subjectFilter))
    .filter((p) => {
      if (!kw) return true;
      return (
        (p.title || '').toLowerCase().includes(kw) ||
        p.content.toLowerCase().includes(kw) ||
        p.authorName.toLowerCase().includes(kw)
      );
    });

  return (
    <div className="max-w-5xl mx-auto p-4 md:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 text-white">
      <div className="lg:col-span-5 space-y-6">
        {/* 合格者平均との比較枠 */}
        <div className="bg-slate-900 border border-slate-700 rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-bold text-base">📊 合格者平均との比較</h3>
            <div className="flex items-center gap-2">
              <span className="text-xs px-2.5 py-0.5 bg-blue-600 rounded-full font-bold">
                {userSubject}
              </span>
              <HelpButton
                title="合格者平均との比較"
                description="税理士試験の科目ごとの一般的な合格必要時間（目安）と、あなたの今年度の累計学習時間を比較して達成率を表示します。"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 text-center">
            <div className="bg-slate-800 p-3 rounded-xl">
              <div className="text-xs text-slate-400">あなたの累計</div>
              <div className="text-2xl font-extrabold text-emerald-400 mt-0.5">
                {myHours} <span className="text-xs font-normal">時間</span>
              </div>
            </div>
            <div className="bg-slate-800 p-3 rounded-xl">
              <div className="text-xs text-slate-400">合格者平均ライン</div>
              <div className="text-2xl font-extrabold text-white mt-0.5">
                {targetHours} <span className="text-xs font-normal">時間</span>
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between text-xs text-slate-300">
              <span>達成率：{progressPct}%</span>
              <span>合格平均まで残り：{remainingHours}時間</span>
            </div>
            <div className="w-full h-3 bg-slate-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-blue-500 to-emerald-400 transition-all"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        </div>

        {/* 学習時間の手入力枠 */}
        <div className="bg-slate-900 border border-slate-700 rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-bold text-base">⏱️ 学習時間の手入力</h3>
            <HelpButton
              title="学習時間の手入力"
              description="オンライン自習室での自動記録に加えて、予備校の講義視聴や移動中の理論暗記など、自習室外で勉強した時間（分単位）を手動で合算できます。"
            />
          </div>
          <p className="text-xs text-slate-400">
            自習室以外の時間（移動中の理論暗記や予備校講義など）を手動で合算できます。
          </p>
          <form onSubmit={handleManualSubmit} className="flex gap-2">
            <input
              type="number"
              min={5}
              max={720}
              step={5}
              value={manualMinutes}
              onChange={(e) => setManualMinutes(Number(e.target.value))}
              className="w-28 px-3 py-2 bg-slate-800 border border-slate-600 rounded-lg text-sm"
            />
            <span className="self-center text-sm text-slate-300">分</span>
            <button
              type="submit"
              className="flex-1 py-2 bg-emerald-600 hover:bg-emerald-500 font-bold rounded-lg text-sm"
            >
              記録を追加
            </button>
          </form>
        </div>

        {/* リーダーボード枠（1週間単位 / 本年度の累計 トグル切り替え） */}
        <div className="bg-slate-900 border border-slate-700 rounded-2xl p-5 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-bold text-base">🏆 リーダーボード</h3>
            <div className="flex items-center gap-2">
              <select
                value={leaderboardSubject}
                onChange={(e) => setLeaderboardSubject(e.target.value)}
                className="text-xs bg-slate-800 border border-slate-600 rounded px-2 py-1"
              >
                {Object.keys(PASSER_BENCHMARK_HOURS).map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
              <HelpButton
                title="科目別リーダーボード"
                description={
                  'トグルで2種類のランキングを切り替えられます。\n【1週間（直近7日間）】過去7日間の学習時間ランキングです。\n【本年度の累計】今年度の累計学習時間ランキング（上位10名）です。'
                }
              />
            </div>
          </div>

          <div className="grid grid-cols-2 p-1 bg-slate-950 border border-slate-800 rounded-xl text-xs font-bold">
            <button
              type="button"
              onClick={() => setLeaderboardPeriod('WEEKLY')}
              className={`py-2 rounded-lg transition ${
                leaderboardPeriod === 'WEEKLY'
                  ? 'bg-blue-600 text-white shadow'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              📅 1週間（直近7日間）
            </button>
            <button
              type="button"
              onClick={() => setLeaderboardPeriod('FISCAL_YEAR')}
              className={`py-2 rounded-lg transition ${
                leaderboardPeriod === 'FISCAL_YEAR'
                  ? 'bg-blue-600 text-white shadow'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              📈 本年度の累計
            </button>
          </div>

          <div className="space-y-2">
            {loadingLeaderboard ? (
              <div className="text-xs text-slate-400 py-4 text-center">
                ランキングを読み込み中...
              </div>
            ) : leaderboard.length === 0 ? (
              <div className="text-xs text-slate-400 py-4 text-center">
                {leaderboardPeriod === 'WEEKLY'
                  ? 'この科目の直近7日間の記録データはまだありません'
                  : 'この科目の本年度の累計データはまだありません'}
              </div>
            ) : (
              leaderboard.map((row, idx) => (
                <div
                  key={`${row.userId}-${idx}`}
                  className="flex items-center justify-between bg-slate-800/80 px-3 py-2.5 rounded-xl text-sm"
                >
                  <div className="flex items-center gap-2.5">
                    <span className="font-bold text-amber-400 w-6">#{idx + 1}</span>
                    <div>
                      <div className="font-bold text-xs">{row.name}</div>
                      <div className="text-[10px] text-slate-400">🏅 {row.title}</div>
                    </div>
                  </div>
                  <div className="font-mono font-bold text-emerald-400">{row.hours}h</div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      <div className="lg:col-span-7 space-y-5">
        {/* 掲示板＆ブログ投稿フォーム枠 */}
        <div className="bg-slate-900 border border-slate-700 rounded-2xl p-5 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setPostMode('X_SHORT')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold ${
                  postMode === 'X_SHORT' ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-400'
                }`}
              >
                💬 掲示板（短文つぶやき）
              </button>
              <button
                type="button"
                onClick={() => setPostMode('BLOG')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold ${
                  postMode === 'BLOG' ? 'bg-amber-600 text-white' : 'bg-slate-800 text-slate-400'
                }`}
              >
                📝 ブログ（勉強法・模試結果）
              </button>
            </div>
            <HelpButton
              title="掲示板 ＆ ブログ投稿（自動容量管理付き）"
              description={
                '・科目と「理論・計算・勉強法・模試結果報告」のタグを付けて投稿できます。\n・画像はブログの「模試結果報告」「勉強法」でのみ添付でき、自動圧縮して保存されます。\n・データ肥大化を防ぐため、投稿から180日（約6ヶ月）経過した記事・画像は自動的に削除されます。'
              }
            />
          </div>

          {/* 科目タグ・カテゴリタグ選択 */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              value={postSubjectTag}
              onChange={(e) => setPostSubjectTag(e.target.value)}
              className="px-2.5 py-1.5 bg-slate-800 border border-slate-600 rounded-lg font-bold text-blue-300"
            >
              {Object.keys(PASSER_BENCHMARK_HOURS).map((subj) => (
                <option key={subj} value={subj}>
                  科目：{subj}
                </option>
              ))}
            </select>

            <div className="flex flex-wrap gap-1.5">
              {BLOG_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setPostCategory(cat)}
                  className={`px-2.5 py-1 rounded-lg font-bold border transition ${
                    postCategory === cat
                      ? 'bg-emerald-600 border-emerald-400 text-white'
                      : 'bg-slate-800 border-slate-700 text-slate-400 hover:text-white'
                  }`}
                >
                  #{cat}
                </button>
              ))}
            </div>
          </div>

          <form onSubmit={handlePostSubmit} className="space-y-2.5">
            {postMode === 'BLOG' && (
              <input
                type="text"
                value={blogTitle}
                onChange={(e) => setBlogTitle(e.target.value)}
                placeholder="ブログ記事のタイトル（例：第2回全国模試の成績と今後の課題）"
                className="w-full px-3 py-2 bg-slate-800 border border-slate-600 rounded-xl text-sm font-bold"
              />
            )}
            <textarea
              rows={postMode === 'BLOG' ? 4 : 2}
              value={postContent}
              onChange={(e) => setPostContent(e.target.value)}
              placeholder={
                postMode === 'X_SHORT'
                  ? '今日の積み上げや気付きを掲示板に投稿しよう（140字目安）'
                  : '勉強の工夫や模試の振り返りを詳しく残そう'
              }
              className="w-full px-3 py-2 bg-slate-800 border border-slate-600 rounded-xl text-sm"
            />

            {/* 画像添付エリア（ブログの「模試結果報告」「勉強法」のみ表示） */}
            {canAttachImage && (
              <div className="bg-slate-800/80 border border-dashed border-amber-500/40 rounded-xl p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="cursor-pointer inline-flex items-center gap-2 px-3 py-1.5 bg-slate-700 hover:bg-slate-600 rounded-lg text-xs font-bold text-amber-200">
                    <span>📷 画像を添付する（{postCategory}限定）</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleImageChange}
                      className="hidden"
                    />
                  </label>
                  <span className="text-[11px] text-slate-400">
                    ※自動圧縮保存・180日後に自動削除されます
                  </span>
                </div>

                {imagePreviewUrl && (
                  <div className="relative inline-block">
                    <img
                      src={imagePreviewUrl}
                      alt="添付プレビュー"
                      className="max-h-40 rounded-lg border border-slate-600 object-contain"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedImageFile(null);
                        URL.revokeObjectURL(imagePreviewUrl);
                        setImagePreviewUrl(null);
                      }}
                      className="absolute top-1 right-1 px-2 py-0.5 bg-slate-950/80 text-rose-300 rounded text-xs font-bold"
                    >
                      × 削除
                    </button>
                  </div>
                )}
              </div>
            )}

            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-slate-500">
                ※投稿データは180日経過後に自動削除されます
              </span>
              <button
                type="submit"
                disabled={submittingPost}
                className="px-5 py-2 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 font-bold rounded-xl text-xs"
              >
                {submittingPost
                  ? '送信中...'
                  : postMode === 'X_SHORT'
                  ? '掲示板に投稿する'
                  : 'ブログを公開する'}
              </button>
            </div>
          </form>
        </div>

        {/* キーワード検索 ＆ タグ絞り込み ＆ 投稿一覧枠 */}
        <div className="bg-slate-900/40 border border-slate-800 rounded-2xl p-4 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-300">
              🔍 記事検索・タグ絞り込み（{visiblePosts.length}件）
            </span>
            <HelpButton
              title="記事の検索・いいね・返信"
              description="キーワードや科目タグ、カテゴリタグ（理論・計算・勉強法・模試結果報告）で過去のブログや投稿を素早く検索できます。各投稿に「いいね」や「返信」も可能です。"
            />
          </div>

          {/* キーワード検索ボックス ＋ 科目絞り込み */}
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={searchKeyword}
              onChange={(e) => setSearchKeyword(e.target.value)}
              placeholder="キーワードで検索（例：理論暗記、全国模試、消費税）"
              className="flex-1 px-3 py-2 bg-slate-900 border border-slate-700 rounded-xl text-xs"
            />
            <select
              value={subjectFilter}
              onChange={(e) => setSubjectFilter(e.target.value)}
              className="px-3 py-2 bg-slate-900 border border-slate-700 rounded-xl text-xs font-bold"
            >
              <option value="ALL">科目：すべて</option>
              {Object.keys(PASSER_BENCHMARK_HOURS).map((subj) => (
                <option key={subj} value={subj}>
                  科目：{subj}
                </option>
              ))}
            </select>
          </div>

          {/* 投稿種別 ＆ カテゴリタグ絞り込み */}
          <div className="flex flex-wrap gap-1.5 text-xs">
            {(['ALL', 'X_SHORT', 'BLOG'] as const).map((f) => (
              <button
                key={f}
                onClick={() => setSnsFilter(f)}
                className={`px-3 py-1 rounded-full font-bold ${
                  snsFilter === f ? 'bg-white text-slate-900' : 'bg-slate-800 text-slate-400'
                }`}
              >
                {f === 'ALL' && 'すべて'}
                {f === 'X_SHORT' && '掲示板'}
                {f === 'BLOG' && 'ブログ'}
              </button>
            ))}

            <span className="text-slate-700 self-center mx-1">|</span>

            <button
              onClick={() => setCategoryFilter('ALL')}
              className={`px-2.5 py-1 rounded-full font-bold ${
                categoryFilter === 'ALL'
                  ? 'bg-emerald-500 text-slate-950'
                  : 'bg-slate-800 text-slate-400'
              }`}
            >
              全タグ
            </button>
            {BLOG_CATEGORIES.map((cat) => (
              <button
                key={cat}
                onClick={() => setCategoryFilter(cat)}
                className={`px-2.5 py-1 rounded-full font-bold ${
                  categoryFilter === cat
                    ? 'bg-emerald-500 text-slate-950'
                    : 'bg-slate-800 text-slate-400'
                }`}
              >
                #{cat}
              </button>
            ))}
          </div>

          {/* 投稿タイムライン */}
          <div className="space-y-3">
            {visiblePosts.length === 0 ? (
              <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-6 text-center text-sm text-slate-400">
                条件に一致する投稿がありません。
              </div>
            ) : (
              visiblePosts.map((post) => {
                const isMine = post.authorId === userId;
                const alreadyReported = post.reportedBy.includes(userId);
                const isLiked = post.likedBy.includes(userId);
                const isReplyOpen = Boolean(openReplyPostIds[post.id]);

                return (
                  <div
                    key={post.id}
                    className="bg-slate-900 border border-slate-700 rounded-2xl p-5 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-bold text-white">
                          {post.authorName} {isMine && '（あなた）'}
                        </span>
                        <span className="px-2 py-0.5 bg-amber-500/20 text-amber-300 rounded text-[10px]">
                          🏅 {post.authorTitle}
                        </span>
                        <span className="px-2 py-0.5 bg-blue-500/20 text-blue-300 rounded text-[10px] font-bold">
                          {post.subjectTag}
                        </span>
                        <span className="px-2 py-0.5 bg-emerald-500/20 text-emerald-300 rounded text-[10px] font-bold">
                          #{post.categoryTag}
                        </span>
                        <span className="px-2 py-0.5 bg-slate-800 text-slate-400 rounded text-[10px]">
                          {post.postType === 'BLOG' ? '📝 ブログ' : '💬 掲示板'}
                        </span>
                      </div>
                      <span className="text-slate-500 whitespace-nowrap">{post.createdAt}</span>
                    </div>

                    {post.postType === 'BLOG' && post.title && (
                      <h4 className="text-base font-bold text-amber-200 pt-0.5">{post.title}</h4>
                    )}

                    <p className="text-sm text-slate-200 leading-relaxed whitespace-pre-wrap">
                      {post.content}
                    </p>

                    {post.imageUrl && (
                      <div className="pt-1">
                        <a href={post.imageUrl} target="_blank" rel="noopener noreferrer">
                          <img
                            src={post.imageUrl}
                            alt="投稿添付画像"
                            className="max-h-72 rounded-xl border border-slate-700 object-contain hover:opacity-90 transition"
                          />
                        </a>
                      </div>
                    )}

                    {post.studyMinutesAttached && (
                      <div className="inline-block text-xs bg-emerald-500/20 text-emerald-300 px-2.5 py-1 rounded-lg font-bold">
                        ⏱️ 自習室完了記録：+{post.studyMinutesAttached}分
                      </div>
                    )}

                    {/* いいね・返信・削除・通報アクションバー */}
                    <div className="pt-2.5 border-t border-slate-800 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => handleToggleLike(post)}
                          className={`px-3 py-1 rounded-lg text-xs font-bold border transition ${
                            isLiked
                              ? 'bg-rose-500/20 border-rose-500/50 text-rose-300'
                              : 'bg-slate-800 border-slate-700 text-slate-300 hover:text-white'
                          }`}
                        >
                          {isLiked ? '❤️' : '🤍'} いいね {post.likesCount > 0 && `(${post.likesCount})`}
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            setOpenReplyPostIds((prev) => ({
                              ...prev,
                              [post.id]: !prev[post.id],
                            }))
                          }
                          className="px-3 py-1 rounded-lg text-xs font-bold bg-slate-800 border border-slate-700 text-slate-300 hover:text-white transition"
                        >
                          💬 返信 {post.replies.length > 0 && `(${post.replies.length})`}
                        </button>
                      </div>

                      <div className="flex items-center gap-4">
                        {isMine ? (
                          <button
                            type="button"
                            disabled={processingPostId === post.id}
                            onClick={() => handleDeletePost(post)}
                            className="text-[11px] text-rose-400 hover:text-rose-300 underline disabled:opacity-50"
                          >
                            🗑️ 削除する
                          </button>
                        ) : (
                          <>
                            <button
                              type="button"
                              disabled={alreadyReported || processingPostId === post.id}
                              onClick={() => handleReportPost(post)}
                              className={`text-[11px] underline ${
                                alreadyReported
                                  ? 'text-slate-600 cursor-not-allowed no-underline'
                                  : 'text-amber-400 hover:text-amber-300'
                              }`}
                            >
                              {alreadyReported
                                ? `🚨 通報済み（${post.reportCount}/5）`
                                : '🚨 通報する'}
                            </button>
                            <button
                              type="button"
                              onClick={() => onBlockUser(post.authorId)}
                              className="text-[11px] text-slate-500 hover:text-rose-400 underline"
                            >
                              ブロック（非表示）
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    {/* 返信スレッド ＆ 返信入力フォーム */}
                    {(isReplyOpen || post.replies.length > 0) && (
                      <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 space-y-2.5">
                        {post.replies.map((rep) => (
                          <div
                            key={rep.id}
                            className="text-xs border-b border-slate-800/80 last:border-b-0 pb-2 last:pb-0 space-y-1"
                          >
                            <div className="flex items-center justify-between text-[11px] text-slate-400">
                              <span className="font-bold text-slate-200">{rep.authorName}</span>
                              <div className="flex items-center gap-2">
                                <span>{rep.createdAt}</span>
                                {rep.authorId === userId && (
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteReply(post, rep.id)}
                                    className="text-rose-400 hover:underline"
                                  >
                                    削除
                                  </button>
                                )}
                              </div>
                            </div>
                            <p className="text-slate-300 whitespace-pre-wrap">{rep.content}</p>
                          </div>
                        ))}

                        {isReplyOpen && (
                          <div className="flex gap-2 pt-1">
                            <input
                              type="text"
                              value={replyDrafts[post.id] || ''}
                              onChange={(e) =>
                                setReplyDrafts((prev) => ({
                                  ...prev,
                                  [post.id]: e.target.value,
                                }))
                              }
                              placeholder="返信コメントを入力..."
                              className="flex-1 px-3 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-xs"
                            />
                            <button
                              type="button"
                              disabled={processingPostId === post.id}
                              onClick={() => handleAddReply(post)}
                              className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-500 font-bold rounded-lg text-xs whitespace-nowrap"
                            >
                              送信
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

import React, { useState } from 'react';
import { BadgeCheck, Heart, MessageCircle, Send, Share2, Users } from 'lucide-react';
import { BottomSheet } from '../components/ui/BottomSheet';
import { ScreenHeader } from '../components/ui/ScreenHeader';
import { useApp } from '../contexts/AppContext';
import { useTranslation } from '../hooks/useTranslation';
import { INITIAL_MEMBERS } from '../services/mockData';
import type { CommunityMember } from '../types';

export const CommunityPage: React.FC = () => {
  const {
    posts,
    groups,
    togglePostLike,
    addPostComment,
    createCommunityPost,
    toggleJoinGroup,
    showToast,
  } = useApp();
  const { t, formatNum, formatTime } = useTranslation();

  const [tab, setTab] = useState<'feed' | 'groups' | 'members'>('feed');
  const [composerText, setComposerText] = useState('');
  const [expandedComments, setExpandedComments] = useState<Record<string, boolean>>({});
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [selectedMember, setSelectedMember] = useState<CommunityMember | null>(null);

  const handlePublish = (e: React.FormEvent) => {
    e.preventDefault();
    if (!composerText.trim()) return;
    createCommunityPost(composerText);
    setComposerText('');
    showToast(t.community.postPublished);
  };

  const handleAddComment = (postId: string) => {
    const draft = commentDrafts[postId] ?? '';
    if (!draft.trim()) return;
    addPostComment(postId, draft);
    setCommentDrafts((prev) => ({ ...prev, [postId]: '' }));
  };

  return (
    <div>
      <ScreenHeader title={t.community.title} showBack rightAction="notifications" />

      <div className="p-4 lg:p-6 space-y-5">
        {/* Segmented Control */}
        <div className="p-1 rounded-2xl bg-slate-200/70 dark:bg-[#0D1833] border border-slate-200 dark:border-slate-800 grid grid-cols-3 gap-1">
          {(['feed', 'groups', 'members'] as const).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`min-h-[44px] rounded-xl text-xs sm:text-sm font-semibold transition-colors ${
                tab === key
                  ? 'bg-white dark:bg-blue-600 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {t.community.tabs[key]}
            </button>
          ))}
        </div>

        {tab === 'feed' && (
          <div className="space-y-4">
            {/* Composer */}
            <form
              onSubmit={handlePublish}
              className="p-4 rounded-3xl bg-white dark:bg-[#0D1833] border border-slate-200/80 dark:border-slate-800 flex items-center gap-3"
            >
              <input
                type="text"
                value={composerText}
                onChange={(e) => setComposerText(e.target.value)}
                placeholder={t.community.composerPlaceholder}
                className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-[#081024] border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <button
                type="submit"
                disabled={!composerText.trim()}
                className="min-h-[44px] px-4 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-semibold shrink-0 transition-colors"
              >
                {t.community.publish}
              </button>
            </form>

            {/* Posts */}
            <div className="space-y-4">
              {posts.map((post) => {
                const commentsOpen = Boolean(expandedComments[post.id]);
                const postContent = post.contentKey
                  ? t.community.posts[post.contentKey as keyof typeof t.community.posts]
                  : post.content;
                const roleLabel = t.community.roles[post.authorRoleKey];

                return (
                  <article
                    key={post.id}
                    className="p-4 sm:p-5 rounded-3xl bg-white dark:bg-[#0D1833] border border-slate-200/80 dark:border-slate-800 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedMember({
                            id: post.id,
                            name: post.authorName,
                            handle: post.authorHandle,
                            roleKey: post.authorRoleKey,
                            level: 42,
                            verified: post.authorVerified,
                            bioText: `${post.authorName} · ${roleLabel}`,
                          })
                        }
                        className="flex items-center gap-3 text-start min-w-0 min-h-[44px]"
                      >
                        <div className="w-10 h-10 rounded-full bg-gradient-to-br from-blue-600 to-purple-600 text-white font-bold text-sm flex items-center justify-center shrink-0">
                          {post.authorName.slice(0, 1)}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-sm font-bold text-slate-900 dark:text-white truncate">
                              {post.authorName}
                            </span>
                            {post.authorVerified && (
                              <BadgeCheck className="w-4 h-4 text-blue-500 shrink-0" />
                            )}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400">
                            <span dir="ltr" className="inline-block">
                              {post.authorHandle}
                            </span>{' '}
                            · {formatTime(post.timestampKey)}
                          </div>
                        </div>
                      </button>
                    </div>

                    <p className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
                      {postContent}
                    </p>

                    {post.imageUrl && (
                      <div className="rounded-2xl overflow-hidden border border-slate-200/60 dark:border-slate-800">
                        <img
                          src={post.imageUrl}
                          alt={post.authorName}
                          referrerPolicy="no-referrer"
                          className="w-full h-44 sm:h-56 object-cover"
                        />
                      </div>
                    )}

                    {/* Actions */}
                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => togglePostLike(post.id)}
                        className={`min-h-[44px] px-3 rounded-xl inline-flex items-center gap-1.5 text-xs font-semibold transition-colors ${
                          post.likedByMe
                            ? 'text-rose-500 bg-rose-500/10'
                            : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        <Heart className={`w-4 h-4 ${post.likedByMe ? 'fill-current' : ''}`} />
                        <span className="tabular-nums">{formatNum(post.likes)}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setExpandedComments((prev) => ({
                            ...prev,
                            [post.id]: !prev[post.id],
                          }))
                        }
                        className="min-h-[44px] px-3 rounded-xl inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                      >
                        <MessageCircle className="w-4 h-4" />
                        <span className="tabular-nums">{formatNum(post.comments.length)}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => showToast(t.common.copied)}
                        className="min-h-[44px] px-3 rounded-xl inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                      >
                        <Share2 className="w-4 h-4" />
                        <span className="tabular-nums">{formatNum(post.shares)}</span>
                      </button>
                    </div>

                    {/* Comments Drawer */}
                    {commentsOpen && (
                      <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
                        {post.comments.map((c) => {
                          const commentText = c.textKey
                            ? t.community.posts[c.textKey as keyof typeof t.community.posts]
                            : c.text;
                          return (
                            <div
                              key={c.id}
                              className="p-3 rounded-xl bg-slate-50 dark:bg-[#081024] text-xs space-y-1"
                            >
                              <div className="flex items-center justify-between">
                                <span className="font-semibold text-slate-900 dark:text-white">
                                  {c.authorName}{' '}
                                  <span dir="ltr" className="font-normal text-slate-500 inline-block">
                                    {c.authorHandle}
                                  </span>
                                </span>
                                <span className="text-slate-400">{formatTime(c.timestampKey)}</span>
                              </div>
                              <p className="text-slate-700 dark:text-slate-300">{commentText}</p>
                            </div>
                          );
                        })}

                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={commentDrafts[post.id] ?? ''}
                            onChange={(e) =>
                              setCommentDrafts((prev) => ({ ...prev, [post.id]: e.target.value }))
                            }
                            placeholder={t.community.addCommentPlaceholder}
                            className="flex-1 min-h-[44px] px-3 rounded-xl bg-slate-50 dark:bg-[#081024] border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                          />
                          <button
                            type="button"
                            onClick={() => handleAddComment(post.id)}
                            className="min-h-[44px] px-3 rounded-xl bg-blue-600 text-white text-xs font-semibold inline-flex items-center gap-1"
                          >
                            <Send className="w-3.5 h-3.5" />
                            <span>{t.community.reply}</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          </div>
        )}

        {tab === 'groups' && (
          <div className="space-y-3">
            {groups.map((grp) => (
              <div
                key={grp.id}
                className="p-4 rounded-2xl bg-white dark:bg-[#0D1833] border border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-11 h-11 rounded-2xl bg-orange-500/12 text-orange-500 flex items-center justify-center shrink-0">
                    <Users className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                      {t.community.groups[grp.nameKey as keyof typeof t.community.groups]}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {t.community.groups[grp.topicKey as keyof typeof t.community.groups]} ·{' '}
                      <span dir="ltr" className="inline-block">
                        {grp.membersCount}
                      </span>{' '}
                      {t.community.membersLabel}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => toggleJoinGroup(grp.id)}
                  className={`min-h-[44px] px-4 rounded-xl text-xs font-semibold shrink-0 transition-colors ${
                    grp.joined
                      ? 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400'
                      : 'bg-blue-600 text-white'
                  }`}
                >
                  {grp.joined ? t.community.joinedGroup : t.community.joinGroup}
                </button>
              </div>
            ))}
          </div>
        )}

        {tab === 'members' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {INITIAL_MEMBERS.map((mem) => (
              <button
                key={mem.id}
                type="button"
                onClick={() => setSelectedMember(mem)}
                className="p-4 rounded-2xl bg-white dark:bg-[#0D1833] border border-slate-200/80 dark:border-slate-800 hover:border-blue-500/40 text-start flex items-center gap-3 transition-colors"
              >
                <div className="w-11 h-11 rounded-full bg-gradient-to-br from-blue-600 to-indigo-600 text-white font-bold flex items-center justify-center shrink-0">
                  {mem.name.slice(0, 1)}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="text-sm font-bold text-slate-900 dark:text-white truncate">
                      {mem.name}
                    </span>
                    {mem.verified && <BadgeCheck className="w-4 h-4 text-blue-500 shrink-0" />}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    <span dir="ltr" className="inline-block">
                      {mem.handle}
                    </span>{' '}
                    · {t.community.roles[mem.roleKey]}
                  </div>
                </div>
                <span
                  dir="ltr"
                  className="text-xs font-semibold text-amber-600 dark:text-amber-400 tabular-nums"
                >
                  Lv.{formatNum(mem.level)}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Member Profile Sheet */}
      <BottomSheet
        open={Boolean(selectedMember)}
        onClose={() => setSelectedMember(null)}
        title={t.community.memberProfile}
      >
        {selectedMember && (
          <div className="space-y-3 text-center">
            <div className="w-16 h-16 mx-auto rounded-full bg-gradient-to-br from-blue-600 to-purple-600 text-white text-xl font-bold flex items-center justify-center">
              {selectedMember.name.slice(0, 1)}
            </div>
            <div>
              <div className="inline-flex items-center gap-1.5 text-base font-bold">
                <span>{selectedMember.name}</span>
                {selectedMember.verified && <BadgeCheck className="w-4 h-4 text-blue-500" />}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                <span dir="ltr" className="inline-block">
                  {selectedMember.handle}
                </span>{' '}
                · {t.community.roles[selectedMember.roleKey]}
              </div>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {selectedMember.bioKey
                ? t.community.bios[selectedMember.bioKey as keyof typeof t.community.bios]
                : selectedMember.bioText}
            </p>
          </div>
        )}
      </BottomSheet>
    </div>
  );
};

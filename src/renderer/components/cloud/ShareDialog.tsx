import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Copy, Loader2, Mail, Trash2, X } from "lucide-react";
import {
  cancelInvite,
  inviteMember,
  listMembers,
  removeMember,
  setSharing,
  type MemberInfo,
} from "@/lib/cloud";
import { confirmAction } from "@/lib/confirm";
import { shareUrl } from "@/lib/router";
import { errorText } from "@/lib/supabase";
import { useProjectStore } from "@/store/useProjectStore";

/** 「共用」視窗：管理共同編輯成員，以及開關唯讀分享連結 */
export function ShareDialog({ onClose }: { onClose: () => void }) {
  const projectId = useProjectStore((s) => s.projectId);
  const isOwner = useProjectStore((s) => s.isOwner);
  const shareToken = useProjectStore((s) => s.shareToken);
  const showToast = useProjectStore((s) => s.showToast);

  const [members, setMembers] = useState<MemberInfo[] | null>(null);
  const [invites, setInvites] = useState<string[]>([]);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!projectId) return;
    try {
      const res = await listMembers(projectId);
      setMembers(res.members);
      setInvites(res.invites);
    } catch (err) {
      setError(errorText(err));
    }
  }, [projectId]);

  useEffect(() => {
    void refresh();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [refresh, onClose]);

  if (!projectId) return null;

  const run = async (label: string, fn: () => Promise<void>) => {
    setBusy(label);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(null);
    }
  };

  const invite = (e: FormEvent) => {
    e.preventDefault();
    const target = email.trim();
    if (!target) return;
    void run("invite", async () => {
      const res = await inviteMember(projectId, target);
      setEmail("");
      showToast(
        "info",
        res === "added"
          ? `已將 ${target} 加入專案，對方打開專案清單就會看到`
          : `已邀請 ${target}：對方還沒註冊，請他用這個 Email 註冊並點開驗證信，登入後就會看到專案`,
      );
      await refresh();
    });
  };

  const kick = async (m: MemberInfo) => {
    if (
      !(await confirmAction({
        message: `確定要移除 ${m.email} 嗎？`,
        danger: true,
      }))
    )
      return;
    await run(m.userId, async () => {
      await removeMember(projectId, m.userId);
      await refresh();
    });
  };

  const link = shareToken ? shareUrl(shareToken) : null;

  const copyLink = async () => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      showToast("info", "已複製分享連結");
    } catch {
      showToast("error", "無法複製，請手動選取連結");
    }
  };

  const toggleShare = async (enabled: boolean) => {
    if (
      !enabled &&
      !(await confirmAction({
        message: "確定要關閉唯讀分享嗎？",
        detail:
          "關閉後，已發出的連結與 PDF 上的 QR code 都會失效；之後重新開啟會產生新的連結。",
        danger: true,
      }))
    )
      return;
    await run("share", async () => {
      await setSharing(projectId, enabled);
    });
  };

  return (
    <div className="modal-backdrop" onClick={onClose} role="presentation">
      <div
        className="modal share-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="共用"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-head">
          <h3>共用</h3>
          <button className="icon-btn" onClick={onClose} aria-label="關閉">
            <X size={16} />
          </button>
        </div>

        <div className="modal-body share-body">
          {error && <div className="auth-error">{error}</div>}

          <section>
            <h4>共同編輯成員</h4>
            <form className="share-invite" onSubmit={invite}>
              <input
                type="email"
                placeholder="輸入對方的 Email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              <button
                type="submit"
                className="btn primary small"
                disabled={busy !== null || !email.trim()}
              >
                {busy === "invite" ? (
                  <Loader2 size={13} className="spin" />
                ) : (
                  <Mail size={13} />
                )}{" "}
                邀請
              </button>
            </form>
            {members === null ? (
              <Loader2 size={16} className="spin" />
            ) : (
              <ul className="share-list">
                {members.map((m) => (
                  <li key={m.userId}>
                    <span>{m.email || "（未知 Email）"}</span>
                    <span className="muted">
                      {m.role === "owner" ? "擁有者" : "可編輯"}
                    </span>
                    {isOwner && m.role !== "owner" && (
                      <button
                        className="icon-btn danger"
                        title="移除成員"
                        disabled={busy !== null}
                        onClick={() => void kick(m)}
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </li>
                ))}
                {invites.map((inv) => (
                  <li key={inv}>
                    <span>{inv}</span>
                    <span
                      className="muted"
                      title="對方用這個 Email 註冊並完成信箱驗證、登入後會自動加入"
                    >
                      等待對方註冊
                    </span>
                    <button
                      className="icon-btn danger"
                      title="取消邀請"
                      disabled={busy !== null}
                      onClick={() =>
                        void run(inv, async () => {
                          await cancelInvite(projectId, inv);
                          await refresh();
                        })
                      }
                    >
                      <Trash2 size={13} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <p className="muted share-hint">
              所有成員都可以邀請別人一起編輯。對方還沒有帳號的話，要用
              <strong>同一個 Email</strong>
              註冊並點開驗證信，登入後專案就會出現在他的清單裡。
              {!isOwner && " 移除成員只有專案擁有者可以做。"}
            </p>
          </section>

          <section>
            <h4>唯讀分享連結</h4>
            <p className="muted">
              拿到連結的人不用登入就能在手機或電腦上看通告表（不能編輯），內容永遠是最新版。開啟後，匯出的
              PDF 尾頁也會附上這個連結的 QR code。
            </p>
            {link ? (
              <div className="share-link">
                <input
                  readOnly
                  value={link}
                  onFocus={(e) => e.target.select()}
                />
                <button className="btn small" onClick={() => void copyLink()}>
                  <Copy size={13} /> 複製
                </button>
                {isOwner && (
                  <button
                    className="btn small"
                    disabled={busy !== null}
                    onClick={() => void toggleShare(false)}
                  >
                    關閉分享
                  </button>
                )}
              </div>
            ) : isOwner ? (
              <button
                className="btn small"
                disabled={busy !== null}
                onClick={() => void toggleShare(true)}
              >
                {busy === "share" && <Loader2 size={13} className="spin" />}{" "}
                開啟唯讀分享
              </button>
            ) : (
              <p className="muted">尚未開啟。只有專案擁有者可以開啟分享。</p>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

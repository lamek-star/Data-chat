/**
 * A community's group chat, like a WhatsApp group: members send text and
 * voice notes, see who wrote each message, join/leave notices, and the member
 * list. The server lets only members in (shared/communityChat.js); new
 * messages arrive by polling every few seconds while the chat is open.
 */
import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, Crown, Mic, Send, Square, Users, UsersRound, X } from "lucide-react";
import { useBack } from "./backStack";
import { listGroupMembers, listGroupMessages, sendGroupMessage } from "./cloud/cloudClient";

import { tx } from "./i18n/index.js";
const POLL_MS = 4000;
const PALETTE = ["#f7c19c", "#7fc8b4", "#e8c37a", "#a9c6f0", "#f0a3b5", "#c4b5f4", "#9ad4e8"];
const colorFor = (id = "") => PALETTE[[...String(id)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % PALETTE.length];
const timeOf = (ms) => new Date(ms).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
const dayOf = (ms) => new Date(ms).toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" });

function grow(el) {
  if (!el) return;
  el.style.height = "auto";
  const full = el.scrollHeight + (el.offsetHeight - el.clientHeight);
  el.style.height = `${Math.min(full, 150)}px`;
  el.style.overflowY = full > 150 ? "auto" : "hidden";
}

export function GroupChat({ group, user, close, setToast }) {
  const [messages, setMessages] = useState(null);
  const [error, setError] = useState("");
  const [members, setMembers] = useState(null);
  const [showMembers, setShowMembers] = useState(false);
  const [recording, setRecording] = useState(false);
  const listRef = useRef(null);
  const boxRef = useRef(null);
  const recorderRef = useRef(null);
  const lastRef = useRef(0);

  const merge = (incoming) =>
    setMessages((current) => {
      const byId = new Map((current || []).map((m) => [m.id, m]));
      for (const m of incoming) byId.set(m.id, { ...byId.get(m.id), ...m, pending: false });
      const next = [...byId.values()].sort((a, b) => a.createdAt - b.createdAt);
      lastRef.current = Math.max(lastRef.current, ...next.filter((m) => !m.pending).map((m) => m.createdAt), 0);
      return next;
    });

  // First page, then poll for newer messages while the chat is open and visible.
  useEffect(() => {
    let alive = true;
    let timer;
    const tick = async (first) => {
      if (document.visibilityState !== "hidden") {
        try {
          const page = await listGroupMessages(group.id, first ? undefined : lastRef.current);
          if (!alive) return;
          if (first || page.length) merge(page);
          setError("");
        } catch (e) {
          if (alive) setError(e.message);
        }
      }
      if (alive) timer = setTimeout(() => tick(false), POLL_MS);
    };
    tick(true);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [group.id]);

  useBack(true, close);
  useBack(showMembers, () => setShowMembers(false));
  // Newest message in view; Escape closes.
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages?.length]);
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && (showMembers ? setShowMembers(false) : close());
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close, showMembers]);

  const post = async (payload, preview) => {
    const messageId = crypto.randomUUID();
    const draft = { id: messageId, senderId: user.id, senderName: user.name, createdAt: Date.now(), pending: true, ...preview };
    setMessages((m) => [...(m || []), draft]);
    try {
      merge([await sendGroupMessage({ id: group.id, messageId, ...payload })]);
    } catch (e) {
      setMessages((m) => (m || []).map((x) => (x.id === messageId ? { ...x, pending: false, failed: true } : x)));
      setToast(e.message);
    }
  };
  const sendText = (e) => {
    e.preventDefault();
    const text = boxRef.current.value.trim();
    if (!text) return;
    boxRef.current.value = "";
    grow(boxRef.current);
    boxRef.current.focus();
    post({ text }, { kind: "text", body: text });
  };
  const toggleVoice = async () => {
    if (recording) return recorderRef.current?.stop();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream, { mimeType: MediaRecorder.isTypeSupported("audio/webm") ? "audio/webm" : undefined });
      const chunks = [];
      recorder.ondataavailable = (ev) => ev.data.size && chunks.push(ev.data);
      recorder.onstop = async () => {
        setRecording(false);
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
        if (!blob.size) return;
        if (blob.size > 850_000) return setToast(tx("Voice note is too long. Keep it under about a minute."));
        const voice = await new Promise((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.readAsDataURL(blob);
        });
        post({ voice }, { kind: "voice", body: voice });
      };
      recorder.start(250);
      recorderRef.current = recorder;
      setRecording(true);
    } catch (e) {
      setToast(
        e?.name === "NotAllowedError"
          ? tx("DataChat isn't allowed to use the microphone. Allow it in your phone's Settings > Apps > DataChat > Permissions.")
          : tx("Microphone unavailable: {0}", e?.message || e),
      );
    }
  };
  const openMembers = async () => {
    setShowMembers(true);
    try {
      setMembers(await listGroupMembers(group.id));
    } catch (e) {
      setToast(e.message);
    }
  };

  let lastDay = "";
  return createPortal(
    <div className="group-chat" role="dialog" aria-modal="true" aria-label={tx("{0} group chat", group.name)}>
      <section className="chat group-chat-panel">
        <div className="chat-head">
          <button className="icon-btn" onClick={close} aria-label={tx("Back to communities")}>
            <ArrowLeft size={18} />
          </button>
          <span className="group-avatar" aria-hidden="true">
            <UsersRound size={18} />
          </span>
          <button type="button" className="group-title" onClick={openMembers}>
            <b>{group.name}</b>
            <small>
              {group.memberCount} {tx("member")}{group.memberCount === 1 ? "" : "s"} {tx("· tap for the list")}
            </small>
          </button>
          <button className="icon-btn" onClick={openMembers} aria-label={tx("Members")}>
            <Users size={18} />
          </button>
        </div>
        <div className="messages" ref={listRef}>
          {!messages && !error && <p className="group-empty">{tx("Loading messages…")}</p>}
          {error && <p className="group-empty">{error}</p>}
          {messages && !messages.length && (
            <p className="group-empty">
              {tx("No messages yet. Say hello to")} {group.name}.
            </p>
          )}
          {(messages || []).map((m) => {
            const day = dayOf(m.createdAt);
            const separator = day !== lastDay ? <div className="group-day">{day}</div> : null;
            lastDay = day;
            if (m.kind === "notice")
              return (
                <React.Fragment key={m.id}>
                  {separator}
                  <div className="group-notice">{m.body}</div>
                </React.Fragment>
              );
            const mine = m.senderId === user.id;
            return (
              <React.Fragment key={m.id}>
                {separator}
                <div className={`bubble ${mine ? "me" : "them"} ${m.failed ? "failed" : ""}`}>
                  {!mine && (
                    <span className="group-sender" style={{ color: colorFor(m.senderId) }}>
                      {m.senderName}
                    </span>
                  )}
                  {m.kind === "voice" ? (
                    <audio className="voice-message" controls preload="metadata" src={m.body}>
                      {tx("Voice message")}
                    </audio>
                  ) : (
                    m.body
                  )}
                  <small>
                    {timeOf(m.createdAt)}
                    {mine ? (m.pending ? tx(" · sending") : m.failed ? tx(" · not sent") : tx(" · sent")) : ""}
                  </small>
                </div>
              </React.Fragment>
            );
          })}
        </div>
        <form className="composer" onSubmit={sendText}>
          <textarea
            ref={boxRef}
            name="message"
            rows={1}
            aria-label={tx("Message {0}", group.name)}
            placeholder={tx("Message {0}", group.name)}
            onInput={(e) => grow(e.currentTarget)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia("(hover: hover) and (pointer: fine)").matches) {
                e.preventDefault();
                e.currentTarget.form.requestSubmit();
              }
            }}
          />
          <button className="send" aria-label={tx("Send")}>
            <Send size={18} />
          </button>
          <button type="button" className={`icon-btn voice-button ${recording ? "recording" : ""}`} onClick={toggleVoice} aria-label={recording ? tx("Stop voice recording") : tx("Record voice message")}>
            {recording ? <Square size={18} /> : <Mic size={18} />}
          </button>
        </form>
      </section>

      {showMembers && (
        <div className="ui-select-scrim group-members-scrim" onMouseDown={(e) => e.target === e.currentTarget && setShowMembers(false)}>
          <div className="ui-select-list group-members" role="dialog" aria-label={tx("Members")}>
            <div className="ui-select-handle" aria-hidden="true" />
            <div className="group-members-head">
              <b>{group.name}</b>
              <button className="icon-btn" onClick={() => setShowMembers(false)} aria-label={tx("Close")}>
                <X size={18} />
              </button>
            </div>
            <small className="group-members-count">{members ? `${members.length} member${members.length === 1 ? "" : "s"}` : tx("Loading…")}</small>
            <div className="ui-select-options">
              {(members || []).map((m) => (
                <div key={m.userId} className="group-member">
                  <span className="group-member-dot" style={{ background: colorFor(m.userId) }}>
                    {m.name.split(" ").map((x) => x[0]).slice(0, 2).join("")}
                  </span>
                  <span>
                    <b>
                      {m.name}
                      {m.you ? " (you)" : ""}
                    </b>
                    <small>{[m.username && `@${m.username}`, m.country].filter(Boolean).join(" · ")}</small>
                  </span>
                  {m.role === "owner" && (
                    <em className="group-role">
                      <Crown size={13} /> {tx("Owner")}
                    </em>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>,
    document.body,
  );
}
